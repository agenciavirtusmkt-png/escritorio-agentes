import { AGENT_BY_ID } from '../data/agents'
import type { AgentId } from '../types'
import { R, floor, person, plant, wallFace, windowPane } from './sprites'
import type { Ctx } from './sprites'

// Cena aproximada da sala de reunião (240 x 152, escalada 4x na tela).
export const MEETING_W = 240
export const MEETING_H = 152

export const SEATS: [AgentId, number, number][] = [
  ['rafa', 76, 63], ['bia', 112, 63], ['carla', 148, 63], ['sofia', 42, 84], ['leo', 190, 84], ['duda', 80, 121],
]
export const YOUR_SEAT = { x: 125, y: 121 }

export function drawMeeting(g: Ctx, frame: number, speaking: AgentId | null, present: Set<AgentId>) {
  R(g, 0, 0, 240, 152, '#3b3346')
  wallFace(g, 0, 0, 240, 34); R(g, 0, 0, 240, 2, '#3b3346')
  floor(g, 0, 34, 240, 118, '#c8905c', '#b07a4a', 'wood')
  windowPane(g, 14, 8, 36); R(g, 14, 17, 36, 1, '#5b4b3a')
  R(g, 70, 5, 90, 26, '#9aa0aa'); R(g, 72, 7, 86, 22, '#ffffff')
  for (const [x, h, c] of [[78, 14, '#3a7bd5'], [92, 10, '#2a9d8f'], [106, 7, '#f4a261'], [120, 4, '#e63946'], [134, 3, '#7b2cbf']] as [number, number, string][]) R(g, x, 26 - h, 8, h, c)
  R(g, 76, 26, 76, 1, '#495057')
  R(g, 176, 8, 48, 24, '#15171c'); R(g, 178, 10, 44, 20, '#1f3b5a')
  R(g, 181, 24, 6, 4, '#4cc3ff'); R(g, 189, 20, 6, 8, '#4cc3ff'); R(g, 197, 16, 6, 12, '#4cc3ff'); R(g, 205, 13, 6, 15, '#3ddc84')
  R(g, 22, 52, 196, 92, '#2f4b6e'); R(g, 24, 54, 192, 88, '#3d5a80')
  for (let x = 30; x < 212; x += 10) { R(g, x, 56, 2, 1, '#5a7aa3'); R(g, x, 139, 2, 1, '#5a7aa3') }
  for (const [x, y] of [[76, 63], [112, 63], [148, 63]]) { R(g, x - 1, y + 1, 10, 9, '#3d405b'); R(g, x, y + 1, 8, 1, '#565a7a') }
  const seat = (id: AgentId) => SEATS.find((s) => s[0] === id)!
  for (const id of ['rafa', 'bia', 'carla'] as AgentId[]) {
    if (!present.has(id)) continue
    const [, x, y] = seat(id)
    const bob = id === speaking && Math.floor(frame / 8) % 2 ? 1 : 0
    person(g, x, y - bob, AGENT_BY_ID[id], 0)
  }
  // Mesa
  R(g, 58, 72, 124, 46, '#6e4a31'); R(g, 60, 72, 120, 40, '#8d6346'); R(g, 60, 72, 120, 1, '#a87a58'); R(g, 60, 112, 120, 6, '#6e4a31')
  R(g, 66, 78, 14, 9, '#2b2d42'); R(g, 67, 79, 12, 6, '#4cc3ff'); R(g, 64, 87, 18, 2, '#adb5bd')
  R(g, 158, 78, 14, 9, '#2b2d42'); R(g, 159, 79, 12, 6, '#4cc3ff'); R(g, 156, 87, 18, 2, '#adb5bd')
  R(g, 104, 80, 14, 10, '#ffffff'); R(g, 106, 82, 8, 1, '#9aa6bd'); R(g, 106, 84, 10, 1, '#9aa6bd'); R(g, 106, 86, 6, 1, '#9aa6bd')
  R(g, 124, 84, 4, 4, '#ffffff'); R(g, 125, 85, 2, 2, '#7f5539'); R(g, 90, 96, 4, 4, '#e63946'); R(g, 140, 98, 4, 4, '#3a7bd5')
  R(g, 128, 100, 10, 6, '#ffd166')
  for (const [x, y] of [[42, 84], [190, 84]]) R(g, x - 1, y + 7, 10, 7, '#3d405b')
  for (const id of ['sofia', 'leo', 'duda'] as AgentId[]) {
    if (!present.has(id)) continue
    const [, x, y] = seat(id)
    if (id === 'duda') R(g, x - 1, y + 7, 10, 7, '#3d405b')
    const bob = id === speaking && Math.floor(frame / 8) % 2 ? 1 : 0
    person(g, x, y - bob, AGENT_BY_ID[id], 0)
  }
  const glow = Math.floor(frame / 20) % 2 ? '#7cc4ff' : '#4a78c2'
  R(g, 118, 121, 14, 12, glow); R(g, 119, 122, 12, 10, '#3d405b'); R(g, 120, 123, 10, 4, '#565a7a')
  plant(g, 4, 124); plant(g, 224, 124); plant(g, 226, 36); plant(g, 2, 36)
  R(g, 212, 92, 8, 6, '#a8dadc'); R(g, 211, 98, 10, 14, '#f1faee')
}
