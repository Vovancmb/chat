export const DOWNLOAD_URL = 'https://chat.a22mail.ru/downloads/a22-messenger-setup.exe'

async function jpost(url: string, body: any, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(await r.text())
  return r.status === 204 ? null : r.json()
}
async function jget(url: string, token: string) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export const login = (u: string, p: string) => jpost('https://chat.a22mail.ru/api/login', { username: u, password: p })

export const getRooms = (t: string) => jget('https://chat.a22mail.ru/api/rooms', t)
export const getMessages = (t: string, roomID: string) => jget(`https://chat.a22mail.ru/api/rooms/${roomID}/messages`, t)
export const createRoom = (t: string, name: string, type: string, member_ids: string[] = []) =>
  jpost('https://chat.a22mail.ru/api/rooms', { name, type, member_ids }, t)
export const getRoomMembers = (t: string, id: string) => jget(`https://chat.a22mail.ru/api/rooms/${id}/members`, t)
export const addRoomMember = (t: string, id: string, user_id: string) =>
  jpost(`https://chat.a22mail.ru/api/rooms/${id}/members`, { user_id }, t)

export const getReplies = (t: string, id: string) => jget(`https://chat.a22mail.ru/api/messages/${id}/replies`, t)
export async function editMessage(t: string, id: string, content: string) {
  const r = await fetch(`https://chat.a22mail.ru/api/messages/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({ content }),
  })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}
export async function deleteMessage(t: string, id: string) {
  const r = await fetch(`https://chat.a22mail.ru/api/messages/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${t}` },
  })
  if (!r.ok && r.status !== 204) throw new Error(await r.text())
}

export const getAllUsers = (t: string) => jget('https://chat.a22mail.ru/api/users', t)

export async function uploadFile(t: string, file: File) {
  const fd = new FormData()
  fd.append('file', file)
  const r = await fetch('https://chat.a22mail.ru/api/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}` },
    body: fd,
  })
  if (!r.ok) throw new Error(await r.text())
  return r.json() as Promise<{ url: string; file_name: string; file_size: number; mime_type: string }>
}

export const startDM = (t: string, userId: string) =>
  jpost('https://chat.a22mail.ru/api/dm', { user_id: userId }, t) as Promise<{ id: string; type: string }>

export const getMe = (t: string) => jget('https://chat.a22mail.ru/api/me', t)
export async function changeMyPassword(t: string, oldPwd: string, newPwd: string) {
  const r = await fetch('https://chat.a22mail.ru/api/me/password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({ old_password: oldPwd, new_password: newPwd }),
  })
  if (!r.ok) throw new Error(await r.text())
}

export const adminListUsers = (t: string, q = '', filter = 'all') =>
  jget(`https://chat.a22mail.ru/api/admin/users?q=${encodeURIComponent(q)}&filter=${filter}`, t)
export const adminCreateUser = (t: string, u: any) => jpost('https://chat.a22mail.ru/api/admin/users', u, t)
export async function adminUpdateUser(t: string, id: string, patch: any) {
  const r = await fetch(`https://chat.a22mail.ru/api/admin/users/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify(patch),
  })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}
export async function adminDeleteUser(t: string, id: string) {
  const r = await fetch(`https://chat.a22mail.ru/api/admin/users/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${t}` },
  })
  if (!r.ok && r.status !== 204) throw new Error(await r.text())
}
export const adminBlockUser = (t: string, id: string, reason = '') =>
  jpost(`https://chat.a22mail.ru/api/admin/users/${id}/block`, { reason }, t)
export const adminUnblockUser = (t: string, id: string) =>
  jpost(`https://chat.a22mail.ru/api/admin/users/${id}/unblock`, {}, t)
export const adminResetPassword = (t: string, id: string, password: string) =>
  jpost(`https://chat.a22mail.ru/api/admin/users/${id}/reset-password`, { password }, t)
export const adminStats = (t: string) => jget('https://chat.a22mail.ru/api/admin/stats', t)
export const adminAudit = (t: string) => jget('https://chat.a22mail.ru/api/admin/audit', t)

// WebSocket для звонков
export function callWS(token: string): WebSocket {
  // Абсолютный URL — работает и в браузере, и в Electron (file://), где location.host пуст
  return new WebSocket(`wss://chat.a22mail.ru/ws/call?token=${token}`)
}

// Создать групповой чат
export const createGroupChat = (t: string, name: string, member_ids: string[]) =>
  jpost('https://chat.a22mail.ru/api/rooms', { name, type: 'group', member_ids }, t)

export async function leaveRoom(t: string, roomID: string) {
  const r = await fetch(`https://chat.a22mail.ru/api/rooms/${roomID}/leave`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}` },
  })
  if (!r.ok && r.status !== 204) throw new Error(await r.text())
}

export async function deleteRoom(t: string, roomID: string) {
  const r = await fetch(`https://chat.a22mail.ru/api/rooms/${roomID}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${t}` },
  })
  if (!r.ok && r.status !== 204) throw new Error(await r.text())
}

export type ActivityItem = {
  id: string
  type: 'new' | 'reply' | 'reply_in_thread'
  room_id: string
  room_type: string
  room_name: string
  sender_id: string
  sender_name: string
  content: string
  parent_content?: string
  created_at: string
  read_at?: string
}

export const getActivity = (t: string, limit = 100) =>
  jget(`https://chat.a22mail.ru/api/activity?limit=${limit}`, t) as Promise<ActivityItem[]>

// === Календарь ===
export type CalendarEvent = {
  id: string
  user_id: string
  title: string
  description: string
  location: string
  start_time: string
  end_time: string
  color: string
  all_day: boolean
}

export const getCalendarEvents = (t: string, from: string, to: string) =>
  jget(`https://chat.a22mail.ru/api/calendar/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, t) as Promise<CalendarEvent[]>

export const createCalendarEvent = (t: string, e: {
  title: string; description?: string; location?: string;
  start_time: string; end_time: string; color?: string; all_day?: boolean
}) => jpost('https://chat.a22mail.ru/api/calendar/events', e, t) as Promise<CalendarEvent>

export async function updateCalendarEvent(t: string, id: string, patch: Partial<CalendarEvent>) {
  const r = await fetch(`https://chat.a22mail.ru/api/calendar/events/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify(patch),
  })
  if (!r.ok) throw new Error(await r.text())
  return r.json() as Promise<CalendarEvent>
}

export async function deleteCalendarEvent(t: string, id: string) {
  const r = await fetch(`https://chat.a22mail.ru/api/calendar/events/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${t}` },
  })
  if (!r.ok && r.status !== 204) throw new Error(await r.text())
}

// === Office документы ===
export const getOfficeFiles = (t: string, roomId?: string) =>
  jget(`https://chat.a22mail.ru/api/office/files${roomId ? '?room_id=' + roomId : ''}`, t) as Promise<any[]>

export async function uploadOfficeFile(t: string, file: File, roomId?: string) {
  const fd = new FormData()
  fd.append('file', file)
  if (roomId) fd.append('room_id', roomId)
  const r = await fetch('https://chat.a22mail.ru/api/office/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}` },
    body: fd,
  })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export const getOfficeConfig = (t: string, docId: string, mode: 'edit' | 'view' = 'edit') =>
  jget(`https://chat.a22mail.ru/api/office/config?doc_id=${docId}&mode=${mode}`, t) as Promise<any>

export const createOfficeFile = (t: string, type: 'docx' | 'xlsx' | 'pptx', name: string) =>
  jpost('https://chat.a22mail.ru/api/office/create', { type, name }, t) as Promise<{ id: string; file_name: string; file_type: string }>

// === Папки офиса ===
export type OfficeFolder = {
  id: string
  name: string
  created_at: string
  files_count: number
}

export const getOfficeFolders = (t: string) =>
  jget('https://chat.a22mail.ru/api/office/folders', t) as Promise<OfficeFolder[]>

export const createOfficeFolder = (t: string, name: string) =>
  jpost('https://chat.a22mail.ru/api/office/folders', { name }, t) as Promise<OfficeFolder>

export async function deleteOfficeFolder(t: string, id: string) {
  const r = await fetch(`https://chat.a22mail.ru/api/office/folders/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${t}` },
  })
  if (!r.ok && r.status !== 204) throw new Error(await r.text())
}

export async function moveOfficeDocument(t: string, docId: string, folderId: string | null) {
  const r = await fetch('https://chat.a22mail.ru/api/office/folders/move', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({ doc_id: docId, folder_id: folderId }),
  })
  if (!r.ok) throw new Error(await r.text())
}

export async function uploadAvatar(t: string, file: File) {
  const fd = new FormData()
  fd.append('file', file)
  const r = await fetch('https://chat.a22mail.ru/api/me/avatar', {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}` },
    body: fd,
  })
  if (!r.ok) throw new Error(await r.text())
  return r.json() as Promise<{ avatar_url: string }>
}



// === Встречи ===
export type Meeting = {
  id: string; title: string; description: string;
  start_time: string; end_time: string;
  access_token: string; access_code: string;
  organizer_id: string; organizer_name: string;
  started_at?: string | null;
}

export const getMeetings = (t: string, from: string, to: string) =>
  jget(`https://chat.a22mail.ru/api/meetings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, t) as Promise<Meeting[]>

export const createMeeting = (t: string, data: {
  title: string; description?: string;
  start_time: string; end_time: string;
  participant_ids: string[];
}) => jpost('https://chat.a22mail.ru/api/meetings', data, t) as Promise<{
  id: string; title: string; start_time: string; end_time: string;
  access_token: string; access_code: string; link: string;
}>

export async function deleteMeeting(t: string, id: string) {
  const r = await fetch(`https://chat.a22mail.ru/api/meetings/${id}`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${t}` },
  })
  if (!r.ok && r.status !== 204) throw new Error(await r.text())
}

export const getMeeting = (t: string, id: string) =>
  jget(`https://chat.a22mail.ru/api/meetings/${id}`, t) as Promise<Meeting>

export const getMeetingParticipants = (t: string, id: string) =>
  jget(`https://chat.a22mail.ru/api/meetings/${id}/participants`, t) as Promise<any[]>

export const getOrganizerSession = (t: string, id: string) =>
  jpost(`https://chat.a22mail.ru/api/meetings/${id}/session`, {}, t) as Promise<{ session_token: string; meeting_id: string }>

export const startMeeting = (t: string, id: string) =>
  jpost(`https://chat.a22mail.ru/api/meetings/${id}/start`, {}, t)

export const getMeetingPublicInfo = (token: string) =>
  fetch(`https://chat.a22mail.ru/api/meetings/public/${token}`).then(r => {
    if (!r.ok) return r.text().then(t => { throw new Error(t) })
    return r.json()
  })

export const verifyMeetingCode = (access_token: string, code: string) =>
  fetch('https://chat.a22mail.ru/api/meetings/public/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ access_token, code }),
  }).then(r => {
    if (!r.ok) return r.text().then(t => { throw new Error(t) })
    return r.json()
  })

export const joinMeetingPublic = (meeting_id: string, session_token: string, name: string) =>
  fetch('https://chat.a22mail.ru/api/meetings/public/join', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ meeting_id, session_token, name }),
  }).then(r => {
    if (!r.ok) return r.text().then(t => { throw new Error(t) })
    return r.json()
  })
