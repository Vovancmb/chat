import { useEffect, useState } from 'react'
import { getAllUsers, createMeeting } from '../api'

interface Props {
  auth: any
  onClose: () => void
  onCreated?: () => void
}

export default function MeetingModal({ auth, onClose, onCreated }: Props) {
  const token = auth.token
  const [title, setTitle] = useState('Встреча')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState('')
  const [startTime, setStartTime] = useState('09:00')
  const [duration, setDuration] = useState(60)
  const [users, setUsers] = useState<any[]>([])
  const [participants, setParticipants] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<any>(null)

  useEffect(() => {
    getAllUsers(token).then(setUsers).catch(console.error)
    // Дефолтная дата — сегодня
    const t = new Date()
    setDate(`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`)
  }, [token])

  function toggleUser(id: string) {
    setParticipants(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  async function doCreate() {
    if (!date || !startTime) { setError('Укажите дату и время'); return }
    if (duration < 5 || duration > 1440) { setError('Длительность от 5 мин до 24 часов'); return }
    setCreating(true); setError('')
    try {
      const st = new Date(`${date}T${startTime}:00`)
      const en = new Date(st.getTime() + duration * 60000)
      const res = await createMeeting(token, {
        title: title.trim() || 'Встреча',
        description,
        start_time: st.toISOString(),
        end_time: en.toISOString(),
        participant_ids: participants,
      })
      setCreated(res)
      onCreated?.()
    } catch (e: any) { setError(e.message) }
    finally { setCreating(false) }
  }

  function fmtDateTime(iso: string) {
    const d = new Date(iso)
    return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()} в ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
  }

  if (created) {
    const text = `${auth.user.display_name || auth.user.username} назначил(а) Встречу на ${fmtDateTime(created.start_time)}\nСсылка: ${created.link}\nКод входа: ${created.access_code}`
    return (
      <div onClick={onClose} style={overlay}>
        <div onClick={e => e.stopPropagation()} style={modalBox}>
          <h3 style={{ marginTop: 0, color: '#fff' }}>✅ Встреча создана</h3>
          <p style={{ fontSize: 13, color: '#aaa', marginBottom: 12 }}>
            Отправьте участникам текст со ссылкой и кодом:
          </p>
          <textarea readOnly value={text} rows={5} style={{
            width: '100%', padding: 12, borderRadius: 6, background: '#1a1a2e',
            color: '#fff', fontSize: 13, border: '1px solid #444',
            fontFamily: 'monospace', resize: 'vertical', boxSizing: 'border-box',
          }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button onClick={() => { navigator.clipboard.writeText(text); alert('Скопировано') }}
              style={{ flex: 1, padding: 12, background: '#6264a7', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}>
              📋 Скопировать
            </button>
            <button onClick={onClose} style={{ flex: 1, padding: 12, background: '#444', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer' }}>
              Закрыть
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div onClick={onClose} style={overlay}>
      <div onClick={e => e.stopPropagation()} style={modalBox}>
        <h3 style={{ marginTop: 0, color: '#fff' }}>🎥 Новая встреча</h3>

        <label style={lbl}>Название</label>
        <input value={title} onChange={e => setTitle(e.target.value)} style={{ ...inp, width: '100%', marginBottom: 10, boxSizing: 'border-box' }} />

        <label style={lbl}>Описание</label>
        <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2}
          style={{ ...inp, width: '100%', marginBottom: 10, boxSizing: 'border-box', resize: 'vertical' }} />

        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <div style={{ flex: 1 }}>
            <label style={lbl}>Дата</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)}
              style={{ ...inp, width: '100%', boxSizing: 'border-box' }} />
          </div>
          <div style={{ flex: 1 }}>
            <label style={lbl}>Время начала</label>
            <input type="time" step="300" value={startTime} onChange={e => setStartTime(e.target.value)}
              style={{ ...inp, width: '100%', boxSizing: 'border-box' }} />
          </div>
        </div>

        <label style={lbl}>Длительность (минут, от 5 до 1440)</label>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input type="number" min={5} max={1440} step={5} value={duration}
            onChange={e => setDuration(Number(e.target.value))}
            style={{ ...inp, width: 100 }} />
          <select value={duration} onChange={e => setDuration(Number(e.target.value))}
            style={{ ...inp, flex: 1 }}>
            {[5,10,15,30,45,60,90,120,180,240,480,720,1440].map(m => (
              <option key={m} value={m}>
                {m < 60 ? `${m} мин` : m === 1440 ? '24 часа' : `${m/60} ч`}
              </option>
            ))}
          </select>
        </div>

        <label style={lbl}>Участники ({participants.length} выбрано)</label>
        <div style={{ maxHeight: 180, overflowY: 'auto', marginBottom: 12, border: '1px solid #444', borderRadius: 6, padding: 6 }}>
          {users.map(u => (
            <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px', cursor: 'pointer' }}>
              <input type="checkbox" checked={participants.includes(u.id)} onChange={() => toggleUser(u.id)} />
              <span style={{ fontSize: 13 }}>{u.display_name || u.username}</span>
            </label>
          ))}
        </div>

        {error && <div style={{ color: '#ff8888', fontSize: 12, marginBottom: 8 }}>{error}</div>}

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={doCreate} disabled={creating}
            style={{ flex: 1, padding: 12, background: '#6264a7', color: '#fff', border: 0, borderRadius: 6, cursor: creating ? 'wait' : 'pointer', fontWeight: 600 }}>
            {creating ? 'Создание...' : 'Создать встречу'}
          </button>
          <button onClick={onClose} style={{ flex: 1, padding: 12, background: '#444', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer' }}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  )
}

const overlay: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500,
}
const modalBox: React.CSSProperties = {
  background: '#252545', padding: 24, borderRadius: 12,
  width: 480, maxWidth: '90vw', maxHeight: '90vh', overflowY: 'auto', color: '#fff',
}
const lbl: React.CSSProperties = { display: 'block', fontSize: 12, opacity: 0.8, marginBottom: 4 }
const inp: React.CSSProperties = {
  padding: 10, borderRadius: 6, border: '1px solid #444',
  background: '#1a1a2e', color: '#fff', fontSize: 14,
}
