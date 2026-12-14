import { useEffect, useRef } from 'react'
import { AGENT_BY_ID } from '../data/agents'
import { backend, useWorld } from '../engine/world'
import { ago } from './AgentPanel'

/** Mural da conversa interna: os agentes combinando o trabalho entre si. */
export function TeamChat() {
  const w = useWorld()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight) }, [w.teamChat.length])
  if (backend.mode !== 'live') return null
  let lastTopic: string | null = null
  return (
    <section className="box" aria-label="Conversa da equipe">
      <div className="px label">Conversa da equipe</div>
      <div className="transcript" ref={box} style={{ maxHeight: 260 }}>
        {w.teamChat.length === 0 && <div className="hint">Quando a equipe começar a trabalhar sozinha, as conversas entre eles aparecem aqui.</div>}
        {w.teamChat.map((l) => {
          const showTopic = l.topic && l.topic !== lastTopic
          lastTopic = l.topic
          return (
            <div key={l.id}>
              {showTopic && <div className="hint" style={{ marginTop: 6 }}>— {l.topic} · {ago(w.time, l.at)}</div>}
              <b style={{ color: AGENT_BY_ID[l.speaker].color }}>{AGENT_BY_ID[l.speaker].name}:</b> {l.text}
            </div>
          )
        })}
      </div>
    </section>
  )
}
