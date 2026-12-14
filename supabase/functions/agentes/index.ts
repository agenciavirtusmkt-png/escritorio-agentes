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

  // Quem pode acionar: o dono (o RLS só devolve agentes para ele) ou o webhook do WhatsApp (segredo interno).
  const workerSecret = Deno.env.get('WORKER_SECRET')
  const fromWorker = !!workerSecret && req.headers.get('x-worker-secret') === workerSecret
  if (!fromWorker) {
    const auth = req.headers.get('Authorization') ?? ''
    const asUser = createClient(url, anonKey, { global: { headers: { Authorization: auth } } })
    const check = await asUser.from('agents').select('id').limit(1)
    if (check.error || !check.data?.length) return json({ error: 'not_owner' }, 401)
  }

  const db = createClient(url, serviceKey)
  const body = await req.json().catch(() => ({}))
  if (body?.action === 'whatsapp_status') return json(await whatsappStatus())
  if (body?.action === 'whatsapp_connect') return json(await whatsappConnect(url))
  if (!openaiKey) {
    await event(db, 'sofia', 'error', 'A chave da OpenAI ainda não foi configurada no Supabase.')
    return json({ error: 'missing_openai_key' }, 500)
  }

  const done: string[] = []
  try {
    const synced = await syncMetrix(db).catch(async (e) => { await event(db, 'sofia', 'error', String((e as Error).message ?? e).slice(0, 200)); return null })
    if (synced) done.push(synced)
    for (let i = 0; i < MAX_JOBS; i++) {
      const job = (await pendingSends(db)) || (await prospectSearch(db)) || (await meeting(db, openaiKey)) || (await closeMeeting(db, openaiKey)) || (await instructions(db, openaiKey)) || (await approvals(db, openaiKey)) || (await qualify(db, openaiKey)) || (await outreach(db, openaiKey)) || (await scheduleReply(db, openaiKey)) || (await proposal(db, openaiKey)) || (await site(db, openaiKey))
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
  const { data: mine } = await db.from('tasks').update({ status: 'running', started_at: new Date().toISOString() }).eq('id', task.id).eq('status', 'queued').select('id')
  if (!mine?.length) return 'tarefa já em andamento'
  await setAgent(db, task.agent_id, 'working', 'Lendo sua mensagem')
  const { data: history } = await db.from('messages').select('sender,text').eq('agent_id', task.agent_id).order('created_at', { ascending: false }).limit(10)
  const chat = (history ?? []).reverse().map((m) => `${m.sender === 'voce' ? 'Dono' : 'Você'}: ${m.text}`).join('\n')
  const r = await llm(key, `${PERSONAS[task.agent_id]} ${BASE_RULES} Responda ao dono em até 3 frases, confirmando o que vai fazer. Você trabalha num escritório virtual: se o dono te chamar para a sala dele ou para uma reunião, diga que já está indo (o escritório leva você até lá); nunca diga que não pode ir.${await guidance(db, task.agent_id)}`, `Fatos do escritório agora (use só isto para falar do andamento):\n${await officeFacts(db)}\n\nConversa recente:\n${chat}\n\nResponda à última mensagem do dono.`)
  await db.from('messages').insert({ agent_id: task.agent_id, sender: 'agent', text: r.text })
  // Pedido de busca feito direto ao Rafa no chat vira busca de verdade
  const said = String(task.input?.text ?? '')
  if (task.agent_id === 'rafa' && /busc|prospect|procur|encontr|levant|pesquis/i.test(said)) await actOn(db, key, said, 'rafa')
  await db.from('tasks').update({ status: 'done', finished_at: new Date().toISOString(), output: { reply: r.text } }).eq('id', task.id)
  await spend(db, task.agent_id, r)
  await settle(db, task.agent_id)
  return `instrução para ${task.agent_id}`
}

/** Trata uma aprovação que você respondeu. */
async function approvals(db: Db, key: string) {
  const { data: ap } = await db.from('approvals').select('id,agent_id,kind,title,body,status,lead_id').neq('status', 'pending').is('processed_at', null).order('resolved_at').limit(1).maybeSingle()
  if (!ap) return null
  // Reserva a aprovação: se outra rodada pegou primeiro, não faz nada (evita envio em dobro).
  const { data: claimed } = await db.from('approvals').update({ processed_at: new Date().toISOString() }).eq('id', ap.id).is('processed_at', null).select('id')
  if (!claimed?.length) return 'aprovação já em andamento'
  const lead = ap.lead_id ? (await db.from('leads').select('*').eq('id', ap.lead_id).single()).data : null
  const ok = ap.status === 'approved'
  if (lead && ap.kind === 'message' && ap.agent_id === 'bia') {
    if (ok) {
      // Só conta como abordado quando a mensagem sai de verdade (ou você marca à mão na tela de leads).
      if ((await deliver(db, 'bia', ap, lead, `Mensagem para ${lead.business}`)) === 'sent') await db.from('leads').update({ stage: 'contacted' }).eq('id', lead.id)
    } else {
      await event(db, 'bia', 'work', `Reescrevendo a mensagem para ${lead.business} a seu pedido`, lead.id)
      await draftOutreach(db, key, lead, ap.body)
    }
  } else if (lead && ap.kind === 'message' && ap.agent_id === 'leo') {
    if (ok) await deliver(db, 'leo', ap, lead, `Resposta para ${lead.business}`, 'Marque na tela de leads quando a reunião for confirmada.')
    else { await event(db, 'leo', 'work', `Reescrevendo a resposta para ${lead.business}`, lead.id); await draftLeo(db, key, lead, ap.body) }
  } else if (lead && ap.kind === 'price') {
    if (ok) {
      await db.from('leads').update({ stage: 'proposal', proposal: ap.body }).eq('id', lead.id)
      await deliver(db, 'carla', ap, lead, `Proposta para ${lead.business}`, 'Marque na tela de leads se o cliente fechar.')
    } else { await event(db, 'carla', 'work', `Refazendo a proposta para ${lead.business}`, lead.id); await draftProposal(db, key, lead, ap.body) }
  } else if (lead && ap.kind === 'site') {
    if (ok) {
      await db.from('leads').update({ stage: 'delivered' }).eq('id', lead.id)
      await event(db, 'duda', 'done', `Site da ${lead.business} aprovado e pronto para publicar.`, lead.id)
    } else { await event(db, 'duda', 'work', `Refazendo o site da ${lead.business}`, lead.id); await draftSite(db, key, lead, true) }
  } else {
    await event(db, null, 'you', `${ok ? 'Aprovou' : 'Pediu ajuste em'}: ${ap.kind === 'decision' ? ap.body : ap.title}`)
    if (ok && ap.kind === 'decision') await actOn(db, key, ap.body, 'sofia')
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
    `Negócio: ${lead.business}\nNicho: ${lead.niche ?? 'não informado'}\nCidade: ${lead.city ?? 'não informada'}\nSite: ${lead.website || 'nenhum'}\nInstagram: ${lead.instagram || 'não informado'}\nObservações: ${lead.notes || 'nenhuma'}\nGoogle: ${lead.rating ? `${lead.rating} estrelas (${lead.reviews ?? 0} avaliações)` : 'sem avaliações'}\nTelefone: ${lead.phone ? 'tem' : 'não tem'}`, true)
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
    const { count } = await db.from('approvals').select('id', { count: 'exact', head: true }).eq('lead_id', lead.id).eq('kind', 'message').or('status.eq.pending,processed_at.is.null,and(status.eq.approved,sent_at.is.null)')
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


// ---------- Prospecção (Google Maps) ----------

/** Rafa busca empresas no Google Maps a partir de um pedido seu (nicho + cidade). */
async function prospectSearch(db: Db) {
  const { data: task } = await db.from('tasks').select('id,input').eq('kind', 'prospect').eq('status', 'queued').order('created_at').limit(1).maybeSingle()
  if (!task) return null
  const { data: mine } = await db.from('tasks').update({ status: 'running', started_at: new Date().toISOString() }).eq('id', task.id).eq('status', 'queued').select('id')
  if (!mine?.length) return 'tarefa já em andamento'
  const niche = String(task.input?.niche ?? '').trim()
  const city = String(task.input?.city ?? '').trim()
  const limit = Math.min(20, Math.max(1, Number(task.input?.limit) || 10))
  const key = Deno.env.get('GOOGLE_PLACES_KEY')
  if (!key) {
    await db.from('tasks').update({ status: 'failed', finished_at: new Date().toISOString() }).eq('id', task.id)
    await event(db, 'rafa', 'error', 'Não consigo buscar no Google Maps: falta a chave GOOGLE_PLACES_KEY no Supabase.')
    return 'busca sem chave'
  }
  await setAgent(db, 'rafa', 'working', `Buscando ${niche} em ${city} no Google Maps`)
  await event(db, 'rafa', 'work', `Buscando ${niche} em ${city} no Google Maps`)
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount,places.businessStatus,places.googleMapsUri',
    },
    body: JSON.stringify({ textQuery: `${niche} em ${city}`, languageCode: 'pt-BR', regionCode: 'BR', pageSize: limit }),
  })
  const out = await res.json()
  if (!res.ok) {
    await db.from('tasks').update({ status: 'failed', finished_at: new Date().toISOString(), output: out }).eq('id', task.id)
    await event(db, 'rafa', 'error', `O Google Maps recusou a busca: ${out?.error?.message ?? res.status}`)
    await settle(db, 'rafa')
    return 'busca falhou'
  }
  let added = 0, skipped = 0
  for (const p of out.places ?? []) {
    if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') { skipped++; continue }
    const phone = digits(p.internationalPhoneNumber ?? p.nationalPhoneNumber ?? '')
    const row = {
      business: p.displayName?.text ?? 'Sem nome', niche, city, place_id: p.id,
      phone: phone || null, website: realSite(p.websiteUri), instagram: /instagram\.com/i.test(p.websiteUri ?? '') ? p.websiteUri : null, address: p.formattedAddress ?? null,
      maps_url: p.googleMapsUri ?? null, rating: p.rating ?? null, reviews: p.userRatingCount ?? null,
    }
    const ins = await db.from('leads').insert(row)
    if (ins.error) skipped++
    else added++
  }
  await db.from('tasks').update({ status: 'done', finished_at: new Date().toISOString(), output: { added, skipped } }).eq('id', task.id)
  await event(db, 'rafa', 'done', `Encontrei ${added} ${added === 1 ? 'empresa nova' : 'empresas novas'} de ${niche} em ${city}${skipped ? ` (${skipped} repetidas ou fechadas)` : ''}. Vou analisar uma por uma.`)
  await settle(db, 'rafa')
  return `busca: ${added} leads`
}

/** Link de rede social, agregador ou WhatsApp não conta como site próprio. */
function realSite(u?: string | null) {
  if (!u) return null
  return /(instagram\.com|facebook\.com|fb\.com|linktr\.ee|linkin\.bio|beacons\.ai|bio\.link|wa\.me|whatsapp\.com|doctoralia|g\.page|business\.site|tiktok\.com)/i.test(u) ? null : u
}

function digits(s: string) {
  let d = s.replace(/\D/g, '')
  if (d.length === 10 || d.length === 11) d = '55' + d // número brasileiro sem o código do país
  return d
}

// ---------- Decisões que viram ação ----------

const MAX_SEARCHES_PER_DAY = 10

/** Lê uma decisão aprovada (ou um pedido ao Rafa) e, se for uma busca de empresas, coloca a busca na fila. */
async function actOn(db: Db, key: string, text: string, by: string) {
  const r = await llm(key, `Você transforma pedidos do dono de uma agência em ações. Responda só com JSON: {"acao": "buscar" | "nenhuma", "nicho": "tipo de negócio", "cidade": "bairro e/ou cidade", "quantidade": número de 1 a 20}. Use "buscar" só quando o pedido for para procurar/prospectar empresas e disser o tipo de negócio e o lugar. Se faltar o tipo de negócio ou o lugar, use "nenhuma". Quantidade padrão: 10.`, text, true, 200)
  await spend(db, by, r)
  const a = parse<{ acao?: string; nicho?: string; cidade?: string; quantidade?: number }>(r.text)
  if (a.acao !== 'buscar' || !a.nicho?.trim() || !a.cidade?.trim()) return
  const since = new Date(); since.setHours(0, 0, 0, 0)
  const { count } = await db.from('tasks').select('id', { count: 'exact', head: true }).eq('kind', 'prospect').gte('created_at', since.toISOString())
  if ((count ?? 0) >= MAX_SEARCHES_PER_DAY) {
    await event(db, 'rafa', 'error', `Não comecei a busca de ${a.nicho} em ${a.cidade}: já foram ${MAX_SEARCHES_PER_DAY} buscas hoje.`)
    return
  }
  const limit = Math.min(20, Math.max(1, Math.round(Number(a.quantidade) || 10)))
  await db.from('tasks').insert({ agent_id: 'rafa', kind: 'prospect', input: { niche: a.nicho.trim(), city: a.cidade.trim(), limit } })
  await event(db, 'rafa', 'handoff', `Vou buscar ${limit} de ${a.nicho.trim()} em ${a.cidade.trim()}, como você pediu.`)
}

// ---------- Metrix CRM ----------

function metrix() {
  const base = (Deno.env.get('METRIX_URL') ?? '').replace(/\/+$/, '')
  const token = Deno.env.get('METRIX_TOKEN') ?? ''
  return base && token ? { base, token } : null
}

const METRIX_PIPELINE = 'Prospecção Agentes'
const METRIX_STAGE: Record<string, string> = {
  qualified: 'Qualificado', contacted: 'Abordado', replied: 'Respondeu', meeting: 'Reunião marcada',
  proposal: 'Proposta enviada', sold: 'Fechou', delivered: 'Fechou', lost: 'Perdeu',
}
let metrixStages: Record<string, string> | null = null

async function metrixStageIds(mx: { base: string; token: string }) {
  if (metrixStages) return metrixStages
  const res = await fetch(`${mx.base}/api/public/v1/stages?resource=stages`, { headers: { Authorization: `Bearer ${mx.token}` } })
  const out = await res.json().catch(() => ({}))
  const pipes = (out?.data ?? out ?? []) as { nome: string; etapas: { id: string; nome: string }[] }[]
  const pipe = Array.isArray(pipes) ? pipes.find((p) => p.nome === METRIX_PIPELINE) : null
  if (!pipe) throw new Error(`Metrix: pipeline "${METRIX_PIPELINE}" não encontrado (${res.status})`)
  metrixStages = Object.fromEntries(pipe.etapas.map((e) => [e.nome, e.id]))
  return metrixStages
}

/** Leva para o Metrix os leads com telefone cuja etapa mudou: cria o card ou move de etapa. */
async function syncMetrix(db: Db) {
  const mx = metrix()
  if (!mx) return null
  const { data: leads } = await db.from('leads').select('*').not('phone', 'is', null).in('stage', Object.keys(METRIX_STAGE)).order('updated_at').limit(60)
  // A sincronia fica numa tabela separada para não mexer no updated_at do lead (que guia o trabalho dos agentes).
  const { data: synced } = await db.from('metrix_sync').select('lead_id,stage').in('lead_id', (leads ?? []).map((l) => l.id))
  const seen = new Map((synced ?? []).map((r) => [r.lead_id, r.stage]))
  const todo = (leads ?? []).filter((l) => seen.get(l.id) !== METRIX_STAGE[l.stage]).slice(0, 8)
  if (!todo.length) return null
  const ids = await metrixStageIds(mx)
  let ok = 0
  for (const lead of todo) {
    const target = METRIX_STAGE[lead.stage]
    const extras: Record<string, string> = {}
    if (lead.niche) extras['Nicho'] = lead.niche
    if (lead.city) extras['Cidade'] = lead.city
    if (lead.rating) extras['Google'] = `${lead.rating}★ (${lead.reviews ?? 0} avaliações)`
    if (lead.maps_url) extras['Google Maps'] = lead.maps_url
    if (lead.address) extras['Endereço'] = lead.address
    if (lead.instagram) extras['Instagram'] = lead.instagram
    const res = await fetch(`${mx.base}/api/public/v1/cards?resource=cards`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mx.token}` },
      body: JSON.stringify({ numero: lead.phone, nome: lead.business, empresa: lead.business, stage_id: ids[target], origem: 'agentes', observacao: lead.notes ?? undefined, campos_extras: extras }),
    })
    const out = await res.json().catch(() => ({}))
    if (!res.ok) { await event(db, 'sofia', 'error', `Não consegui levar ${lead.business} para o Metrix: ${out?.error ?? res.status}`, lead.id); continue }
    await db.from('metrix_sync').upsert({ lead_id: lead.id, stage: target, card_id: out?.card_id ?? null, synced_at: new Date().toISOString() })
    ok++
  }
  return ok ? `metrix: ${ok} cards` : null
}

// ---------- WhatsApp (uazapi) ----------

function uazapi() {
  const base = (Deno.env.get('UAZAPI_URL') ?? '').replace(/\/+$/, '')
  const token = Deno.env.get('UAZAPI_TOKEN') ?? ''
  return base && token ? { base, token } : null
}

const WAITING = 'aguardando envio'

/**
 * Envia a mensagem aprovada pelo WhatsApp (Metrix ou uazapi), respeitando o limite diário.
 * Se o envio estiver desligado ou o limite do dia acabou, a mensagem fica guardada e sai sozinha depois.
 */
async function deliver(db: Db, agent: string, ap: { id: number; body: string }, lead: Record<string, any>, label: string, after = ''): Promise<'sent' | 'waiting' | 'manual'> {
  const cfg = await settings(db) as Record<string, any>
  const api = uazapi()
  const mx = metrix()
  const wait = async (why: string, text: string) => {
    await db.from('approvals').update({ send_error: `${WAITING}: ${why}` }).eq('id', ap.id)
    await event(db, agent, 'done', `${label} aprovada e guardada. ${text}`.trim(), lead.id)
    return 'waiting' as const
  }
  const manual = async (why: string) => {
    await event(db, agent, 'error', `${label} aprovada, mas não saiu: ${why} Envie pelo seu WhatsApp e marque na tela de leads. ${after}`.trim(), lead.id)
    return 'manual' as const
  }
  if (!lead.phone) return manual('o lead não tem telefone.')
  if (!cfg.whatsapp_enabled || (!api && !mx)) return wait('envio desligado', 'Ela sai sozinha quando você ligar "Enviar pelo WhatsApp quando eu aprovar" em Sua agência.')
  const since = new Date(); since.setHours(0, 0, 0, 0)
  const { count } = await db.from('wa_messages').select('id', { count: 'exact', head: true }).eq('direction', 'out').gte('created_at', since.toISOString())
  if ((count ?? 0) >= (cfg.daily_send_limit ?? 15)) return wait('limite do dia', `O limite de ${cfg.daily_send_limit} envios por dia foi atingido; ela sai amanhã.`)
  // Com o Metrix ligado, a mensagem sai pelo número conectado lá e aparece no chat do card.
  const res = mx
    ? await fetch(`${mx.base}/api/public/v1/messages?resource=messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mx.token}` }, body: JSON.stringify({ numero: lead.phone, texto: ap.body }) })
    : await fetch(`${api!.base}/send/text`, { method: 'POST', headers: { 'Content-Type': 'application/json', token: api!.token }, body: JSON.stringify({ number: lead.phone, text: ap.body }) })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) {
    await db.from('approvals').update({ send_error: String(out?.error ?? out?.message ?? res.status).slice(0, 300) }).eq('id', ap.id)
    return manual(`o WhatsApp recusou (${String(out?.error ?? res.status).slice(0, 80)}).`)
  }
  await db.from('approvals').update({ sent_at: new Date().toISOString(), send_error: null }).eq('id', ap.id)
  await db.from('wa_messages').insert({ lead_id: lead.id, direction: 'out', text: ap.body, wa_id: String(out?.mensagem_id ?? out?.messageid ?? out?.id ?? '') || null })
  await event(db, agent, 'done', `${label} enviada pelo WhatsApp${mx ? ' (Metrix)' : ''}. ${after}`.trim(), lead.id)
  return 'sent'
}

/** Mensagens aprovadas que ficaram guardadas: saem quando o envio estiver ligado (uma por rodada). */
async function pendingSends(db: Db) {
  const cfg = await settings(db) as Record<string, any>
  if (!cfg.whatsapp_enabled || (!uazapi() && !metrix())) return null
  const { data: ap } = await db.from('approvals').select('id,agent_id,kind,body,lead_id').eq('status', 'approved').is('sent_at', null).like('send_error', `${WAITING}%`).order('resolved_at').limit(1).maybeSingle()
  if (!ap || !ap.lead_id) return null
  const { data: mine } = await db.from('approvals').update({ send_error: 'enviando' }).eq('id', ap.id).like('send_error', `${WAITING}%`).select('id')
  if (!mine?.length) return 'envio já em andamento'
  const { data: lead } = await db.from('leads').select('*').eq('id', ap.lead_id).single()
  if (!lead) { await db.from('approvals').update({ send_error: 'lead removido' }).eq('id', ap.id); return 'pendente sem lead' }
  const label = ap.kind === 'price' ? `Proposta para ${lead.business}` : ap.agent_id === 'leo' ? `Resposta para ${lead.business}` : `Mensagem para ${lead.business}`
  const r = await deliver(db, ap.agent_id, ap, lead, label)
  if (r === 'waiting') return null // limite do dia: para por hoje
  if (r === 'sent' && ap.agent_id === 'bia' && lead.stage === 'qualified') await db.from('leads').update({ stage: 'contacted' }).eq('id', lead.id)
  return `envio guardado: ${lead.business}`
}

async function whatsappStatus() {
  const mx = metrix()
  if (mx) {
    const res = await fetch(`${mx.base}/api/public/v1/stages?resource=stages`, { headers: { Authorization: `Bearer ${mx.token}` } }).catch(() => null)
    return { configured: true, ok: !!res?.ok, status: res?.ok ? 'conectado ao Metrix' : `Metrix respondeu ${res?.status ?? 'sem resposta'}`, name: 'Metrix CRM' }
  }
  const api = uazapi()
  if (!api) return { configured: false }
  const res = await fetch(`${api.base}/instance/status`, { headers: { token: api.token } })
  const out = await res.json().catch(() => ({}))
  const inst = out?.instance ?? out
  return { configured: true, ok: res.ok, status: inst?.status ?? out?.status ?? null, name: inst?.profileName ?? inst?.name ?? null }
}

/** Aponta o webhook da instância para a função "whatsapp" deste projeto. */
async function whatsappConnect(projectUrl: string) {
  // Com o Metrix, as respostas já chegam pelo webhook configurado no Metrix.
  if (metrix()) return { ok: true, detail: 'As respostas chegam pelo Metrix.' }
  const api = uazapi()
  const secret = Deno.env.get('WEBHOOK_SECRET')
  if (!api || !secret) return { ok: false, error: 'missing_config' }
  const res = await fetch(`${api.base}/webhook`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', token: api.token },
    body: JSON.stringify({ enabled: true, url: `${projectUrl}/functions/v1/whatsapp?s=${secret}`, events: ['messages'], excludeMessages: ['wasSentByApi', 'fromMeYes', 'isGroupYes'] }),
  })
  const out = await res.json().catch(() => ({}))
  return { ok: res.ok, detail: res.ok ? null : out }
}

// ---------- Fase 3: Léo, Carla e Duda ----------

/** Já existe trabalho deste agente para o lead desde a última mudança de etapa? */
async function alreadyDone(db: Db, agent: string, lead: { id: number; updated_at: string }) {
  const { count } = await db.from('approvals').select('id', { count: 'exact', head: true }).eq('lead_id', lead.id).eq('agent_id', agent).gte('created_at', lead.updated_at)
  return (count ?? 0) > 0
}

async function settings(db: Db) {
  const { data } = await db.from('settings').select('agency_name,offer,price,delivery_days,whatsapp_enabled,daily_send_limit').eq('id', 1).maybeSingle()
  return data ?? { agency_name: 'a agência', offer: 'Landing page', price: '', delivery_days: 5 }
}

/** Léo responde quem respondeu e propõe a reunião. */
async function scheduleReply(db: Db, key: string) {
  const { data: leads } = await db.from('leads').select('*').eq('stage', 'replied').order('updated_at').limit(10)
  for (const lead of leads ?? []) {
    if (await alreadyDone(db, 'leo', lead)) continue
    await draftLeo(db, key, lead)
    return `resposta do Léo para ${lead.business}`
  }
  return null
}

async function draftLeo(db: Db, key: string, lead: Record<string, any>, previous?: string) {
  await setAgent(db, 'leo', 'working', `Respondendo ${lead.business}`)
  await event(db, 'leo', 'work', `Respondendo ${lead.business} para marcar a reunião`, lead.id)
  const r = await llm(key, `${PERSONAS.leo} ${BASE_RULES} Escreva só a resposta de WhatsApp, em até 4 linhas, agradecendo o retorno e propondo uma conversa rápida de 15 minutos. Pergunte qual o melhor dia e horário para o cliente; não invente datas.${await guidance(db, 'leo')}`,
    `Negócio: ${lead.business}\nNicho: ${lead.niche ?? ''}\nO que o cliente respondeu: ${lead.last_reply || '(não informado)'}${previous ? `\n\nO dono pediu ajuste nesta versão; escreva uma diferente:\n${previous}` : ''}`)
  await db.from('approvals').insert({ agent_id: 'leo', kind: 'message', title: `Resposta para ${lead.business}`, body: r.text.trim(), lead_id: lead.id })
  await event(db, 'leo', 'approval', `Pediu sua aprovação: resposta para ${lead.business}`, lead.id)
  await spend(db, 'leo', r)
  await settle(db, 'leo')
}

/** Carla monta a proposta depois da reunião. */
async function proposal(db: Db, key: string) {
  const { data: leads } = await db.from('leads').select('*').eq('stage', 'meeting').order('updated_at').limit(10)
  for (const lead of leads ?? []) {
    if (await alreadyDone(db, 'carla', lead)) continue
    await draftProposal(db, key, lead)
    return `proposta da Carla para ${lead.business}`
  }
  return null
}

async function draftProposal(db: Db, key: string, lead: Record<string, any>, previous?: string) {
  const cfg = await settings(db)
  await setAgent(db, 'carla', 'working', `Montando a proposta para ${lead.business}`)
  await event(db, 'carla', 'work', `Montando a proposta para ${lead.business}`, lead.id)
  const price = cfg.price?.trim() ? cfg.price : '[VALOR A DEFINIR]'
  const r = await llm(key, `${PERSONAS.carla} ${BASE_RULES} Escreva uma proposta curta para enviar por WhatsApp (até 10 linhas): o que será entregue, prazo, valor e próximo passo. Use exatamente o valor e o prazo informados; se o valor estiver como [VALOR A DEFINIR], mantenha assim.${await guidance(db, 'carla')}`,
    `Agência: ${cfg.agency_name}\nOferta: ${cfg.offer}\nValor: ${price}\nPrazo: ${cfg.delivery_days} dias úteis\nCliente: ${lead.business} (${lead.niche ?? ''}, ${lead.city ?? ''})\nO que sabemos: ${lead.notes ?? ''}\nÚltima resposta do cliente: ${lead.last_reply ?? ''}${previous ? `\n\nO dono pediu ajuste nesta versão; faça diferente:\n${previous}` : ''}`)
  await db.from('approvals').insert({ agent_id: 'carla', kind: 'price', title: `Proposta para ${lead.business}`, body: r.text.trim(), lead_id: lead.id })
  await event(db, 'carla', 'approval', `Pediu sua revisão: proposta para ${lead.business}`, lead.id)
  await spend(db, 'carla', r)
  await settle(db, 'carla')
}

/** Duda monta o rascunho da landing page de quem fechou. */
async function site(db: Db, key: string) {
  const { data: leads } = await db.from('leads').select('*').eq('stage', 'sold').order('updated_at').limit(10)
  for (const lead of leads ?? []) {
    if (await alreadyDone(db, 'duda', lead)) continue
    await draftSite(db, key, lead)
    return `site da Duda para ${lead.business}`
  }
  return null
}

async function draftSite(db: Db, key: string, lead: Record<string, any>, redo = false) {
  await setAgent(db, 'duda', 'working', `Montando a landing page da ${lead.business}`)
  await event(db, 'duda', 'work', `Montando a landing page da ${lead.business}`, lead.id)
  const r = await llm(key, `${PERSONAS.duda} Gere uma landing page completa em um único arquivo HTML, em português do Brasil, responsiva, usando Tailwind pelo CDN https://cdn.tailwindcss.com. Seções: topo com nome e chamada principal, serviços, sobre, como chegar/contato e um botão de WhatsApp. Não invente depoimentos, números, preços, endereço ou telefone: use marcadores como [TELEFONE], [ENDEREÇO], [FOTO] onde faltar informação. Responda só com o HTML, começando por <!DOCTYPE html>.${await guidance(db, 'duda')}`,
    `Negócio: ${lead.business}\nNicho: ${lead.niche ?? ''}\nCidade: ${lead.city ?? ''}\nInstagram: ${lead.instagram ?? ''}\nTelefone: ${lead.phone ?? ''}\nNotas: ${lead.notes ?? ''}${redo ? '\nO dono pediu ajuste na versão anterior: faça um layout e textos diferentes.' : ''}`, false, 6000)
  const start = r.text.indexOf('<!DOCTYPE') >= 0 ? r.text.indexOf('<!DOCTYPE') : r.text.indexOf('<html')
  const html = start >= 0 ? r.text.slice(start).replace(/```\s*$/, '').trim() : r.text
  await db.from('leads').update({ site_draft: html }).eq('id', lead.id)
  await db.from('approvals').insert({ agent_id: 'duda', kind: 'site', title: `Landing page da ${lead.business}`, body: 'Rascunho pronto. Abra o lead na tela de leads para ver o site antes de aprovar.', lead_id: lead.id })
  await event(db, 'duda', 'approval', `Rascunho do site da ${lead.business} pronto para sua revisão`, lead.id)
  await spend(db, 'duda', r)
  await settle(db, 'duda')
}

// ---------- Reuniões ----------

const MEETING_ORDER = ['sofia', 'rafa', 'bia', 'leo', 'carla', 'duda']
const NAMES: Record<string, string> = { sofia: 'Sofia', rafa: 'Rafa', bia: 'Bia', leo: 'Léo', carla: 'Carla', duda: 'Duda', voce: 'Dono' }

/**
 * Na reunião aberta (só com quem foi chamado): rodada de abertura e depois respostas ao dono.
 * Quando o dono pede algo a todos ("todos confirmem"), cada participante responde, um de cada vez.
 */
async function meeting(db: Db, key: string) {
  const { data: m } = await db.from('meetings').select('id,kind,participants,place,pending,turn,busy_until').is('ended_at', null).order('started_at', { ascending: false }).limit(1).maybeSingle()
  if (!m) return null
  // Uma fala por vez: enquanto alguém está falando (resposta da IA em andamento), as outras rodadas esperam
  if (m.busy_until && Date.parse(m.busy_until) > Date.now()) return null
  const people: string[] = (m.participants?.length ? m.participants : MEETING_ORDER).filter((id: string) => MEETING_ORDER.includes(id))
  const { data: lines } = await db.from('meeting_lines').select('speaker,text').eq('meeting_id', m.id).order('created_at')
  const all = lines ?? []
  if (all.length >= 80) return null
  const transcript = all.map((l) => `${NAMES[l.speaker] ?? l.speaker}: ${l.text}`).join('\n') || '(ninguém falou ainda)'
  const last = all[all.length - 1]
  const ownerSpoke = all.some((l) => l.speaker === 'voce')
  const solo = m.place === 'sala'
  let pending: string[] = (m.pending ?? []).filter((id: string) => people.includes(id))

  let speaker: string | null = null
  let task = ''
  if (last?.speaker === 'voce') {
    // O dono acabou de falar: decide quem responde (um, alguns ou todos)
    let quem: string[] = people.length === 1 ? people : []
    if (!quem.length) {
      const pickR = await llm(key, `Você coordena uma reunião. Participantes: ${people.join(', ')}. Decida quem deve responder à última fala do dono. Responda só com JSON: {"quem": ["id", ...]}, usando só ids da lista. Se o dono pedir que todos/cada um respondam, confirmem, opinem ou digam algo, ou falar com a equipe toda esperando retorno, liste TODOS os participantes. Se citar nomes, liste essas pessoas. Se for geral sem pedir retorno de todos, escolha uma pessoa (sofia, se estiver na lista).`, transcript, true, 150)
      await spend(db, 'sofia', pickR)
      const raw = parse<{ quem?: string[] | string }>(pickR.text).quem
      quem = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((id) => people.includes(id))
      if (!quem.length) quem = [people.includes('sofia') ? 'sofia' : people[0]]
    }
    pending = quem
  } else if (!pending.length && !ownerSpoke) {
    // Rodada de abertura: cada participante fala uma vez (na sua sala, só um cumprimento)
    const spoke = new Set(all.map((l) => l.speaker))
    const next = people.find((id) => !spoke.has(id))
    if (next) pending = [next]
  }
  if (!pending.length) return null
  speaker = pending[0]
  const rest = pending.slice(1)

  // Reserva a vez: se outra rodada já falou, não repete a fala
  const nowIso = new Date().toISOString()
  const { data: mine } = await db.from('meetings').update({ pending: rest, turn: (m.turn ?? 0) + 1, busy_until: new Date(Date.now() + 90_000).toISOString() })
    .eq('id', m.id).eq('turn', m.turn ?? 0).or(`busy_until.is.null,busy_until.lt.${nowIso}`).select('id')
  if (!mine?.length) return 'reunião: vez já reservada'

  if (last?.speaker === 'voce' || ownerSpoke) {
    const many = pending.length > 1 || all.slice(-6).some((l) => l.speaker !== 'voce' && l.speaker !== speaker)
    task = `Responda à última fala do dono em até ${solo ? 4 : 3} frases, de forma prática. Se ele deu uma orientação ou pediu confirmação, confirme com suas palavras o que entendeu e como vai aplicar na sua área.${many ? ' Não repita o que os colegas acabaram de dizer.' : ''}`
  } else if (solo) {
    task = 'O dono chamou você na sala dele. Cumprimente em 1 frase curta, diga em poucas palavras no que está trabalhando e pergunte o que ele precisa.'
  } else if (speaker === people[0] && speaker === 'sofia') {
    task = `Abra a reunião: cumprimente o dono e resuma os números do escritório em 2 frases. Depois passe a palavra para ${NAMES[people[1]] ?? 'a equipe'}.`
  } else {
    task = 'É a sua vez na rodada de abertura: diga em até 2 frases o que você fez, o que vai fazer e se algo está travando você. Use só os fatos abaixo.'
  }

  const kindLabel = solo ? 'conversa na sala do dono' : m.kind === 'weekly' ? 'weekly (balanço da semana e estratégia)' : m.kind === 'livre' ? 'reunião' : 'daily (rápida: ontem, hoje, travas)'
  const who = people.length > 1 ? ` Estão na reunião: ${people.map((id) => NAMES[id]).join(', ')}.` : ' Só você e o dono estão na conversa.'
  await setAgent(db, speaker, 'meeting', solo ? 'Na sala do dono' : 'Falando na reunião')
  const r = await llm(key, `${PERSONAS[speaker]} ${BASE_RULES} Você está numa ${kindLabel} com o dono.${who} Fale em primeira pessoa, como numa conversa, sem listas.${await guidance(db, speaker)}`,
    `Fatos do escritório agora:\n${await officeFacts(db)}\n\nTranscrição até aqui:\n${transcript}\n\nSua tarefa: ${task}`)
  await db.from('meeting_lines').insert({ meeting_id: m.id, speaker, text: r.text })
  await db.from('meetings').update({ busy_until: null }).eq('id', m.id)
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
  const r = await llm(key, `${PERSONAS.sofia} ${BASE_RULES} Escreva a ata da reunião. Responda só com JSON: {"resumo": "até 3 frases", "decisoes": ["decisão curta e acionável", ...]}. Inclua como decisão só o que o dono pediu ou concordou; no máximo 5. Quando a decisão for procurar empresas, escreva assim: \"Buscar 10 <tipo de negócio> em <bairro, cidade>\".`, transcript, true)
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
  const { data: some } = await db.from('leads').select('business,niche,city,stage,rating,reviews,website').neq('stage', 'discarded').order('updated_at', { ascending: false }).limit(15)
  const cfg = await settings(db) as Record<string, any>
  return [
    `Agência: ${cfg.agency_name}. Oferta: ${cfg.offer}. Preço: ${cfg.price || 'ainda não definido pelo dono'}. Prazo: ${cfg.delivery_days} dias úteis. WhatsApp automático: ${cfg.whatsapp_enabled ? 'ligado' : 'desligado (o dono envia à mão)'}.`,
    `Leads ativos:\n${(some ?? []).map((l) => `- ${l.business} (${l.niche ?? '?'}, ${l.city ?? '?'}) etapa=${l.stage}${l.rating ? `, ${l.rating}★ ${l.reviews ?? 0} avaliações` : ''}${l.website ? ', tem site' : ', sem site'}`).join('\n') || '- nenhum'}`,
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

async function llm(key: string, instructions: string, input: string, jsonOut = false, maxTokens = 600): Promise<LlmResult> {
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL, instructions, input: jsonOut ? `${input}\n\nResponda em formato JSON.` : input, reasoning: { effort: 'low' }, max_output_tokens: maxTokens,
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
