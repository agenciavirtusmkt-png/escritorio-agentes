import { useEffect, useRef, useState } from 'react'
import { AGENT_BY_ID } from '../data/agents'
import { backend, getFrame, useWorld, useWorldFrame } from '../engine/world'
import { MEETING_H, MEETING_W, SEATS, YOUR_SEAT, drawMeeting } from '../render/meeting'
import type { AgentId } from '../types'
import { setVoiceEnabled, useVoice } from '../engine/voice'
import { PushToTalk } from './PushToTalk'

const px = (x: number) => `${(x / MEETING_W) * 100}%`
const py = (y: number) => `${(y / MEETING_H) * 100}%`

function Scene() {
  const w = useWorldFrame()
  const ref = useRef<HTMLCanvasElement>(null)
  const m = w.meeting
  const invited = new Set<AgentId>(m?.participants ?? [])
  const present = new Set<AgentId>(SEATS.map((s) => s[0]).filter((id) => invited.has(id) && w.agents[id].path.length === 0))
  const voice = useVoice()
  const speaking = backend.mode === 'live' ? (voice.speaking ?? m?.speaking ?? null) : (m?.speaking ?? null)
  const lastLine = m?.lines.filter((l) => l.who === speaking).slice(-1)[0]?.text
  const f = getFrame()
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (g) { g.imageSmoothingEnabled = false; drawMeeting(g, getFrame(), speaking, present) }
  })
  return (
    <div className="meet-scene">
      <canvas ref={ref} width={MEETING_W} height={MEETING_H} role="img" aria-label={m?.place === 'sala' ? 'Sua sala, com quem você chamou' : 'Sala de reunião com os agentes em volta da mesa'} />
      {SEATS.map(([id, x, y]) => {
        if (!present.has(id)) return null
        const sp = id === speaking
        return (
          <div key={id}>
            {sp && lastLine && <div className="bubble" style={{ left: px(x + 4), top: `calc(${py(y - 2)} - 30px)`, whiteSpace: 'normal', width: 'min(300px, 40%)' }}>{lastLine}</div>}
            <div className="tag" style={{ left: px(x + 4), top: py(y - 2), borderColor: sp ? '#3ddc84' : undefined, cursor: 'default' }}>
              {sp && <span className="eq" aria-hidden="true">{[7, 5, 3].map((k) => <span key={k} style={{ height: 3 + ((f * k) % 8) }} />)}</span>}
              {AGENT_BY_ID[id].name}
            </div>
          </div>
        )
      })}
      <div className="tag" style={{ left: px(YOUR_SEAT.x), top: py(YOUR_SEAT.y - 2), borderColor: '#7cc4ff', cursor: 'default' }}>Você</div>
      {present.size < invited.size && <div className="bubble" style={{ left: '50%', top: '96%' }}>Chegando… ({present.size} de {invited.size})</div>}
    </div>
  )
}

export function MeetingRoom({ onLeave }: { onLeave: () => void }) {
  const w = useWorld()
  const [text, setText] = useState('')
  const m = w.meeting
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight) }, [m?.lines.length])
  if (!m) return null
  const secs = Math.round((w.time - m.startedAt) / 1000)
  const end = () => { backend.endMeeting(); onLeave() }
  return (
    <div className="main">
      <div className="left">
        <div className="row" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <h2 className="px" style={{ margin: 0, fontSize: 12 }}>{m.place === 'sala' ? 'Sua sala' : 'Sala de reunião'}</h2>
          {m.place === 'sala' || m.participants.length < 6
            ? <span className="chip on">Com {m.participants.map((id) => AGENT_BY_ID[id].name).join(', ')}</span>
            : <div className="chips">{(['daily', 'weekly', 'livre'] as const).map((k) => <span key={k} className={`chip${m.kind === k ? ' on' : ''}`}>{k === 'daily' ? 'Daily' : k === 'weekly' ? 'Weekly' : 'Reunião livre'}</span>)}</div>}
          {backend.mode === 'live' && <VoiceToggle />}
          <span className="hint" style={{ marginLeft: 'auto' }}>Duração {String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}</span>
        </div>
        <Scene />
        <form className="row box" style={{ flexWrap: 'wrap', alignItems: 'center' }} onSubmit={(e) => { e.preventDefault(); backend.sayInMeeting(text); setText('') }}>
          {backend.mode === 'live'
            ? <PushToTalk onText={(t) => backend.sayInMeeting(t)} />
            : <button type="button" className="btn btn-green" disabled title="Disponível no modo ao vivo">Segure para falar (ao vivo)</button>}
          <label htmlFor="fala" className="sr">Escrever para a reunião</label>
          <input id="fala" className="input" style={{ flex: '1 1 240px' }} value={text} onChange={(e) => setText(e.target.value)} placeholder={m.participants.length === 1 ? `Escreva para ${AGENT_BY_ID[m.participants[0]].name}…` : 'Escreva para todos…'} />
          <button type="submit" className="btn btn-blue" disabled={!text.trim()}>Enviar</button>
          <button type="button" className="btn btn-danger" onClick={end}>{m.place === 'sala' ? 'Encerrar conversa' : 'Encerrar e gerar ata'}</button>
        </form>
      </div>
      <aside className="side">
        <div>
          <div className="px label">Transcrição ao vivo</div>
          <div className="transcript" ref={list}>
            {m.lines.length === 0 && <div className="hint">{m.place === 'sala' ? `${m.participants.map((id) => AGENT_BY_ID[id].name).join(' e ')} ${m.participants.length > 1 ? 'estão' : 'está'} a caminho da sua sala…` : backend.mode === 'live' ? 'A reunião começa em instantes…' : 'A equipe está chegando na sala…'}</div>}
            {m.lines.map((l, i) => (
              <div key={i}><b style={{ color: l.who === 'voce' ? '#7cc4ff' : AGENT_BY_ID[l.who].color }}>{l.who === 'voce' ? 'Você' : AGENT_BY_ID[l.who].name}:</b> {l.text}</div>
            ))}
          </div>
        </div>
        <div className="approval">
          <h4>Decisões desta reunião</h4>
          {backend.mode === 'live' ? <p>Fale ou escreva suas orientações. Se pedir que todos confirmem, cada participante responde. Ao encerrar, a Sofia escreve a ata e as decisões vão para a sua aprovação. Decisões aprovadas passam a guiar a equipe.</p> : m.decisions.length === 0 ? <p>Nenhuma ainda. Ao encerrar, as decisões vão para a sua fila de aprovações.</p> : m.decisions.map((d, i) => <p key={i}>• {d}</p>)}
        </div>
      </aside>
    </div>
  )
}

function VoiceToggle() {
  const v = useVoice()
  return (
    <button type="button" className={`chip${v.enabled ? ' on' : ''}`} aria-pressed={v.enabled} onClick={() => setVoiceEnabled(!v.enabled)}>
      {v.enabled ? 'Voz ligada' : 'Voz desligada'}
    </button>
  )
}
