import { useState } from 'react'
import { changeMyPassword } from '../api'

export default function ChangePassword({ auth, onDone }: { auth: any; onDone: () => void }) {
  const [oldPwd, setOldPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const forced = auth.must_change_password

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    if (newPwd !== confirmPwd) { setErr('Пароли не совпадают'); return }
    if (newPwd.length < 6) { setErr('Пароль должен быть не менее 6 символов'); return }
    setLoading(true)
    try {
      await changeMyPassword(auth.token, oldPwd, newPwd)
      onDone()
    } catch (e: any) { setErr(e.message || 'Ошибка') }
    finally { setLoading(false) }
  }

  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      minHeight: '100dvh', padding: 16, background: '#1a1a2e',
    }}>
      <form onSubmit={submit} style={{
        background: '#252545', padding: 28, borderRadius: 12,
        width: '100%', maxWidth: 380,
        display: 'flex', flexDirection: 'column', gap: 12,
      }}>
        <h2 style={{ marginBottom: 4, color: '#fff' }}>Смена пароля</h2>
        {forced && (
          <div style={{ background: '#4a3', padding: 10, borderRadius: 6, fontSize: 13, color: '#fff' }}>
            🔒 При первом входе необходимо сменить пароль.
          </div>
        )}
        <input type="password" placeholder="Текущий пароль" value={oldPwd} onChange={e => setOldPwd(e.target.value)} required
          style={inp} />
        <input type="password" placeholder="Новый пароль (≥6)" value={newPwd} onChange={e => setNewPwd(e.target.value)} required
          style={inp} />
        <input type="password" placeholder="Повторите новый пароль" value={confirmPwd} onChange={e => setConfirmPwd(e.target.value)} required
          style={inp} />
        {err && <div style={{ color: '#ff6666', fontSize: 13 }}>{err}</div>}
        <button type="submit" disabled={loading} style={{
          padding: 14, background: '#4a4aff', border: 0, borderRadius: 8,
          color: '#fff', cursor: 'pointer', fontWeight: 600, fontSize: 16, minHeight: 48,
        }}>
          {loading ? '...' : 'Сменить пароль'}
        </button>
        {!forced && <button type="button" onClick={onDone} style={{
          padding: 14, background: '#444', border: 0, color: '#fff',
          borderRadius: 8, cursor: 'pointer', minHeight: 48,
        }}>Отмена</button>}
      </form>
    </div>
  )
}

const inp: React.CSSProperties = {
  padding: 14, borderRadius: 8, border: '1px solid #444',
  background: '#1a1a2e', color: '#fff', fontSize: 16, minHeight: 48,
}
