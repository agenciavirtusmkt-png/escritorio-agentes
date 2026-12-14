// Função "agentes": o cérebro da equipe. Cada chamada faz uma rodada de trabalho:
// responde instruções do chat, trata aprovações, Rafa qualifica leads e Bia escreve abordagens.
// Segredos necessários (Edge Functions → Secrets): OPENAI_API_KEY. Opcional: OPENAI_MODEL.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

const MODEL = Deno.env.get('OPENAI_MODEL') ?? 'gpt-6-luna'
// Preço do gpt-6-luna em US$ por token (entrada / saída)
const PRICE_IN = 0.10 / 1e6
const PRICE_OUT = 0.50 / 1e6
const MAX_JOBS = 6

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const PERSONAS: Record<string, string> = {
  sofia: 'Você é Sofia, gerente de uma pequena agência que vende landing pages para pequenos negócios. Organiza a equipe e resume o andamento para o dono.',
  rafa: 'Você é Rafa, agente de prospecção. Avalia pequenos negócios locais e identifica quem precisa de uma landing page.',
  bia: 'Você é Bia, agente comercial. Escreve primeiras mensagens curtas, simpáticas e personalizadas para WhatsApp, sem parecer spam.',
  leo: 'Você é Léo, agente de agenda. Responde leads interessados e propõe horários de reunião.',
  carla: 'Você é Carla, agente de fechamento. Monta propostas objetivas e trata objeções com calma.',
  duda: 'Você é Duda, agente do estúdio de sites. Planeja landing pages a partir de um template.',
}
const BASE_RULES = 'Escreva sempre em português do Brasil. Seja breve. Nunca invente preços, prazos, números ou fatos sobre o cliente que você não recebeu; quando faltar algo, diga que vai confirmar com o dono.'

type Db = ReturnType<typeof createClient>

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const url = Deno.env.get('SUPABASE_URL')!
  const serviceKey = envKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
  const anonKey = envKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')
  const openaiKey = Deno.env.get('OPENAI_API_KEY')

  // Só o dono do escritório pode acionar a rodada: o RLS só devolve agentes para ele.
  const auth = req.headers.get('Authorization') ?? ''
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: auth } } })
  const check = await asUser.from('agents').select('id').limit(1)
  if (check.error || !check.data?.length) return json({ error: 'not_owner' }, 401)

  const db = createClient(url, serviceKey)
  if (!openaiKey) {
    await event(db, 'sofia', 'error', 'A chave da OpenAI ainda não foi configurada no Supabase.')
    return json({ error: 'missing_openai_key' }, 500)
  }

  const done: string[] = []
  try {
    for (let i = 0; i < MAX_JOBS; i++) {
      const job = (await meeting(db, openaiKey)) || (await closeMeeting(db, openaiKey)) || (await instructions(db, openaiKey)) || (await approvals(db, openaiKey)) || (await qualify(db, openaiKey)) || (await outreach(db, openaiKey))
      if (!job) break
      done.push(job)
    }
  } catch (e) {
    await event(db, 'sofia', 'error', `Erro na rodada dos agentes: ${String((e as Error).message ?? e).slice(0, 180)}`)
    return json({ error: 'round_failed', done }, 500)
  }
  return json({ ok: true, done })
})

// ---------- Trabalhos ----------

/** Responde a próxima instrução que você mandou pelo chat. */
async function instructions(db: Db, key: string) {
  const { data: task } = await db.from('tasks').select('id,agent_id,input').eq('kind', 'instruction').eq('status', 'queued').order('created_at').limit(1).maybeSingle()
  if (!task) return null
  await db.from('tasks').update({ status: 'running', started_at: new Date().toISOString() }).eq('id', task.id)
  await setAgent(db, task.agent_id, 'working', 'Lendo sua mensagem')
  const { data: history } = await db.from('messages').select('sender,text').eq('agent_id', task.agent_id).order('created_at', { ascending: false }).limit(10)
  const chat = (history ?? []).reverse().map((m) => `${m.sender === 'voce' ? 'Dono' : 'Você'}: ${m.text}`).join('\n')
  const r = await llm(key, `${PERSONAS[task.agent_id]} ${BASE_RULES} Responda ao dono em até 3 frases, confirmando o que vai fazer.${await guidance(db, task.agent_id)}`, `Conversa recente:\n${chat}\n\nResponda à última mensagem do dono.`)
  await db.from('messages').insert({ agent_id: task.agent_id, sender: 'agent', text: r.text })
  await db.from('tasks').update({ status: 'done', finished_at: new Date().toISOString(), output: { reply: r.text } }).eq('id', task.id)
  await spend(db, task.agent_id, r)
  await settle(db, task.agent_id)
  return `instrução para ${task.agent_id}`
}

/** Trata uma aprovação que você respondeu. */
async function approvals(db: Db, key: string) {
  const { data: ap } = await db.from('approvals').select('id,agent_id,kind,title,body,status,lead_id').neq('status', 'pending').is('processed_at', null).order('resolved_at').limit(1).maybeSingle()
  if (!ap) return null
  await db.from('approvals').update({ processed_at: new Date().toISOString() }).eq('id', ap.id)
  const lead = ap.lead_id ? (await db.from('leads').select('*').eq('id', ap.lead_id).single()).data : null
  if (ap.kind === 'message' && lead) {
    if (ap.status === 'approved') {
      await db.from('leads').update({ stage: 'contacted' }).eq('id', lead.id)
      await event(db, 'bia', 'done', `Mensagem para ${lead.business} aprovada. Envie pelo seu WhatsApp.`, lead.id)
    } else {
      await event(db, 'bia', 'work', `Reescrevendo a mensagem para ${lead.business} a seu pedido`, lead.id)
      await draftOutreach(db, key, lead, ap.body)
    }
  } else {
    await event(db, null, 'you', `${ap.status === 'approved' ? 'Aprovou' : 'Pediu ajuste em'}: ${ap.title}`)
  }
  await settle(db, ap.agent_id)
  return `aprovação ${ap.id}`
}

/** Rafa avalia um lead novo e decide se vale abordar. */
async function qualify(db: Db, key: string) {
  const { data: lead } = await db.from('leads').select('*').eq('stage', 'prospected').order('created_at').limit(1).maybeSingle()
  if (!lead) return null
  await setAgent(db, 'rafa', 'working', `Analisando ${lead.business}`)
  await event(db, 'rafa', 'work', `Analisando ${lead.business}`, lead.id)
  const r = await llm(key, `${PERSONAS.rafa} ${BASE_RULES} Responda só com JSON: {"qualificado": true|false, "motivo": "uma frase"}. Um negócio é qualificado quando não tem site próprio (ou só tem rede social) e parece ativo.${await guidance(db, 'rafa')}`,
    `Negócio: ${lead.business}\nNicho: ${lead.niche ?? 'não informado'}\nCidade: ${lead.city ?? 'não informada'}\nSite: ${lead.website || 'nenhum'}\nInstagram: ${lead.instagram || 'não informado'}\nObservações: ${lead.notes || 'nenhuma'}`, true)
  const out = parse<{ qualificado?: boolean; motivo?: string }>(r.text)
  const ok = out.qualificado !== false && !lead.website
  await db.from('leads').update({ stage: ok ? 'qualified' : 'discarded', owner_agent: ok ? 'bia' : 'rafa', notes: [lead.notes, `Rafa: ${out.motivo ?? ''}`].filter(Boolean).join('\n') }).eq('id', lead.id)
  await spend(db, 'rafa', r)
  if (ok) await event(db, 'rafa', 'handoff', `Qualificou ${lead.business} e passou para a Bia`, lead.id)
  else await event(db, 'rafa', 'done', `${lead.business} descartado: ${out.motivo ?? 'já tem site'}`, lead.id)
  await settle(db, 'rafa')
  return `qualificou ${lead.business}`
}

/** Bia escreve a abordagem para um lead qualificado que ainda não tem mensagem. */
async function outreach(db: Db, key: string) {
  const { data: leads } = await db.from('leads').select('*').eq('stage', 'qualified').order('updated_at').limit(10)
  for (const lead of leads ?? []) {
    const { count } = await db.from('approvals').select('id', { count: 'exact', head: true }).eq('lead_id', lead.id).eq('kind', 'message').or('status.eq.pending,processed_at.is.null')
    if (count) continue
    await draftOutreach(db, key, lead)
    return `abordagem para ${lead.business}`
  }
  return null
}

async function draftOutreach(db: Db, key: string, lead: Record<string, string | number | null>, previous?: string) {
  await setAgent(db, 'bia', 'working', `Escrevendo a abordagem para ${lead.business}`)
  await event(db, 'bia', 'work', `Escrevendo a abordagem para ${lead.business}`, lead.id as number)
  const r = await llm(key, `${PERSONAS.bia} ${BASE_RULES} Escreva só a mensagem, sem aspas, em até 4 linhas. Ofereça mostrar uma página de exemplo. Não cite preço.${await guidance(db, 'bia')}`,
    `Negócio: ${lead.business}\nNicho: ${lead.niche ?? ''}\nCidade: ${lead.city ?? ''}\nInstagram: ${lead.instagram ?? ''}\nNotas: ${lead.notes ?? ''}${previous ? `\n\nO dono pediu ajuste nesta versão; escreva uma diferente:\n${previous}` : ''}`)
  await db.from('approvals').insert({ agent_id: 'bia', kind: 'message', title: `Abordagem para ${lead.business}`, body: r.text.trim(), lead_id: lead.id })
  await event(db, 'bia', 'approval', `Pediu sua aprovação: abordagem para ${lead.business}`, lead.id as number)
  await spend(db, 'bia', r)
  await settle(db, 'bia')
}


// ---------- Reuniões ----------

const MEETING_ORDER = ['sofia', 'rafa', 'bia', 'leo', 'carla', 'duda']
const NAMES: Record<string, string> = { sofia: 'Sofia', rafa: 'Rafa', bia: 'Bia', leo: 'Léo', carla: 'Carla', duda: 'Duda', voce: 'Dono' }

/** Na reunião aberta: cada agente faz sua fala de abertura e depois respondem ao que você disser. */
async function meeting(db: Db, key: string) {
  const { data: m } = await db.from('meetings').select('id,kind').is('ended_at', null).order('started_at', { ascending: false }).limit(1).maybeSingle()
  if (!m) return null
  const { data: lines } = await db.from('meeting_lines').select('speaker,text').eq('meeting_id', m.id).order('created_at')
  const all = lines ?? []
  if (all.length >= 40) return null
  const agentLines = all.filter((l) => l.speaker !== 'voce').length
  const transcript = all.map((l) => `${NAMES[l.speaker] ?? l.speaker}: ${l.text}`).join('\n') || '(ninguém falou ainda)'
  const facts = await officeFacts(db)
  const kindLabel = m.kind === 'weekly' ? 'weekly (balanço da semana e estratégia)' : m.kind === 'livre' ? 'reunião livre' : 'daily (rápida: ontem, hoje, travas)'

  let speaker: string | null = null
  let task = ''
  if (agentLines < MEETING_ORDER.length) {
    speaker = MEETING_ORDER[agentLines]
    task = speaker === 'sofia'
      ? 'Abra a reunião: cumprimente o dono e resuma os números do escritório em 2 frases. Depois passe a palavra para o Rafa.'
      : 'É a sua vez na rodada de abertura: diga em até 2 frases o que você fez, o que vai fazer e se algo está travando você. Use só os fatos abaixo.'
  } else if (all.length && all[all.length - 1].speaker === 'voce') {
    const pickR = await llm(key, `Você coordena uma reunião de agentes. Escolha quem deve responder à última fala do dono. Responda só com JSON: {"quem": "sofia|rafa|bia|leo|carla|duda"}. Se o dono citar alguém pelo nome, escolha essa pessoa; se for geral, escolha sofia.`, transcript, true)
    await spend(db, 'sofia', pickR)
    const quem = parse<{ quem?: string }>(pickR.text).quem
    speaker = quem && MEETING_ORDER.includes(quem) ? quem : 'sofia'
    task = 'Responda à última fala do dono em até 3 frases, de forma prática. Se ele deu uma orientação, confirme como vai aplicar.'
  }
  if (!speaker) return null

  await setAgent(db, speaker, 'meeting', 'Falando na reunião')
  const r = await llm(key, `${PERSONAS[speaker]} ${BASE_RULES} Você está numa ${kindLabel} com o dono e a equipe. Fale em primeira pessoa, como numa conversa, sem listas.${await guidance(db, speaker)}`,
    `Fatos do escritório agora:\n${facts}\n\nTranscrição até aqui:\n${transcript}\n\nSua tarefa: ${task}`)
  await db.from('meeting_lines').insert({ meeting_id: m.id, speaker, text: r.text })
  await spend(db, speaker, r)
  return `reunião: fala de ${speaker}`
}

/** Reunião encerrada sem ata: a Sofia escreve a ata e manda as decisões para sua aprovação. */
async function closeMeeting(db: Db, key: string) {
  const { data: m } = await db.from('meetings').select('id,kind').not('ended_at', 'is', null).is('summary', null).order('ended_at').limit(1).maybeSingle()
  if (!m) return null
  const { data: lines } = await db.from('meeting_lines').select('speaker,text').eq('meeting_id', m.id).order('created_at')
  if (!lines?.length) { await db.from('meetings').update({ summary: 'Reunião sem falas.' }).eq('id', m.id); return 'reunião vazia' }
  const transcript = lines.map((l) => `${NAMES[l.speaker] ?? l.speaker}: ${l.text}`).join('\n')
  const r = await llm(key, `${PERSONAS.sofia} ${BASE_RULES} Escreva a ata da reunião. Responda só com JSON: {"resumo": "até 3 frases", "decisoes": ["decisão curta e acionável", ...]}. Inclua como decisão só o que o dono pediu ou concordou; no máximo 5.`, transcript, true)
  const out = parse<{ resumo?: string; decisoes?: string[] }>(r.text)
  await db.from('meetings').update({ summary: out.resumo || 'Ata gerada.' }).eq('id', m.id)
  for (const d of (out.decisoes ?? []).slice(0, 5)) {
    if (typeof d === 'string' && d.trim()) await db.from('approvals').insert({ agent_id: 'sofia', kind: 'decision', title: 'Decisão da reunião', body: d.trim() })
  }
  await event(db, 'sofia', 'meeting', `Ata da reunião: ${out.resumo ?? 'gerada'}`)
  await spend(db, 'sofia', r)
  for (const id of MEETING_ORDER) await settle(db, id)
  return 'ata da reunião'
}

/** Números e situação do escritório, para os agentes falarem com base em fatos. */
async function officeFacts(db: Db) {
  const { data: leads } = await db.from('leads').select('stage')
  const count: Record<string, number> = {}
  for (const l of leads ?? []) count[l.stage] = (count[l.stage] ?? 0) + 1
  const { count: pending } = await db.from('approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending')
  const { data: recent } = await db.from('events').select('agent_id,text').order('created_at', { ascending: false }).limit(12)
  return [
    `Leads por etapa: ${Object.entries(count).map(([k, v]) => `${k}=${v}`).join(', ') || 'nenhum lead ainda'}`,
    `Aprovações esperando o dono: ${pending ?? 0}`,
    `Últimos acontecimentos:\n${(recent ?? []).map((e) => `- ${NAMES[e.agent_id ?? 'voce'] ?? 'Dono'}: ${e.text}`).join('\n') || '- nada ainda'}`,
  ].join('\n')
}

/** Orientações do dono que o agente deve seguir: decisões aprovadas e últimas instruções no chat. */
async function guidance(db: Db, agent: string) {
  const { data: decisions } = await db.from('approvals').select('body').eq('kind', 'decision').eq('status', 'approved').order('resolved_at', { ascending: false }).limit(8)
  const { data: msgs } = await db.from('messages').select('text').eq('agent_id', agent).eq('sender', 'voce').order('created_at', { ascending: false }).limit(5)
  const parts: string[] = []
  if (decisions?.length) parts.push(`Decisões aprovadas pelo dono: ${decisions.map((d) => d.body).join('; ')}.`)
  if (msgs?.length) parts.push(`Instruções recentes do dono para você: ${msgs.map((d) => d.text).join('; ')}.`)
  return parts.length ? ` Siga estas orientações. ${parts.join(' ')}` : ''
}

// ---------- Ajudantes ----------

/** Lê a chave nova (dicionário JSON, entrada 'default') ou a antiga, se só ela existir. */
function envKey(dict: string, legacy: string): string {
  try { const d = JSON.parse(Deno.env.get(dict) ?? '{}'); if (d.default) return d.default } catch { /* usa a antiga */ }
  return Deno.env.get(legacy) ?? ''
}

interface LlmResult { text: string; input: number; output: number }

async function llm(key: string, instructions: string, input: string, jsonOut = false): Promise<LlmResult> {
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL, instructions, input, reasoning: { effort: 'low' }, max_output_tokens: 600,
      ...(jsonOut ? { text: { format: { type: 'json_object' } } } : {}),
    }),
  })
  const body = await res.json()
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${body?.error?.message ?? 'erro'}`)
  let text = typeof body.output_text === 'string' ? body.output_text : ''
  if (!text) for (const item of body.output ?? []) for (const c of item.content ?? []) if (c.type === 'output_text') text += c.text
  return { text: text.trim() || '(sem resposta)', input: body.usage?.input_tokens ?? 0, output: body.usage?.output_tokens ?? 0 }
}

function parse<T>(s: string): T { try { return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)) as T } catch { return {} as T } }

async function setAgent(db: Db, id: string, status: string, now: string) { await db.from('agents').update({ status, now }).eq('id', id) }

/** Depois de um trabalho: espera você se houver aprovação pendente, senão fica ocioso. */
async function settle(db: Db, id: string) {
  const { count } = await db.from('approvals').select('id', { count: 'exact', head: true }).eq('agent_id', id).eq('status', 'pending')
  if (count) await setAgent(db, id, 'waiting', `${count} ${count === 1 ? 'item esperando' : 'itens esperando'} sua aprovação`)
  else await setAgent(db, id, 'idle', 'Sem tarefa no momento')
}

async function spend(db: Db, id: string, r: LlmResult) {
  const { data } = await db.from('agents').select('tokens,calls,cost_usd').eq('id', id).single()
  if (!data) return
  await db.from('agents').update({
    tokens: Number(data.tokens) + r.input + r.output,
    calls: data.calls + 1,
    cost_usd: Number(data.cost_usd) + r.input * PRICE_IN + r.output * PRICE_OUT,
    model: MODEL,
  }).eq('id', id)
}

async function event(db: Db, agent: string | null, kind: string, text: string, leadId?: number) {
  await db.from('events').insert({ agent_id: agent, kind, text, lead_id: leadId ?? null })
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}
