import { useSyncExternalStore } from 'react'
import type { AgentBackend } from './backend'
import { Simulator } from './simulator'

// O backend ativo: o simulador (demonstração) ou o Supabase (dados reais).
let current: AgentBackend = new Simulator()
let unsub = current.subscribe(onChange)

/** Troca o backend (ex.: depois do login). As telas passam a mostrar o novo na hora. */
export function setBackend(b: AgentBackend) {
  unsub()
  current = b
  unsub = current.subscribe(onChange)
  bumpSlow()
}

/** Atalho estável para as telas chamarem ações sem saber qual backend está ativo. */
export const backend: AgentBackend = {
  get mode() { return current.mode },
  getState: () => current.getState(),
  step: (dt) => current.step(dt),
  subscribe: (fn) => current.subscribe(fn),
  sendMessage: (a, t) => current.sendMessage(a, t),
  approve: (id) => current.approve(id),
  requestChange: (id) => current.requestChange(id),
  startMeeting: (k, o) => current.startMeeting(k, o),
  sayInMeeting: (t) => current.sayInMeeting(t),
  endMeeting: () => current.endMeeting(),
  addLeads: (t) => current.addLeads(t),
  setLeadStage: (i, st, e) => current.setLeadStage(i, st, e),
  getSiteDraft: (i) => current.getSiteDraft(i),
  saveSettings: (x) => current.saveSettings(x),
  searchLeads: (n, c, l) => current.searchLeads(n, c, l),
  whatsapp: (a) => current.whatsapp(a),
  setSpeed: (s) => current.setSpeed(s),
  togglePause: () => current.togglePause(),
}

let frame = 0
let last = performance.now()
let stepping = false
let slowVersion = 0
const everyFrame = new Set<() => void>()
const slow = new Set<() => void>()

function bumpSlow() { slowVersion++; slow.forEach((f) => f()) }
// Ações do usuário e eventos em tempo real atualizam a interface na hora.
function onChange() { if (!stepping) bumpSlow() }

function loop(t: number) {
  const dt = Math.min(100, t - last)
  last = t
  stepping = true
  current.step(dt)
  stepping = false
  frame++
  everyFrame.forEach((f) => f())
  if (frame % 6 === 0) bumpSlow()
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
  return current.getState()
}

/** Para o mapa: atualiza a cada quadro, para os personagens andarem suave. */
export function useWorldFrame() {
  useSyncExternalStore(subFast, () => frame)
  return current.getState()
}
