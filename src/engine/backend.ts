import type { AgentId, MeetingState, WorldState } from '../types'

/**
 * Contrato entre a interface e "quem faz o trabalho".
 * Fase 1: o Simulator implementa isto com agentes falsos.
 * Fase 2: uma implementação com Supabase (tempo real) + IA de verdade
 * entra no lugar, sem mudar as telas.
 */
export interface AgentBackend {
  /** 'demo' = simulador; 'live' = Supabase com dados reais. */
  readonly mode: 'demo' | 'live'
  getState(): WorldState
  /** Avança animações (andar dos personagens). Chamado a cada quadro. */
  step(dtMs: number): void
  subscribe(fn: () => void): () => void
  sendMessage(agent: AgentId, text: string): void
  approve(approvalId: number): void
  requestChange(approvalId: number): void
  startMeeting(kind: MeetingState['kind']): void
  sayInMeeting(text: string): void
  endMeeting(): void
  /** Cadastra leads (um por linha: nome; nicho; cidade; instagram; site). Só no modo real. */
  addLeads(text: string): Promise<number>
  setSpeed(speed: number): void
  togglePause(): void
}
