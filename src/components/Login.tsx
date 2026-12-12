import { useState } from 'react'
import { supabase } from '../engine/supabaseClient'

export function Login({ onDemo, notice }: { onDemo: () => void; notice?: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) { setError('Preencha o e-mail e a senha.'); return }
    setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : 'Não consegui entrar agora. Tente de novo.')
  }

  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <div className="brand"><div className="brand-mark" aria-hidden="true" /><h1 className="px">Escritório de Agentes</h1></div>
        <p className="hint" style={{ margin: 0 }}>Entre para ver sua equipe trabalhando ao vivo.</p>
        {notice && <div className="approval"><p>{notice}</p></div>}
        <label className="field">E-mail
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} />
        </label>
        <label className="field">Senha
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setError('') }} />
        </label>
        {error && <div role="alert" style={{ color: '#ff9a9a', fontSize: 13 }}>{error}</div>}
        <button type="submit" className="btn btn-green" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" className="btn btn-ghost" onClick={onDemo}>Ver demonstração (agentes simulados)</button>
      </form>
    </div>
  )
}
