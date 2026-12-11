import { AGENT_BY_ID } from '../data/agents'
import { MAP_H, MAP_W } from '../data/office'
import type { AgentRuntime, WorldState } from '../types'
import { R, beanbag, chair, desk, floor, keyboard, monitor, person, plant, shelf, sofa, tree, wallFace, windowPane } from './sprites'
import type { Ctx } from './sprites'

// Mesas: [x, y, largura, dono]. O monitor acende quando o dono está trabalhando nela.
const DESK_LIST: [number, number, number, string | null][] = [
  [40, 62, 28, 'rafa'], [84, 62, 28, null], [144, 62, 28, 'bia'], [188, 62, 28, null], [258, 62, 28, 'leo'],
  [362, 60, 46, 'carla'], [144, 198, 28, null], [184, 198, 28, 'duda'], [224, 198, 28, null],
]

/** Camada fixa: chão, paredes, decoração e móveis que ficam atrás dos personagens. */
export function drawBase(g: Ctx) {
  R(g, 0, 0, MAP_W, MAP_H, '#2d6a4f')
  for (let i = 0; i < 220; i++) R(g, (i * 73) % 480, (i * 41) % 280, 1, 1, i % 3 ? '#40916c' : '#1b4332')
  R(g, 0, 280, 480, 4, '#9aa0aa'); R(g, 0, 284, 480, 20, '#343a46')
  for (let x = 4; x < 480; x += 20) R(g, x, 293, 10, 2, '#d9c96a')
  for (const y of [16, 64, 112, 160, 208]) { tree(g, 4, y); tree(g, 462, y + 20) }
  R(g, 24, 6, 432, 270, '#3b3346')

  floor(g, 28, 22, 98, 102, '#5d7fae', '#7092c0', 'carpet'); wallFace(g, 28, 10, 98, 12)
  floor(g, 132, 22, 98, 102, '#c8905c', '#b07a4a', 'wood'); wallFace(g, 132, 10, 98, 12)
  floor(g, 236, 22, 84, 102, '#a7bfa0', '#98b191', 'tile'); wallFace(g, 236, 10, 84, 12)
  floor(g, 326, 22, 126, 102, '#806aa3', '#9481b5', 'carpet'); wallFace(g, 326, 10, 126, 12)
  floor(g, 28, 128, 424, 24, '#ddd5c4', '#d0c7b4', 'tile')
  for (const d of [77, 181, 278, 389]) R(g, d - 7, 124, 14, 4, '#d6cdbb')
  const bottom: [number, number, string, string, 'wood' | 'tile' | 'carpet', number][] = [
    [28, 98, '#d9aa74', '#c4945f', 'wood', 77], [132, 132, '#c3cad4', '#b4bcc8', 'tile', 198],
    [270, 74, '#a8746a', '#b8857a', 'carpet', 307], [350, 102, '#b9774c', '#a3653e', 'wood', 401],
  ]
  for (const [x, w, a, b, k, door] of bottom) { floor(g, x, 166, w, 106, a, b, k); wallFace(g, x, 156, w, 10); R(g, door - 7, 152, 14, 14, '#d6cdbb') }
  R(g, 64, 272, 24, 4, '#8a6a45'); R(g, 66, 276, 20, 4, '#7a5c3a')

  // Paredes: janelas, murais, quadros
  windowPane(g, 36, 11, 22); R(g, 72, 11, 44, 9, '#8b5a2b'); R(g, 73, 12, 42, 7, '#c69c6d'); R(g, 76, 13, 4, 3, '#fff'); R(g, 96, 14, 4, 3, '#fff')
  R(g, 86, 15, 1, 1, '#e63946'); R(g, 106, 13, 1, 1, '#e63946'); R(g, 110, 16, 1, 1, '#e63946')
  R(g, 140, 11, 36, 9, '#9aa0aa'); R(g, 141, 12, 34, 7, '#fff'); R(g, 143, 14, 20, 1, '#3a7bd5'); R(g, 143, 16, 26, 1, '#e63946')
  R(g, 214, 12, 7, 7, '#fff'); R(g, 217, 13, 1, 3, '#222'); R(g, 217, 15, 2, 1, '#222')
  R(g, 244, 11, 18, 10, '#fff'); R(g, 244, 11, 18, 3, '#e63946')
  for (let cx = 246; cx < 260; cx += 4) for (let cy = 16; cy < 21; cy += 2) R(g, cx, cy, 2, 1, '#adb5bd')
  windowPane(g, 288, 11, 24); windowPane(g, 334, 11, 24)
  R(g, 414, 11, 20, 9, '#c9a227'); R(g, 415, 12, 18, 7, '#5aa9e6'); R(g, 417, 16, 6, 3, '#2d6a4f'); R(g, 423, 15, 6, 4, '#40916c')
  R(g, 40, 157, 46, 7, '#2b2d42'); R(g, 44, 159, 6, 3, '#ffb020'); R(g, 53, 159, 28, 1, '#e8ecf4'); R(g, 53, 161, 20, 1, '#9aa6bd')
  R(g, 150, 157, 100, 8, '#15171c'); R(g, 152, 158, 30, 6, '#3a7bd5'); R(g, 185, 158, 30, 6, '#f4a261'); R(g, 218, 158, 30, 6, '#2a9d8f')
  R(g, 284, 157, 46, 8, '#9aa0aa'); R(g, 285, 158, 44, 6, '#fff'); R(g, 288, 160, 16, 1, '#2a9d8f'); R(g, 288, 162, 24, 1, '#7b2cbf')
  R(g, 358, 158, 34, 2, '#7f5539'); R(g, 362, 156, 3, 2, '#e63946'); R(g, 368, 156, 3, 2, '#fff'); R(g, 374, 156, 3, 2, '#3a7bd5')

  // Cadeiras atrás de cada mesa (o personagem sentado cobre a cadeira)
  for (const [x, y, w] of DESK_LIST) chair(g, x + w - 14, y - 7)

  // Móveis fixos
  R(g, 368, 63, 6, 4, '#fff')
  chair(g, 374, 86); chair(g, 392, 86)
  R(g, 440, 30, 12, 24, '#8d99ae'); R(g, 440, 38, 12, 1, '#5c677d'); R(g, 440, 46, 12, 1, '#5c677d')
  shelf(g, 238, 86, 14, 22); shelf(g, 212, 30, 14, 22)
  R(g, 134, 94, 8, 6, '#a8dadc'); R(g, 133, 100, 10, 12, '#f1faee'); R(g, 135, 104, 6, 1, '#adb5bd')
  for (const [x, y] of [[30, 104], [110, 104], [214, 104], [306, 104], [436, 104], [30, 168], [110, 254], [248, 254], [330, 254], [438, 254]]) plant(g, x, y)
  R(g, 36, 196, 58, 4, '#e8c196'); R(g, 36, 200, 58, 8, '#d4a373'); R(g, 36, 208, 58, 4, '#9c6b3c')
  R(g, 74, 194, 8, 3, '#ffd166'); R(g, 75, 192, 6, 2, '#fff')
  sofa(g, 34, 244, 44, '#2a9d8f', '#1f776c')
  beanbag(g, 150, 248, '#ffd166', '#e0b13f'); beanbag(g, 168, 252, '#4cc3ff', '#2b8fc4'); beanbag(g, 232, 250, '#e76f51', '#c4553a')
  R(g, 286, 196, 44, 44, '#7a5338'); R(g, 288, 198, 40, 40, '#8d6346'); R(g, 290, 199, 36, 1, '#a87a58')
  for (const [x, y] of [[290, 188], [304, 188], [318, 188], [290, 242], [304, 242], [318, 242]]) chair(g, x, y)
  R(g, 356, 168, 52, 6, '#f1f3f5'); R(g, 356, 174, 52, 8, '#adb5bd'); R(g, 412, 164, 8, 12, '#2b2d42'); R(g, 414, 166, 4, 2, '#e63946')
  R(g, 434, 162, 14, 24, '#dee2e6'); R(g, 434, 170, 14, 1, '#adb5bd'); R(g, 445, 165, 1, 3, '#868e96'); R(g, 445, 174, 1, 5, '#868e96')
  R(g, 362, 234, 64, 30, '#c1121f'); R(g, 364, 236, 60, 26, '#e63946'); for (let rx = 368; rx < 422; rx += 8) R(g, rx, 248, 3, 2, '#ffd166')
  R(g, 370, 204, 42, 24, '#1d6f5e'); R(g, 371, 205, 40, 22, '#2a9d8f'); R(g, 390, 203, 2, 26, '#f8f9fa'); R(g, 371, 215, 40, 1, '#e9f5f2')
  sofa(g, 368, 252, 52, '#c1121f', '#8d0e18')
}

function isSitting(a: AgentRuntime) {
  const def = AGENT_BY_ID[a.id]
  return def.sitsAtDesk && a.path.length === 0 && Math.abs(a.pos.x - def.home.x) < 1 && Math.abs(a.pos.y - def.home.y) < 1
}

/** Desenha um quadro: base + personagens sentados + mesas + personagens em pé. */
export function drawFrame(g: Ctx, base: HTMLCanvasElement, world: WorldState, frame: number) {
  g.drawImage(base, 0, 0)
  const list = Object.values(world.agents)
  const sitting = list.filter(isSitting)
  for (const a of sitting) person(g, a.pos.x, a.pos.y, AGENT_BY_ID[a.id], 0)
  DESK_LIST.forEach(([x, y, w, owner], i) => {
    desk(g, x, y, w)
    const ag = owner ? world.agents[owner as keyof typeof world.agents] : null
    const on = !!ag && sitting.includes(ag) && ag.status === 'working'
    monitor(g, x + 2, y - 5, on, frame + i)
    keyboard(g, x + 12, y + 4)
  })
  // Recepção: seu computador, sempre ligado
  monitor(g, 58, 190, true, frame + 3)
  const standing = list.filter((a) => !sitting.includes(a)).sort((a, b) => a.pos.y - b.pos.y)
  for (const a of standing) {
    const walking = a.path.length > 0
    const bob = !walking && a.status === 'idle' && Math.floor(frame / 6) % 2 ? 1 : 0
    person(g, a.pos.x, a.pos.y - bob, AGENT_BY_ID[a.id], walking ? Math.floor(frame / 4) % 2 : 0)
  }
}
