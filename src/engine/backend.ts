import type { AgentId, LeadStage, MeetingOptions, MeetingState, Settings, WhatsappStatus, WorldState } from '../types'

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
  startMeeting(kind: MeetingState['kind'], opts?: MeetingOptions): void
  sayInMeeting(text: string): void
  endMeeting(): void
  /** Cadastra leads (um por linha: nome; nicho; cidade; instagram; site). Só no modo real. */
  addLeads(text: string): Promise<number>
  /** Move um lead de etapa (ex.: o cliente respondeu no seu WhatsApp). Só no modo real. */
  setLeadStage(id: number, stage: LeadStage, extra?: { lastReply?: string; phone?: string }): Promise<boolean>
  /** HTML do rascunho de site feito pela Duda. */
  getSiteDraft(leadId: number): Promise<string>
  saveSettings(s: Settings): Promise<boolean>
  /** Pede ao Rafa uma busca no Google Maps. */
  searchLeads(niche: string, city: string, limit: number): Promise<boolean>
  whatsapp(action: 'whatsapp_status' | 'whatsapp_connect'): Promise<WhatsappStatus & { detail?: unknown }>
  setSpeed(speed: number): void
  togglePause(): void
}
