import type { Point, RoomId, Spot } from '../types'

// Mapa lógico em pixels (escalado na tela). Coordenadas são o canto superior
// esquerdo do personagem (8 x 13 px).
export const MAP_W = 480
export const MAP_H = 304

const CORRIDOR_Y = 134

interface RoomInfo {
  label: string
  door: number // x do centro da porta
  top: boolean // sala de cima (porta embaixo) ou de baixo (porta em cima)
  aisle: number // coluna livre de móveis para andar dentro da sala
  labelAt: Point // posição da etiqueta da sala, em pixels lógicos
}

export const ROOMS: Record<Exclude<RoomId, 'corredor'>, RoomInfo> = {
  prospeccao: { label: 'Prospecção', door: 77, top: true, aisle: 72, labelAt: { x: 28, y: 1 } },
  comercial: { label: 'Comercial', door: 181, top: true, aisle: 176, labelAt: { x: 132, y: 1 } },
  agenda: { label: 'Agenda', door: 278, top: true, aisle: 292, labelAt: { x: 236, y: 1 } },
  fechamento: { label: 'Fechamento', door: 389, top: true, aisle: 412, labelAt: { x: 326, y: 1 } },
  recepcao: { label: 'Recepção (você)', door: 77, top: false, aisle: 100, labelAt: { x: 28, y: 148 } },
  estudio: { label: 'Estúdio de sites', door: 198, top: false, aisle: 214, labelAt: { x: 132, y: 148 } },
  reuniao: { label: 'Reunião', door: 307, top: false, aisle: 336, labelAt: { x: 270, y: 148 } },
  lounge: { label: 'Lounge e copa', door: 401, top: false, aisle: 424, labelAt: { x: 350, y: 148 } },
}

const s = (x: number, y: number, room: RoomId): Spot => ({ x, y, room })

export const DESKS = {
  rafa: s(54, 53, 'prospeccao'),
  bia: s(158, 53, 'comercial'),
  leo: s(272, 53, 'agenda'),
  carla: s(394, 51, 'fechamento'),
  duda: s(198, 189, 'estudio'),
  sofia: s(298, 170, 'reuniao'),
}

export const LOUNGE_SPOTS = [s(380, 186, 'lounge'), s(398, 190, 'lounge'), s(440, 214, 'lounge'), s(360, 212, 'lounge'), s(428, 236, 'lounge')]
export const RECEPTION_SPOTS = [s(102, 216, 'recepcao'), s(114, 228, 'recepcao'), s(100, 240, 'recepcao')]
export const MEETING_SEATS = [s(290, 181, 'reuniao'), s(304, 181, 'reuniao'), s(318, 181, 'reuniao'), s(290, 236, 'reuniao'), s(304, 236, 'reuniao'), s(318, 236, 'reuniao')]

function doorInside(room: Exclude<RoomId, 'corredor'>): Spot {
  const r = ROOMS[room]
  return s(r.door - 4, r.top ? 108 : 170, room)
}

/** Caminho em pontos para ir de um lugar a outro passando pelas portas e pelo corredor. */
export function planPath(from: Point, fromRoom: RoomId, to: Spot): Spot[] {
  if (fromRoom === to.room) {
    if (fromRoom === 'corredor') return [to]
    const a = ROOMS[fromRoom].aisle
    return [s(a, from.y, fromRoom), s(a, to.y, fromRoom), to]
  }
  const pts: Spot[] = []
  if (fromRoom !== 'corredor') {
    const r = ROOMS[fromRoom]
    const d = doorInside(fromRoom)
    pts.push(s(r.aisle, from.y, fromRoom), s(r.aisle, d.y, fromRoom), d, s(d.x, CORRIDOR_Y, 'corredor'))
  }
  if (to.room !== 'corredor') {
    const r = ROOMS[to.room]
    const d = doorInside(to.room)
    pts.push(s(d.x, CORRIDOR_Y, 'corredor'), d, s(r.aisle, d.y, to.room), s(r.aisle, to.y, to.room))
  }
  pts.push(to)
  return pts
}
