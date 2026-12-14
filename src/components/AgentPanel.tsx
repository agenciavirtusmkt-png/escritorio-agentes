import { useEffect, useRef, useState } from 'react'
import { AGENT_BY_ID, STATUS_INFO } from '../data/agents'
import { backend, useWorld } from '../engine/world'
import { person } from '../render/sprites'
import type { AgentId, EventKind } from '../types'
import { ApprovalCard } from './ApprovalCard'
import { setChatAuto, speak, useVoice } from '../engine/voice'
import { PushToTalk } from './PushToTalk'
import { Targets } from './Targets'

export const KIND_COLOR: Record<EventKind, string> = {
  work: '#3ddc84', done: '#3ddc84', handoff: '#7cc4ff', approval: '#ffb020', idle: '#9aa6bd', you: '#ffb020', meeting: '#7cc4ff',
}

export function ago(now: number, at: number) {
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 5) return 'agora'
  if (s < 60) return `há ${s} s`
  return `há ${Math.round(s / 60)} min`
}

export const money = (v: number) => `US$ ${v.toFixed(v < 0.1 ? 3 : 2).replace('.', ',')}`
export const kTokens = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)} mil` : String(n))

export function Avatar({ id }: { id: AgentId }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    g.clearRect(0, 0, 16, 16); g.fillStyle = '#1b2338'; g.fillRect(0, 12, 16, 4)
    person(g, 4, 2, AGENT_BY_ID[id], 0)
  }, [id])
  return <canvas ref={ref} width={16} height={16} className="avatar" aria-hidden="true" />
}

/** Pedido no chat para vir até a sua sala (ex.: "Rafa, vem na minha sala"). */
const CALL_TO_ROOM = /\b(vem|venha|vir|passa|passe|chega|chegue|aparece|apare[çc]a|chamo|chamando)\b[^.?!]{0,30}\b(minha sala|aqui|sala)\b|\bminha sala\b/i

export function AgentPanel({ id, onCall }: { id: AgentId; onCall: (id: AgentId, firstLine?: string) => void }) {
  const world = useWorld()
  const [text, setText] = useState('')
  const a = world.agents[id]
  const def = AGENT_BY_ID[id]
  const st = STATUS_INFO[a.status]
  const events = world.events.filter((e) => e.agent === id).slice(0, 6)
  const approvals = world.approvals.filter((x) => x.agent === id)
  const chat = world.chats[id]
  const msgs = useRef<HTMLDivElement>(null)
  useEffect(() => { msgs.current?.scrollTo(0, msgs.current.scrollHeight) }, [chat.length])

  const send = () => {
    const t = text.trim()
    if (!t) return
    setText('')
    // Chamou para a sala: abre a conversa na sua sala já com o seu pedido
    if (!world.meeting && CALL_TO_ROOM.test(t)) { onCall(id, t); return }
    backend.sendMessage(id, t)
  }
  const inMeeting = !!world.meeting?.participants.includes(id)

  return (
    <aside className="side" aria-label={`Painel de ${def.name}`}>
      <div className="agent-head">
        <Avatar id={id} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <div className="px" style={{ fontSize: 12, color: '#fff' }}>{def.name}</div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>{def.role}</div>
          <span className="pill" style={{ background: st.bg, color: st.fg }}><i style={{ background: st.dot }} />{st.label}</span>
        </div>
      </div>
      <button type="button" className="btn btn-blue" disabled={!!world.meeting} onClick={() => onCall(id)}
        title={world.meeting ? (inMeeting ? `${def.name} já está numa conversa com você` : 'Termine a reunião atual antes de chamar alguém') : `Chamar ${def.name} para conversar na sua sala`}>
        {inMeeting ? `${def.name} está com você` : `Chamar ${def.name} para minha sala`}
      </button>

      <div className="box">
        <div className="px label" style={{ marginBottom: 8 }}>Agora</div>
        <div style={{ fontSize: 14, lineHeight: 1.45, color: '#fff' }}>{a.now}</div>
      </div>

      {approvals.map((ap) => <ApprovalCard key={ap.id} ap={ap} />)}

      {id === 'rafa' && backend.mode === 'live' && <SearchLeads />}
      {id === 'rafa' && backend.mode === 'live' && <AddLeads />}
      {id === 'rafa' && backend.mode === 'live' && <Targets />}

      <div>
        <div className="px label">Linha do tempo</div>
        <div className="timeline">
          {events.length === 0 && <div className="hint">Nada ainda. Os eventos aparecem aqui em tempo real.</div>}
          {events.map((e) => (
            <div className="ev" key={e.id}><i style={{ background: KIND_COLOR[e.kind] }} /><span>{e.text}</span><em>{ago(world.time, e.at)}</em></div>
          ))}
        </div>
      </div>

      <div className="grid3">
        <div className="mini"><small>Ferramentas</small><b>{a.calls}</b></div>
        <div className="mini"><small>Tokens</small><b>{kTokens(a.tokens)}</b></div>
        <div className="mini"><small>Custo</small><b>{money(a.cost)}</b></div>
      </div>

      <div className="chat">
        <div className="chat-head">
          <div className="px label" style={{ marginBottom: 0 }}>Conversa com {def.name}</div>
          {backend.mode === 'live' && <AutoVoice />}
        </div>
        <div className="msgs" ref={msgs}>
          {chat.length === 0 && <div className="hint">Mande uma instrução. Ex.: “foca em clínicas hoje”.</div>}
          {chat.map((m, i) => (
            <div key={i} className={`msg ${m.from === 'voce' ? 'me' : 'them'}`}>
              {m.text}
              {m.from !== 'voce' && backend.mode === 'live' && (
                <button type="button" className="listen" onClick={() => speak(id, m.text, true)} aria-label={`Ouvir ${def.name}`}>▶ Ouvir</button>
              )}
            </div>
          ))}
        </div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); send() }}>
          <label htmlFor="msg" className="sr">Mensagem para {def.name}</label>
          <input id="msg" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Mandar instrução para ${def.name}…`} />
          <button type="submit" className="btn btn-blue" disabled={!text.trim()}>Enviar</button>
        </form>
        {backend.mode === 'live' && <PushToTalk label={`Segure e fale com ${def.name}`} onText={(t) => backend.sendMessage(id, t)} />}
      </div>
    </aside>
  )
}

function AutoVoice() {
  const v = useVoice()
  return (
    <button type="button" className={`chip chip-sm${v.chatAuto ? ' on' : ''}`} aria-pressed={v.chatAuto}
      title={v.chatAuto ? 'As respostas tocam sozinhas. Clique para ouvir só quando apertar ▶ Ouvir.' : 'Clique para as respostas tocarem sozinhas.'}
      onClick={() => setChatAuto(!v.chatAuto)}>
      {v.chatAuto ? '🔊 Voz automática' : '🔈 Voz só ao clicar'}
    </button>
  )
}

function SearchLeads() {
  const [niche, setNiche] = useState('')
  const [city, setCity] = useState('')
  const [limit, setLimit] = useState(10)
  const [msg, setMsg] = useState('')
  const go = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!niche.trim() || !city.trim()) { setMsg('Diga o nicho e a cidade.'); return }
    const ok = await backend.searchLeads(niche.trim(), city.trim(), limit)
    setMsg(ok ? `Pedido enviado. O Rafa vai buscar até ${limit} empresas e analisar cada uma.` : 'Não consegui pedir a busca.')
  }
  return (
    <form className="box" onSubmit={go} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="px label" style={{ marginBottom: 0 }}>Buscar no Google Maps</div>
      <label className="field">O quê<input className="input" placeholder="Ex.: clínica odontológica" value={niche} onChange={(e) => { setNiche(e.target.value); setMsg('') }} /></label>
      <label className="field">Onde<input className="input" placeholder="Ex.: Campinas SP" value={city} onChange={(e) => { setCity(e.target.value); setMsg('') }} /></label>
      <label className="field">Quantas (até 20)<input className="input" type="number" min={1} max={20} value={limit} onChange={(e) => setLimit(Math.min(20, Math.max(1, Number(e.target.value) || 1)))} /></label>
      <button type="submit" className="btn btn-blue">Mandar o Rafa buscar</button>
      {msg && <div className="hint" role="status">{msg}</div>}
    </form>
  )
}

function AddLeads() {
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const n = await backend.addLeads(text)
    setBusy(false)
    if (n) { setText(''); setMsg(`${n} ${n === 1 ? 'lead enviado' : 'leads enviados'} para o Rafa analisar.`) }
    else setMsg('Nenhum lead cadastrado. Confira o formato.')
  }
  return (
    <div className="box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="px label" style={{ marginBottom: 0 }}>Adicionar leads</div>
      <label htmlFor="leads" className="hint">Um por linha: nome; nicho; cidade; instagram; site (se tiver)</label>
      <textarea id="leads" className="input" style={{ minHeight: 90, padding: 10, resize: 'vertical' }} value={text} onChange={(e) => { setText(e.target.value); setMsg('') }} placeholder={'Clínica Sorriso; odontologia; Campinas; @clinicasorriso\nPet Feliz; pet shop; Santos'} />
      <button type="button" className="btn btn-blue" disabled={!text.trim() || busy} onClick={save}>{busy ? 'Enviando…' : 'Enviar para o Rafa'}</button>
      {msg && <div className="hint" role="status">{msg}</div>}
    </div>
  )
}
