import { useState } from 'react'
import Login from './pages/Login'
import Chat from './pages/Chat'
import Admin from './pages/Admin'
import ChangePassword from './pages/ChangePassword'
import Activity from './pages/Activity'
import Calendar from './pages/Calendar'
import Files from './pages/Files'

type Tab = 'activity' | 'chat' | 'calendar' | 'files'

function LeftRail({ active, onNav }: { active: Tab; onNav: (t: Tab) => void }) {
  const items: { id: Tab; label: string; icon: string }[] = [
    { id: 'activity', label: 'Активность', icon: '🔔' },
    { id: 'chat', label: 'Чат', icon: '💬' },
    { id: 'calendar', label: 'Календарь', icon: '📅' },
    { id: 'files', label: 'Файлы', icon: '📁' },
  ]
  return (
    <aside style={{
      width: 72, background: '#ebebf0', borderRight: '1px solid #e1dfdd',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      paddingTop: 12, gap: 2, flexShrink: 0,
    }}>
      <div style={{
        width: 36, height: 36, borderRadius: 8, background: '#6264a7',
        color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontWeight: 700, fontSize: 16, marginBottom: 10,
      }}>A</div>
      {items.map(it => (
        <button
          key={it.id}
          onClick={() => onNav(it.id)}
          title={it.label}
          style={{
            width: 60, height: 56, border: 0, borderRadius: 8,
            background: active === it.id ? '#d6d6e3' : 'transparent',
            cursor: 'pointer',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            position: 'relative', gap: 2, padding: 0,
          }}
        >
          <span style={{ fontSize: 18 }}>{it.icon}</span>
          <span style={{
            fontSize: 9,
            color: active === it.id ? '#252423' : '#605e5c',
            fontWeight: active === it.id ? 600 : 400,
            lineHeight: 1,
          }}>{it.label}</span>
          {active === it.id && (
            <div style={{
              position: 'absolute', left: -8, top: 16, width: 3, height: 24,
              background: '#6264a7', borderRadius: 2,
            }} />
          )}
        </button>
      ))}
    </aside>
  )
}

export default function App() {
  const [auth, setAuth] = useState<any>(() => {
    const raw = localStorage.getItem('auth')
    return raw ? JSON.parse(raw) : null
  })
  const [showAdmin, setShowAdmin] = useState(false)
  const [showChangePwd, setShowChangePwd] = useState(false)
  const [tab, setTab] = useState<Tab>('chat')

  function handleLogin(a: any) {
    localStorage.setItem('auth', JSON.stringify(a))
    setAuth(a)
  }
  function handleLogout() {
    localStorage.removeItem('auth')
    setAuth(null)
    setShowAdmin(false)
    setShowChangePwd(false)
    setTab('chat')
  }

  if (!auth) return <Login onLogin={handleLogin} />

  if (auth.must_change_password || showChangePwd) {
    return <ChangePassword
      auth={auth}
      onDone={() => {
        const updated = { ...auth, must_change_password: false }
        localStorage.setItem('auth', JSON.stringify(updated))
        setAuth(updated)
        setShowChangePwd(false)
      }}
    />
  }

  let content
  if (showAdmin) {
    content = (
      <Admin
        auth={auth}
        onClose={() => setShowAdmin(false)}
        onChangePassword={() => { setShowAdmin(false); setShowChangePwd(true) }}
      />
    )
  } else if (tab === 'activity') {
    content = <Activity auth={auth} />
  } else if (tab === 'calendar') {
    content = <Calendar auth={auth} />
  } else if (tab === 'files') {
    content = <Files auth={auth} />
  } else {
    content = (
      <Chat
        auth={auth}
        onLogout={handleLogout}
        onOpenAdmin={auth.user.role === 'admin' ? () => setShowAdmin(true) : undefined}
      />
    )
  }

  return (
    <div style={{ display: 'flex', height: '100dvh', overflow: 'hidden', background: '#f5f5f5' }}>
      <LeftRail active={tab} onNav={setTab} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex' }}>{content}</div>
    </div>
  )
}
