// Função "metrix": recebe os avisos do Metrix CRM (webhook de saída da conta Fábrica de sites).
// message.received: um lead respondeu no WhatsApp → entra no escritório e o Léo é acionado.
// message.sent: alguém respondeu pelo Metrix → fica registrado na conversa do lead.
// Segredos: METRIX_WEBHOOK_SECRET (assinatura HMAC do Metrix) e WORKER_SECRET (para acionar os agentes).
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok')
  const secret = Deno.env.get('METRIX_WEBHOOK_SECRET')
  const raw = await req.text()
  const sig = (req.headers.get('x-atendezap-signature') ?? '').replace(/^sha256=/, '')
  if (!secret || !sig || !(await sameHmac(secret, raw, sig))) return new Response('forbidden', { status: 403 })

  const payload = JSON.parse(raw || '{}')
  const event = String(payload?.event ?? '')
  const d = payload?.data ?? {}
  const text = String(d.texto ?? '').trim()
  const number = String(d.numero ?? '').replace(/\D/g, '')
  if (!['message.received', 'message.sent'].includes(event) || !text || !number || d.teste) return new Response('ignored')

  const url = Deno.env.get('SUPABASE_URL')!
  const db = createClient(url, envKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'))

  // Acha o lead pelo telefone (8 últimos dígitos, por causa do nono dígito)
  const tail = number.slice(-8)
  const { data: leads } = await db.from('leads').select('id,business,stage').like('phone', `%${tail}`).limit(1)
  const lead = (leads ?? [])[0]
  if (!lead) return new Response('unknown contact')

  if (event === 'message.sent') {
    // Mensagens que o próprio escritório mandou já estão gravadas; só registra as enviadas por alguém no Metrix.
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const { count } = await db.from('wa_messages').select('id', { count: 'exact', head: true }).eq('lead_id', lead.id).eq('direction', 'out').eq('text', text).gte('created_at', since)
    if (!count) {
      await db.from('wa_messages').insert({ lead_id: lead.id, direction: 'out', text: text.slice(0, 4000), wa_id: String(d.id ?? '') || null })
      await db.from('events').insert({ agent_id: null, kind: 'you', text: `Você respondeu ${lead.business} pelo Metrix: “${text.slice(0, 100)}”`, lead_id: lead.id })
    }
    return new Response('ok')
  }

  await db.from('wa_messages').insert({ lead_id: lead.id, direction: 'in', text: text.slice(0, 4000), wa_id: String(d.id ?? '') || null })

  // Resposta automática do WhatsApp Business do lead (menu, "obrigado pelo contato"): chega segundos depois da nossa
  // mensagem. Fica registrada, mas não conta como resposta de verdade; o Léo espera a pessoa responder.
  const { data: lastOut } = await db.from('wa_messages').select('created_at').eq('lead_id', lead.id).eq('direction', 'out').order('created_at', { ascending: false }).limit(1).maybeSingle()
  const fast = lastOut && Date.now() - Date.parse(lastOut.created_at) < 120_000
  const looksAuto = /(mensagem autom|resposta autom|hor[áa]rio de atendimento|digite|selecione|escolha uma op|menu|agenda\b|agradecemos (o|seu) contato|obrigad[oa] (pelo|por entrar em) contato|em breve (retornaremos|responderemos))/i.test(text) || /^\s*\*/.test(text)
  if (fast && looksAuto) {
    await db.from('events').insert({ agent_id: 'leo', kind: 'done', text: `${lead.business} mandou uma resposta automática. Vou esperar a pessoa responder.`, lead_id: lead.id })
    return new Response('auto-reply')
  }

  const update: Record<string, unknown> = { last_reply: text.slice(0, 1000) }
  if (lead.stage === 'contacted') update.stage = 'replied'
  await db.from('leads').update(update).eq('id', lead.id)
  await db.from('events').insert({ agent_id: 'leo', kind: 'handoff', text: `${lead.business} respondeu no WhatsApp: “${text.slice(0, 120)}”`, lead_id: lead.id })

  const worker = Deno.env.get('WORKER_SECRET')
  if (worker) {
    await fetch(`${url}/functions/v1/agentes`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-worker-secret': worker }, body: '{}' }).catch(() => null)
  }
  return new Response('ok')
})

async function sameHmac(secret: string, body: string, given: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)))).map((b) => b.toString(16).padStart(2, '0')).join('')
  if (mac.length !== given.length) return false
  let diff = 0
  for (let i = 0; i < mac.length; i++) diff |= mac.charCodeAt(i) ^ given.charCodeAt(i)
  return diff === 0
}

function envKey(dict: string, legacy: string): string {
  try { const d = JSON.parse(Deno.env.get(dict) ?? '{}'); if (d.default) return d.default } catch { /* usa a antiga */ }
  return Deno.env.get(legacy) ?? ''
}
