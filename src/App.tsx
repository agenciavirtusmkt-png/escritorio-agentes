import { useEffect, useRef, useState } from 'react'
import { Login } from './components/Login'
import { SettingsDialog } from './components/SettingsDialog'
import { MeetingRoom } from './components/MeetingRoom'
import { NewMeetingDialog } from './components/NewMeetingDialog'
import { TrainingDialog } from './components/TrainingDialog'
import { ApprovalsDrawer, Header, Office, Toasts } from './components/Office'
import { Simulator } from './engine/simulator'
import { SupabaseBackend } from './engine/supabaseBackend'
import { supabase } from './engine/supabaseClient'
import { backend, setBackend } from './engine/world'
import type { AgentId } from './types'

type Gate = 'checking' | 'signedOut' | 'live' | 'demo'

export default function App() {
  const [gate, setGate] = useState<Gate>('checking')
  const [notice, setNotice] = useState('')
  const [view, setView] = useState<'office' | 'meeting'>('office')
  const [selected, setSelected] = useState<AgentId>('rafa')
  const [drawer, setDrawer] = useState(false)
  const [settings, setSettings] = useState(false)
  const live = useRef<SupabaseBackend | null>(null)

  useEffect(() => {
    let starting = false
    const goLive = async () => {
      // O Supabase pode avisar o login duas vezes; só abre o escritório uma vez.
      if (starting || live.current) return
      starting = true
      const b = new SupabaseBackend()
      try {
        let ok: boolean
        try { ok = await b.start() } catch (e) {
          console.warn('Primeira tentativa de carregar falhou, tentando de novo', e)
          b.stop(); await new Promise((r) => setTimeout(r, 1500)); ok = await b.start()
        }
        if (!ok) {
          await supabase.auth.signOut()
          setNotice('Esta conta ainda não está liberada como dona do escritório.')
          setGate('signedOut'); return
        }
        live.current = b
        setBackend(b)
        setGate('live')
      } catch (e) {
        console.error('Falha ao carregar o escritório', e)
        b.stop()
        setNotice('Não consegui carregar os dados agora. Tente entrar de novo.')
        setGate('signedOut')
      } finally {
        starting = false
      }
    }
    supabase.auth.getSession().then(({ data }) => { if (data.session) void goLive(); else setGate('signedOut') })
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') void goLive()
      if (event === 'SIGNED_OUT') { live.current?.stop(); live.current = null; setBackend(new Simulator()); setGate('signedOut') }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const [newMeeting, setNewMeeting] = useState(false)
  const [training, setTraining] = useState(false)
  // Reunião já aberta: volta para ela; senão, escolhe quem participa
  const openMeeting = () => { if (backend.getState().meeting) setView('meeting'); else setNewMeeting(true) }
  const callToRoom = (id: AgentId, firstLine?: string) => {
    if (!backend.getState().meeting) backend.startMeeting('livre', { participants: [id], place: 'sala', firstLine })
    setView('meeting')
  }

  if (gate === 'checking') return <div className="login-wrap"><div className="hint">Carregando…</div></div>
  if (gate === 'signedOut') return <Login notice={notice} onDemo={() => { setBackend(new Simulator()); setGate('demo') }} />

  return (
    <div className="app">
      <Header
        onMeeting={openMeeting}
        onApprovals={() => setDrawer(true)}
        onSettings={() => setSettings(true)}
        onTraining={() => setTraining(true)}
        onAccount={() => { if (gate === 'live') void supabase.auth.signOut(); else setGate('signedOut') }}
      />
      {view === 'office' ? <Office selected={selected} onSelect={setSelected} onCall={callToRoom} /> : <MeetingRoom onLeave={() => setView('office')} />}
      {newMeeting && <NewMeetingDialog onClose={() => setNewMeeting(false)} onStarted={() => { setNewMeeting(false); setView('meeting') }} />}
      {drawer && <ApprovalsDrawer onClose={() => setDrawer(false)} />}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
      {training && <TrainingDialog onClose={() => setTraining(false)} />}
      <Toasts />
    </div>
  )
}
