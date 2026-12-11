import type { AgentDef, AgentId } from '../types'
import { DESKS } from './office'

export const AGENTS: AgentDef[] = [
  { id: 'sofia', name: 'Sofia', role: 'Gerência · orquestra a equipe', hair: '#3b2a20', skin: '#f1c7a1', shirt: '#4a4e69', longHair: true, home: DESKS.sofia, sitsAtDesk: false, color: '#b8bce0' },
  { id: 'rafa', name: 'Rafa', role: 'Prospecção', hair: '#1d1d1d', skin: '#c68b59', shirt: '#3a7bd5', home: DESKS.rafa, sitsAtDesk: true, color: '#7cc4ff' },
  { id: 'bia', name: 'Bia', role: 'Comercial · abordagem', hair: '#a0522d', skin: '#f1c7a1', shirt: '#e07a5f', longHair: true, home: DESKS.bia, sitsAtDesk: true, color: '#ffb59e' },
  { id: 'leo', name: 'Léo', role: 'Agenda', hair: '#6b4423', skin: '#8d5524', shirt: '#2a9d8f', home: DESKS.leo, sitsAtDesk: true, color: '#7fe0d3' },
  { id: 'carla', name: 'Carla', role: 'Fechamento', hair: '#e9c46a', skin: '#f1c7a1', shirt: '#7b2cbf', longHair: true, home: DESKS.carla, sitsAtDesk: true, color: '#d3a6ff' },
  { id: 'duda', name: 'Duda', role: 'Estúdio de sites', hair: '#e63946', skin: '#e0ac69', shirt: '#f4a261', longHair: true, home: DESKS.duda, sitsAtDesk: true, color: '#ffc896' },
]

export const AGENT_BY_ID = Object.fromEntries(AGENTS.map((a) => [a.id, a])) as Record<AgentId, AgentDef>

export const STATUS_INFO = {
  working: { label: 'Trabalhando', dot: '#3ddc84', bg: '#12301f', fg: '#8fe3b0' },
  waiting: { label: 'Esperando você', dot: '#ffb020', bg: '#3a2a0c', fg: '#ffd27a' },
  idle: { label: 'Ocioso', dot: '#9aa6bd', bg: '#232c42', fg: '#c4ccdb' },
  meeting: { label: 'Em reunião', dot: '#7cc4ff', bg: '#16304f', fg: '#b3dcff' },
} as const

// Empresas fictícias usadas pelo simulador.
export const SAMPLE_BUSINESSES: [string, string][] = [
  ['Clínica Sorriso', 'clínica odontológica'], ['Odonto Vida', 'clínica odontológica'], ['Pet Feliz', 'pet shop'],
  ['Studio Bella', 'salão de beleza'], ['Barbearia Navalha', 'barbearia'], ['Doce Encanto', 'confeitaria'],
  ['Academia Movimento', 'academia'], ['Ótica Visão Clara', 'ótica'], ['Fisio Bem-Estar', 'fisioterapia'],
  ['Auto Center Silva', 'oficina mecânica'], ['Padaria Trigo Bom', 'padaria'], ['Estética Renova', 'clínica de estética'],
  ['Escola Pequeno Saber', 'escola infantil'], ['Imobiliária Lar', 'imobiliária'], ['Nutri Equilíbrio', 'nutricionista'],
]
export const SAMPLE_CITIES = ['Campinas', 'Sorocaba', 'Ribeirão Preto', 'Santos', 'Jundiaí']

export const IDLE_CHATTER = ['Café?', 'Alguém viu o placar?', 'Bora jogar pingue-pongue?', 'Ufa, pausa merecida.', 'Esse café tá ótimo.', 'Quem ganhou ontem?']
