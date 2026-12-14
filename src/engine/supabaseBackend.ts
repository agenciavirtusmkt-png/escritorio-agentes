import type { RealtimeChannel } from '@supabase/supabase-js'
import { AGENTS, AGENT_BY_ID } from '../data/agents'
import { LOUNGE_SPOTS, MEETING_SEATS, RECEPTION_SPOTS, planPath } from '../data/office'
import type { AgentId, AgentRuntime, Approval, EventKind, LeadRow, LeadStage, MeetingOptions, MeetingState, Settings, TeamLine, Spot, Status, WhatsappStatus, WorldState } from '../types'
import type { AgentBackend } from './backend'
import { supabase } from './supabaseClient'
import { speak, speakChat } from './voice'

const WALK_SPEED = 48
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
const BREAK_LINES = ['☕ Pausa para um café', 'Vou pegar uma água', '🍪 Lanchinho rápido', 'Esticando as pernas', 'Papo rápido na copa']
const DESK_LINES = ['De volta ao trabalho', 'Pensando nos próximos leads', 'Revisando minhas anotações', 'Organizando a fila', 'Bora!']
const ORDER: AgentId[] = AGENTS.map((a) => a.id)
const isAgent = (x: unknown): x is AgentId => typeof x === 'string' && (ORDER as string[]).includes(x)

// Formato das linhas do banco
interface AgentRow { id: string; status: Status; now: string; tokens: number; calls: number; cost_usd: number | string }
interface EventRow { id: number; agent_id: string | null; kind: EventKind | 'error'; text: string; created_at: string }
interface ApprovalRow { id: number; agent_id: string; kind: Approval['kind']; title: string; body: string; status: string; created_at: string; lead_id: number | null }
interface LeadDb { id: number; business: string; niche: string | null; city: string | null; phone: string | null; stage: LeadStage; last_reply: string | null; proposal: string | null; site_draft?: string | null; updated_at: string; rating: number | null; reviews: number | null; maps_url: string | null }
const LEAD_COLS = 'id,business,niche,city,phone,stage,last_reply,proposal,updated_at,site_draft,rating,reviews,maps_url'
interface MessageRow { id: number; agent_id: string; sender: 'voce' | 'agent'; text: string; created_at: string }
interface TeamRow { id: number; speaker: string; text: string; topic: string | null; created_at: string }
interface MeetingRow { id: number; kind: MeetingState['kind']; started_at: string; ended_at: string | null; participants: string[] | null; place: 'reuniao' | 'sala' | null }
interface LineRow { id: number; meeting_id: number; speaker: string; text: string; created_at: string }

// Etapas do funil: um lead que chegou numa etapa conta também nas anteriores.
const STAGE_ORDER = ['prospected', 'contacted', 'replied', 'meeting', 'proposal', 'sold'] as const
const STAGE_RANK: Record<string, number> = { prospected: 0, qualified: 0, discarded: 0, contacted: 1, replied: 2, meeting: 3, proposal: 4, sold: 5, delivered: 5, lost: 4 }

/** Backend real: lê e escreve no Supabase e recebe mudanças em tempo real. */
export class SupabaseBackend implements AgentBackend {
  readonly mode = 'live' as const
  private s: WorldState
  private listeners = new Set<() => void>()
  private channel: RealtimeChannel | null = null
  private meetingId: number | null = null
  private toastSeq = 1
  private working = false
  private again = false
  private timer: ReturnType<typeof setInterval> | null = null

  constructor() {
    const agents = {} as Record<AgentId, AgentRuntime>
    for (const d of AGENTS) {
      agents[d.id] = { id: d.id, status: 'idle', now: 'Carregando…', pos: { x: d.home.x, y: d.home.y }, room: d.home.room, path: [], bubble: '', bubbleUntil: 0, tokens: 0, calls: 0, cost: 0, busyUntil: 0, task: null }
    }
    this.s = {
      time: Date.now(), speed: 1, paused: false, agents, events: [], approvals: [],
      chats: Object.fromEntries(ORDER.map((id) => [id, []])) as unknown as WorldState['chats'],
      funnel: { prospected: 0, contacted: 0, replied: 0, meetings: 0, proposals: 0, sales: 0 },
      leadQueue: Object.fromEntries(ORDER.map((id) => [id, []])) as unknown as WorldState['leadQueue'],
      meeting: null, toasts: [], leads: [], settings: null, teamChat: [],
    }
  }

  /** Carrega tudo e liga o tempo real. Devolve false se a conta não for a dona do escritório. */
  async start(): Promise<boolean> {
    const [ag, ev, ap, ms, ld, mt] = await Promise.all([
      supabase.from('agents').select('id,status,now,tokens,calls,cost_usd'),
      supabase.from('events').select('id,agent_id,kind,text,created_at').order('created_at', { ascending: false }).limit(200),
      supabase.from('approvals').select('id,agent_id,kind,title,body,status,created_at,lead_id').eq('status', 'pending').order('created_at'),
      supabase.from('messages').select('id,agent_id,sender,text,created_at').order('created_at').limit(500),
      supabase.from('leads').select(LEAD_COLS).order('updated_at', { ascending: false }),
      supabase.from('meetings').select('id,kind,started_at,ended_at,participants,place').is('ended_at', null).order('started_at', { ascending: false }).limit(1),
    ])
    if (ag.error) throw ag.error
    if (!ag.data || ag.data.length === 0) return false
    for (const r of ag.data as AgentRow[]) this.applyAgent(r, true)
    this.s.events = ((ev.data ?? []) as EventRow[]).map((r) => this.toEvent(r))
    this.s.approvals = ((ap.data ?? []) as ApprovalRow[]).map((r) => this.toApproval(r))
    for (const r of (ms.data ?? []) as MessageRow[]) this.pushMessage(r)
    this.setLeads((ld.data ?? []) as LeadDb[])
    await this.loadSettings()
    const tc = await supabase.from('team_chat').select('id,speaker,text,topic,created_at').order('created_at', { ascending: false }).limit(40)
    this.s.teamChat = ((tc.data ?? []) as TeamRow[]).filter((r) => isAgent(r.speaker)).map((r) => this.toTeam(r)).reverse()
    const open = (mt.data ?? [])[0] as MeetingRow | undefined
    if (open) await this.loadMeeting(open)

    this.channel = supabase.channel(`escritorio-${Date.now()}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agents' }, (p) => { if (p.new && 'id' in p.new) this.applyAgent(p.new as AgentRow, false); this.notify() })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events' }, (p) => { this.onEvent(p.new as EventRow) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'approvals' }, (p) => { this.onApproval(p.new as ApprovalRow) })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => { const r = p.new as MessageRow; this.pushMessage(r); if (r.sender === 'agent' && isAgent(r.agent_id)) speakChat(r.agent_id, r.text); this.notify() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, () => { void this.refreshFunnel() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meetings' }, (p) => { void this.onMeeting(p.new as MeetingRow) })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'meeting_lines' }, (p) => { this.onLine(p.new as LineRow) })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'team_chat' }, (p) => { this.onTeam(p.new as TeamRow) })
      .subscribe()
    this.timer = setInterval(() => this.kick(), 60000)
    this.kick()
    this.notify()
    return true
  }

  stop() {
    if (this.channel) void supabase.removeChannel(this.channel)
    if (this.timer) clearInterval(this.timer)
  }

  /** Pede uma rodada de trabalho aos agentes (função "agentes" no Supabase). */
  kick() {
    if (this.working) { this.again = true; return }
    this.working = true
    void supabase.functions.invoke('agentes', { body: {} }).then(({ data, error }) => {
      this.working = false
      if (error) console.warn('Rodada dos agentes falhou', error)
      const done = (data as { done?: string[] } | null)?.done ?? []
      if (this.again || done.length >= 6) { this.again = false; this.kick() }
    })
  }

  async addLeads(text: string) {
    const rows = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [business, niche, city, instagram, website] = l.split(/[;\t]/).map((x) => x?.trim() || null)
      return { business: business ?? l, niche, city, instagram, website }
    }).filter((r) => r.business)
    if (!rows.length) return 0
    const r = await supabase.from('leads').insert(rows)
    if (r.error) { this.fail('Não consegui cadastrar os leads', r.error.message); return 0 }
    this.kick()
    return rows.length
  }

  // ---------- AgentBackend ----------
  getState() { return this.s }
  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private notify() { this.listeners.forEach((f) => f()) }
  setSpeed() {}
  togglePause() {}

  step(dtMs: number) {
    this.s.time = Date.now()
    this.runRoutine(this.s.time)
    for (const id of ORDER) {
      const a = this.s.agents[id]
      let budget = (WALK_SPEED * dtMs) / 1000
      while (budget > 0 && a.path.length) {
        const t = a.path[0]
        const dx = t.x - a.pos.x, dy = t.y - a.pos.y, dist = Math.hypot(dx, dy)
        if (dist <= budget) { a.pos = { x: t.x, y: t.y }; a.room = t.room; a.path.shift(); budget -= dist }
        else { a.pos = { x: a.pos.x + (dx / dist) * budget, y: a.pos.y + (dy / dist) * budget }; budget = 0 }
      }
      if (a.bubble && a.bubbleUntil < this.s.time) a.bubble = ''
    }
  }

  sendMessage(agent: AgentId, text: string) {
    const t = text.trim()
    if (!t) return
    void (async () => {
      const r = await supabase.from('messages').insert({ agent_id: agent, sender: 'voce', text: t })
      if (r.error) return this.fail('Não consegui enviar a mensagem', r.error.message)
      await supabase.from('tasks').insert({ agent_id: agent, kind: 'instruction', input: { text: t } })
      this.kick()
    })()
  }

  approve(id: number) { this.resolve(id, 'approved') }
  requestChange(id: number) { this.resolve(id, 'change_requested') }

  private resolve(id: number, status: 'approved' | 'change_requested') {
    this.s.approvals = this.s.approvals.filter((a) => a.id !== id)
    this.notify()
    void supabase.from('approvals').update({ status, resolved_at: new Date().toISOString() }).eq('id', id).then((r) => {
      if (r.error) this.fail('Não consegui registrar sua resposta', r.error.message)
      else this.kick()
    })
  }

  startMeeting(kind: MeetingState['kind'], opts: MeetingOptions = {}) {
    if (this.s.meeting) return
    const participants = opts.participants?.length ? ORDER.filter((id) => opts.participants!.includes(id)) : [...ORDER]
    const place = opts.place ?? 'reuniao'
    const first = opts.firstLine?.trim()
    this.s.meeting = { kind, participants, place, startedAt: Date.now(), lines: first ? [{ who: 'voce', text: first }] : [], speaking: null, decisions: [] }
    this.sendParticipants()
    this.notify()
    const all = participants.length === ORDER.length
    void supabase.from('meetings').insert({ kind, participants: all ? null : participants, place }).select('id').single().then(async (r) => {
      if (r.error) return this.fail('Não consegui abrir a reunião', r.error.message)
      this.meetingId = (r.data as { id: number }).id
      if (first) await supabase.from('meeting_lines').insert({ meeting_id: this.meetingId, speaker: 'voce', text: first })
      this.kick()
    })
  }

  sayInMeeting(text: string) {
    const t = text.trim()
    if (!t || !this.meetingId) return
    void supabase.from('meeting_lines').insert({ meeting_id: this.meetingId, speaker: 'voce', text: t }).then(() => this.kick())
  }

  endMeeting() {
    const id = this.meetingId
    this.s.meeting = null
    this.meetingId = null
    for (const a of Object.values(this.s.agents)) { this.backToDesk(a); this.placeFor(a) }
    this.notify()
    if (id) void supabase.from('meetings').update({ ended_at: new Date().toISOString() }).eq('id', id).then(() => this.kick())
  }

  // ---------- Tempo real ----------
  private applyAgent(r: AgentRow, initial: boolean) {
    if (!isAgent(r.id)) return
    const a = this.s.agents[r.id]
    const changed = a.status !== r.status
    a.status = r.status; a.now = r.now || 'Sem tarefa no momento'
    a.tokens = Number(r.tokens) || 0; a.calls = r.calls || 0; a.cost = Number(r.cost_usd) || 0
    if (initial) { const spot = this.spotFor(a); a.pos = { x: spot.x, y: spot.y }; a.room = spot.room; a.path = [] }
    else if (changed && !this.inMeeting(a.id)) this.placeFor(a)
  }

  private onEvent(r: EventRow) {
    const e = this.toEvent(r)
    this.s.events.unshift(e)
    if (this.s.events.length > 300) this.s.events.length = 300
    if (isAgent(e.agent) && e.kind !== 'idle') { const a = this.s.agents[e.agent]; a.bubble = e.text.length > 40 ? e.text.slice(0, 38) + '…' : e.text; a.bubbleUntil = Date.now() + 3500 }
    this.notify()
  }

  private onApproval(r: ApprovalRow) {
    if (!r || !r.id) return
    this.s.approvals = this.s.approvals.filter((a) => a.id !== r.id)
    if (r.status === 'pending') {
      const ap = this.toApproval(r)
      this.s.approvals.push(ap)
      if (isAgent(r.agent_id)) this.toast(r.agent_id, `${AGENT_BY_ID[r.agent_id].name} precisa de você: ${r.title}`)
    }
    this.notify()
  }

  private async onMeeting(r: MeetingRow) {
    if (!r) return
    if (r.ended_at) { if (this.meetingId === r.id || this.s.meeting) { this.s.meeting = null; this.meetingId = null; for (const a of Object.values(this.s.agents)) { this.backToDesk(a); this.placeFor(a) } } }
    else if (!this.meetingId) await this.loadMeeting(r)
    this.notify()
  }

  private onLine(r: LineRow) {
    if (!this.s.meeting || r.meeting_id !== this.meetingId) return
    const who = r.speaker === 'voce' ? 'voce' : isAgent(r.speaker) ? r.speaker : null
    if (!who) return
    this.s.meeting.lines.push({ who, text: r.text })
    this.s.meeting.speaking = who === 'voce' ? null : who
    this.notify()
    if (who !== 'voce') { speak(who, r.text); this.kick() }
  }

  private async loadMeeting(m: MeetingRow) {
    this.meetingId = m.id
    const participants = m.participants?.length ? ORDER.filter((id) => m.participants!.includes(id)) : [...ORDER]
    const meeting: MeetingState = { kind: m.kind, participants, place: m.place ?? 'reuniao', startedAt: Date.parse(m.started_at), lines: [], speaking: null, decisions: [] }
    this.s.meeting = meeting
    const r = await supabase.from('meeting_lines').select('speaker,text').eq('meeting_id', m.id).order('created_at')
    for (const l of (r.data ?? []) as { speaker: string; text: string }[]) {
      const who = l.speaker === 'voce' ? 'voce' : isAgent(l.speaker) ? l.speaker : null
      if (who) meeting.lines.push({ who, text: l.text })
    }
    this.sendParticipants()
  }

  private async refreshFunnel() {
    const r = await supabase.from('leads').select(LEAD_COLS).order('updated_at', { ascending: false })
    if (!r.error) { this.setLeads((r.data ?? []) as LeadDb[]); this.notify() }
  }

  private setLeads(rows: LeadDb[]) {
    this.s.leads = rows.map((l): LeadRow => ({ id: l.id, business: l.business, niche: l.niche, city: l.city, phone: l.phone, stage: l.stage, lastReply: l.last_reply, proposal: l.proposal, hasSite: !!l.site_draft, updatedAt: Date.parse(l.updated_at), rating: l.rating === null ? null : Number(l.rating), reviews: l.reviews, mapsUrl: l.maps_url }))
    this.computeFunnel(rows.map((x) => x.stage))
  }

  private async loadSettings() {
    const r = await supabase.from('settings').select('agency_name,offer,price,delivery_days,whatsapp_enabled,daily_send_limit,addon,routines_enabled,work_start,work_end,work_days,daily_outreach,prospect_per_hour').eq('id', 1).maybeSingle()
    const d = r.data
    if (d) this.s.settings = {
      agencyName: d.agency_name, offer: d.offer, price: d.price, deliveryDays: d.delivery_days, whatsappEnabled: d.whatsapp_enabled, dailySendLimit: d.daily_send_limit,
      addon: d.addon ?? '', routinesEnabled: d.routines_enabled ?? true, workStart: d.work_start ?? 8, workEnd: d.work_end ?? 18, workDays: d.work_days ?? [1, 2, 3, 4, 5],
      dailyOutreach: d.daily_outreach ?? 15, prospectPerHour: d.prospect_per_hour ?? 5,
    }
  }

  async setLeadStage(id: number, stage: LeadStage, extra?: { lastReply?: string; phone?: string }) {
    const patch: Record<string, unknown> = { stage }
    if (extra?.lastReply !== undefined) patch.last_reply = extra.lastReply
    if (extra?.phone !== undefined) patch.phone = extra.phone
    const r = await supabase.from('leads').update(patch).eq('id', id)
    if (r.error) { this.fail('Não consegui mover o lead', r.error.message); return false }
    await this.refreshFunnel()
    this.kick()
    return true
  }

  async searchLeads(niche: string, city: string, limit: number) {
    const r = await supabase.from('tasks').insert({ agent_id: 'rafa', kind: 'prospect', input: { niche, city, limit } })
    if (r.error) { this.fail('Não consegui pedir a busca ao Rafa', r.error.message); return false }
    this.kick()
    return true
  }

  async whatsapp(action: 'whatsapp_status' | 'whatsapp_connect'): Promise<WhatsappStatus & { detail?: unknown }> {
    const { data, error } = await supabase.functions.invoke('agentes', { body: { action } })
    if (error) return { configured: false, error: 'Não consegui falar com o servidor.' }
    return data as WhatsappStatus
  }

  async getSiteDraft(leadId: number) {
    const r = await supabase.from('leads').select('site_draft').eq('id', leadId).maybeSingle()
    return (r.data?.site_draft as string | null) ?? ''
  }

  async saveSettings(x: Settings) {
    const r = await supabase.from('settings').update({
      agency_name: x.agencyName, offer: x.offer, price: x.price, delivery_days: x.deliveryDays, whatsapp_enabled: x.whatsappEnabled, daily_send_limit: x.dailySendLimit,
      addon: x.addon, routines_enabled: x.routinesEnabled, work_start: x.workStart, work_end: x.workEnd, work_days: x.workDays, daily_outreach: x.dailyOutreach, prospect_per_hour: x.prospectPerHour,
    }).eq('id', 1)
    if (r.error) { this.fail('Não consegui salvar as configurações', r.error.message); return false }
    this.s.settings = { ...x }
    this.notify()
    return true
  }

  private computeFunnel(stages: string[]) {
    const counts = [0, 0, 0, 0, 0, 0]
    for (const st of stages) { const rank = STAGE_RANK[st] ?? 0; for (let i = 0; i <= rank && i < STAGE_ORDER.length; i++) counts[i]++ }
    const [prospected, contacted, replied, meetings, proposals, sales] = counts
    this.s.funnel = { prospected, contacted, replied, meetings, proposals, sales }
  }

  // ---------- Onde cada personagem fica ----------
  private inMeeting(id: AgentId) { return !!this.s.meeting?.participants.includes(id) }

  private spotFor(a: AgentRuntime): Spot {
    const i = ORDER.indexOf(a.id)
    const m = this.s.meeting
    if (m && m.participants.includes(a.id)) {
      return m.place === 'sala' ? RECEPTION_SPOTS[m.participants.indexOf(a.id) % RECEPTION_SPOTS.length] : MEETING_SEATS[i]
    }
    const home = AGENT_BY_ID[a.id].home
    if (a.status === 'working') return home
    // Esperando sua aprovação: vai até a sua sala (se você não estiver conversando com alguém lá)
    if (a.status === 'waiting' && m?.place !== 'sala') {
      const waiting = ORDER.filter((id) => this.s.agents[id].status === 'waiting' && !this.inMeeting(id))
      return RECEPTION_SPOTS[Math.max(0, waiting.indexOf(a.id)) % RECEPTION_SPOTS.length]
    }
    // Sem tarefa: fica na própria mesa pensando; de vez em quando faz uma pausa na copa
    const r = this.routine[a.id]
    if (r && r.breakUntil > Date.now()) return LOUNGE_SPOTS[i % LOUNGE_SPOTS.length]
    return home
  }

  private placeFor(a: AgentRuntime) { a.path = planPath(a.pos, a.room, this.spotFor(a)) }

  private sendParticipants() { for (const id of this.s.meeting?.participants ?? []) this.placeFor(this.s.agents[id]) }

  // ---------- Rotina: mesa, pausas na copa, volta ao trabalho ----------
  private routine = Object.fromEntries(ORDER.map((id) => [id, { breakUntil: 0, nextBreakAt: Date.now() + rand(15, 120) * 1000, onBreak: false }])) as Record<AgentId, { breakUntil: number; nextBreakAt: number; onBreak: boolean }>

  private backToDesk(a: AgentRuntime) {
    const r = this.routine[a.id]
    r.breakUntil = 0; r.onBreak = false; r.nextBreakAt = Date.now() + rand(60, 180) * 1000
  }

  private runRoutine(now: number) {
    for (const id of ORDER) {
      const a = this.s.agents[id]
      const r = this.routine[id]
      if (this.inMeeting(id) || a.status !== 'idle') { if (r.onBreak) this.backToDesk(a); continue }
      if (!r.onBreak && now >= r.nextBreakAt) {
        r.onBreak = true
        r.breakUntil = now + rand(20, 45) * 1000
        this.placeFor(a)
        this.say(a, pick(BREAK_LINES))
      } else if (r.onBreak && now >= r.breakUntil) {
        r.onBreak = false
        r.nextBreakAt = now + rand(60, 180) * 1000
        this.placeFor(a)
        this.say(a, pick(DESK_LINES))
      }
    }
  }

  private say(a: AgentRuntime, text: string) { a.bubble = text; a.bubbleUntil = Date.now() + 3500 }

  // ---------- Conversões ----------
  private toEvent(r: EventRow) {
    const kind: EventKind = r.kind === 'error' ? 'approval' : r.kind
    return { id: r.id, at: Date.parse(r.created_at), agent: isAgent(r.agent_id) ? r.agent_id : ('voce' as const), kind, text: r.text }
  }

  private toTeam(r: TeamRow): TeamLine { return { id: r.id, speaker: r.speaker as AgentId, text: r.text, topic: r.topic, at: Date.parse(r.created_at) } }

  private onTeam(r: TeamRow) {
    if (!r || !isAgent(r.speaker)) return
    const line = this.toTeam(r)
    this.s.teamChat.push(line)
    if (this.s.teamChat.length > 60) this.s.teamChat.splice(0, this.s.teamChat.length - 60)
    this.say(this.s.agents[line.speaker], line.text.length > 40 ? line.text.slice(0, 38) + '…' : line.text)
    this.notify()
  }

  private toApproval(r: ApprovalRow): Approval {
    return { id: r.id, agent: isAgent(r.agent_id) ? r.agent_id : 'sofia', kind: r.kind, title: r.title, body: r.body, leadId: r.lead_id ?? undefined, createdAt: Date.parse(r.created_at) }
  }

  private pushMessage(r: MessageRow) {
    if (!isAgent(r.agent_id)) return
    const list = this.s.chats[r.agent_id]
    if (list.some((m) => m.at === Date.parse(r.created_at) && m.text === r.text)) return
    list.push({ from: r.sender === 'voce' ? 'voce' : r.agent_id, text: r.text, at: Date.parse(r.created_at) })
  }

  private toast(agent: AgentId, text: string) {
    const id = this.toastSeq++
    this.s.toasts.push({ id, agent, text })
    setTimeout(() => { this.s.toasts = this.s.toasts.filter((t) => t.id !== id); this.notify() }, 5000)
  }

  private fail(title: string, detail: string) {
    console.error(title, detail)
    this.toast('sofia', `${title}. Tente de novo em instantes.`)
    this.notify()
  }
}
