import { useEffect, useState } from 'react'
import { AGENTS, AGENT_BY_ID } from '../data/agents'
import { deleteManual, listManuals, saveManual } from '../engine/officeData'
import type { Manual } from '../engine/officeData'
import type { AgentId } from '../types'

type Tab = 'equipe' | AgentId

/** Treinamento: os manuais que cada agente consulta antes de agir. Você edita e eles passam a seguir na hora. */
export function TrainingDialog({ onClose, start = 'equipe' }: { onClose: () => void; start?: Tab }) {
  const [tab, setTab] = useState<Tab>(start)
  const [all, setAll] = useState<Manual[] | null>(null)
  const [msg, setMsg] = useState('')
  const reload = async () => setAll(await listManuals())
  useEffect(() => { void reload() }, [])

  const list = (all ?? []).filter((m) => (tab === 'equipe' ? !m.agentId : m.agentId === tab))
  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="drawer wide" role="dialog" aria-label="Treinamento da equipe" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 className="px" style={{ margin: 0, fontSize: 11 }}>Treinamento da equipe</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
        </div>
        <p className="hint" style={{ margin: 0 }}>Estes manuais são o conhecimento da equipe. Os da equipe toda valem para todos; cada agente também tem o seu. Edite à vontade: eles passam a seguir no próximo trabalho.</p>
        <div className="chips" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'equipe'} className={`chip${tab === 'equipe' ? ' on' : ''}`} onClick={() => setTab('equipe')}>Equipe toda</button>
          {AGENTS.map((a) => <button key={a.id} type="button" role="tab" aria-selected={tab === a.id} className={`chip${tab === a.id ? ' on' : ''}`} onClick={() => setTab(a.id)}>{a.name}</button>)}
        </div>
        {all === null ? <div className="hint">Carregando…</div> : (
          <>
            {list.map((m) => <ManualEditor key={m.id} m={m} onSaved={(ok) => { setMsg(ok ? 'Salvo!' : 'Não consegui salvar.'); void reload() }} />)}
            {list.length === 0 && <div className="hint">Nenhum manual aqui ainda.</div>}
            <ManualEditor key={`novo-${tab}`} m={{ id: 0, agentId: tab === 'equipe' ? null : tab, title: '', body: '', sort: 0 }} isNew onSaved={(ok) => { setMsg(ok ? 'Adicionado!' : 'Não consegui adicionar.'); void reload() }} />
          </>
        )}
        {msg && <div className="hint" role="status">{msg}</div>}
      </div>
    </div>
  )
}

function ManualEditor({ m, isNew, onSaved }: { m: Manual; isNew?: boolean; onSaved: (ok: boolean) => void }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState(m.title)
  const [body, setBody] = useState(m.body.trim())
  const [busy, setBusy] = useState(false)
  const who = m.agentId ? AGENT_BY_ID[m.agentId].name : 'a equipe toda'
  if (!open) {
    return (
      <button type="button" className={isNew ? 'btn btn-ghost' : 'manual-row'} onClick={() => setOpen(true)}>
        {isNew ? `+ Novo ensinamento para ${who}` : <><b>{m.title}</b><small>{m.body.trim().slice(0, 110)}…</small></>}
      </button>
    )
  }
  const save = async () => {
    if (!title.trim() || !body.trim()) return
    setBusy(true)
    const ok = await saveManual({ id: isNew ? undefined : m.id, agentId: m.agentId, title, body })
    setBusy(false)
    if (ok && isNew) { setTitle(''); setBody('') }
    setOpen(false)
    onSaved(ok)
  }
  const remove = async () => {
    if (!window.confirm(`Apagar “${m.title}”? A equipe deixa de seguir este manual.`)) return
    onSaved(await deleteManual(m.id))
  }
  return (
    <div className="box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label className="field">Título<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Como responder quem pede desconto" /></label>
      <label className="field">O que a equipe precisa saber<textarea className="input" rows={12} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Escreva como explicaria para um funcionário novo." /></label>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-green" disabled={busy || !title.trim() || !body.trim()} onClick={() => void save()}>{busy ? 'Salvando…' : 'Salvar'}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancelar</button>
        {!isNew && <button type="button" className="btn btn-danger" style={{ marginLeft: 'auto' }} onClick={() => void remove()}>Apagar</button>}
      </div>
    </div>
  )
}
