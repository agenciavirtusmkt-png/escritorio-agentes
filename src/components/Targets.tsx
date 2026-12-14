import { useEffect, useState } from 'react'
import { addTarget, deleteTarget, listTargets, setTargetActive } from '../engine/officeData'
import type { Target } from '../engine/officeData'

/** Frentes de prospecção do Rafa: ele roda uma por hora no expediente e abre novas quando elas esgotam. */
export function Targets() {
  const [list, setList] = useState<Target[] | null>(null)
  const [niche, setNiche] = useState('')
  const [city, setCity] = useState('Fortaleza, CE')
  const reload = async () => setList(await listTargets())
  useEffect(() => { void reload() }, [])
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!niche.trim() || !city.trim()) return
    if (await addTarget(niche, city)) { setNiche(''); void reload() }
  }
  const active = (list ?? []).filter((t) => t.active).length
  return (
    <details className="box">
      <summary className="px label" style={{ cursor: 'pointer' }}>Frentes de prospecção ({active} ativas)</summary>
      <p className="hint">No expediente, o Rafa busca empresas de uma frente por hora, sempre a que está há mais tempo sem uso. Quando todas rodam, ele abre frentes novas sozinho.</p>
      <div className="targets">
        {(list ?? []).map((t) => (
          <div key={t.id} className={`target${t.active ? '' : ' off'}`}>
            <span><b>{t.niche}</b> · {t.city}<small>{t.found} encontradas{t.lastUsedAt ? '' : ' · ainda não usada'}{t.addedBy === 'rafa' ? ' · criada pelo Rafa' : ''}</small></span>
            <button type="button" className="btn btn-ghost" onClick={() => void setTargetActive(t.id, !t.active).then(reload)}>{t.active ? 'Pausar' : 'Ativar'}</button>
            <button type="button" className="btn btn-ghost" aria-label={`Remover ${t.niche} em ${t.city}`} onClick={() => void deleteTarget(t.id).then(reload)}>✕</button>
          </div>
        ))}
      </div>
      <form className="row" style={{ flexWrap: 'wrap', marginTop: 8 }} onSubmit={add}>
        <label className="sr" htmlFor="tg-n">Nicho</label>
        <input id="tg-n" className="input" style={{ flex: '1 1 140px' }} placeholder="Nicho (ex.: academia)" value={niche} onChange={(e) => setNiche(e.target.value)} />
        <label className="sr" htmlFor="tg-c">Lugar</label>
        <input id="tg-c" className="input" style={{ flex: '1 1 140px' }} placeholder="Bairro, cidade" value={city} onChange={(e) => setCity(e.target.value)} />
        <button type="submit" className="btn btn-blue" disabled={!niche.trim() || !city.trim()}>Adicionar</button>
      </form>
    </details>
  )
}
