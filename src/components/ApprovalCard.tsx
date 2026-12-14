import { useState } from 'react'
import { AGENT_BY_ID } from '../data/agents'
import { backend } from '../engine/world'
import type { Approval } from '../types'
import { openSite } from './LeadsPanel'

export function ApprovalCard({ ap, showAgent }: { ap: Approval; showAgent?: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(ap.body); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* sem acesso à área de transferência */ }
  }
  const sendable = ap.kind === 'message' || ap.kind === 'price'
  return (
    <div className="approval">
      <h4>{showAgent ? `${AGENT_BY_ID[ap.agent].name} · ` : ''}{ap.title}</h4>
      <p style={{ whiteSpace: 'pre-line' }}>{ap.kind === 'message' ? `“${ap.body}”` : ap.body}</p>
      {ap.kind === 'alert' ? <div className="row"><button type="button" className="btn btn-amber" style={{ flex: 1 }} onClick={() => backend.approve(ap.id)}>Ciente, vou responder</button></div> :
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-amber" style={{ flex: 1 }} onClick={() => backend.approve(ap.id)}>Aprovar</button>
        <button type="button" className="btn btn-ghost" style={{ flex: 1, color: '#ffd27a', borderColor: '#8a6a26' }} onClick={() => backend.requestChange(ap.id)}>Pedir ajuste</button>
        {sendable && <button type="button" className="btn btn-ghost" onClick={copy}>{copied ? 'Copiado!' : 'Copiar texto'}</button>}
        {ap.kind === 'site' && ap.leadId && <button type="button" className="btn btn-blue" onClick={() => void openSite(ap.leadId!)}>Ver site</button>}
      </div>}
    </div>
  )
}
