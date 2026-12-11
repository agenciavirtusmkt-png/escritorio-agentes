import { useSyncExternalStore } from 'react'
import type { AgentBackend } from './backend'
import { Simulator } from './simulator'

// Fase 1: o "backend" é o simulador rodando no navegador.
// Fase 2: troque por um backend com Supabase + IA real, com a mesma interface.
const sim = new Simulator()
export const backend: AgentBackend = sim

let frame = 0
let last = performance.now()
const everyFrame = new Set<() => void>()
const slow = new Set<() => void>()
let slowVersion = 0

// Ações do usuário (aprovar, mandar mensagem) atualizam a interface na hora.
sim.subscribe(() => { if (!stepping) { slowVersion++; slow.forEach((f) => f()) } })
let stepping = false

function loop(t: number) {
  const dt = Math.min(100, t - last)
  last = t
  stepping = true
  sim.step(dt)
  stepping = false
  frame++
  everyFrame.forEach((f) => f())
  if (frame % 6 === 0) { slowVersion++; slow.forEach((f) => f()) }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

export function getFrame() { return frame }

function subscribe(set: Set<() => void>) {
  return (fn: () => void) => { set.add(fn); return () => { set.delete(fn) } }
}
const subSlow = subscribe(slow)
const subFast = subscribe(everyFrame)

/** Para painéis e listas: atualiza cerca de 10 vezes por segundo. */
export function useWorld() {
  useSyncExternalStore(subSlow, () => slowVersion)
  return backend.getState()
}

/** Para o mapa: atualiza a cada quadro, para os personagens andarem suave. */
export function useWorldFrame() {
  useSyncExternalStore(subFast, () => frame)
  return backend.getState()
}
