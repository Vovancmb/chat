import { useState } from 'react'
import { login } from '../api'
import DownloadButton from '../components/DownloadButton'

export default function Login({ onLogin }: { onLogin: (a: any) => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(''); setLoading(true)
    try {
      const data = await login(username, password)
      onLogin(data)
    } catch (e: any) {
      setErr(e.message || 'Неверный логин или пароль')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      minHeight: '100dvh', padding: 16, background: '#1a1a2e',
    }}>
      <form onSubmit={submit} style={{
        background: '#252545', padding: 28, borderRadius: 12,
        width: '100%', maxWidth: 380,
        display: 'flex', flexDirection: 'column', gap: 14,
      }}>
        <h2 style={{ marginBottom: 4, color: '#fff' }}>A22 Messenger</h2>
        <div style={{ fontSize: 12, color: '#aab', marginBottom: 4 }}>
          Вход в систему. Аккаунты выдаёт администратор.
        </div>
        <input placeholder="Логин" value={username} onChange={e => setUsername(e.target.value)} required
          style={inp} />
        <input type="password" placeholder="Пароль" value={password} onChange={e => setPassword(e.target.value)} required
          style={inp} />
        {err && <div style={{ color: '#ff6666', fontSize: 13 }}>{err}</div>}
        <button type="submit" disabled={loading} style={{
          padding: 14, background: '#4a4aff', border: 0, borderRadius: 8,
          color: '#fff', cursor: 'pointer', fontWeight: 600, fontSize: 16, minHeight: 48,
        }}>
          {loading ? '...' : 'Войти'}
        </button>

        <div style={{
          marginTop: 20, paddingTop: 20, borderTop: '1px solid #333',
          display: 'flex', flexDirection: 'column', gap: 10,
        }}>
          <div style={{ fontSize: 12, color: '#aab', textAlign: 'center' }}>
            Скачать приложение
          </div>
          <DownloadButton variant="dark" platform="windows" />
          <DownloadButton variant="dark" platform="android" />
          <DownloadButton variant="dark" platform="macos" />
        </div>
      </form>
    </div>
  )
}

const inp: React.CSSProperties = {
  padding: 14, borderRadius: 8, border: '1px solid #444',
  background: '#1a1a2e', color: '#fff', fontSize: 16, minHeight: 48,
}
