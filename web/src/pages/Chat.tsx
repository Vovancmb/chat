import { getRooms, createGroupChat, startDM, getMessages, editMessage, deleteMessage, getAllUsers, uploadFile, getRoomMembers, leaveRoom, deleteRoom, uploadAvatar } from '../api'
import { useEffect, useMemo, useRef, useState } from 'react'

import { useCall } from '../hooks/useCall'
import { useIsMobile } from '../hooks/useIsMobile'
import { useNotifications } from '../hooks/useNotifications'
import { MessageStatus } from '../components/MessageStatus'
import DownloadButton from '../components/DownloadButton'
import CallModal from '../components/CallModal'
import IncomingCall from '../components/IncomingCall'

type Room = {
  id: string; name: string; type: string;
  peer_id?: string; peer_name?: string;
  peer_online?: boolean;
  created_by?: string;
  last_message?: string; last_message_time?: string;
  members_count: number;
}
type User = { id: string; username: string; display_name: string; role: string }
type Msg = {
  id: string; room_id: string; sender_id: string; sender_name?: string;
  content: string; type: string;
  file_url?: string; file_name?: string; file_size?: number; mime_type?: string;
  parent_message_id?: string;
  parent_message_content?: string;
  edited_at?: string; deleted_at?: string;
  delivered_at?: string; read_at?: string;
  created_at: string;
}

// Эмодзи-реакции для быстрого доступа
const REACTIONS = ['👍', '❤️', '😂', '😮', '😢']

export default function Chat({ auth, onLogout, onOpenAdmin }: { auth: any; onLogout: () => void; onOpenAdmin?: () => void }) {
  const token = auth.token
  const isMobile = useIsMobile()
  const notif = useNotifications()

  const [rooms, setRooms] = useState<Room[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [activeRoom, setActiveRoom] = useState<Room | null>(null)
  const [members, setMembers] = useState<any[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [chatTab, setChatTab] = useState<'chat' | 'files'>('chat')

  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [replyTo, setReplyTo] = useState<Msg | null>(null)
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null)
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [hoveredMsg, setHoveredMsg] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [showAddParticipant, setShowAddParticipant] = useState(false)

  const [showCreateMenu, setShowCreateMenu] = useState(false)
  const [showNewDM, setShowNewDM] = useState(false)
  const [showNewGroup, setShowNewGroup] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showRoomMenu, setShowRoomMenu] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [selectedMembers, setSelectedMembers] = useState<string[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [autoLaunch, setAutoLaunch] = useState(false)

  const wsRef = useRef<WebSocket | null>(null)
  const [wsReady, setWsReady] = useState(false)
  const activeRoomRef = useRef<Room | null>(null)
  const notifRef = useRef<any>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const call = useCall(auth.token, auth.user.id, auth.user.display_name || auth.user.username)

  async function handleRoomClick(r: Room) {
    if (r.id.startsWith('virtual-') && r.peer_id) {
      const user = users.find(u => u.id === r.peer_id)
      if (user) await openDM(user)
      return
    }
    selectRoom(r)
  }

  function selectRoom(r: Room | null) {
    activeRoomRef.current = r
    setActiveRoom(r)
    setReplyTo(null)
    setMessages([])
    setChatTab('chat')
  }

  useEffect(() => { notifRef.current = notif }, [notif])

  async function refreshRooms(): Promise<Room[]> {
    try {
      const res = await getRooms(token)
      setRooms(res || [])
      return res || []
    } catch (e) { console.error(e); return [] }
  }
  async function refreshUsers() {
    try { setUsers(await getAllUsers(token)) } catch (e) { console.error(e) }
  }

  useEffect(() => {
    refreshRooms().then(rs => {
      if (!isMobile && rs.length > 0 && !activeRoomRef.current) selectRoom(rs[0])
    })
    refreshUsers()
  }, [token])

  // Периодическое обновление статусов онлайн (каждые 30 сек)
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshRooms()
      }
    }, 30000)
    return () => clearInterval(interval)
  }, [token])

  // Обновление при возврате на вкладку
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshRooms()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [token])

  useEffect(() => {
    let stopped = false
    let retryTimer: any = null

    function connect() {
      if (stopped) return
      const ws = new WebSocket(`wss://chat.a22mail.ru/ws?token=${token}`)
      wsRef.current = ws

      ws.onopen = () => setWsReady(true)
      ws.onclose = () => {
        setWsReady(false)
        if (!stopped) retryTimer = setTimeout(connect, 2000)
      }
      ws.onmessage = (ev) => {
        const d = JSON.parse(ev.data)
        const curr = activeRoomRef.current
        const n = notifRef.current

        if (d.event === 'message') {
          const msg: Msg = d.message
          if (curr && msg.room_id === curr.id) {
            setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg])
            if (msg.sender_id !== auth.user.id && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'read_room', room_id: msg.room_id }))
            }
          } else if (msg.sender_id !== auth.user.id && n) {
            n.notify(`Сообщение от ${msg.sender_name || 'пользователя'}`, msg.content || '📎 Вложение', msg.room_id)
            setUnreadCount(prev => prev + 1)
          }
          refreshRooms()
        } else if (d.event === 'message_edited') {
          setMessages(prev => prev.map(m => m.id === d.message.id ? d.message : m))
        } else if (d.event === 'message_deleted') {
          setMessages(prev => prev.map(m => m.id === d.id ? { ...m, deleted_at: 'now' } : m))
          refreshRooms()
        } else if (d.event === 'read_update') {
          setMessages(prev => prev.map(m =>
            m.sender_id === auth.user.id && !m.read_at
              ? { ...m, read_at: new Date().toISOString(), delivered_at: m.delivered_at || new Date().toISOString() }
              : m
          ))
        } else if (d.event === 'presence') {
          // Обновляем peer_online в списке комнат мгновенно
          if (d.user_id && typeof d.online === 'boolean') {
            setRooms(prev => prev.map(r =>
              r.type === 'private' && r.peer_id === d.user_id
                ? { ...r, peer_online: d.online }
                : r
            ))
          }
        } else if (d.event === 'member_left') {
          if (curr && d.room_id === curr.id) setMembers(prev => prev.filter((m: any) => m.user_id !== d.user_id))
        } else if (d.event === 'room_deleted') {
          if (curr && d.room_id === curr.id) { selectRoom(null); setShowRoomMenu(false) }
          refreshRooms()
        }
      }
    }
    connect()
    return () => {
      stopped = true
      if (retryTimer) clearTimeout(retryTimer)
      wsRef.current?.close()
      wsRef.current = null
    }
  }, [token])

  useEffect(() => {
    if (!activeRoom) return
    getMessages(token, activeRoom.id).then(setMessages).catch(console.error)
    getRoomMembers(token, activeRoom.id).then(setMembers).catch(console.error)
  }, [activeRoom?.id, token])

  useEffect(() => {
    if (!activeRoom || !wsReady || !wsRef.current) return
    if (wsRef.current.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({ type: 'read_room', room_id: activeRoom.id }))
  }, [activeRoom?.id, wsReady])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages.length])

  useEffect(() => {
    if (typeof window !== 'undefined' && window.electronAPI?.getAutoLaunch) {
      window.electronAPI.getAutoLaunch().then(setAutoLaunch).catch(console.error)
    }
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined' && window.electronAPI?.platform === 'darwin') {
      window.electronAPI.setDockBadge(unreadCount)
    }
  }, [unreadCount])

  function send() {
    if (!input.trim() || !activeRoom || !wsRef.current) return
    if (wsRef.current.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({
      type: 'message', room_id: activeRoom.id, message_type: 'text',
      content: input.trim(), parent_message_id: replyTo?.id,
    }))
    setInput(''); setReplyTo(null)
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f || !activeRoom) return
    setUploading(true)
    try {
      const res = await uploadFile(token, f)
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'message', room_id: activeRoom.id,
          message_type: res.mime_type?.startsWith('image/') ? 'image' : 'file',
          content: '', file_url: res.url, file_name: res.file_name,
          file_size: res.file_size, mime_type: res.mime_type,
          parent_message_id: replyTo?.id,
        }))
        setReplyTo(null)
      }
    } catch (err: any) { alert(err.message) }
    finally { setUploading(false); if (fileInputRef.current) fileInputRef.current.value = '' }
  }

  async function saveEdit() {
    if (!editing) return
    try {
      const updated = await editMessage(token, editing.id, editing.content)
      setMessages(prev => prev.map(m => m.id === updated.id ? updated : m))
      setEditing(null)
    } catch (e: any) { alert(e.message) }
  }

  async function delMsg(m: Msg) {
    if (!confirm('Удалить сообщение?')) return
    try { await deleteMessage(token, m.id) } catch (e: any) { alert(e.message) }
    setOpenMenu(null)
  }

  async function openDM(user: User) {
    try {
      const room = await startDM(token, user.id)
      setShowNewDM(false); setShowCreateMenu(false)
      const fresh = await refreshRooms()
      const found = fresh.find(r => r.id === room.id)
      if (found) selectRoom(found)
      else selectRoom({ id: room.id, name: '', type: 'private', peer_id: user.id, peer_name: user.display_name || user.username, members_count: 2 })
    } catch (e: any) { alert(e.message) }
  }

  async function createGroup() {
    if (!groupName.trim()) { alert('Введите название группы'); return }
    if (selectedMembers.length === 0) { alert('Выберите хотя бы одного участника'); return }
    try {
      const room = await createGroupChat(token, groupName.trim(), selectedMembers)
      setShowNewGroup(false); setShowCreateMenu(false)
      const newName = groupName.trim(); const count = selectedMembers.length + 1
      setGroupName(''); setSelectedMembers([])
      await refreshRooms()
      selectRoom({ id: room.id, name: newName, type: 'group', members_count: count })
    } catch (e: any) { alert(e.message) }
  }

  async function leaveCurrentRoom() {
    if (!activeRoom || activeRoom.type !== 'group') return
    if (!confirm(`Выйти из группы "${roomTitle(activeRoom)}"?`)) return
    try { await leaveRoom(token, activeRoom.id); selectRoom(null); setShowRoomMenu(false); await refreshRooms() }
    catch (e: any) { alert(e.message) }
  }

  async function deleteCurrentRoom() {
    if (!activeRoom || activeRoom.type !== 'group') return
    if (!confirm(`Удалить группу "${roomTitle(activeRoom)}" навсегда?\nВсе сообщения будут безвозвратно удалены.`)) return
    try { await deleteRoom(token, activeRoom.id); selectRoom(null); setShowRoomMenu(false); await refreshRooms() }
    catch (e: any) { alert(e.message) }
  }

  function toggleMember(id: string) {
    setSelectedMembers(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const fmtTime = (iso: string) => {
    try { return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }
    catch { return '' }
  }
  const fmtDate = (iso: string) => {
    try {
      const d = new Date(iso)
      const today = new Date()
      if (d.toDateString() === today.toDateString()) return fmtTime(iso)
      const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1)
      if (d.toDateString() === yesterday.toDateString()) return 'Вчера'
      return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })
    } catch { return '' }
  }
  function roomTitle(r: Room): string {
    if (r.type === 'private') return r.peer_name || 'Личный чат'
    return (r.name || '').trim() || 'Группа'
  }

  const mergedRooms: Room[] = useMemo(() => {
    const merged: Room[] = []
    const usersWithDM = new Set<string>()
    for (const r of rooms) {
      if (r.type === 'private' && r.peer_id) usersWithDM.add(r.peer_id)
      merged.push(r)
    }
    for (const u of users) {
      if (!usersWithDM.has(u.id)) {
        merged.push({
          id: `virtual-${u.id}`,
          name: '',
          type: 'private',
          peer_id: u.id,
          peer_name: u.display_name || u.username,
          members_count: 2,
        })
      }
    }
    return merged
  }, [rooms, users])

  const filteredRooms = mergedRooms.filter(r => {
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    const title = r.type === 'private' ? (r.peer_name || '') : (r.name || '')
    return title.toLowerCase().includes(q)
  })

  // Группировка сообщений: если подряд один отправитель — объединяем
  function groupMessages(msgs: Msg[]) {
    const groups: { sender_id: string; sender_name?: string; items: Msg[] }[] = []
    for (const m of msgs) {
      const last = groups[groups.length - 1]
      if (last && last.sender_id === m.sender_id && !m.parent_message_id) {
        last.items.push(m)
      } else {
        groups.push({ sender_id: m.sender_id, sender_name: m.sender_name, items: [m] })
      }
    }
    return groups
  }

  const showSidebar = !isMobile || !activeRoom
  const showChat = !isMobile || activeRoom

  return (
    <div style={{ display: 'flex', flex: 1, background: '#f5f5f5', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', height: '100%', minWidth: 0 }}>
      {/* === СПИСОК ЧАТОВ === */}
      {showSidebar && (
        <aside style={{
          width: isMobile ? '100%' : 320,
          background: '#f5f5f5', borderRight: '1px solid #e1dfdd',
          display: 'flex', flexDirection: 'column', height: '100%', flexShrink: 0,
        }}>
          {/* Заголовок списка */}
          <div style={{ padding: '16px 20px 8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0, color: '#252423' }}>Чат</h2>
              <div style={{ display: 'flex', gap: 4 }}>
                {auth.user.role === 'admin' && onOpenAdmin && (
                  <button onClick={onOpenAdmin} title="Админ-панель"
                    style={{ width: 32, height: 32, border: 0, background: 'transparent', cursor: 'pointer', borderRadius: 6, fontSize: 16 }}>👮</button>
                )}
                <button onClick={() => setShowSettings(true)} title="Настройки"
                  style={{ width: 32, height: 32, border: 0, background: 'transparent', cursor: 'pointer', borderRadius: 6, fontSize: 16 }}>⚙️</button>
                <button onClick={() => setShowCreateMenu(true)} title="Создать чат"
                  style={{ width: 32, height: 32, border: 0, background: '#6264a7', color: '#fff', cursor: 'pointer', borderRadius: 6, fontSize: 18, fontWeight: 700 }}>+</button>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Поиск"
                style={{
                  flex: 1, padding: '8px 12px', borderRadius: 6,
                  border: '1px solid #e1dfdd', background: '#fff',
                  fontSize: 14, outline: 'none',
                }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#605e5c', fontWeight: 600, marginTop: 4 }}>
              <span>Недавние</span>
              <span>{filteredRooms.length}</span>
            </div>
          </div>

          {/* Список комнат */}
          <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
            {filteredRooms.map(r => {
              const isActive = activeRoom?.id === r.id
              const title = roomTitle(r)
              const initial = title.charAt(0).toUpperCase()
              return (
                <div
                  key={r.id}
                  onClick={() => handleRoomClick(r)}
                  style={{
                    padding: '10px 20px', display: 'flex', alignItems: 'flex-start', gap: 12,
                    cursor: 'pointer', position: 'relative',
                    background: isActive ? '#ebebf0' : 'transparent',
                    borderLeft: isActive ? '3px solid #6264a7' : '3px solid transparent',
                  }}
                >
                  <div style={{
                    width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
                    background: r.type === 'group' ? '#e6d9ff' : '#e8ebfa',
                    color: r.type === 'group' ? '#7a3fd6' : '#6264a7',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: r.type === 'group' ? 20 : 16, fontWeight: 600,
                    position: 'relative',
                  }}>
                    {r.type === 'group' ? '👥' : initial}
                    {r.type === 'private' && (
                      <div style={{
                        position: 'absolute', bottom: -2, right: -2,
                        width: 12, height: 12,
                        background: r.peer_online ? '#4cd964' : '#d32f2f',
                        border: '2px solid #f5f5f5', borderRadius: '50%',
                      }} title={r.peer_online ? 'Онлайн' : 'Офлайн'} />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 2 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: '#252423', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {title}
                        {r.type === 'group' && <span style={{ fontSize: 11, opacity: 0.5, marginLeft: 4 }}>({r.members_count})</span>}
                      </div>
                      {r.last_message_time && (
                        <div style={{ fontSize: 11, color: '#605e5c', flexShrink: 0, marginLeft: 8 }}>
                          {fmtDate(r.last_message_time)}
                        </div>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: '#605e5c', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {r.last_message || 'Нет сообщений'}
                    </div>
                  </div>
                </div>
              )
            })}
            {filteredRooms.length === 0 && (
              <div style={{ padding: 30, textAlign: 'center', color: '#888', fontSize: 13 }}>
                {rooms.length === 0 ? 'Нажмите +, чтобы начать' : 'Ничего не найдено'}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* === ОКНО ЧАТА === */}
      {showChat && (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', background: '#fff', minWidth: 0 }}>
          {!activeRoom ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', color: '#605e5c', gap: 8 }}>
              <div style={{ fontSize: 48 }}>💬</div>
              <div>Выберите чат</div>
            </div>
          ) : (
            <>
              {/* Шапка чата */}
              <header style={{
                padding: '12px 20px', borderBottom: '1px solid #e1dfdd',
                display: 'flex', alignItems: 'center', gap: 12, background: '#fff',
              }}>
                {isMobile && (
                  <button onClick={() => selectRoom(null)}
                    style={{ background: 'transparent', border: 0, fontSize: 22, cursor: 'pointer', color: '#6264a7', padding: '4px 8px' }}>←</button>
                )}
                <div style={{
                  width: 32, height: 32, borderRadius: '50%',
                  background: activeRoom.type === 'group' ? '#e6d9ff' : '#e8ebfa',
                  color: activeRoom.type === 'group' ? '#7a3fd6' : '#6264a7',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: activeRoom.type === 'group' ? 18 : 14, fontWeight: 600,
                }}>
                  {activeRoom.type === 'group' ? '👥' : roomTitle(activeRoom).charAt(0).toUpperCase()}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 15, color: '#252423', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {roomTitle(activeRoom)}
                  </div>
                  <div style={{ fontSize: 11, color: '#605e5c' }}>
                    {activeRoom.type === 'group' ? `${members.length} участник(ов)` : 'Личный чат'}
                  </div>
                </div>

                {/* Вкладки */}
                <div style={{ display: 'flex', gap: 4, marginRight: 12 }}>
                  <button onClick={() => setChatTab('chat')} style={{
                    padding: '6px 12px', border: 0, background: 'transparent', cursor: 'pointer',
                    fontSize: 13, fontWeight: chatTab === 'chat' ? 600 : 400,
                    color: chatTab === 'chat' ? '#6264a7' : '#605e5c',
                    borderBottom: chatTab === 'chat' ? '2px solid #6264a7' : '2px solid transparent',
                  }}>Чат</button>
                  <button onClick={() => setChatTab('files')} style={{
                    padding: '6px 12px', border: 0, background: 'transparent', cursor: 'pointer',
                    fontSize: 13, fontWeight: chatTab === 'files' ? 600 : 400,
                    color: chatTab === 'files' ? '#6264a7' : '#605e5c',
                    borderBottom: chatTab === 'files' ? '2px solid #6264a7' : '2px solid transparent',
                  }}>Файлы</button>
                </div>

                {activeRoom.type === 'private' && activeRoom.peer_id && (
                  <button onClick={() => call.startCall(activeRoom.peer_id!, roomTitle(activeRoom))}
                    style={{ width: 36, height: 36, border: 0, background: '#f0f0f5', cursor: 'pointer', borderRadius: 6, fontSize: 16 }}
                    title="Видеозвонок">📹</button>
                )}
                <button onClick={() => setShowRoomMenu(true)}
                  style={{ width: 36, height: 36, border: 0, background: '#f0f0f5', cursor: 'pointer', borderRadius: 6, fontSize: 18, fontWeight: 700, color: '#605e5c' }}
                  title="Меню">⋮</button>
              </header>

              {/* Тело чата: либо сообщения, либо файлы */}
              {chatTab === 'chat' ? (
                <div style={{
                  flex: 1, overflowY: 'auto', padding: '16px 24px',
                  display: 'flex', flexDirection: 'column', gap: 16, background: '#f5f5f5',
                }}>
                  {groupMessages(messages).map((group, gi) => {
                    const isMe = group.sender_id === auth.user.id
                    const initials = (group.sender_name || 'пользователь').charAt(0).toUpperCase()
                    return (
                      <div key={gi} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                        <div style={{
                          width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                          background: isMe ? '#6264a7' : '#d6d6e3', color: isMe ? '#fff' : '#252423',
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
                              <div key={m.id}
                                onMouseEnter={() => setHoveredMsg(m.id)}
                                onMouseLeave={() => setHoveredMsg(null)}
                                style={{ position: 'relative' }}>
                                {m.parent_message_id && (
                                  <div style={{
                                    fontSize: 11, color: '#605e5c', marginBottom: 4,
                                    borderLeft: '2px solid #6264a7', paddingLeft: 8,
                                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                  }}>
                                    ↪ {m.parent_message_content || '📎 Вложение'}
                                  </div>
                                )}

                                <div style={{
                                  display: 'inline-block', maxWidth: '85%',
                                  padding: '8px 12px', borderRadius: 8,
                                  background: isMe ? '#e8ebfa' : '#fff',
                                  border: '1px solid #e1dfdd', color: '#252423', fontSize: 14,
                                  wordBreak: 'break-word',
                                }}>
                                  {m.deleted_at ? (
                                    <i style={{ color: '#888' }}>Сообщение удалено</i>
                                  ) : editing?.id === m.id ? (
                                    <div style={{ display: 'flex', gap: 6 }}>
                                      <input value={editing.content}
                                        onChange={e => setEditing({ ...editing, content: e.target.value })}
                                        style={{ flex: 1, padding: 6, borderRadius: 4, border: '1px solid #ccc', fontSize: 14 }} />
                                      <button onClick={saveEdit} style={miniBtnPrimary}>OK</button>
                                      <button onClick={() => setEditing(null)} style={miniBtnGray}>×</button>
                                    </div>
                                  ) : (
                                    <>
                                      {m.content && <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>}
                                      {m.file_url && m.mime_type?.startsWith('image/') && (
                                        <img src={`https://chat.a22mail.ru${m.file_url}`} alt=""
                                          style={{ maxWidth: 260, borderRadius: 4, marginTop: 6, cursor: 'pointer', display: 'block' }}
                                          onClick={() => window.open(`https://chat.a22mail.ru${m.file_url}`, '_blank')} />
                                      )}
                                      {m.file_url && !m.mime_type?.startsWith('image/') && (
                                        <a href={`https://chat.a22mail.ru${m.file_url}`} target="_blank" rel="noreferrer"
                                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 6, color: '#6264a7', textDecoration: 'none', fontSize: 13 }}>
                                          📎 {m.file_name} ({m.file_size ? Math.round(m.file_size / 1024) + ' KB' : ''})
                                        </a>
                                      )}
                                    </>
                                  )}
                                  {isMe && !m.deleted_at && (
                                    <span style={{ marginLeft: 8, display: 'inline-flex', verticalAlign: 'middle' }}>
                                      <MessageStatus readAt={m.read_at} deliveredAt={m.delivered_at} />
                                    </span>
                                  )}
                                </div>

                                {/* Кнопки при наведении */}
                                {hoveredMsg === m.id && !m.deleted_at && (
                                  <div style={{ position: 'absolute', right: 0, top: -8, display: 'flex', gap: 2, background: '#fff', border: '1px solid #e1dfdd', borderRadius: 6, padding: 2, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' }}>
                                    {REACTIONS.slice(0, 3).map(em => (
                                      <button key={em} onClick={() => setOpenMenu(null)} title={`Реакция ${em}`}
                                        style={{ border: 0, background: 'transparent', cursor: 'pointer', fontSize: 14, padding: '2px 4px' }}>{em}</button>
                                    ))}
                                    <button onClick={() => setReplyTo(m)} title="Ответить"
                                      style={{ border: 0, background: 'transparent', cursor: 'pointer', fontSize: 14, padding: '2px 4px' }}>↪</button>
                                    {m.sender_id === auth.user.id && (
                                      <button onClick={() => setEditing({ id: m.id, content: m.content })} title="Изменить"
                                        style={{ border: 0, background: 'transparent', cursor: 'pointer', fontSize: 14, padding: '2px 4px' }}>✏️</button>
                                    )}
                                    {(m.sender_id === auth.user.id || auth.user.role === 'admin') && (
                                      <button onClick={() => delMsg(m)} title="Удалить"
                                        style={{ border: 0, background: 'transparent', cursor: 'pointer', fontSize: 14, padding: '2px 4px', color: '#d32f2f' }}>🗑️</button>
                                    )}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                  {messages.length === 0 && (
                    <div style={{ textAlign: 'center', color: '#888', padding: 40, fontSize: 13 }}>
                      Нет сообщений. Напишите первым!
                    </div>
                  )}
                  <div ref={endRef} />
                </div>
              ) : (
                <div style={{ flex: 1, overflowY: 'auto', padding: 24, background: '#f5f5f5' }}>
                  <h3 style={{ marginTop: 0, fontSize: 16, color: '#252423' }}>📁 Файлы в чате</h3>
                  {messages.filter(m => m.file_url).length === 0 ? (
                    <div style={{ textAlign: 'center', color: '#888', padding: 40, fontSize: 13 }}>Файлов пока нет</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {messages.filter(m => m.file_url).map(m => (
                        <a key={m.id} href={`https://chat.a22mail.ru${m.file_url}`} target="_blank" rel="noreferrer"
                          style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 10, background: '#fff', borderRadius: 6, border: '1px solid #e1dfdd', color: '#252423', textDecoration: 'none' }}>
                          <span style={{ fontSize: 20 }}>{m.mime_type?.startsWith('image/') ? '🖼️' : '📎'}</span>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>{m.file_name}</div>
                            <div style={{ fontSize: 11, color: '#605e5c' }}>
                              {m.sender_name} • {fmtTime(m.created_at)}
                            </div>
                          </div>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Поле ввода */}
              <div style={{ padding: '12px 20px', borderTop: '1px solid #e1dfdd', background: '#fff' }}>
                {replyTo && (
                  <div style={{ background: '#f5f5f5', padding: '6px 12px', borderRadius: 6, marginBottom: 8, display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#605e5c' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Ответ на: <i>{replyTo.content.slice(0, 50)}</i>
                    </span>
                    <button onClick={() => setReplyTo(null)} style={{ background: 'transparent', border: 0, cursor: 'pointer', color: '#6264a7' }}>×</button>
                  </div>
                )}
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  background: '#f5f5f5', borderRadius: 8, padding: '6px 12px',
                  border: '1px solid #e1dfdd',
                }}>
                  <input ref={fileInputRef} type="file" onChange={handleUpload} style={{ display: 'none' }} />
                  <button onClick={() => fileInputRef.current?.click()} disabled={uploading} title="Прикрепить файл"
                    style={{ border: 0, background: 'transparent', cursor: 'pointer', fontSize: 18, color: '#6264a7', padding: 4 }}>
                    {uploading ? '⏳' : '📎'}
                  </button>
                  <input value={input} onChange={e => setInput(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
                    placeholder="Введите сообщение"
                    style={{ flex: 1, border: 0, outline: 'none', background: 'transparent', fontSize: 14, padding: '6px 0', color: '#252423' }} />
                  <button onClick={send} title="Отправить"
                    style={{ border: 0, background: 'transparent', cursor: 'pointer', fontSize: 18, color: '#6264a7', padding: 4 }}>➤</button>
                </div>
              </div>
            </>
          )}
        </main>
      )}

      {/* === ПРАВАЯ ПАНЕЛЬ: ДЕТАЛИ ЧАТА === */}
      {!isMobile && activeRoom && (
        <aside style={{
          width: 280, background: '#fff', borderLeft: '1px solid #e1dfdd',
          display: 'flex', flexDirection: 'column', flexShrink: 0, overflowY: 'auto',
        }}>
          <div style={{ padding: 20, textAlign: 'center', borderBottom: '1px solid #e1dfdd' }}>
            <div style={{
              width: 72, height: 72, borderRadius: '50%', margin: '0 auto 12px',
              background: activeRoom.type === 'group' ? '#e6d9ff' : '#e8ebfa',
              color: activeRoom.type === 'group' ? '#7a3fd6' : '#6264a7',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32,
            }}>
              {activeRoom.type === 'group' ? '👥' : roomTitle(activeRoom).charAt(0).toUpperCase()}
            </div>
            <div style={{ fontWeight: 600, fontSize: 15, color: '#252423', marginBottom: 4 }}>
              {roomTitle(activeRoom)}
            </div>
            <div style={{ fontSize: 12, color: '#605e5c' }}>
              {activeRoom.type === 'group' ? 'Групповой чат' : 'Личный чат'}
            </div>
          </div>

          <div style={{ padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#252423' }}>
                Участники ({members.length})
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {members.map((m: any) => (
                <div key={m.user_id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%', background: '#e8ebfa',
                    color: '#6264a7', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 12, fontWeight: 600,
                  }}>
                    {(m.display_name || m.username).charAt(0).toUpperCase()}
                  </div>
                  <div style={{ fontSize: 13, color: '#252423' }}>
                    {m.display_name || m.username}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ padding: 16, borderTop: '1px solid #e1dfdd' }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#252423', marginBottom: 12 }}>Опции</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <button onClick={() => setShowRoomMenu(true)} style={rightOptBtn}>⚙️ Настройки</button>
              {activeRoom.type === 'group' && (
                <>
                  {(activeRoom.created_by === auth.user.id || auth.user.role === 'admin') && (
                    <button onClick={deleteCurrentRoom} style={{ ...rightOptBtn, color: '#d32f2f' }}>🗑️ Удалить</button>
                  )}
                  <button onClick={leaveCurrentRoom} style={{ ...rightOptBtn, color: '#d32f2f' }}>🚪 Покинуть</button>
                </>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* === МОДАЛКИ (сохранены из предыдущих версий) === */}

      {/* Меню комнаты */}
      {showRoomMenu && activeRoom && (
        <Modal onClose={() => setShowRoomMenu(false)} isMobile={isMobile}>
          <h3 style={{ marginTop: 0, color: '#fff' }}>{roomTitle(activeRoom)}</h3>
          <button onClick={() => { setShowRoomMenu(false); setShowSettings(true) }} style={menuLargeBtn}>⚙️ Настройки уведомлений</button>
          {activeRoom.type === 'group' && (activeRoom.created_by === auth.user.id || auth.user.role === 'admin') && (
            <button onClick={deleteCurrentRoom} style={{ ...menuLargeBtn, background: '#7a1f1f' }}>🗑️ Удалить группу</button>
          )}
          {activeRoom.type === 'group' && (
            <button onClick={leaveCurrentRoom} style={{ ...menuLargeBtn, background: '#d32f2f' }}>🚪 Выйти из группы</button>
          )}
          <button onClick={() => setShowRoomMenu(false)} style={{ ...btnGray, width: '100%', marginTop: 8 }}>Отмена</button>
        </Modal>
      )}

      {/* Настройки */}
      {showSettings && (
        <Modal onClose={() => setShowSettings(false)} isMobile={isMobile}>
          <h3 style={{ marginTop: 0 }}>⚙️ Настройки уведомлений</h3>
          <label style={settingRow}>
            <span>🔔 Всплывающие уведомления</span>
            <input type="checkbox" checked={notif.settings.notificationsEnabled}
              onChange={async e => {
                const enabled = e.target.checked
                notif.updateSettings({ notificationsEnabled: enabled })
                if (enabled && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
                  await notif.requestPermission()
                }
              }}
              style={{ width: 22, height: 22, cursor: 'pointer' }} />
          </label>
          <label style={settingRow}>
            <span>🔊 Звуковой сигнал</span>
            <input type="checkbox" checked={notif.settings.soundEnabled}
              onChange={e => notif.updateSettings({ soundEnabled: e.target.checked })}
              style={{ width: 22, height: 22, cursor: 'pointer' }} />
          </label>
          {notif.settings.notificationsEnabled && typeof Notification !== 'undefined' && Notification.permission === 'default' && (
            <button onClick={() => notif.requestPermission()} style={{ width: '100%', marginTop: 12, padding: 12, background: '#4a4aff', border: 0, borderRadius: 6, color: '#fff', cursor: 'pointer', fontSize: 14, minHeight: 44 }}>
              Разрешить уведомления в браузере
            </button>
          )}
          <button onClick={() => { notif.playBeep(); notif.notify('A22 Messenger', 'Тест уведомления'); }}
            style={{ width: '100%', marginTop: 12, padding: 12, background: '#444', border: 0, borderRadius: 6, color: '#fff', cursor: 'pointer', fontSize: 14, minHeight: 44 }}>
            🔔 Тест уведомления
          </button>
          {typeof window !== 'undefined' && window.electronAPI?.isElectron && (
            <label style={settingRow}>
              <span>🚀 Запускать при старте системы</span>
              <input type="checkbox" checked={autoLaunch}
                onChange={async e => {
                  setAutoLaunch(e.target.checked)
                  await window.electronAPI!.setAutoLaunch(e.target.checked)
                }}
                style={{ width: 22, height: 22, cursor: 'pointer' }} />
            </label>
          )}
          <div style={{ marginTop: 20, paddingTop: 20, borderTop: '1px solid #444', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 12, opacity: 0.7 }}>Скачать приложение</div>
            <DownloadButton variant="dark" platform="windows" />
            <DownloadButton variant="dark" platform="android" />
            <DownloadButton variant="dark" platform="macos" />
          </div>
          <button onClick={() => setShowSettings(false)} style={{ ...btnGray, width: '100%', marginTop: 12, minHeight: 44 }}>Закрыть</button>
        </Modal>
      )}

      {/* Создать чат */}
      {showCreateMenu && (
        <Modal onClose={() => setShowCreateMenu(false)} isMobile={isMobile}>
          <h3 style={{ marginTop: 0 }}>Создать чат</h3>
          <button onClick={() => { setShowCreateMenu(false); setShowNewDM(true) }} style={menuLargeBtn}>👤 Написать пользователю</button>
          <button onClick={() => { setShowCreateMenu(false); setShowNewGroup(true) }} style={menuLargeBtn}>👥 Создать группу</button>
          <button onClick={() => setShowCreateMenu(false)} style={{ ...btnGray, width: '100%', marginTop: 8 }}>Отмена</button>
        </Modal>
      )}

      {/* Новый DM */}
      {showNewDM && (
        <Modal onClose={() => setShowNewDM(false)} isMobile={isMobile}>
          <h3 style={{ marginTop: 0 }}>Написать пользователю</h3>
          <div style={{ maxHeight: '60vh', overflowY: 'auto', marginBottom: 12 }}>
            {users.map(u => (
              <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #333', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#e8ebfa', color: '#6264a7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, flexShrink: 0 }}>
                    {(u.display_name || u.username).charAt(0).toUpperCase()}
                  </div>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {u.display_name || u.username}
                  </span>
                </div>
                <button onClick={() => openDM(u)} style={smallPrimaryBtn}>Написать</button>
              </div>
            ))}
            {users.length === 0 && <div style={{ padding: 20, textAlign: 'center', color: '#888' }}>Нет пользователей</div>}
          </div>
          <button onClick={() => setShowNewDM(false)} style={{ ...btnGray, width: '100%', minHeight: 44 }}>Закрыть</button>
        </Modal>
      )}

      {/* Новая группа */}
      {showNewGroup && (
        <Modal onClose={() => setShowNewGroup(false)} isMobile={isMobile}>
          <h3 style={{ marginTop: 0 }}>Создать группу</h3>
          <label style={lbl}>Название <span style={{ color: '#f88' }}>*</span></label>
          <input value={groupName} onChange={e => setGroupName(e.target.value)} placeholder="Например: Рабочая группа"
            style={{ ...inp, width: '100%', marginBottom: 4 }} autoFocus />
          <div style={{ fontSize: 11, color: '#888', marginBottom: 12 }}>Обязательное поле</div>
          <label style={lbl}>Участники ({selectedMembers.length} выбрано)</label>
          <div style={{ maxHeight: '40vh', overflowY: 'auto', marginBottom: 16, border: '1px solid #444', borderRadius: 6, padding: 8 }}>
            {users.map(u => (
              <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 6px', borderBottom: '1px solid #333', cursor: 'pointer' }}>
                <input type="checkbox" checked={selectedMembers.includes(u.id)} onChange={() => toggleMember(u.id)}
                  style={{ width: 20, height: 20, cursor: 'pointer' }} />
                <span>{u.display_name || u.username}</span>
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={createGroup}
              disabled={!groupName.trim() || selectedMembers.length === 0}
              style={{ ...btnPrimary, flex: 1, opacity: (!groupName.trim() || selectedMembers.length === 0) ? 0.5 : 1 }}>
              Создать
            </button>
            <button onClick={() => { setShowNewGroup(false); setGroupName(''); setSelectedMembers([]) }} style={{ ...btnGray, flex: 1 }}>Отмена</button>
          </div>
        </Modal>
      )}

      {/* Звонки */}
      {call.state === 'incoming' && call.incoming && (
        <IncomingCall fromName={call.incoming.fromName} onAccept={call.acceptCall} onReject={call.rejectCall} />
      )}
      {(call.state === 'active' || call.state === 'calling') && (
        <CallModal localStream={call.localStream} participants={call.participants}
          onHangup={call.hangup} onAddParticipant={() => setShowAddParticipant(true)} />
      )}
      {showAddParticipant && (
        <Modal onClose={() => setShowAddParticipant(false)} isMobile={isMobile}>
          <h3 style={{ marginTop: 0 }}>Добавить участника</h3>
          {users.filter(u => u.id !== auth.user.id && !call.participants[u.id]).map(u => (
            <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #333' }}>
              <span>{u.display_name || u.username}</span>
              <button onClick={() => { call.addParticipant(u.id, u.display_name || u.username); setShowAddParticipant(false) }} style={smallPrimaryBtn}>+ Добавить</button>
            </div>
          ))}
          <button onClick={() => setShowAddParticipant(false)} style={{ ...btnGray, width: '100%', marginTop: 12 }}>Закрыть</button>
        </Modal>
      )}
    </div>
  )
}

function Modal({ children, onClose, isMobile }: { children: React.ReactNode; onClose: () => void; isMobile: boolean }) {
  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center',
      zIndex: 500, padding: isMobile ? 0 : 16,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: '#252545', padding: 24, color: '#fff',
        borderRadius: isMobile ? '16px 16px 0 0' : 12,
        width: isMobile ? '100%' : 440, maxWidth: '100%',
        maxHeight: '90vh', overflowY: 'auto',
        paddingBottom: isMobile ? 'max(24px, env(safe-area-inset-bottom))' : 24,
      }}>
        {children}
      </div>
    </div>
  )
}

// стили
const menuBtn: React.CSSProperties = { padding: '10px 16px', background: 'transparent', border: 0, color: '#252423', cursor: 'pointer', fontSize: 14, textAlign: 'left', minHeight: 40 }
const menuLargeBtn: React.CSSProperties = { display: 'block', width: '100%', padding: '16px 20px', background: '#4a4aff', border: 0, borderRadius: 8, color: '#fff', cursor: 'pointer', fontSize: 16, fontWeight: 600, textAlign: 'left', marginBottom: 10, minHeight: 56 }
const btnPrimary: React.CSSProperties = { padding: '10px 16px', background: '#6264a7', border: 0, color: '#fff', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }
const btnGray: React.CSSProperties = { padding: '10px 16px', background: '#444', border: 0, color: '#fff', borderRadius: 6, cursor: 'pointer' }
const inp: React.CSSProperties = { padding: 12, borderRadius: 6, border: '1px solid #444', background: '#1a1a2e', color: '#fff', fontSize: 16 }
const lbl: React.CSSProperties = { display: 'block', fontSize: 12, opacity: 0.8, marginBottom: 6 }
const miniBtnPrimary: React.CSSProperties = { padding: '4px 10px', background: '#6264a7', color: '#fff', border: 0, borderRadius: 4, cursor: 'pointer', fontSize: 12 }
const miniBtnGray: React.CSSProperties = { padding: '4px 10px', background: '#ccc', border: 0, borderRadius: 4, cursor: 'pointer', fontSize: 12 }
const smallPrimaryBtn: React.CSSProperties = { padding: '6px 14px', background: '#6264a7', color: '#fff', border: 0, borderRadius: 4, cursor: 'pointer', fontSize: 12, minHeight: 32 }
const settingRow: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid #333', cursor: 'pointer' }
const rightOptBtn: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: 'transparent', border: 0, color: '#252423', cursor: 'pointer', borderRadius: 6, fontSize: 13, textAlign: 'left', width: '100%' }
