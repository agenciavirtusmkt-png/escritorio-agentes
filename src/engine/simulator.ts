import { AGENTS, AGENT_BY_ID, IDLE_CHATTER, SAMPLE_BUSINESSES, SAMPLE_CITIES } from '../data/agents'
import { LOUNGE_SPOTS, MEETING_SEATS, RECEPTION_SPOTS, planPath } from '../data/office'
import type { AgentId, AgentRuntime, Approval, EventKind, Lead, MeetingOptions, MeetingState, Spot, WorldState } from '../types'
import type { AgentBackend } from './backend'

const WALK_SPEED = 48 // pixels lógicos por segundo
// Preço de referência de um modelo barato (média entrada/saída) em US$ por token.
const PRICE_PER_TOKEN = 0.0000002

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
const ORDER: AgentId[] = AGENTS.map((a) => a.id)
const plural = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`

interface Pending { at: number; run: () => void }

export class Simulator implements AgentBackend {
  readonly mode = 'demo' as const
  private s: WorldState
  private listeners = new Set<() => void>()
  private pending: Pending[] = []
  private nextId = 1
  private leadSeq = 1
  private rafaStreak = 0
  private meetingTimer = 0

  constructor() {
    const agents = {} as Record<AgentId, AgentRuntime>
    AGENTS.forEach((d, i) => {
      agents[d.id] = {
        id: d.id, status: 'idle', now: 'Chegando no escritório', pos: { x: d.home.x, y: d.home.y }, room: d.home.room,
        path: [], bubble: '', bubbleUntil: 0, tokens: 0, calls: 0, cost: 0, busyUntil: 600 + i * 700, task: null,
      }
    })
    this.s = {
      time: 0, speed: 1, paused: false, agents, events: [], approvals: [],
      chats: Object.fromEntries(ORDER.map((id) => [id, []])) as unknown as WorldState['chats'],
      funnel: { prospected: 0, contacted: 0, replied: 0, meetings: 0, proposals: 0, sales: 0 },
      leadQueue: Object.fromEntries(ORDER.map((id) => [id, []])) as unknown as WorldState['leadQueue'],
      meeting: null, toasts: [], leads: [], settings: null, teamChat: [],
    }
  }

  // ---------- API pública (AgentBackend) ----------
  getState() { return this.s }
  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private notify() { this.listeners.forEach((f) => f()) }

  async addLeads() { return 0 }
  async setLeadStage() { return false }
  async getSiteDraft() { return '' }
  async saveSettings() { return false }
  async searchLeads() { return false }
  async whatsapp() { return { configured: false } }
  setSpeed(speed: number) { this.s.speed = speed; this.notify() }
  togglePause() { this.s.paused = !this.s.paused; this.notify() }

  sendMessage(agent: AgentId, text: string) {
    const t = text.trim()
    if (!t) return
    this.s.chats[agent].push({ from: 'voce', text: t, at: this.s.time })
    this.emit('voce', 'you', `Instrução para ${AGENT_BY_ID[agent].name}: “${t}”`)
    this.later(1200, () => {
      const reply = this.replyFor(agent, t)
      this.s.chats[agent].push({ from: agent, text: reply, at: this.s.time })
      this.say(agent, 'Entendido!', 2500)
      this.spend(agent, 1800)
    })
    this.notify()
  }

  approve(id: number) { this.resolve(id, true) }
  requestChange(id: number) { this.resolve(id, false) }

  startMeeting(kind: MeetingState['kind'], opts: MeetingOptions = {}) {
    if (this.s.meeting) return
    const participants = opts.participants?.length ? opts.participants : [...ORDER]
    const place = opts.place ?? 'reuniao'
    this.s.meeting = { kind, participants, place, startedAt: this.s.time, lines: [], speaking: null, decisions: [] }
    participants.forEach((id, k) => {
      const a = this.s.agents[id]
      a.status = 'meeting'; a.now = place === 'sala' ? 'Na sua sala' : 'Na reunião'; a.task = null
      this.goTo(a, place === 'sala' ? RECEPTION_SPOTS[k % RECEPTION_SPOTS.length] : MEETING_SEATS[ORDER.indexOf(id)])
    })
    if (opts.firstLine?.trim()) this.s.meeting.lines.push({ who: 'voce', text: opts.firstLine.trim() })
    this.emit('sofia', 'meeting', `Reunião ${kind === 'daily' ? 'daily' : kind === 'weekly' ? 'weekly' : 'livre'} começou`)
    this.meetingTimer = this.s.time + 4500
    this.notify()
  }

  sayInMeeting(text: string) {
    const m = this.s.meeting
    if (!m || !text.trim()) return
    m.lines.push({ who: 'voce', text: text.trim() })
    const everyone = /\b(todos|todas|cada um|cada uma|equipe|voc[eê]s)\b/i.test(text)
    const lead = m.participants.includes('sofia') ? 'sofia' : m.participants[0]
    const who = everyone ? m.participants : [lead]
    who.forEach((id, k) => this.later(1500 + k * 1800, () => {
      if (!this.s.meeting) return
      const reply = k === 0 && !everyone ? `Anotado: “${text.trim()}”. Vou transformar isso em tarefa para a equipe aprovar no fim.` : `Entendido. Vou aplicar isso na minha parte.`
      this.s.meeting.lines.push({ who: id, text: reply })
      this.s.meeting.speaking = id
    }))
    m.decisions.push(text.trim())
    this.notify()
  }

  endMeeting() {
    const m = this.s.meeting
    if (!m) return
    for (const d of m.decisions) this.addApproval('sofia', 'decision', 'Decisão da reunião', d)
    this.s.meeting = null
    m.participants.forEach((id) => { const a = this.s.agents[id]; a.status = 'idle'; a.now = 'Voltando ao trabalho'; a.busyUntil = this.s.time + rand(300, 1500); this.goTo(a, AGENT_BY_ID[id].home) })
    this.emit('sofia', 'meeting', 'Reunião encerrada. Ata gerada e decisões enviadas para você.')
    this.notify()
  }

  // ---------- Laço principal ----------
  step(dtMs: number) {
    if (this.s.paused) return
    const dt = dtMs * this.s.speed
    this.s.time += dt
    const now = this.s.time
    this.pending = this.pending.filter((p) => { if (p.at <= now) { p.run(); return false } return true })
    for (const id of ORDER) this.move(this.s.agents[id], dt)
    if (this.s.meeting) this.runMeeting()
    for (const id of ORDER) if (!this.s.meeting?.participants.includes(id)) this.think(this.s.agents[id])
    this.notify()
  }

  private move(a: AgentRuntime, dt: number) {
    let budget = (WALK_SPEED * dt) / 1000
    while (budget > 0 && a.path.length) {
      const target = a.path[0]
      const dx = target.x - a.pos.x, dy = target.y - a.pos.y
      const dist = Math.hypot(dx, dy)
      if (dist <= budget) { a.pos = { x: target.x, y: target.y }; a.room = target.room; a.path.shift(); budget -= dist }
      else { a.pos = { x: a.pos.x + (dx / dist) * budget, y: a.pos.y + (dy / dist) * budget }; budget = 0 }
    }
    if (a.bubble && a.bubbleUntil < this.s.time) a.bubble = ''
  }

  private think(a: AgentRuntime) {
    if (a.path.length || a.status === 'waiting' || a.busyUntil > this.s.time) return
    switch (a.id) {
      case 'rafa': return this.thinkRafa(a)
      case 'bia': return this.thinkQueue(a, 'outreach')
      case 'leo': return this.thinkQueue(a, 'schedule')
      case 'carla': return this.thinkQueue(a, 'proposal')
      case 'duda': return this.thinkQueue(a, 'site')
      case 'sofia': return this.thinkSofia(a)
    }
  }

  private thinkRafa(a: AgentRuntime) {
    if (a.task) return this.finish(a)
    if (this.rafaStreak >= 4) { this.rafaStreak = 0; return this.goIdle(a, rand(8000, 12000)) }
    if (!this.atHome(a)) return this.goTo(a, AGENT_BY_ID.rafa.home)
    const [business, niche] = pick(SAMPLE_BUSINESSES)
    const lead: Lead = { id: this.leadSeq++, business, niche, city: pick(SAMPLE_CITIES) }
    a.task = { kind: 'prospect', lead }
    this.work(a, `Buscando ${niche} sem site em ${lead.city}`, rand(5000, 8000), 6000)
    this.later(rand(2000, 4000), () => this.emit('rafa', 'work', `Analisando ${business} no Google Maps`))
  }

  private thinkQueue(a: AgentRuntime, kind: 'outreach' | 'schedule' | 'proposal' | 'site') {
    if (a.task) return this.finish(a)
    const q = this.s.leadQueue[a.id]
    if (!q.length) {
      if (a.status !== 'idle' || !a.room.startsWith('lounge')) this.goIdle(a, rand(4000, 7000))
      else { a.busyUntil = this.s.time + rand(3000, 6000); if (Math.random() < 0.35) this.say(a.id, a.id === 'leo' ? 'Ninguém respondeu ainda…' : pick(IDLE_CHATTER), 3000) }
      return
    }
    if (!this.atHome(a)) return this.goTo(a, AGENT_BY_ID[a.id].home)
    const lead = q.shift()!
    a.task = { kind, lead, progress: 0 }
    const text = {
      outreach: `Escrevendo a abordagem para ${lead.business}`,
      schedule: `Marcando reunião com ${lead.business}`,
      proposal: `Montando a proposta para ${lead.business}`,
      site: `Landing page ${lead.business}: 0%`,
    }[kind]
    const dur = { outreach: rand(5000, 7000), schedule: rand(4000, 6000), proposal: rand(6000, 8000), site: rand(16000, 22000) }[kind]
    this.work(a, text, dur, { outreach: 9000, schedule: 5000, proposal: 14000, site: 40000 }[kind])
    if (kind === 'site') for (let p = 20; p < 100; p += 20) this.later((dur * p) / 100, () => { if (a.task?.kind === 'site') { a.task.progress = p; a.now = `Landing page ${lead.business}: ${p}%`; this.say('duda', `${lead.business}: ${p}%`, 1800) } })
  }

  private thinkSofia(a: AgentRuntime) {
    if (!this.atHome(a)) { a.status = 'working'; return this.goTo(a, AGENT_BY_ID.sofia.home) }
    a.status = 'working'; a.now = 'Acompanhando a operação'
    a.busyUntil = this.s.time + 2000
  }

  /** Termina a tarefa atual e repassa o lead. */
  private finish(a: AgentRuntime) {
    const task = a.task!
    const lead = task.lead!
    a.task = null
    switch (task.kind) {
      case 'prospect': {
        this.s.funnel.prospected++
        this.rafaStreak++
        if (Math.random() < 0.7) { this.emit('rafa', 'done', `Qualificou ${lead.business}: sem site`); this.handoff('rafa', 'bia', lead) }
        else this.emit('rafa', 'work', `${lead.business} já tem site. Descartado.`)
        a.busyUntil = this.s.time + 800
        return
      }
      case 'outreach': {
        this.addApproval('bia', 'message', `Abordagem para ${lead.business}`, `Oi! Vi que a ${lead.business} ainda não tem site. Montei uma página de exemplo para vocês, posso mostrar?`, lead)
        return this.waitForYou(a, `Mensagem para ${lead.business} pronta. Esperando sua aprovação.`)
      }
      case 'schedule': {
        this.s.funnel.meetings++
        this.emit('leo', 'done', `Reunião marcada com ${lead.business}`)
        this.handoff('leo', 'carla', lead)
        a.busyUntil = this.s.time + 1000
        return
      }
      case 'proposal': {
        this.addApproval('carla', 'price', `Proposta para ${lead.business}`, `Landing page completa no valor padrão, entrega em 5 dias úteis.`, lead)
        return this.waitForYou(a, `Proposta da ${lead.business} pronta. Esperando sua revisão.`)
      }
      case 'site': {
        this.emit('duda', 'done', `Site da ${lead.business} entregue`)
        this.say('duda', 'Site entregue!', 3000)
        a.busyUntil = this.s.time + 1500
        return
      }
    }
  }

  private resolve(id: number, ok: boolean) {
    const ap = this.s.approvals.find((x) => x.id === id)
    if (!ap) return
    this.s.approvals = this.s.approvals.filter((x) => x.id !== id)
    const a = this.s.agents[ap.agent]
    const lead = ap.lead
    if (ap.kind === 'decision') {
      this.emit('voce', 'you', ok ? `Aprovou: ${ap.body}` : `Pediu ajuste na decisão: ${ap.body}`)
      this.notify(); return
    }
    if (!ok && lead) {
      this.emit('voce', 'you', `Pediu ajuste: ${ap.title}`)
      this.s.leadQueue[ap.agent].unshift(lead)
      a.status = 'working'; a.now = 'Ajustando a pedido de você'; a.busyUntil = this.s.time + 1200
      this.goTo(a, AGENT_BY_ID[ap.agent].home)
      this.notify(); return
    }
    this.emit('voce', 'you', `Aprovou: ${ap.title}`)
    a.status = 'working'; a.busyUntil = this.s.time + 1500
    this.goTo(a, AGENT_BY_ID[ap.agent].home)
    if (ap.kind === 'message' && lead) {
      this.s.funnel.contacted++
      a.now = `Enviando mensagem para ${lead.business}`
      this.emit('bia', 'done', `Mensagem enviada para ${lead.business}`)
      if (Math.random() < 0.5) this.later(rand(8000, 16000), () => {
        this.s.funnel.replied++
        this.emit('leo', 'handoff', `${lead.business} respondeu!`)
        this.s.leadQueue.leo.push(lead)
        this.toast('leo', `${lead.business} respondeu! Léo vai marcar a reunião.`)
      })
    }
    if (ap.kind === 'price' && lead) {
      this.s.funnel.proposals++
      a.now = `Enviando proposta para ${lead.business}`
      this.emit('carla', 'done', `Proposta enviada para ${lead.business}`)
      if (Math.random() < 0.6) this.later(rand(7000, 14000), () => {
        this.s.funnel.sales++
        this.emit('carla', 'done', `Venda fechada: ${lead.business}!`)
        this.toast('carla', `Venda fechada com ${lead.business}!`)
        this.handoff('carla', 'duda', lead)
      })
    }
    this.notify()
  }

  // ---------- Reunião ----------
  private runMeeting() {
    const m = this.s.meeting!
    if (this.s.time < this.meetingTimer) return
    const f = this.s.funnel
    const script: [AgentId, string][] = [
      ['sofia', `Bom dia! Até agora: ${plural(f.prospected, 'lead', 'leads')}, ${plural(f.contacted, 'abordagem', 'abordagens')}, ${plural(f.meetings, 'reunião', 'reuniões')} e ${plural(f.sales, 'venda', 'vendas')}.`],
      ['rafa', 'Clínicas e salões estão respondendo melhor. Sugiro focar neles esta semana.'],
      ['bia', 'Mandar a página de exemplo já na primeira mensagem tem funcionado bem.'],
      ['leo', `Tenho ${plural(this.s.leadQueue.leo.length, 'lead', 'leads')} esperando horário. Posso mandar lembrete para quem não respondeu.`],
      ['carla', `Fiz ${plural(f.proposals, 'proposta', 'propostas')} até agora. Nenhuma pediu desconto.`],
      ['duda', 'O template novo está deixando as páginas prontas mais rápido.'],
      ['sofia', 'Resumo: focar em clínicas e salões e mandar a página na primeira mensagem. Vou deixar para sua aprovação.'],
    ]
    const mine = m.place === 'sala'
      ? [[m.participants[0], 'Oi! Cheguei. Em que posso ajudar?'] as [AgentId, string]]
      : script.filter(([who], i) => m.participants.includes(who) && (i < script.length - 1 || m.participants.length === ORDER.length))
    if (m.lines.some((l) => l.who === 'voce') && m.lines.filter((l) => l.who !== 'voce').length === 0 && m.place === 'sala') return
    const n = m.lines.filter((l) => l.who !== 'voce').length
    if (n < mine.length) {
      const [who, text] = mine[n]
      m.lines.push({ who, text }); m.speaking = who
      if (n === script.length - 1 && mine.length === script.length) m.decisions.push('Focar em clínicas e salões esta semana', 'Mandar a página de exemplo já na primeira mensagem')
      this.meetingTimer = this.s.time + 4800
    } else m.speaking = null
  }

  // ---------- Ajudantes ----------
  private atHome(a: AgentRuntime) { const h = AGENT_BY_ID[a.id].home; return a.pos.x === h.x && a.pos.y === h.y }

  private work(a: AgentRuntime, now: string, ms: number, tokens: number) {
    a.status = 'working'; a.now = now; a.busyUntil = this.s.time + ms
    this.emit(a.id, 'work', now)
    this.spend(a.id, tokens)
  }

  private goIdle(a: AgentRuntime, ms: number) {
    a.status = 'idle'; a.now = 'Sem tarefa no momento'; a.busyUntil = this.s.time + ms
    const spot = LOUNGE_SPOTS[ORDER.indexOf(a.id) % LOUNGE_SPOTS.length]
    if (a.room !== 'lounge') { this.emit(a.id, 'idle', 'Foi para o lounge (ocioso)'); this.goTo(a, spot) }
  }

  private waitForYou(a: AgentRuntime, now: string) {
    a.status = 'waiting'; a.now = now
    const used = Object.values(this.s.agents).filter((x) => x.status === 'waiting' && x.id !== a.id).length
    this.goTo(a, RECEPTION_SPOTS[used % RECEPTION_SPOTS.length])
    this.say(a.id, 'Preciso da sua aprovação!', 5000)
  }

  private handoff(from: AgentId, to: AgentId, lead: Lead) {
    this.s.leadQueue[to].push(lead)
    this.emit(from, 'handoff', `Passou ${lead.business} para ${AGENT_BY_ID[to].name}`)
    const sofia = this.s.agents.sofia
    if (!this.s.meeting && sofia.path.length === 0) {
      this.goTo(sofia, AGENT_BY_ID[to].home.room === 'reuniao' ? AGENT_BY_ID.sofia.home : this.nearDesk(to))
      sofia.now = `Levando ${lead.business} para ${AGENT_BY_ID[to].name}`
      this.say('sofia', `${lead.business} → ${AGENT_BY_ID[to].name}`, 3500)
      sofia.busyUntil = this.s.time + 6000
    }
  }

  private nearDesk(id: AgentId): Spot {
    const h = AGENT_BY_ID[id].home
    return { x: h.x - 12, y: h.y + 26, room: h.room }
  }

  private goTo(a: AgentRuntime, to: Spot) { a.path = planPath(a.pos, a.room, to) }

  private say(id: AgentId, text: string, ms: number) { const a = this.s.agents[id]; a.bubble = text; a.bubbleUntil = this.s.time + ms }

  private spend(id: AgentId, tokens: number) {
    const a = this.s.agents[id]
    a.tokens += tokens; a.calls += Math.max(1, Math.round(tokens / 2500)); a.cost += tokens * PRICE_PER_TOKEN
  }

  private emit(agent: AgentId | 'voce', kind: EventKind, text: string) {
    this.s.events.unshift({ id: this.nextId++, at: this.s.time, agent, kind, text })
    if (this.s.events.length > 300) this.s.events.length = 300
  }

  private addApproval(agent: AgentId, kind: Approval['kind'], title: string, body: string, lead?: Lead) {
    this.s.approvals.push({ id: this.nextId++, agent, kind, title, body, lead, createdAt: this.s.time })
    this.emit(agent, 'approval', `Pediu sua aprovação: ${title}`)
    this.toast(agent, `${AGENT_BY_ID[agent].name} precisa de você: ${title}`)
  }

  private toast(agent: AgentId, text: string) {
    const id = this.nextId++
    this.s.toasts.push({ id, agent, text })
    setTimeout(() => { this.s.toasts = this.s.toasts.filter((t) => t.id !== id); this.notify() }, 5000)
  }

  private later(ms: number, run: () => void) { this.pending.push({ at: this.s.time + ms, run }) }

  private replyFor(agent: AgentId, text: string) {
    const base: Record<AgentId, string> = {
      sofia: 'Combinado, vou repassar isso para a equipe.',
      rafa: 'Fechado! Vou ajustar a minha busca.',
      bia: 'Pode deixar, aplico isso nas próximas mensagens.',
      leo: 'Combinado, te aviso assim que alguém responder.',
      carla: 'Ok, sigo assim nas próximas propostas.',
      duda: 'Boa ideia! Já uso isso nos próximos sites.',
    }
    return `${base[agent]} (Anotei: “${text.length > 60 ? text.slice(0, 57) + '…' : text}”.) — resposta simulada; a IA real entra na fase 2.`
  }
}
