import { useRef, useState } from 'react'
import { Recorder } from '../engine/voice'

/** Botão "segure para falar": grava enquanto pressionado e entrega o texto transcrito. */
export function PushToTalk({ onText, label = 'Segure para falar', compact = false }: { onText: (text: string) => void; label?: string; compact?: boolean }) {
  const rec = useRef<Recorder | null>(null)
  const [state, setState] = useState<'idle' | 'rec' | 'busy'>('idle')
  const [error, setError] = useState('')

  const start = async () => {
    if (state !== 'idle') return
    setError('')
    try {
      rec.current = new Recorder()
      await rec.current.start()
      setState('rec')
    } catch {
      setError('Não consegui usar o microfone. Libere o acesso no navegador.')
      setState('idle')
    }
  }

  const stop = async () => {
    if (state !== 'rec' || !rec.current) return
    setState('busy')
    try {
      const text = await rec.current.stop()
      if (text) onText(text)
      else setError('Não ouvi nada. Segure o botão enquanto fala.')
    } catch {
      setError('Não consegui entender o áudio. Tente de novo.')
    }
    rec.current = null
    setState('idle')
  }

  const text = state === 'rec' ? 'Gravando… solte para enviar' : state === 'busy' ? 'Transcrevendo…' : label
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <button
        type="button"
        className={`btn ${state === 'rec' ? 'btn-danger' : 'btn-green'}`}
        style={{ touchAction: 'none', userSelect: 'none', minWidth: compact ? 44 : undefined, justifyContent: 'center' }}
        aria-label={label}
        disabled={state === 'busy'}
        onPointerDown={(e) => { e.preventDefault(); void start() }}
        onPointerUp={() => void stop()}
        onPointerLeave={() => void stop()}
        onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); void start() } }}
        onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') void stop() }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" /></svg>
        {!compact && text}
      </button>
      {error && <span role="alert" style={{ fontSize: 12, color: '#ff9a9a' }}>{error}</span>}
    </div>
  )
}
