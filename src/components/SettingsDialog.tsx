import { useState } from 'react'
import { backend, useWorld } from '../engine/world'

/** Dados da agência que a Carla usa nas propostas. */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const w = useWorld()
  const s = w.settings ?? { agencyName: '', offer: '', price: '', deliveryDays: 5 }
  const [form, setForm] = useState(s)
  const [msg, setMsg] = useState('')
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const days = Number(form.deliveryDays)
    if (!form.agencyName.trim() || !form.offer.trim() || !days || days < 1) { setMsg('Preencha nome, oferta e um prazo de pelo menos 1 dia.'); return }
    const ok = await backend.saveSettings({ ...form, deliveryDays: days })
    setMsg(ok ? 'Salvo! A Carla passa a usar esses dados.' : 'Não consegui salvar. Tente de novo.')
  }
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
        <button type="submit" className="btn btn-green">Salvar</button>
        {msg && <div className="hint" role="status">{msg}</div>}
      </form>
    </div>
  )
}
