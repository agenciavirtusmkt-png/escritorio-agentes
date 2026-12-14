import { useState } from 'react'
import { backend, useWorld } from '../engine/world'
import type { Settings, WhatsappStatus } from '../types'

const EMPTY: Settings = {
  agencyName: '', offer: '', price: '', deliveryDays: 2, whatsappEnabled: false, dailySendLimit: 25,
  addon: '', routinesEnabled: true, workStart: 8, workEnd: 18, workDays: [1, 2, 3, 4, 5], dailyOutreach: 15, prospectPerHour: 5,
}
const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

/** Dados da agência (usados pela Carla) e envio pelo WhatsApp. */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const w = useWorld()
  const [form, setForm] = useState<Settings>(w.settings ?? EMPTY)
  const [msg, setMsg] = useState('')
  const [wa, setWa] = useState<WhatsappStatus | null>(null)
  const [waBusy, setWaBusy] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const days = Number(form.deliveryDays)
    const limit = Number(form.dailySendLimit)
    if (!form.agencyName.trim() || !form.offer.trim() || !days || days < 1) { setMsg('Preencha nome, oferta e um prazo de pelo menos 1 dia.'); return }
    if (!limit || limit < 1 || limit > 200) { setMsg('O limite diário de envios precisa ficar entre 1 e 200.'); return }
    if (form.workEnd <= form.workStart) { setMsg('O fim do expediente precisa ser depois do início.'); return }
    const ok = await backend.saveSettings({ ...form, deliveryDays: days, dailySendLimit: limit, dailyOutreach: Number(form.dailyOutreach), prospectPerHour: Number(form.prospectPerHour), workStart: Number(form.workStart), workEnd: Number(form.workEnd) })
    setMsg(ok ? 'Salvo!' : 'Não consegui salvar. Tente de novo.')
  }

  const check = async (action: 'whatsapp_status' | 'whatsapp_connect') => {
    setWaBusy(true)
    const r = await backend.whatsapp(action)
    if (action === 'whatsapp_connect') {
      const st = await backend.whatsapp('whatsapp_status')
      setWa({ ...st, error: (r as { ok?: boolean }).ok ? undefined : 'Não consegui configurar o recebimento de mensagens.' })
    } else setWa(r)
    setWaBusy(false)
  }

  const waText = !wa ? '' : !wa.configured
    ? 'WhatsApp ainda não configurado.'
    : wa.error ?? (wa.ok ? `Conectado${wa.name ? ` como ${wa.name}` : ''}${wa.status ? ` (${wa.status})` : ''}.` : 'A uazapi não respondeu. Confira a URL e o token.')

  return (
    <div className="drawer-bg" onClick={onClose}>
      <form className="drawer" role="dialog" aria-label="Configurações da agência" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 className="px" style={{ margin: 0, fontSize: 11 }}>Sua agência</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
        </div>
        <p className="hint" style={{ margin: 0 }}>A equipe toda usa estes dados para falar com os clientes e montar propostas.</p>
        <label className="field">Nome da agência<input className="input" value={form.agencyName} onChange={(e) => setForm({ ...form, agencyName: e.target.value })} /></label>
        <label className="field">O que você vende<input className="input" value={form.offer} onChange={(e) => setForm({ ...form, offer: e.target.value })} /></label>
        <label className="field">Preço (como aparece na proposta)<input className="input" placeholder="Ex.: R$ 497 à vista ou 3x de R$ 175" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
        <label className="field">Prazo de entrega (dias, após aprovar a prévia)<input className="input" type="number" min={1} value={form.deliveryDays} onChange={(e) => setForm({ ...form, deliveryDays: Number(e.target.value) })} /></label>
        <label className="field">Adicional<input className="input" placeholder="Ex.: Domínio + hospedagem por 1 ano: R$ 150" value={form.addon} onChange={(e) => setForm({ ...form, addon: e.target.value })} /></label>

        <h3 className="px" style={{ margin: '10px 0 0', fontSize: 9 }}>Rotina da equipe</h3>
        <label className="row" style={{ alignItems: 'center', gap: 10, fontSize: 14 }}>
          <input type="checkbox" style={{ width: 20, height: 20 }} checked={form.routinesEnabled} onChange={(e) => setForm({ ...form, routinesEnabled: e.target.checked })} />
          A equipe trabalha sozinha no expediente
        </label>
        <p className="hint" style={{ margin: 0 }}>No expediente, o Rafa busca empresas a cada hora, a Bia aborda e faz follow-up, e a equipe se alinha. Toda mensagem ainda passa pela sua aprovação.</p>
        <div className="chips" role="group" aria-label="Dias de trabalho">
          {DAYS.map((d, i) => <button key={d} type="button" className={`chip${form.workDays.includes(i) ? ' on' : ''}`} aria-pressed={form.workDays.includes(i)}
            onClick={() => setForm({ ...form, workDays: form.workDays.includes(i) ? form.workDays.filter((x) => x !== i) : [...form.workDays, i].sort() })}>{d}</button>)}
        </div>
        <div className="row">
          <label className="field" style={{ flex: 1 }}>Começa (hora)<input className="input" type="number" min={0} max={23} value={form.workStart} onChange={(e) => setForm({ ...form, workStart: Number(e.target.value) })} /></label>
          <label className="field" style={{ flex: 1 }}>Termina (hora)<input className="input" type="number" min={1} max={24} value={form.workEnd} onChange={(e) => setForm({ ...form, workEnd: Number(e.target.value) })} /></label>
        </div>
        <div className="row">
          <label className="field" style={{ flex: 1 }}>Abordagens novas por dia<input className="input" type="number" min={0} max={100} value={form.dailyOutreach} onChange={(e) => setForm({ ...form, dailyOutreach: Number(e.target.value) })} /></label>
          <label className="field" style={{ flex: 1 }}>Empresas buscadas por hora<input className="input" type="number" min={0} max={20} value={form.prospectPerHour} onChange={(e) => setForm({ ...form, prospectPerHour: Number(e.target.value) })} /></label>
        </div>

        <h3 className="px" style={{ margin: '10px 0 0', fontSize: 9 }}>WhatsApp</h3>
        <label className="row" style={{ alignItems: 'center', gap: 10, fontSize: 14 }}>
          <input type="checkbox" style={{ width: 20, height: 20 }} checked={form.whatsappEnabled} onChange={(e) => setForm({ ...form, whatsappEnabled: e.target.checked })} />
          Enviar pelo WhatsApp quando eu aprovar
        </label>
        <p className="hint" style={{ margin: 0 }}>Desligado, as mensagens aprovadas ficam guardadas. Ligado, só sai o que você aprovar, no horário de trabalho e até o limite do dia (abordagens + follow-ups + respostas).</p>
        <label className="field">Limite de envios por dia<input className="input" type="number" min={1} max={200} value={form.dailySendLimit} onChange={(e) => setForm({ ...form, dailySendLimit: Number(e.target.value) })} /></label>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost" disabled={waBusy} onClick={() => void check('whatsapp_status')}>Verificar conexão</button>
          <button type="button" className="btn btn-ghost" disabled={waBusy} onClick={() => void check('whatsapp_connect')}>Receber respostas no escritório</button>
        </div>
        {waText && <div className="hint" role="status">{waBusy ? 'Verificando…' : waText}</div>}

        <button type="submit" className="btn btn-green">Salvar</button>
        {msg && <div className="hint" role="status">{msg}</div>}
      </form>
    </div>
  )
}
