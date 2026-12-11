// Primitivas de pixel art desenhadas direto no canvas.
// Na evolução do projeto, estas funções podem ser trocadas por um pacote de tilesets.

export type Ctx = CanvasRenderingContext2D

export function R(g: Ctx, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
}

export function floor(g: Ctx, x: number, y: number, w: number, h: number, a: string, b: string, kind: 'wood' | 'tile' | 'carpet') {
  R(g, x, y, w, h, a)
  if (kind === 'wood') {
    for (let yy = y; yy < y + h; yy += 4) {
      R(g, x, yy, w, 1, b)
      const off = ((yy - y) / 4) % 2 ? 12 : 0
      for (let xx = x + off; xx < x + w; xx += 24) R(g, xx, yy, 1, 4, b)
    }
  } else if (kind === 'tile') {
    for (let yy = y; yy < y + h; yy += 8)
      for (let xx = x; xx < x + w; xx += 8)
        if (((xx - x) / 8 + (yy - y) / 8) % 2 === 0) R(g, xx, yy, Math.min(8, x + w - xx), Math.min(8, y + h - yy), b)
  } else {
    for (let yy = y + 1; yy < y + h; yy += 3) for (let xx = x + (yy % 2 ? 1 : 3); xx < x + w; xx += 4) R(g, xx, yy, 1, 1, b)
  }
}

export function wallFace(g: Ctx, x: number, y: number, w: number, h: number) {
  R(g, x, y, w, h, '#ece2cf'); R(g, x, y, w, 1, '#f7f0e2'); R(g, x, y + h - 2, w, 2, '#b9a587')
}
export function windowPane(g: Ctx, x: number, y: number, w: number) {
  R(g, x, y, w, 9, '#5b4b3a'); R(g, x + 1, y + 1, w - 2, 7, '#9fd3f0'); R(g, x + 2, y + 2, 3, 2, '#e6f6ff'); R(g, x + (w >> 1), y + 1, 1, 7, '#5b4b3a')
}
export function plant(g: Ctx, x: number, y: number) {
  R(g, x + 1, y + 14, 10, 2, 'rgba(0,0,0,.2)'); R(g, x + 2, y + 9, 8, 6, '#c8553d'); R(g, x + 1, y + 8, 10, 2, '#e07a5f')
  R(g, x + 3, y + 2, 6, 7, '#2d6a4f'); R(g, x + 1, y + 4, 4, 4, '#40916c'); R(g, x + 7, y + 3, 4, 5, '#40916c'); R(g, x + 5, y, 2, 3, '#52b788')
  R(g, x + 4, y + 3, 1, 1, '#95d5b2'); R(g, x + 8, y + 4, 1, 1, '#95d5b2')
}
export function desk(g: Ctx, x: number, y: number, w: number) {
  R(g, x + 1, y + 14, w, 2, 'rgba(0,0,0,.2)'); R(g, x, y, w, 10, '#d4a373'); R(g, x, y, w, 1, '#e8c196'); R(g, x, y + 10, w, 4, '#9c6b3c')
  R(g, x + 1, y + 14, 2, 2, '#6b4423'); R(g, x + w - 3, y + 14, 2, 2, '#6b4423')
}
export function monitor(g: Ctx, x: number, y: number, on: boolean, t: number) {
  R(g, x + 3, y + 7, 2, 2, '#2a2d34'); R(g, x, y, 8, 7, '#22252b'); R(g, x + 1, y + 1, 6, 5, on ? '#4cc3ff' : '#3a3f4a')
  if (on) { R(g, x + 2, y + 2, 1 + (t % 4), 1, '#eaf8ff'); R(g, x + 2, y + 4, 3, 1, '#bfe9ff') }
}
export function keyboard(g: Ctx, x: number, y: number) { R(g, x, y, 9, 2, '#cfd3da'); R(g, x, y + 2, 9, 1, '#9aa0aa') }
export function chair(g: Ctx, x: number, y: number) { R(g, x, y, 8, 7, '#3d405b'); R(g, x + 1, y, 6, 1, '#565a7a') }
export function sofa(g: Ctx, x: number, y: number, w: number, c: string, d: string) {
  R(g, x + 1, y + 12, w, 2, 'rgba(0,0,0,.2)'); R(g, x, y, w, 5, d); R(g, x, y + 5, w, 6, c); R(g, x, y + 2, 3, 10, d); R(g, x + w - 3, y + 2, 3, 10, d)
  for (let i = x + 10; i < x + w - 6; i += 12) R(g, i, y + 5, 1, 5, d)
}
export function shelf(g: Ctx, x: number, y: number, w: number, h: number) {
  R(g, x, y, w, h, '#7f5539')
  const cs = ['#e63946', '#3a7bd5', '#f4a261', '#2a9d8f', '#ffd166', '#8d99ae']
  for (let yy = y + 2; yy < y + h - 3; yy += 7) {
    R(g, x + 1, yy + 5, w - 2, 1, '#5e3d27')
    for (let xx = x + 2, i = 0; xx < x + w - 3; xx += 3, i++) R(g, xx, yy, 2, 5, cs[(i + yy) % 6])
  }
}
export function beanbag(g: Ctx, x: number, y: number, c: string, d: string) {
  R(g, x + 1, y, 8, 8, c); R(g, x, y + 2, 10, 6, c); R(g, x + 1, y + 6, 8, 2, d); R(g, x + 3, y + 1, 2, 1, 'rgba(255,255,255,.5)')
}
export function tree(g: Ctx, x: number, y: number) {
  R(g, x + 2, y + 15, 10, 2, 'rgba(0,0,0,.25)'); R(g, x + 6, y + 12, 2, 4, '#6b4423'); R(g, x + 4, y, 6, 4, '#40916c')
  R(g, x + 2, y + 4, 10, 4, '#2d6a4f'); R(g, x + 1, y + 8, 12, 4, '#1b4332'); R(g, x + 5, y + 1, 1, 1, '#74c69d'); R(g, x + 3, y + 5, 2, 1, '#52b788')
}

export interface Look { hair: string; skin: string; shirt: string; longHair?: boolean }

/** Personagem 8 x 13. `frame` alterna as pernas para a animação de andar. */
export function person(g: Ctx, x: number, y: number, a: Look, frame: number) {
  const H = a.hair, S = a.skin, C = a.shirt, P = '#2b2d42', B = '#15171c'
  x = Math.round(x); y = Math.round(y)
  R(g, x + 1, y + 12, 6, 1, 'rgba(0,0,0,.25)')
  R(g, x + 2, y, 4, 1, H); R(g, x + 1, y + 1, 6, 2, H); R(g, x + 1, y + 2, 1, 2, H); R(g, x + 6, y + 2, 1, 2, H)
  if (a.longHair) { R(g, x, y + 2, 1, 4, H); R(g, x + 7, y + 2, 1, 4, H) }
  R(g, x + 2, y + 2, 4, 2, S); R(g, x + 1, y + 4, 6, 1, S); R(g, x + 2, y + 3, 1, 1, B); R(g, x + 5, y + 3, 1, 1, B); R(g, x + 2, y + 5, 4, 1, S)
  R(g, x + 1, y + 6, 6, 1, C); R(g, x, y + 7, 8, 2, C); R(g, x + 1, y + 9, 6, 1, C); R(g, x, y + 8, 1, 1, S); R(g, x + 7, y + 8, 1, 1, S)
  if (frame) { R(g, x + 1, y + 10, 2, 1, P); R(g, x + 5, y + 10, 2, 2, P); R(g, x + 1, y + 11, 2, 1, B); R(g, x + 5, y + 12, 2, 1, B) }
  else { R(g, x + 1, y + 10, 2, 2, P); R(g, x + 5, y + 10, 2, 1, P); R(g, x + 1, y + 12, 2, 1, B); R(g, x + 5, y + 11, 2, 1, B) }
}
