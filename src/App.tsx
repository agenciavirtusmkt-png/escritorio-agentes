import { useState } from 'react'
import { MeetingRoom } from './components/MeetingRoom'
import { ApprovalsDrawer, Header, Office, Toasts } from './components/Office'
import { backend } from './engine/world'
import type { AgentId } from './types'

export default function App() {
  const [view, setView] = useState<'office' | 'meeting'>('office')
  const [selected, setSelected] = useState<AgentId>('rafa')
  const [drawer, setDrawer] = useState(false)

  const openMeeting = () => {
    if (!backend.getState().meeting) backend.startMeeting('daily')
    setView('meeting')
  }

  return (
    <div className="app">
      <Header onMeeting={openMeeting} onApprovals={() => setDrawer(true)} />
      {view === 'office' ? <Office selected={selected} onSelect={setSelected} /> : <MeetingRoom onLeave={() => setView('office')} />}
      {drawer && <ApprovalsDrawer onClose={() => setDrawer(false)} />}
      <Toasts />
    </div>
  )
}
