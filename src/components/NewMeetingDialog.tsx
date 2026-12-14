import { useState } from 'react'
import { AGENTS } from '../data/agents'
import { backend } from '../engine/world'
import type { AgentId, MeetingState } from '../types'
import { Avatar } from './AgentPanel'

const KINDS: [MeetingState['kind'], string, string][] = [
  ['daily', 'Daily', 'Rápida: o que fez, o que vai fazer, o que trava'],
  ['weekly', 'Weekly', 'Balanço da semana e estratégia'],
  ['livre', 'Livre', 'Para tratar de um assunto seu'],
]

/** Escolhe quem participa e onde: sala de reunião ou a sua sala (até 3 pessoas). */
export function NewMeetingDialog({ onClose, onStarted }: { onClose: () => void; onStarted: () => void }) {
  const [who, setWho] = useState<AgentId[]>(AGENTS.map((a) => a.id))
  const [kind, setKind] = useState<MeetingState['kind']>('daily')
  const [place, setPlace] = useState<'reuniao' | 'sala'>('reuniao')
  const all = who.length === AGENTS.length
  const salaOk = who.length > 0 && who.length <= 3
  const toggle = (id: AgentId) => setWho((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]))
  const start = () => {
    backend.startMeeting(all ? kind : 'livre', { participants: who, place: salaOk ? place : 'reuniao' })
    onStarted()
  }
  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="drawer" role="dialog" aria-label="Nova reunião" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 className="px" style={{ margin: 0, fontSize: 11 }}>Nova reunião</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
        </div>

        <div className="px label">Quem participa</div>
        <div className="chips">
          <button type="button" className={`chip${all ? ' on' : ''}`} onClick={() => setWho(all ? [] : AGENTS.map((a) => a.id))}>Equipe toda</button>
        </div>
        <div className="pick-grid">
          {AGENTS.map((a) => (
            <label key={a.id} className={`pick${who.includes(a.id) ? ' on' : ''}`}>
              <input type="checkbox" checked={who.includes(a.id)} onChange={() => toggle(a.id)} />
              <Avatar id={a.id} />
              <span><b>{a.name}</b><small>{a.role}</small></span>
            </label>
          ))}
        </div>

        {all && <>
          <div className="px label">Tipo</div>
          <div className="chips">
            {KINDS.map(([k, label, hint]) => <button key={k} type="button" title={hint} className={`chip${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>{label}</button>)}
          </div>
        </>}

        <div className="px label">Onde</div>
        <div className="chips">
          <button type="button" className={`chip${place === 'reuniao' || !salaOk ? ' on' : ''}`} onClick={() => setPlace('reuniao')}>Sala de reunião</button>
          <button type="button" className={`chip${place === 'sala' && salaOk ? ' on' : ''}`} disabled={!salaOk} onClick={() => setPlace('sala')} title={salaOk ? '' : 'Na sua sala cabem até 3 pessoas'}>Minha sala</button>
        </div>
        {!salaOk && who.length > 3 && <div className="hint">Na sua sala cabem até 3 pessoas.</div>}

        <button type="button" className="btn btn-green" disabled={who.length === 0} onClick={start}>
          {who.length === 0 ? 'Escolha quem participa' : place === 'sala' && salaOk ? 'Chamar para minha sala' : all ? 'Começar reunião' : `Começar com ${who.length} ${who.length === 1 ? 'pessoa' : 'pessoas'}`}
        </button>
      </div>
    </div>
  )
}
