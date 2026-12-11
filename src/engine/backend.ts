import type { AgentId, MeetingState, WorldState } from '../types'

/**
 * Contrato entre a interface e "quem faz o trabalho".
 * Fase 1: o Simulator implementa isto com agentes falsos.
 * Fase 2: uma implementação com Supabase (tempo real) + IA de verdade
 * entra no lugar, sem mudar as telas.
 */
export interface AgentBackend {
  getState(): WorldState
  subscribe(fn: () => void): () => void
  sendMessage(agent: AgentId, text: string): void
  approve(approvalId: number): void
  requestChange(approvalId: number): void
  startMeeting(kind: MeetingState['kind']): void
  sayInMeeting(text: string): void
  endMeeting(): void
  setSpeed(speed: number): void
  togglePause(): void
}
