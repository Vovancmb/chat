import { useEffect, useMemo, useState } from 'react'
import {
  getCalendarEvents, createCalendarEvent, updateCalendarEvent, deleteCalendarEvent,
  getMeetings, type CalendarEvent, type Meeting,
} from '../api'
import { useIsMobile } from '../hooks/useIsMobile'
import MeetingModal from '../components/MeetingModal'

const HOUR_HEIGHT = 48
const HOURS = Array.from({ length: 24 }, (_, i) => i)

const COLORS: Record<string, { bg: string; border: string; text: string }> = {
  purple: { bg: '#e8ebfa', border: '#6264a7', text: '#3b3d7a' },
  pink:   { bg: '#fce4ec', border: '#d81b60', text: '#8e1442' },
  blue:   { bg: '#e3f2fd', border: '#1976d2', text: '#0d47a1' },
  green:  { bg: '#e8f5e9', border: '#388e3c', text: '#1b5e20' },
  yellow: { bg: '#fff8e1', border: '#f57c00', text: '#e65100' },
  red:    { bg: '#ffebee', border: '#c62828', text: '#b71c1c' },
  gray:   { bg: '#f5f5f5', border: '#616161', text: '#212121' },
}

const MONTHS_GEN = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря']
const MONTHS_NOM = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
const WD_SHORT = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб']

type View = 'day' | 'week' | 'month' | 'year'
const VIEW_LABEL: Record<View, string> = { day: 'День', week: 'Неделя', month: 'Месяц', year: 'Год' }

function startOfDay(d: Date): Date { const r = new Date(d); r.setHours(0,0,0,0); return r }
function addDays(d: Date, n: number): Date { const r = new Date(d); r.setDate(r.getDate()+n); return r }
function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate()
}
function fmtHM(d: Date): string { return d.toLocaleTimeString('ru-RU', { hour:'2-digit', minute:'2-digit' }) }

type AnyEvent = {
  kind: 'event' | 'meeting'
  id: string
  title: string
  start: Date
  end: Date
  color: string
  location?: string
  raw: any
}

interface Props { auth: any }

export default function Calendar({ auth }: Props) {
  const token = auth.token
  const isMobile = useIsMobile()

  const [view, setView] = useState<View>('week')
  const [cursor, setCursor] = useState<Date>(() => startOfDay(new Date()))
  const [showViewMenu, setShowViewMenu] = useState(false)
  const [showMeetingModal, setShowMeetingModal] = useState(false)

  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [loading, setLoading] = useState(false)

  // Редактор событий (как раньше)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<CalendarEvent | null>(null)
  const [formTitle, setFormTitle] = useState('')
  const [formDesc, setFormDesc] = useState('')
  const [formLoc, setFormLoc] = useState('')
  const [formColor, setFormColor] = useState('purple')
  const [formStart, setFormStart] = useState('')
  const [formEnd, setFormEnd] = useState('')
  const [formError, setFormError] = useState('')

  // Диапазон дат для загрузки
  const { rangeStart, rangeEnd } = useMemo(() => {
    if (view === 'day') {
      return { rangeStart: cursor, rangeEnd: addDays(cursor, 1) }
    }
    if (view === 'week') {
      const start = addDays(cursor, -cursor.getDay())
      return { rangeStart: start, rangeEnd: addDays(start, 7) }
    }
    if (view === 'month') {
      const start = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
      const end = new Date(cursor.getFullYear(), cursor.getMonth()+1, 1)
      return { rangeStart: start, rangeEnd: end }
    }
    // year
    return {
      rangeStart: new Date(cursor.getFullYear(), 0, 1),
      rangeEnd: new Date(cursor.getFullYear()+1, 0, 1),
    }
  }, [view, cursor])

  async function refresh() {
    setLoading(true)
    try {
      const from = rangeStart.toISOString()
      const to = rangeEnd.toISOString()
      const [ev, mt] = await Promise.all([
        getCalendarEvents(token, from, to),
        getMeetings(token, from, to),
      ])
      setEvents(ev || [])
      setMeetings(mt || [])
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [cursor, view, token])

  // Все события и встречи как единый список
  const allItems: AnyEvent[] = useMemo(() => {
    const arr: AnyEvent[] = []
    for (const e of events) {
      arr.push({
        kind: 'event', id: e.id, title: e.title,
        start: new Date(e.start_time), end: new Date(e.end_time),
        color: e.color || 'purple', location: e.location, raw: e,
      })
    }
    for (const m of meetings) {
      arr.push({
        kind: 'meeting', id: m.id, title: `🎥 ${m.title}`,
        start: new Date(m.start_time), end: new Date(m.end_time),
        color: 'blue', raw: m,
      })
    }
    return arr
  }, [events, meetings])

  function navigate(delta: number) {
    if (view === 'day') setCursor(addDays(cursor, delta))
    else if (view === 'week') setCursor(addDays(cursor, delta * 7))
    else if (view === 'month') {
      const d = new Date(cursor); d.setMonth(d.getMonth() + delta); setCursor(d)
    } else {
      const d = new Date(cursor); d.setFullYear(d.getFullYear() + delta); setCursor(d)
    }
  }

  function goToday() { setCursor(startOfDay(new Date())) }

  function fmtRangeLabel(): string {
    if (view === 'day') {
      return `${cursor.getDate()} ${MONTHS_GEN[cursor.getMonth()]} ${cursor.getFullYear()}`
    }
    if (view === 'week') {
      const start = addDays(cursor, -cursor.getDay())
      const end = addDays(start, 6)
      if (start.getMonth() === end.getMonth()) {
        return `${start.getDate()}–${end.getDate()} ${MONTHS_GEN[start.getMonth()]} ${start.getFullYear()}`
      }
      return `${start.getDate()} ${MONTHS_GEN[start.getMonth()]} – ${end.getDate()} ${MONTHS_GEN[end.getMonth()]} ${end.getFullYear()}`
    }
    if (view === 'month') {
      return `${MONTHS_NOM[cursor.getMonth()]} ${cursor.getFullYear()}`
    }
    return `${cursor.getFullYear()}`
  }

  function openCreateEvent(slotStart?: Date) {
    setEditing(null)
    setFormTitle(''); setFormDesc(''); setFormLoc(''); setFormColor('purple'); setFormError('')
    const s = slotStart ? new Date(slotStart) : new Date()
    if (!slotStart) {
      s.setMinutes(0, 0, 0); s.setHours(s.getHours() + 1)
    }
    const e = new Date(s); e.setHours(e.getHours() + 1)
    setFormStart(toLocalInput(s)); setFormEnd(toLocalInput(e))
    setEditorOpen(true)
  }
  function openEditEvent(ev: CalendarEvent) {
    setEditing(ev)
    setFormTitle(ev.title); setFormDesc(ev.description || ''); setFormLoc(ev.location || '')
    setFormColor(ev.color); setFormStart(toLocalInput(new Date(ev.start_time))); setFormEnd(toLocalInput(new Date(ev.end_time)))
    setFormError(''); setEditorOpen(true)
  }
  function toLocalInput(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  async function saveEvent() {
    if (!formTitle.trim()) { setFormError('Введите название'); return }
    if (!formStart || !formEnd) { setFormError('Укажите время'); return }
    const s = new Date(formStart); const e = new Date(formEnd)
    if (e <= s) { setFormError('Конец должен быть позже начала'); return }
    try {
      if (editing) {
        await updateCalendarEvent(token, editing.id, {
          title: formTitle.trim(), description: formDesc, location: formLoc,
          color: formColor, start_time: s.toISOString(), end_time: e.toISOString(),
        })
      } else {
        await createCalendarEvent(token, {
          title: formTitle.trim(), description: formDesc, location: formLoc,
          color: formColor, start_time: s.toISOString(), end_time: e.toISOString(),
        })
      }
      setEditorOpen(false); await refresh()
    } catch (err: any) { setFormError(err.message) }
  }
  async function deleteEvent() {
    if (!editing) return
    if (!confirm(`Удалить событие "${editing.title}"?`)) return
    try { await deleteCalendarEvent(token, editing.id); setEditorOpen(false); await refresh() }
    catch (err: any) { alert(err.message) }
  }

  // Встреча — клик по встрече в календаре
  function openMeeting(m: Meeting) {
    // Открыть ссылку для организатора или перейти в календарь? Пока — открыть /meeting/ для входа
    const now = new Date()
    const st = new Date(m.start_time)
    const en = new Date(m.end_time)
    if (now > en) { alert('Встреча завершена'); return }
    if (now < st) {
      alert(`Встреча начнётся ${st.toLocaleString('ru-RU')}`); return
    }
    // Открыть конференцию
    window.location.href = `/meeting/${m.access_token}`
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: '#fff', height: '100%', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}>

      {/* Тулбар */}
      <div style={{ padding: '12px 20px', borderBottom: '1px solid #e1dfdd', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button onClick={goToday} style={tbBtn}>Сегодня</button>
        <div style={{ display: 'flex' }}>
          <button onClick={() => navigate(-1)} style={arrowBtn}>‹</button>
          <button onClick={() => navigate(1)} style={arrowBtn}>›</button>
        </div>
        <div style={{ fontSize: 15, fontWeight: 600, color: '#252423' }}>{fmtRangeLabel()}</div>

        <div style={{ flex: 1 }} />

        {/* Выбор вида */}
        <div style={{ position: 'relative' }}>
          <button onClick={() => setShowViewMenu(v => !v)} style={tbBtn}>
            📅 {VIEW_LABEL[view]} ▾
          </button>
          {showViewMenu && (
            <>
              <div onClick={() => setShowViewMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 99 }} />
              <div style={{
                position: 'absolute', top: '100%', right: 0, marginTop: 4, background: '#fff',
                border: '1px solid #e1dfdd', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                minWidth: 160, zIndex: 100,
              }}>
                {(['day','week','month','year'] as View[]).map(v => (
                  <button key={v} onClick={() => { setView(v); setShowViewMenu(false) }}
                    style={{
                      display: 'block', width: '100%', padding: '10px 14px',
                      background: view === v ? '#e8ebfa' : 'transparent',
                      border: 0, cursor: 'pointer', fontSize: 13, color: '#252423', textAlign: 'left',
                    }}>
                    {VIEW_LABEL[v]}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <button onClick={() => setShowMeetingModal(true)} style={tbPrimary}>🎥 Встреча</button>
        <button onClick={() => openCreateEvent()} style={tbPrimary}>+ Новое событие</button>
      </div>

      {/* Контент по видам */}
      <div style={{ flex: 1, overflow: 'auto', position: 'relative' }}>
        {view === 'week' && <WeekView cursor={cursor} items={allItems} onSlotCreate={openCreateEvent} onEventClick={openEditEvent} onMeetingClick={openMeeting} isMobile={isMobile} />}
        {view === 'day' && <WeekView cursor={cursor} items={allItems} onSlotCreate={openCreateEvent} onEventClick={openEditEvent} onMeetingClick={openMeeting} isMobile={isMobile} singleDay />}
        {view === 'month' && <MonthView cursor={cursor} items={allItems} onClickDay={(d) => { setCursor(d); setView('day') }} onClickEvent={openEditEvent} onClickMeeting={openMeeting} />}
        {view === 'year' && <YearView cursor={cursor} items={allItems} onClickMonth={(m) => { const d = new Date(cursor.getFullYear(), m, 1); setCursor(d); setView('month') }} />}
      </div>

      {/* Модалка встречи */}
      {showMeetingModal && (
        <MeetingModal auth={auth} onClose={() => setShowMeetingModal(false)} onCreated={refresh} />
      )}

      {/* Модалка события */}
      {editorOpen && (
        <div onClick={() => setEditorOpen(false)} style={overlay}>
          <div onClick={e => e.stopPropagation()} style={modalBox}>
            <h3 style={{ marginTop: 0, color: '#fff' }}>{editing ? 'Редактировать событие' : 'Новое событие'}</h3>
            <label style={lbl}>Название <span style={{ color: '#f88' }}>*</span></label>
            <input value={formTitle} onChange={e => setFormTitle(e.target.value)} style={{ ...inp, width: '100%', marginBottom: 12, boxSizing: 'border-box' }} autoFocus />
            <label style={lbl}>Место</label>
            <input value={formLoc} onChange={e => setFormLoc(e.target.value)} style={{ ...inp, width: '100%', marginBottom: 12, boxSizing: 'border-box' }} />
            <label style={lbl}>Описание</label>
            <textarea value={formDesc} onChange={e => setFormDesc(e.target.value)} rows={2} style={{ ...inp, width: '100%', marginBottom: 12, boxSizing: 'border-box' }} />
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <div style={{ flex: 1 }}>
                <label style={lbl}>Начало</label>
                <input type="datetime-local" value={formStart} onChange={e => setFormStart(e.target.value)} style={{ ...inp, width: '100%', boxSizing: 'border-box' }} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={lbl}>Конец</label>
                <input type="datetime-local" value={formEnd} onChange={e => setFormEnd(e.target.value)} style={{ ...inp, width: '100%', boxSizing: 'border-box' }} />
              </div>
            </div>
            <label style={lbl}>Цвет</label>
            <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
              {Object.keys(COLORS).map(k => (
                <button key={k} onClick={() => setFormColor(k)} style={{
                  width: 28, height: 28, borderRadius: 14, background: COLORS[k].border,
                  border: formColor === k ? '3px solid #fff' : '2px solid transparent', cursor: 'pointer',
                }} />
              ))}
            </div>
            {formError && <div style={{ color: '#ff8888', fontSize: 12, marginBottom: 8 }}>{formError}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={saveEvent} style={{ flex: 1, padding: 12, background: '#6264a7', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}>
                {editing ? 'Сохранить' : 'Создать'}
              </button>
              <button onClick={() => setEditorOpen(false)} style={{ flex: 1, padding: 12, background: '#444', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer' }}>Отмена</button>
            </div>
            {editing && (
              <button onClick={deleteEvent} style={{ width: '100%', marginTop: 10, padding: 10, background: '#d32f2f', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer' }}>
                🗑️ Удалить событие
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ============ Week / Day View ============
function WeekView({ cursor, items, onSlotCreate, onEventClick, onMeetingClick, isMobile, singleDay }: any) {
  const days: Date[] = singleDay
    ? [cursor]
    : Array.from({ length: 7 }, (_, i) => addDays(cursor, -cursor.getDay() + i))

  const cols = days.length

  function positionedForDay(day: Date): { item: AnyEvent; top: number; height: number; col: number; cols: number }[] {
    const dayStart = startOfDay(day), dayEnd = addDays(dayStart, 1)
    const res: { item: AnyEvent; top: number; height: number }[] = []
    for (const it of items) {
      const s = it.start, e = it.end
      const cS = s < dayStart ? dayStart : s
      const cE = e > dayEnd ? dayEnd : e
      if (cE <= dayStart || cS >= dayEnd) continue
      const mins = cS.getHours()*60 + cS.getMinutes()
      const dur = Math.max(20, (cE.getTime() - cS.getTime()) / 60000)
      res.push({ item: it, top: (mins/60)*HOUR_HEIGHT, height: (dur/60)*HOUR_HEIGHT - 2 })
    }
    // Раскладка по колонкам (упрощённая)
    const out: any[] = []
    for (let i = 0; i < res.length; i++) {
      const r = res[i]
      const overlaps = res.filter(o => r.top < o.top + o.height && o.top < r.top + r.height)
      const col = overlaps.indexOf(r)
      out.push({ ...r, col, cols: overlaps.length })
    }
    return out
  }

  const now = new Date()
  const nowTop = (now.getHours()*60 + now.getMinutes()) / 60 * HOUR_HEIGHT

  return (
    <div style={{ display: 'grid', gridTemplateColumns: `60px repeat(${cols}, 1fr)`, minWidth: isMobile ? 700 : 'auto' }}>
      <div style={{ background: '#fafafa', borderBottom: '1px solid #e1dfdd', borderRight: '1px solid #e1dfdd' }} />
      {days.map((d, i) => {
        const isToday = sameDay(d, now)
        return (
          <div key={i} style={{ background: '#fafafa', borderBottom: '1px solid #e1dfdd', borderRight: i < cols-1 ? '1px solid #e1dfdd' : 'none', padding: '10px 8px', textAlign: 'center' }}>
            <div style={{ fontSize: 11, color: '#605e5c', marginBottom: 4 }}>{WD_SHORT[d.getDay()]}</div>
            <div style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              width: 28, height: 28, borderRadius: '50%',
              background: isToday ? '#6264a7' : 'transparent', color: isToday ? '#fff' : '#252423',
              fontSize: 15, fontWeight: 600,
            }}>{d.getDate()}</div>
          </div>
        )
      })}

      {/* Шкала часов */}
      <div style={{ borderRight: '1px solid #e1dfdd' }}>
        {HOURS.map(h => (
          <div key={h} style={{ height: HOUR_HEIGHT, textAlign: 'right', paddingRight: 8, paddingTop: 2, fontSize: 11, color: '#605e5c', borderBottom: '1px solid #f0f0f0' }}>
            {h === 0 ? '' : `${h}:00`}
          </div>
        ))}
      </div>

      {days.map((d, i) => {
        const evs = positionedForDay(d)
        const isToday = sameDay(d, now)
        return (
          <div key={i} style={{ borderRight: i < cols-1 ? '1px solid #e1dfdd' : 'none', position: 'relative' }}>
            {HOURS.map(h => (
              <div key={h} onClick={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                const y = e.clientY - rect.top
                const mins = Math.round((y / HOUR_HEIGHT) * 60 / 15) * 15
                const slot = new Date(d); slot.setHours(h, mins, 0, 0)
                onSlotCreate(slot)
              }} style={{ height: HOUR_HEIGHT, borderBottom: '1px solid #f0f0f0', cursor: 'pointer' }} />
            ))}

            {isToday && nowTop >= 0 && nowTop <= 24*HOUR_HEIGHT && (
              <div style={{ position: 'absolute', left: 0, right: 0, top: nowTop, height: 2, background: '#d32f2f', pointerEvents: 'none', zIndex: 3 }}>
                <div style={{ position: 'absolute', left: -5, top: -4, width: 10, height: 10, borderRadius: '50%', background: '#d32f2f' }} />
              </div>
            )}

            {evs.map(({ item, top, height, col, cols: ccols }) => {
              const c = COLORS[item.color] || COLORS.purple
              const w = 100 / ccols, l = w * col
              const isMeeting = item.kind === 'meeting'
              return (
                <div key={item.id} onClick={e => {
                  e.stopPropagation()
                  if (isMeeting) onMeetingClick(item.raw); else onEventClick(item.raw)
                }} style={{
                  position: 'absolute', top, left: `calc(${l}% + 2px)`, width: `calc(${w}% - 4px)`,
                  height, minHeight: 20, background: c.bg, borderLeft: `4px solid ${c.border}`,
                  borderRadius: 4, padding: '4px 6px', cursor: 'pointer', fontSize: 11, color: c.text,
                  overflow: 'hidden', boxShadow: '0 1px 2px rgba(0,0,0,0.06)', zIndex: 2,
                }} title={`${item.title}\n${fmtHM(item.start)} – ${fmtHM(item.end)}`}>
                  <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.title}</div>
                  {height > 30 && <div style={{ fontSize: 10, opacity: 0.8 }}>{fmtHM(item.start)} – {fmtHM(item.end)}</div>}
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

// ============ Month View ============
function MonthView({ cursor, items, onClickDay, onClickEvent, onClickMeeting }: any) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const start = addDays(first, -first.getDay())
  const weeks: Date[][] = []
  for (let w = 0; w < 6; w++) {
    const week: Date[] = []
    for (let d = 0; d < 7; d++) {
      week.push(addDays(start, w*7 + d))
    }
    weeks.push(week)
  }
  return (
    <div style={{ padding: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderLeft: '1px solid #e1dfdd', borderTop: '1px solid #e1dfdd' }}>
        {WD_SHORT.map(d => (
          <div key={d} style={{ padding: 6, textAlign: 'center', fontSize: 11, fontWeight: 600, color: '#605e5c', borderRight: '1px solid #e1dfdd', borderBottom: '1px solid #e1dfdd', background: '#fafafa' }}>{d}</div>
        ))}
        {weeks.flat().map((d, i) => {
          const inMonth = d.getMonth() === cursor.getMonth()
          const isToday = sameDay(d, new Date())
          const dayItems = items.filter((it: AnyEvent) => sameDay(it.start, d))
          return (
            <div key={i} onClick={() => onClickDay(d)}
              style={{
                minHeight: 90, padding: 4, borderRight: '1px solid #e1dfdd', borderBottom: '1px solid #e1dfdd',
                background: inMonth ? '#fff' : '#fafafa', cursor: 'pointer',
              }}>
              <div style={{
                display: 'inline-flex', width: 22, height: 22, alignItems: 'center', justifyContent: 'center',
                borderRadius: '50%', fontSize: 12, fontWeight: 600,
                background: isToday ? '#6264a7' : 'transparent', color: isToday ? '#fff' : (inMonth ? '#252423' : '#aaa'),
              }}>{d.getDate()}</div>
              <div style={{ marginTop: 2 }}>
                {dayItems.slice(0, 3).map((it: AnyEvent) => {
                  const c = COLORS[it.color] || COLORS.purple
                  return (
                    <div key={it.id} onClick={e => {
                      e.stopPropagation()
                      if (it.kind === 'meeting') onClickMeeting(it.raw); else onClickEvent(it.raw)
                    }} style={{
                      fontSize: 10, padding: '2px 4px', marginBottom: 2, borderRadius: 3,
                      background: c.bg, color: c.text, borderLeft: `3px solid ${c.border}`,
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>{it.title}</div>
                  )
                })}
                {dayItems.length > 3 && <div style={{ fontSize: 10, color: '#605e5c' }}>+{dayItems.length-3} ещё</div>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ============ Year View ============
function YearView({ cursor, items, onClickMonth }: any) {
  const year = cursor.getFullYear()
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, padding: 20 }}>
      {MONTHS_NOM.map((mName, mIdx) => {
        const first = new Date(year, mIdx, 1)
        const daysInMonth = new Date(year, mIdx+1, 0).getDate()
        const startW = first.getDay()
        const cells: (number | null)[] = []
        for (let i = 0; i < startW; i++) cells.push(null)
        for (let d = 1; d <= daysInMonth; d++) cells.push(d)
        while (cells.length % 7 !== 0) cells.push(null)
        const meetingsInMonth = items.filter((it: AnyEvent) => it.start.getFullYear()===year && it.start.getMonth()===mIdx).length

        return (
          <div key={mIdx} onClick={() => onClickMonth(mIdx)}
            style={{ border: '1px solid #e1dfdd', borderRadius: 6, padding: 8, cursor: 'pointer', background: '#fff' }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6, color: '#252423' }}>{mName}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 1, fontSize: 9 }}>
              {WD_SHORT.map(w => <div key={w} style={{ textAlign: 'center', color: '#aaa', fontWeight: 600 }}>{w[0]}</div>)}
              {cells.map((d, i) => (
                <div key={i} style={{ textAlign: 'center', padding: 1, color: d ? '#252423' : 'transparent', fontWeight: d === new Date().getDate() && mIdx === new Date().getMonth() && year === new Date().getFullYear() ? 600 : 400 }}>
                  {d || ''}
                </div>
              ))}
            </div>
            {meetingsInMonth > 0 && (
              <div style={{ fontSize: 10, color: '#6264a7', marginTop: 4 }}>🎥 {meetingsInMonth}</div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------- Styles ----------
const tbBtn: React.CSSProperties = { padding: '6px 14px', background: '#fff', border: '1px solid #e1dfdd', borderRadius: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#252423' }
const tbPrimary: React.CSSProperties = { padding: '8px 16px', background: '#6264a7', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600 }
const arrowBtn: React.CSSProperties = { width: 32, height: 32, border: '1px solid #e1dfdd', background: '#fff', borderRadius: 4, cursor: 'pointer', fontSize: 16, color: '#252423' }
const overlay: React.CSSProperties = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }
const modalBox: React.CSSProperties = { background: '#252545', padding: 24, borderRadius: 12, width: 460, maxWidth: '90vw', maxHeight: '90vh', overflowY: 'auto', color: '#fff' }
const lbl: React.CSSProperties = { display: 'block', fontSize: 12, opacity: 0.8, marginBottom: 4 }
const inp: React.CSSProperties = { padding: 10, borderRadius: 6, border: '1px solid #444', background: '#1a1a2e', color: '#fff', fontSize: 14 }
