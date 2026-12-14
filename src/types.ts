// Tipos centrais do sistema. Na fase 2 estes mesmos formatos viram tabelas no Supabase.

export type AgentId = 'sofia' | 'rafa' | 'bia' | 'leo' | 'carla' | 'duda'

export type Status = 'working' | 'waiting' | 'idle' | 'meeting'

export type RoomId = 'prospeccao' | 'comercial' | 'agenda' | 'fechamento' | 'recepcao' | 'estudio' | 'reuniao' | 'lounge' | 'corredor'

export interface Point { x: number; y: number }

export interface Spot extends Point { room: RoomId }

export interface AgentDef {
  id: AgentId
  name: string
  role: string
  hair: string
  skin: string
  shirt: string
  longHair?: boolean
  /** Lugar de trabalho (mesa). Quem tem `desk` aparece sentado quando trabalha. */
  home: Spot
  sitsAtDesk: boolean
  color: string
}

export interface AgentRuntime {
  id: AgentId
  status: Status
  /** O que o agente está fazendo agora, em uma frase. */
  now: string
  pos: Point
  room: RoomId
  path: Spot[]
  bubble: string
  bubbleUntil: number
  tokens: number
  calls: number
  cost: number
  busyUntil: number
  task: Task | null
}

export interface Task {
  kind: 'prospect' | 'outreach' | 'schedule' | 'proposal' | 'site' | 'deliver'
  lead?: Lead
  progress?: number
}

export interface Lead {
  id: number
  business: string
  niche: string
  city: string
}

export type EventKind = 'work' | 'handoff' | 'approval' | 'done' | 'idle' | 'you' | 'meeting'

export interface AgentEvent {
  id: number
  at: number
  agent: AgentId | 'voce'
  kind: EventKind
  text: string
}

export interface Approval {
  id: number
  agent: AgentId
  kind: 'message' | 'price' | 'decision' | 'site' | 'alert'
  leadId?: number
  title: string
  body: string
  lead?: Lead
  createdAt: number
}

export interface ChatMessage {
  from: 'voce' | AgentId
  text: string
  at: number
}

export interface Funnel {
  prospected: number
  contacted: number
  replied: number
  meetings: number
  proposals: number
  sales: number
}

export interface MeetingLine { who: AgentId | 'voce'; text: string }

export interface MeetingState {
  kind: 'daily' | 'weekly' | 'livre'
  /** Quem foi chamado (todos, se a reunião for da equipe inteira). */
  participants: AgentId[]
  /** 'reuniao' = sala de reunião; 'sala' = sua sala (conversa com 1 a 3 pessoas). */
  place: 'reuniao' | 'sala'
  startedAt: number
  lines: MeetingLine[]
  speaking: AgentId | null
  decisions: string[]
}

export interface MeetingOptions {
  participants?: AgentId[]
  place?: 'reuniao' | 'sala'
  /** Primeira fala sua, já registrada ao abrir (ex.: o pedido feito no chat). */
  firstLine?: string
}

export interface Toast { id: number; text: string; agent: AgentId }

export interface WorldState {
  time: number
  speed: number
  paused: boolean
  agents: Record<AgentId, AgentRuntime>
  events: AgentEvent[]
  approvals: Approval[]
  chats: Record<AgentId, ChatMessage[]>
  funnel: Funnel
  leadQueue: Record<AgentId, Lead[]>
  meeting: MeetingState | null
  toasts: Toast[]
  leads: LeadRow[]
  settings: Settings | null
  teamChat: TeamLine[]
}

export type LeadStage = 'prospected' | 'qualified' | 'discarded' | 'contacted' | 'replied' | 'meeting' | 'proposal' | 'sold' | 'lost' | 'delivered'

/** Lead como aparece na tela de leads (modo ao vivo). */
export interface LeadRow {
  id: number
  business: string
  niche: string | null
  city: string | null
  phone: string | null
  stage: LeadStage
  lastReply: string | null
  proposal: string | null
  hasSite: boolean
  updatedAt: number
  rating: number | null
  reviews: number | null
  mapsUrl: string | null
}

export interface Settings {
  agencyName: string; offer: string; price: string; deliveryDays: number; whatsappEnabled: boolean; dailySendLimit: number
  addon: string; routinesEnabled: boolean; workStart: number; workEnd: number; workDays: number[]; dailyOutreach: number; prospectPerHour: number
}

/** Fala no chat interno da equipe. */
export interface TeamLine { id: number; speaker: AgentId; text: string; topic: string | null; at: number }

export interface WhatsappStatus { configured: boolean; ok?: boolean; status?: string | null; name?: string | null; error?: string }
