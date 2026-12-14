import { useState } from 'react'
import { backend, useWorld } from '../engine/world'
import type { Settings, WhatsappStatus } from '../types'

const EMPTY: Settings = { agencyName: '', offer: '', price: '', deliveryDays: 5, whatsappEnabled: false, dailySendLimit: 15 }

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
    const ok = await backend.saveSettings({ ...form, deliveryDays: days, dailySendLimit: limit })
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
    ? 'WhatsApp ainda não configurado no Supabase (faltam UAZAPI_URL e UAZAPI_TOKEN).'
    : wa.error ?? (wa.ok ? `Conectado${wa.name ? ` como ${wa.name}` : ''}${wa.status ? ` (${wa.status})` : ''}.` : 'A uazapi não respondeu. Confira a URL e o token.')

  return (
    <div className="drawer-bg" onClick={onClose}>
      <form className="drawer" role="dialog" aria-label="Configurações da agência" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 className="px" style={{ margin: 0, fontSize: 11 }}>Sua agência</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
        </div>
        <p className="hint" style={{ margin: 0 }}>A Carla usa estes dados nas propostas. Sem preço, ela deixa “[VALOR A DEFINIR]” para você completar.</p>
        <label className="field">Nome da agência<input className="input" value={form.agencyName} onChange={(e) => setForm({ ...form, agencyName: e.target.value })} /></label>
        <label className="field">O que você vende<input className="input" value={form.offer} onChange={(e) => setForm({ ...form, offer: e.target.value })} /></label>
        <label className="field">Preço (como aparece na proposta)<input className="input" placeholder="Ex.: R$ 497 à vista ou 3x de R$ 175" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
        <label className="field">Prazo de entrega (dias úteis)<input className="input" type="number" min={1} value={form.deliveryDays} onChange={(e) => setForm({ ...form, deliveryDays: Number(e.target.value) })} /></label>

        <h3 className="px" style={{ margin: '10px 0 0', fontSize: 9 }}>WhatsApp (uazapi)</h3>
        <label className="row" style={{ alignItems: 'center', gap: 10, fontSize: 14 }}>
          <input type="checkbox" style={{ width: 20, height: 20 }} checked={form.whatsappEnabled} onChange={(e) => setForm({ ...form, whatsappEnabled: e.target.checked })} />
          Enviar pelo WhatsApp quando eu aprovar
        </label>
        <p className="hint" style={{ margin: 0 }}>Desligado, você copia e envia à mão. Ligado, só sai o que você aprovar, até o limite do dia.</p>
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
