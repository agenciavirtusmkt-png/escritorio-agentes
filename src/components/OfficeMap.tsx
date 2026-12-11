import { useEffect, useRef } from 'react'
import { AGENTS, AGENT_BY_ID, STATUS_INFO } from '../data/agents'
import { MAP_H, MAP_W, ROOMS } from '../data/office'
import { getFrame, useWorldFrame } from '../engine/world'
import { drawBase, drawFrame } from '../render/office'
import type { AgentId } from '../types'

const pctX = (x: number) => `${(x / MAP_W) * 100}%`
const pctY = (y: number) => `${(y / MAP_H) * 100}%`

export function OfficeMap({ selected, onSelect }: { selected: AgentId; onSelect: (id: AgentId) => void }) {
  const world = useWorldFrame()
  const canvas = useRef<HTMLCanvasElement>(null)
  const base = useRef<HTMLCanvasElement | null>(null)

  if (!base.current && typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = MAP_W; c.height = MAP_H
    drawBase(c.getContext('2d')!)
    base.current = c
  }

  useEffect(() => {
    const g = canvas.current?.getContext('2d')
    if (g && base.current) { g.imageSmoothingEnabled = false; drawFrame(g, base.current, world, getFrame()) }
  })

  return (
    <div className="map">
      <canvas ref={canvas} width={MAP_W} height={MAP_H} role="img" aria-label="Mapa do escritório com os agentes trabalhando" />
      {Object.values(ROOMS).map((r) => (
        <div key={r.label} className="room-label" style={{ left: pctX(r.labelAt.x + 2), top: pctY(r.labelAt.y + 1) }}>{r.label}</div>
      ))}
      {AGENTS.map((d) => {
        const a = world.agents[d.id]
        const st = STATUS_INFO[a.status]
        const left = pctX(a.pos.x + 4)
        return (
          <div key={d.id}>
            {a.bubble && (
              <div className={`bubble${a.status === 'waiting' ? ' warn' : ''}`} style={{ left, top: `calc(${pctY(a.pos.y - 2)} - 26px)` }}>{a.bubble}</div>
            )}
            <button type="button" className={`tag${selected === d.id ? ' sel' : ''}`} style={{ left, top: pctY(a.pos.y - 2) }} onClick={() => onSelect(d.id)} aria-label={`Ver ${AGENT_BY_ID[d.id].name}, ${st.label}`}>
              <i style={{ background: st.dot }} />{d.name}{a.status === 'waiting' ? ' !' : ''}
            </button>
          </div>
        )
      })}
    </div>
  )
}
