// Função "whatsapp": recebe as mensagens que chegam no seu WhatsApp (webhook da uazapi).
// Quando um lead responde, a resposta entra no escritório e o Léo é acionado.
// Segredos: WEBHOOK_SECRET (vai na URL do webhook) e WORKER_SECRET (para acionar os agentes).
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

Deno.serve(async (req) => {
  const secret = Deno.env.get('WEBHOOK_SECRET')
  if (!secret || new URL(req.url).searchParams.get('s') !== secret) return new Response('forbidden', { status: 403 })
  if (req.method !== 'POST') return new Response('ok')

  const payload = await req.json().catch(() => null)
  const m = payload?.message
  // Só mensagens de texto recebidas de contatos (não grupos, não enviadas por você)
  if (!m || m.fromMe || m.isGroup || m.wasSentByApi) return new Response('ignored')
  const text = String(m.text ?? '').trim()
  const jid = String(m.chatid ?? m.sender ?? '')
  const number = jid.split('@')[0].replace(/\D/g, '')
  if (!text || !number) return new Response('ignored')

  const url = Deno.env.get('SUPABASE_URL')!
  const db = createClient(url, envKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'))

  // Acha o lead pelo telefone (compara os 8 últimos dígitos por causa do nono dígito)
  const tail = number.slice(-8)
  const { data: leads } = await db.from('leads').select('id,business,stage,phone').like('phone', `%${tail}`).limit(5)
  const lead = (leads ?? [])[0]
  if (!lead) return new Response('unknown contact')

  await db.from('wa_messages').insert({ lead_id: lead.id, direction: 'in', text: text.slice(0, 4000), wa_id: String(m.messageid ?? m.id ?? '') || null })
  const update: Record<string, unknown> = { last_reply: text.slice(0, 1000) }
  if (lead.stage === 'contacted') update.stage = 'replied'
  await db.from('leads').update(update).eq('id', lead.id)
  await db.from('events').insert({ agent_id: 'leo', kind: 'handoff', text: `${lead.business} respondeu no WhatsApp: “${text.slice(0, 120)}”`, lead_id: lead.id })

  // Aciona a rodada dos agentes (o Léo prepara a resposta para sua aprovação)
  const worker = Deno.env.get('WORKER_SECRET')
  if (worker) {
    await fetch(`${url}/functions/v1/agentes`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-worker-secret': worker }, body: '{}' }).catch(() => null)
  }
  return new Response('ok')
})

function envKey(dict: string, legacy: string): string {
  try { const d = JSON.parse(Deno.env.get(dict) ?? '{}'); if (d.default) return d.default } catch { /* usa a antiga */ }
  return Deno.env.get(legacy) ?? ''
}
