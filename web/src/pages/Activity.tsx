import { useEffect, useState } from 'react'
import { getActivity, getMessages, getRoomMembers, type ActivityItem } from '../api'
import { useIsMobile } from '../hooks/useIsMobile'

type Filter = 'all' | 'unread' | 'replies'

type Msg = {
  id: string; room_id: string; sender_id: string; sender_name?: string;
  content: string; type: string;
  file_url?: string; mime_type?: string;
  edited_at?: string; deleted_at?: string; created_at: string;
}

const TYPE_LABEL: Record<string, { text: string; icon: string; color: string }> = {
  new: { text: 'Новое сообщение', icon: '💬', color: '#6264a7' },
  reply: { text: 'Ответил(а) вам', icon: '↪', color: '#e07b00' },
  reply_in_thread: { text: 'Новое в переписке', icon: '↪', color: '#605e5c' },
}

export default function Activity({ auth }: { auth: any }) {
  const token = auth.token
  const isMobile = useIsMobile()

  const [items, setItems] = useState<ActivityItem[]>([])
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [showFilterMenu, setShowFilterMenu] = useState(false)

  // Правая панель — контекст выбранного элемента
  const [active, setActive] = useState<ActivityItem | null>(null)
  const [contextMsgs, setContextMsgs] = useState<Msg[]>([])
  const [members, setMembers] = useState<any[]>([])

  async function refresh() {
    setLoading(true)
    try {
      const res = await getActivity(token, 200)
      setItems(res || [])
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }

  useEffect(() => { refresh() }, [token])

  // При выборе элемента загружаем историю комнаты
  useEffect(() => {
    if (!active) return
    getMessages(token, active.room_id).then(setContextMsgs).catch(console.error)
    getRoomMembers(token, active.room_id).then(setMembers).catch(console.error)
  }, [active?.id, token])

  const filtered = items.filter(it => {
    if (filter === 'unread') return it.type === 'new'
    if (filter === 'replies') return it.type === 'reply' || it.type === 'reply_in_thread'
    return true
  })

  function fmtTime(iso: string) {
    try { return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }
    catch { return '' }
  }
  function fmtDate(iso: string) {
    try {
      const d = new Date(iso)
      const today = new Date()
      if (d.toDateString() === today.toDateString()) return fmtTime(iso)
      const y = new Date(today); y.setDate(y.getDate() - 1)
      if (d.toDateString() === y.toDateString()) return 'Вчера'
      return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })
    } catch { return '' }
  }

  // Группируем сообщения в контексте по отправителю
  function groupMessages(msgs: Msg[]) {
    const groups: { sender_id: string; sender_name?: string; items: Msg[] }[] = []
    for (const m of msgs) {
      const last = groups[groups.length - 1]
      if (last && last.sender_id === m.sender_id) last.items.push(m)
      else groups.push({ sender_id: m.sender_id, sender_name: m.sender_name, items: [m] })
    }
    return groups
  }

  const showFeed = !isMobile || !active
  const showContext = !isMobile || active

  return (
    <div style={{
      display: 'flex', flex: 1, height: '100%',
      background: '#f5f5f5',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    }}>
      {/* ===== ЛЕВАЯ ПАНЕЛЬ: ЛЕНТА ===== */}
      {showFeed && (
        <aside style={{
          width: isMobile ? '100%' : 360,
          background: '#f5f5f5', borderRight: '1px solid #e1dfdd',
          display: 'flex', flexDirection: 'column', height: '100%', flexShrink: 0,
        }}>
          {/* Шапка */}
          <div style={{ padding: '16px 20px 8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <button
                onClick={() => setShowFilterMenu(v => !v)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  background: 'transparent', border: 0, cursor: 'pointer',
                  fontSize: 18, fontWeight: 700, color: '#252423', padding: 0,
                }}
              >
                {filter === 'all' ? 'Лента' : filter === 'unread' ? 'Непрочитанные' : 'Ответы'}
                <span style={{ fontSize: 12, color: '#605e5c' }}>▾</span>
              </button>
              <div style={{ display: 'flex', gap: 4 }}>
                <button onClick={refresh} title="Обновить"
                  style={{ width: 32, height: 32, border: 0, background: 'transparent', cursor: 'pointer', fontSize: 16, borderRadius: 6 }}>
                  ↻
                </button>
              </div>
            </div>

            {/* Меню фильтра */}
            {showFilterMenu && (
              <div style={{
                position: 'absolute', zIndex: 10, background: '#fff',
                border: '1px solid #e1dfdd', borderRadius: 8, padding: 4,
                boxShadow: '0 4px 12px rgba(0,0,0,0.1)', minWidth: 180,
              }}>
                {([['all', 'Все'], ['unread', 'Непрочитанные'], ['replies', 'Ответы']] as [Filter, string][]).map(([k, v]) => (
                  <button key={k}
                    onClick={() => { setFilter(k); setShowFilterMenu(false) }}
                    style={{
                      display: 'block', width: '100%', padding: '8px 12px',
                      background: filter === k ? '#e8ebfa' : 'transparent',
                      border: 0, cursor: 'pointer', textAlign: 'left',
                      fontSize: 13, color: '#252423', borderRadius: 4,
                    }}>
                    {v}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#605e5c', fontWeight: 600 }}>
              <span>Всего: {filtered.length}</span>
              {loading && <span>Загрузка...</span>}
            </div>
          </div>

          {/* Список активности */}
          <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
            {filtered.length === 0 && !loading && (
              <div style={{ padding: 40, textAlign: 'center', color: '#888', fontSize: 13 }}>
                {items.length === 0 ? 'Пока нет активности' : 'Нет элементов по фильтру'}
              </div>
            )}

            {filtered.map(it => {
              const meta = TYPE_LABEL[it.type]
              const isActive = active?.id === it.id
              return (
                <div
                  key={it.id}
                  onClick={() => setActive(it)}
                  style={{
                    padding: '12px 20px', cursor: 'pointer',
                    display: 'flex', gap: 12,
                    background: isActive ? '#ebebf0' : '#fff',
                    borderLeft: isActive ? '3px solid #6264a7' : '3px solid transparent',
                    borderBottom: '1px solid #f0f0f0',
                    position: 'relative',
                  }}
                >
                  {/* Аватар с иконкой типа */}
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <div style={{
                      width: 40, height: 40, borderRadius: '50%',
                      background: '#e8ebfa', color: '#6264a7',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 15, fontWeight: 600,
                    }}>
                      {(it.sender_name || '?').charAt(0).toUpperCase()}
                    </div>
                    <div style={{
                      position: 'absolute', bottom: -4, right: -4,
                      width: 20, height: 20, borderRadius: '50%',
                      background: meta.color, color: '#fff',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 11, border: '2px solid #fff',
                    }}>{meta.icon}</div>
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 2 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#252423' }}>
                        {it.sender_name}
                      </div>
                      <div style={{ fontSize: 11, color: '#605e5c', flexShrink: 0, marginLeft: 8 }}>
                        {fmtDate(it.created_at)}
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: meta.color, fontWeight: 600, marginBottom: 2 }}>
                      {meta.text}
                    </div>
                    <div style={{ fontSize: 11, color: '#605e5c', marginBottom: 4 }}>
                      {it.room_name}
                    </div>
                    <div style={{
                      fontSize: 13, color: '#252423',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {it.content}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </aside>
      )}

      {/* ===== ПРАВАЯ ПАНЕЛЬ: КОНТЕКСТ ===== */}
      {showContext && (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', background: '#fff', minWidth: 0 }}>
          {!active ? (
            <div style={{
              flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexDirection: 'column', color: '#605e5c', gap: 8,
            }}>
              <div style={{ fontSize: 48 }}>📋</div>
              <div style={{ fontSize: 14 }}>Выберите событие слева</div>
            </div>
          ) : (
            <>
              {/* Шапка контекста */}
              <header style={{
                padding: '12px 20px', borderBottom: '1px solid #e1dfdd',
                display: 'flex', alignItems: 'center', gap: 12, background: '#fff',
              }}>
                {isMobile && (
                  <button onClick={() => setActive(null)}
                    style={{ background: 'transparent', border: 0, fontSize: 22, cursor: 'pointer', color: '#6264a7', padding: '4px 8px' }}>
                    ←
                  </button>
                )}
                <div style={{
                  width: 32, height: 32, borderRadius: '50%',
                  background: active.room_type === 'group' ? '#e6d9ff' : '#e8ebfa',
                  color: active.room_type === 'group' ? '#7a3fd6' : '#6264a7',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: active.room_type === 'group' ? 18 : 14, fontWeight: 600,
                }}>
                  {active.room_type === 'group' ? '👥' : active.room_name.charAt(0).toUpperCase()}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontWeight: 600, fontSize: 15, color: '#252423',
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  }}>{active.room_name}</div>
                  <div style={{ fontSize: 11, color: '#605e5c' }}>
                    {active.room_type === 'group' ? `${members.length} участник(ов)` : 'Личный чат'}
                  </div>
                </div>
                {!isMobile && (
                  <button
                    onClick={() => {
                      // Открыть чат с этим пользователем
                      if (active.room_type === 'private') {
                        // Перейти в раздел Chat будет через App — просто закроем
                        setActive(null)
                      }
                    }}
                    style={{
                      background: '#6264a7', color: '#fff', border: 0, borderRadius: 6,
                      padding: '8px 14px', cursor: 'pointer', fontSize: 13, fontWeight: 600,
                    }}
                  >
                    Открыть чат
                  </button>
                )}
              </header>

              {/* Сообщения контекста */}
              <div style={{
                flex: 1, overflowY: 'auto', padding: '20px 24px',
                display: 'flex', flexDirection: 'column', gap: 16,
                background: '#f5f5f5',
              }}>
                {/* Выделенная плашка о событии */}
                <div style={{
                  padding: '10px 14px', background: '#fff8e6',
                  border: '1px solid #fcd34d', borderRadius: 8,
                  fontSize: 12, color: '#7a5c00',
                }}>
                  {TYPE_LABEL[active.type].icon} {TYPE_LABEL[active.type].text} от <b>{active.sender_name}</b> · {fmtTime(active.created_at)}
                </div>

                {groupMessages(contextMsgs).map((group, gi) => {
                  const isMe = group.sender_id === auth.user.id
                  const initials = (group.sender_name || '?').charAt(0).toUpperCase()
                  return (
                    <div key={gi} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                      <div style={{
                        width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                        background: isMe ? '#6264a7' : '#d6d6e3',
                        color: isMe ? '#fff' : '#252423',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 13, fontWeight: 600, marginTop: 2,
                      }}>{initials}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
                          <div style={{ fontWeight: 600, fontSize: 13, color: '#252423' }}>
                            {isMe ? 'Вы' : group.sender_name || 'пользователь'}
                          </div>
                          <div style={{ fontSize: 11, color: '#605e5c' }}>
                            {fmtTime(group.items[0].created_at)}
                          </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {group.items.map(m => (
                            <div key={m.id} style={{
                              display: 'inline-block', maxWidth: '85%',
                              padding: '8px 12px', borderRadius: 8,
                              background: isMe ? '#e8ebfa' : '#fff',
                              border: '1px solid #e1dfdd', color: '#252423', fontSize: 14,
                              wordBreak: 'break-word',
                            }}>
                              {m.deleted_at ? (
                                <i style={{ color: '#888' }}>Сообщение удалено</i>
                              ) : (
                                <>
                                  {m.content && <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>}
                                  {m.file_url && m.mime_type?.startsWith('image/') && (
                                    <img src={`https://chat.a22mail.ru${m.file_url}`} alt=""
                                      style={{ maxWidth: 260, borderRadius: 4, marginTop: 6, display: 'block' }} />
                                  )}
                                  {m.file_url && !m.mime_type?.startsWith('image/') && (
                                    <a href={`https://chat.a22mail.ru${m.file_url}`} target="_blank" rel="noreferrer"
                                      style={{ color: '#6264a7', textDecoration: 'none', fontSize: 13 }}>
                                      📎 {m.content || 'Файл'}
                                    </a>
                                  )}
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )
                })}
                {contextMsgs.length === 0 && (
                  <div style={{ textAlign: 'center', color: '#888', padding: 40, fontSize: 13 }}>
                    Нет сообщений в этом чате
                  </div>
                )}
              </div>

              {/* Кнопка "Ответить" */}
              <div style={{
                padding: '12px 20px', borderTop: '1px solid #e1dfdd', background: '#fff',
                display: 'flex', justifyContent: 'center',
              }}>
                <button
                  onClick={() => {
                    // В реальности здесь переход в Chat с выбранной комнатой.
                    // Пока просто показываем подсказку.
                    alert('Откройте раздел «Чат» и выберите этот диалог')
                  }}
                  style={{
                    padding: '10px 24px', background: '#6264a7', color: '#fff',
                    border: 0, borderRadius: 6, cursor: 'pointer', fontSize: 14, fontWeight: 600,
                  }}
                >
                  ✍️ Ответить
                </button>
              </div>
            </>
          )}
        </main>
      )}
    </div>
  )
}
