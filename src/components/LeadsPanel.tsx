import { useState } from 'react'
import { backend, useWorld } from '../engine/world'
import type { LeadRow, LeadStage } from '../types'

const STAGE_LABEL: Record<LeadStage, string> = {
  prospected: 'Com o Rafa', qualified: 'Com a Bia', discarded: 'Descartado', contacted: 'Abordado',
  replied: 'Respondeu', meeting: 'Reunião marcada', proposal: 'Proposta enviada', sold: 'Fechou', lost: 'Perdido', delivered: 'Site entregue',
}
const STAGE_COLOR: Partial<Record<LeadStage, string>> = { replied: '#7cc4ff', meeting: '#d3a6ff', proposal: '#ffb020', sold: '#3ddc84', delivered: '#3ddc84', lost: '#6f7b93', discarded: '#6f7b93' }

/** Abre o rascunho de site da Duda numa aba nova. */
export async function openSite(leadId: number) {
  const tab = window.open('', '_blank')
  const html = await backend.getSiteDraft(leadId)
  if (!tab) return
  if (!html) { tab.document.body.textContent = 'O rascunho ainda não está pronto.'; return }
  // O site gerado roda isolado (sandbox, sem acesso ao escritório nem ao seu login).
  const d = tab.document
  d.title = 'Rascunho do site'
  d.body.style.margin = '0'
  const frame = d.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts allow-popups')
  frame.style.cssText = 'border:0;width:100vw;height:100vh;display:block'
  frame.srcdoc = html
  d.body.appendChild(frame)
}

export function LeadsPanel() {
  const w = useWorld()
  const [showAll, setShowAll] = useState(false)
  if (backend.mode !== 'live') return null
  const hidden = new Set<LeadStage>(['discarded', 'lost'])
  const list = w.leads.filter((l) => showAll || !hidden.has(l.stage))
  return (
    <section className="box" aria-label="Leads" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 className="px" style={{ margin: 0, fontSize: 10 }}>Leads</h2>
        <button type="button" className="chip" onClick={() => setShowAll(!showAll)}>{showAll ? 'Esconder perdidos' : 'Mostrar todos'}</button>
      </div>
      <p className="hint" style={{ margin: 0 }}>As respostas dos clientes chegam no seu WhatsApp. Quando algo acontecer, mova o lead aqui e o agente certo assume.</p>
      {list.length === 0 && <div className="hint">Nenhum lead ainda. Mande leads pelo painel do Rafa.</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto' }}>
        {list.map((l) => <LeadItem key={l.id} lead={l} />)}
      </div>
    </section>
  )
}

function LeadItem({ lead }: { lead: LeadRow }) {
  const [replying, setReplying] = useState(false)
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const move = async (stage: LeadStage, extra?: { lastReply?: string }) => { setBusy(true); await backend.setLeadStage(lead.id, stage, extra); setBusy(false); setReplying(false) }
  const color = STAGE_COLOR[lead.stage] ?? '#9aa6bd'
  return (
    <div style={{ padding: '10px 12px', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 14 }}>{lead.business}</b>
        <span className="hint">{[lead.niche, lead.city].filter(Boolean).join(' · ')}</span>
        <span className="pill" style={{ marginLeft: 'auto', background: 'var(--panel2)', color }}><i style={{ background: color }} />{STAGE_LABEL[lead.stage]}</span>
      </div>
      <div className="hint" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {lead.phone ? <span>WhatsApp: +{lead.phone}</span> : <span>Sem telefone</span>}
        {lead.rating !== null && <span>{lead.rating.toFixed(1)} ★ ({lead.reviews ?? 0})</span>}
        {lead.mapsUrl && <a href={lead.mapsUrl} target="_blank" rel="noreferrer">Ver no Google Maps</a>}
      </div>
      {lead.lastReply && <div className="hint">Cliente: “{lead.lastReply}”</div>}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {lead.stage === 'contacted' && !replying && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setReplying(true)}>Respondeu</button>}
        {lead.stage === 'replied' && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => move('meeting')}>Reunião marcada</button>}
        {lead.stage === 'proposal' && <button type="button" className="btn btn-green" disabled={busy} onClick={() => move('sold')}>Fechou</button>}
        {['contacted', 'replied', 'meeting', 'proposal'].includes(lead.stage) && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => move('lost')}>Perdeu</button>}
        {lead.hasSite && <button type="button" className="btn btn-blue" onClick={() => void openSite(lead.id)}>Ver site</button>}
        {lead.proposal && <button type="button" className="btn btn-ghost" onClick={() => void navigator.clipboard.writeText(lead.proposal ?? '')}>Copiar proposta</button>}
      </div>
      {replying && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor={`rep-${lead.id}`} className="hint">O que o cliente respondeu? (ajuda o Léo a responder)</label>
          <textarea id={`rep-${lead.id}`} className="input" style={{ minHeight: 60, padding: 10 }} value={reply} onChange={(e) => setReply(e.target.value)} />
          <div className="row">
            <button type="button" className="btn btn-blue" disabled={busy} onClick={() => move('replied', { lastReply: reply.trim() })}>Passar para o Léo</button>
            <button type="button" className="btn btn-ghost" onClick={() => setReplying(false)}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  )
}
