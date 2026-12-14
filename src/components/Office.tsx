import { AGENT_BY_ID } from '../data/agents'
import { backend, useWorld } from '../engine/world'
import type { AgentId } from '../types'
import { AgentPanel, money } from './AgentPanel'
import { ApprovalCard } from './ApprovalCard'
import { OfficeMap } from './OfficeMap'
import { LeadsPanel } from './LeadsPanel'
import { TeamChat } from './TeamChat'

export function Header({ onMeeting, onApprovals, onAccount, onSettings, onTraining }: { onMeeting: () => void; onApprovals: () => void; onAccount: () => void; onSettings: () => void; onTraining: () => void }) {
  const live = backend.mode === 'live'
  const w = useWorld()
  const agents = Object.values(w.agents)
  const working = agents.filter((a) => a.status === 'working').length
  const cost = agents.reduce((s, a) => s + a.cost, 0)
  return (
    <header className="header">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true" />
        <h1 className="px">Escritório de Agentes</h1>
        {live ? <span className="live"><i />Ao vivo</span> : <span className="live" style={{ background: '#2b2110', color: '#ffd27a' }}><i style={{ background: '#ffb020' }} />{w.paused ? 'Demonstração (pausada)' : 'Demonstração'}</span>}
      </div>
      <div className="stats">
        <div className="stat"><small>Trabalhando agora</small><b>{working} de {agents.length}</b></div>
        <div className="stat"><small>Leads</small><b>{w.funnel.prospected}</b></div>
        <button type="button" className="stat warn" onClick={onApprovals}><small>Esperando você</small><b>{w.approvals.length} {w.approvals.length === 1 ? 'aprovação' : 'aprovações'}</b></button>
        <div className="stat"><small>{live ? 'Custo de IA' : 'Custo de IA (simulado)'}</small><b>{money(cost)}</b></div>
        {!live && <div className="speed" role="group" aria-label="Velocidade da simulação">
          <button type="button" onClick={() => backend.togglePause()} aria-label={w.paused ? 'Continuar' : 'Pausar'}>{w.paused ? '▶' : '❚❚'}</button>
          {[1, 2, 4].map((s) => <button key={s} type="button" className={w.speed === s ? 'on' : ''} onClick={() => backend.setSpeed(s)}>{s}x</button>)}
        </div>}
        <button type="button" className="btn btn-green" onClick={onMeeting}>Chamar reunião</button>
        {live && <button type="button" className="btn btn-ghost" onClick={onTraining}>Treinamento</button>}
        {live && <button type="button" className="btn btn-ghost" onClick={onSettings}>Sua agência</button>}
        <button type="button" className="btn btn-ghost" onClick={onAccount}>{live ? 'Sair' : 'Entrar'}</button>
      </div>
    </header>
  )
}

function FunnelBar() {
  const w = useWorld()
  const f = w.funnel
  const cost = Object.values(w.agents).reduce((s, a) => s + a.cost, 0)
  const cells: [string, number][] = [['Prospectados', f.prospected], ['Abordados', f.contacted], ['Responderam', f.replied], ['Reuniões', f.meetings], ['Propostas', f.proposals], ['Vendas', f.sales]]
  return (
    <div className="funnel">
      {cells.map(([l, v]) => <div key={l} className="fcell"><div className="px">{l}</div><b>{v}</b></div>)}
      <div className="fcell good"><div className="px">Custo por venda</div><b>{f.sales ? money(cost / f.sales) : '—'}</b></div>
    </div>
  )
}

export function ApprovalsDrawer({ onClose }: { onClose: () => void }) {
  const w = useWorld()
  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="drawer" role="dialog" aria-label="Fila de aprovações" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 className="px" style={{ margin: 0, fontSize: 11 }}>Esperando você</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
        </div>
        {w.approvals.length === 0 && <div className="hint">Nada pendente. Quando um agente precisar de você, aparece aqui.</div>}
        {w.approvals.map((ap) => <ApprovalCard key={ap.id} ap={ap} showAgent />)}
      </div>
    </div>
  )
}

export function Toasts() {
  const w = useWorld()
  return (
    <div className="toasts" aria-live="polite">
      {w.toasts.map((t) => <div key={t.id} className="toast" style={{ borderLeftColor: AGENT_BY_ID[t.agent].color }}>{t.text}</div>)}
    </div>
  )
}

export function Office({ selected, onSelect, onCall }: { selected: AgentId; onSelect: (id: AgentId) => void; onCall: (id: AgentId, firstLine?: string) => void }) {
  return (
    <div className="main">
      <div className="left">
        <OfficeMap selected={selected} onSelect={onSelect} />
        <FunnelBar />
        <LeadsPanel />
        <TeamChat />
        <div className="hint">{backend.mode === 'live'
          ? 'Dados reais do Supabase, em tempo real. Os agentes começam a trabalhar sozinhos quando a IA for ligada.'
          : 'Demonstração: agentes simulados. Clique no nome de um agente para ver o painel dele. Aprove as mensagens e propostas para o funil andar.'}</div>
      </div>
      <AgentPanel id={selected} onCall={onCall} />
    </div>
  )
}
