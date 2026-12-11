import { AGENT_BY_ID } from '../data/agents'
import { backend } from '../engine/world'
import type { Approval } from '../types'

export function ApprovalCard({ ap, showAgent }: { ap: Approval; showAgent?: boolean }) {
  return (
    <div className="approval">
      <h4>{showAgent ? `${AGENT_BY_ID[ap.agent].name} · ` : ''}{ap.title}</h4>
      <p>{ap.kind === 'message' ? `“${ap.body}”` : ap.body}</p>
      <div className="row">
        <button type="button" className="btn btn-amber" style={{ flex: 1 }} onClick={() => backend.approve(ap.id)}>Aprovar</button>
        <button type="button" className="btn btn-ghost" style={{ flex: 1, color: '#ffd27a', borderColor: '#8a6a26' }} onClick={() => backend.requestChange(ap.id)}>Pedir ajuste</button>
      </div>
    </div>
  )
}
