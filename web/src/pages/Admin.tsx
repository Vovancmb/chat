import { useEffect, useState } from 'react'
import {
  adminListUsers, adminCreateUser, adminUpdateUser, adminDeleteUser,
  adminBlockUser, adminUnblockUser, adminResetPassword,
  adminStats, adminAudit,
} from '../api'
import { useIsMobile } from '../hooks/useIsMobile'

type User = {
  id: string; username: string; display_name: string; role: string;
  is_blocked: boolean; blocked_reason?: string; must_change_password: boolean;
  created_at: string; last_login_at?: string;
}
type Audit = {
  id: string; actor_username?: string; action: string;
  target_username?: string; details?: any; created_at: string;
}
type Stats = { total: number; active: number; blocked: number; admins: number }

export default function Admin({ auth, onClose, onChangePassword }: { auth: any; onClose: () => void; onChangePassword: () => void }) {
  const token = auth.token
  const isMobile = useIsMobile()
  const [tab, setTab] = useState<'users' | 'audit'>('users')
  const [users, setUsers] = useState<User[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [audit, setAudit] = useState<Audit[]>([])
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | 'active' | 'blocked' | 'admin'>('all')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [newU, setNewU] = useState({ username: '', password: '', display_name: '', role: 'member' })
  const [createdPwd, setCreatedPwd] = useState<{ username: string; password: string } | null>(null)

  const [resetFor, setResetFor] = useState<User | null>(null)
  const [newPwd, setNewPwd] = useState('')
  const [newPwdConfirm, setNewPwdConfirm] = useState('')
  const [resetError, setResetError] = useState('')

  const [blockFor, setBlockFor] = useState<User | null>(null)
  const [blockReason, setBlockReason] = useState('')

  async function refresh() {
    setLoading(true); setErr('')
    try {
      const [u, s] = await Promise.all([
        adminListUsers(token, q, filter),
        adminStats(token),
      ])
      setUsers(u || [])
      setStats(s)
      if (tab === 'audit') setAudit(await adminAudit(token))
    } catch (e: any) { setErr(e.message) }
    finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, [q, filter, tab])

  function genPassword() {
    const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    let p = ''
    for (let i = 0; i < 12; i++) p += chars[Math.floor(Math.random() * chars.length)]
    return p
  }

  async function create() {
    setErr('')
    try {
      const u = await adminCreateUser(token, newU)
      setCreatedPwd({ username: u.username, password: newU.password })
      setNewU({ username: '', password: '', display_name: '', role: 'member' })
      setCreateOpen(false)
      refresh()
    } catch (e: any) { setErr(e.message) }
  }

  async function changeRole(u: User, role: string) {
    try { await adminUpdateUser(token, u.id, { role }); refresh() }
    catch (e: any) { alert(e.message) }
  }

  async function doReset() {
    if (!resetFor) return
    if (newPwd.length < 6) { setResetError('Пароль должен быть не менее 6 символов'); return }
    if (newPwd !== newPwdConfirm) { setResetError('Пароли не совпадают'); return }
    setResetError('')
    try {
      await adminResetPassword(token, resetFor.id, newPwd)
      const uname = resetFor.username
      setResetFor(null)
      setNewPwd(''); setNewPwdConfirm(''); setResetError('')
      alert(`Пароль пользователя @${uname} обновлён`)
      refresh()
    } catch (e: any) { setResetError(e.message) }
  }

  async function doBlock() {
    if (!blockFor) return
    try {
      await adminBlockUser(token, blockFor.id, blockReason)
      setBlockFor(null); setBlockReason(''); refresh()
    } catch (e: any) { alert(e.message) }
  }
  async function unblock(u: User) {
    try { await adminUnblockUser(token, u.id); refresh() } catch (e: any) { alert(e.message) }
  }
  async function delUser(u: User) {
    if (u.username === 'admin') { alert('Нельзя удалить admin'); return }
    if (!confirm(`Удалить пользователя @${u.username}? Действие необратимо.`)) return
    try { await adminDeleteUser(token, u.id); refresh() } catch (e: any) { alert(e.message) }
  }
  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text)
      .then(() => alert('Скопировано в буфер обмена'))
      .catch(() => alert('Не удалось скопировать'))
  }

  return (
    <div style={{
      minHeight: '100dvh',
      background: '#f5f5f5',
      padding: isMobile ? 12 : 32,
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      color: '#252423',
    }}>
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>

        {/* Шапка */}
        <div style={{
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          justifyContent: 'space-between',
          alignItems: isMobile ? 'stretch' : 'center',
          gap: 12, marginBottom: 24,
        }}>
          <div>
            <h1 style={{ fontSize: isMobile ? 20 : 24, fontWeight: 700, margin: 0 }}>Панель администратора</h1>
            <div style={{ fontSize: 13, color: '#605e5c', marginTop: 4 }}>Управление пользователями и журнал действий</div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={onChangePassword} style={btnSecondary}>🔑 Сменить пароль</button>
            <button onClick={onClose} style={btnSecondary}>← Назад в чат</button>
          </div>
        </div>

        {/* Статистика */}
        {stats && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, 1fr)',
            gap: 12, marginBottom: 24,
          }}>
            <div style={statCardStyle('#6264a7')}>
              <div style={statNumStyle}>{stats.total}</div>
              <div style={statLabelStyle}>Всего</div>
            </div>
            <div style={statCardStyle('#2a8c3a')}>
              <div style={statNumStyle}>{stats.active}</div>
              <div style={statLabelStyle}>Активных</div>
            </div>
            <div style={statCardStyle('#d32f2f')}>
              <div style={statNumStyle}>{stats.blocked}</div>
              <div style={statLabelStyle}>Заблокировано</div>
            </div>
            <div style={statCardStyle('#f0a500')}>
              <div style={statNumStyle}>{stats.admins}</div>
              <div style={statLabelStyle}>Админов</div>
            </div>
          </div>
        )}

        {/* Табы */}
        <div style={{
          display: 'flex', gap: 4, marginBottom: 16,
          borderBottom: '1px solid #e1dfdd',
        }}>
          <button onClick={() => setTab('users')} style={tabStyle(tab === 'users')}>Пользователи</button>
          <button onClick={() => setTab('audit')} style={tabStyle(tab === 'audit')}>📝 Аудит</button>
        </div>

        {err && (
          <div style={{
            background: '#ffeaea', color: '#d32f2f', padding: '10px 14px',
            borderRadius: 8, marginBottom: 12, fontSize: 13,
          }}>{err}</div>
        )}

        {tab === 'users' && (
          <>
            {/* Тулбар */}
            <div style={{
              display: 'flex',
              flexDirection: isMobile ? 'column' : 'row',
              gap: 8, marginBottom: 16,
            }}>
              <input
                placeholder="🔍 Поиск по логину или имени"
                value={q}
                onChange={e => setQ(e.target.value)}
                style={{ ...inputStyle, flex: 1, minWidth: isMobile ? 0 : 240 }}
              />
              <select
                value={filter}
                onChange={e => setFilter(e.target.value as any)}
                style={{ ...inputStyle, minWidth: 160 }}
              >
                <option value="all">Все</option>
                <option value="active">Активные</option>
                <option value="blocked">Заблокированные</option>
                <option value="admin">Админы</option>
              </select>
              <button
                onClick={() => { setCreateOpen(true); setNewU({ username: '', password: genPassword(), display_name: '', role: 'member' }) }}
                style={btnPrimary}
              >+ Создать</button>
            </div>

            {/* Таблица */}
            <div style={{
              background: '#fff', borderRadius: 12,
              boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
              overflow: 'auto', WebkitOverflowScrolling: 'touch',
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: isMobile ? 720 : 'auto' }}>
                <thead>
                  <tr style={{ background: '#fafafa', borderBottom: '1px solid #e1dfdd' }}>
                    <th style={thStyle}>Логин</th>
                    <th style={thStyle}>Имя</th>
                    <th style={thStyle}>Роль</th>
                    <th style={thStyle}>Статус</th>
                    <th style={thStyle}>Последний вход</th>
                    <th style={{ ...thStyle, textAlign: 'right' }}>Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u.id} style={{
                      borderBottom: '1px solid #f0f0f0',
                      opacity: u.is_blocked ? 0.55 : 1,
                    }}>
                      <td style={tdStyle}>
                        <span style={{ fontWeight: 600 }}>{u.username}</span>
                        {u.must_change_password && (
                          <span title="Должен сменить пароль при входе"
                            style={{ marginLeft: 6, fontSize: 12, color: '#f0a500' }}>🔒</span>
                        )}
                      </td>
                      <td style={tdStyle}>{u.display_name || '—'}</td>
                      <td style={tdStyle}>
                        <select
                          value={u.role}
                          onChange={e => changeRole(u, e.target.value)}
                          style={{
                            padding: '6px 10px', borderRadius: 6,
                            border: '1px solid #e1dfdd', background: '#fff',
                            color: '#252423', fontSize: 13, cursor: 'pointer',
                          }}
                        >
                          <option value="member">member</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td style={tdStyle}>
                        {u.is_blocked
                          ? <span style={{ color: '#d32f2f', fontSize: 13 }}>🚫 {u.blocked_reason || 'заблокирован'}</span>
                          : <span style={{ color: '#2a8c3a', fontSize: 13 }}>✓ активен</span>}
                      </td>
                      <td style={{ ...tdStyle, fontSize: 12, color: '#605e5c' }}>
                        {u.last_login_at ? new Date(u.last_login_at).toLocaleString('ru-RU') : '—'}
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right' }}>
                        <button
                          onClick={() => { setResetFor(u); setNewPwd(''); setNewPwdConfirm(''); setResetError('') }}
                          style={actionBtnStyle('#6264a7')}
                          title="Сбросить пароль"
                        >🔑</button>
                        {u.is_blocked ? (
                          <button onClick={() => unblock(u)} style={actionBtnStyle('#2a8c3a')} title="Разблокировать">🔓</button>
                        ) : u.username !== 'admin' && (
                          <button onClick={() => { setBlockFor(u); setBlockReason('') }} style={actionBtnStyle('#f0a500')} title="Заблокировать">🚫</button>
                        )}
                        {u.username !== 'admin' && (
                          <button onClick={() => delUser(u)} style={actionBtnStyle('#d32f2f')} title="Удалить">🗑️</button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && !loading && (
                    <tr>
                      <td colSpan={6} style={{ padding: 40, textAlign: 'center', color: '#888' }}>
                        Ничего не найдено
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'audit' && (
          <div style={{
            background: '#fff', borderRadius: 12,
            boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
            overflow: 'auto', WebkitOverflowScrolling: 'touch',
          }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: isMobile ? 720 : 'auto' }}>
              <thead>
                <tr style={{ background: '#fafafa', borderBottom: '1px solid #e1dfdd' }}>
                  <th style={thStyle}>Время</th>
                  <th style={thStyle}>Админ</th>
                  <th style={thStyle}>Действие</th>
                  <th style={thStyle}>Цель</th>
                  <th style={thStyle}>Детали</th>
                </tr>
              </thead>
              <tbody>
                {audit.map(a => (
                  <tr key={a.id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                    <td style={{ ...tdStyle, fontSize: 12, color: '#605e5c', whiteSpace: 'nowrap' }}>
                      {new Date(a.created_at).toLocaleString('ru-RU')}
                    </td>
                    <td style={tdStyle}>{a.actor_username || '—'}</td>
                    <td style={tdStyle}><span style={actionBadgeStyle(a.action)}>{a.action}</span></td>
                    <td style={tdStyle}>{a.target_username || '—'}</td>
                    <td style={{ ...tdStyle, fontSize: 12, color: '#605e5c' }}>
                      {a.details ? JSON.stringify(a.details) : '—'}
                    </td>
                  </tr>
                ))}
                {audit.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ padding: 40, textAlign: 'center', color: '#888' }}>
                      Записей нет
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

      </div>

      {/* === МОДАЛКИ === */}

      {createOpen && (
        <Modal onClose={() => setCreateOpen(false)} isMobile={isMobile}>
          <h3 style={modalTitleStyle}>Создать пользователя</h3>
          <label style={labelStyle}>Логин</label>
          <input
            value={newU.username}
            onChange={e => setNewU({ ...newU, username: e.target.value })}
            placeholder="например: user3"
            style={{ ...inputStyle, width: '100%', marginBottom: 12 }}
          />
          <label style={labelStyle}>Отображаемое имя</label>
          <input
            value={newU.display_name}
            onChange={e => setNewU({ ...newU, display_name: e.target.value })}
            placeholder="Иван Иванов"
            style={{ ...inputStyle, width: '100%', marginBottom: 12 }}
          />
          <label style={labelStyle}>Пароль (не менее 6 символов)</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input
              value={newU.password}
              onChange={e => setNewU({ ...newU, password: e.target.value })}
              style={{ ...inputStyle, flex: 1, fontFamily: 'monospace' }}
            />
            <button
              onClick={() => setNewU({ ...newU, password: genPassword() })}
              style={btnSecondary}
              title="Сгенерировать"
            >🎲</button>
          </div>
          <label style={labelStyle}>Роль</label>
          <select
            value={newU.role}
            onChange={e => setNewU({ ...newU, role: e.target.value })}
            style={{ ...inputStyle, width: '100%', marginBottom: 16 }}
          >
            <option value="member">member</option>
            <option value="admin">admin</option>
          </select>
          {err && <div style={{ color: '#d32f2f', marginBottom: 12, fontSize: 13 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={create} style={{ ...btnPrimary, flex: 1 }}>Создать</button>
            <button onClick={() => setCreateOpen(false)} style={{ ...btnSecondary, flex: 1 }}>Отмена</button>
          </div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 10 }}>
            При первом входе пользователь обязан сменить пароль.
          </div>
        </Modal>
      )}

      {createdPwd && (
        <Modal onClose={() => setCreatedPwd(null)} isMobile={isMobile}>
          <h3 style={modalTitleStyle}>✅ Пользователь создан</h3>
          <p style={{ fontSize: 14, color: '#605e5c', marginBottom: 12 }}>
            Передайте эти данные пользователю:
          </p>
          <div style={{
            background: '#f5f5f5', padding: 14, borderRadius: 8,
            fontFamily: 'monospace', fontSize: 14, marginBottom: 14,
          }}>
            <div style={{ marginBottom: 4 }}>Логин: <b>{createdPwd.username}</b></div>
            <div>Пароль: <b>{createdPwd.password}</b></div>
          </div>
          <button
            onClick={() => copyToClipboard(`Логин: ${createdPwd.username}\nПароль: ${createdPwd.password}`)}
            style={{ ...btnPrimary, width: '100%', marginBottom: 8 }}
          >📋 Скопировать</button>
          <button onClick={() => setCreatedPwd(null)} style={{ ...btnSecondary, width: '100%' }}>Закрыть</button>
        </Modal>
      )}

      {resetFor && (
        <Modal
          onClose={() => { setResetFor(null); setNewPwd(''); setNewPwdConfirm(''); setResetError('') }}
          isMobile={isMobile}
        >
          <h3 style={modalTitleStyle}>🔑 Сбросить пароль</h3>
          <p style={{ fontSize: 14, color: '#605e5c', marginBottom: 16 }}>
            Пользователь: <b style={{ color: '#252423' }}>@{resetFor.username}</b>
          </p>
          <label style={labelStyle}>Новый пароль (≥6)</label>
          <input
            type="password"
            value={newPwd}
            onChange={e => setNewPwd(e.target.value)}
            placeholder="Придумайте пароль"
            style={{ ...inputStyle, width: '100%', marginBottom: 12 }}
            autoFocus
          />
          <label style={labelStyle}>Подтвердите пароль</label>
          <input
            type="password"
            value={newPwdConfirm}
            onChange={e => setNewPwdConfirm(e.target.value)}
            placeholder="Повторите пароль"
            style={{ ...inputStyle, width: '100%', marginBottom: 12 }}
          />
          {resetError && (
            <div style={{ color: '#d32f2f', fontSize: 13, marginBottom: 12 }}>{resetError}</div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={doReset}
              disabled={!newPwd || newPwd.length < 6 || newPwd !== newPwdConfirm}
              style={{
                ...btnPrimary, flex: 1,
                opacity: (!newPwd || newPwd.length < 6 || newPwd !== newPwdConfirm) ? 0.5 : 1,
                cursor: (!newPwd || newPwd.length < 6 || newPwd !== newPwdConfirm) ? 'not-allowed' : 'pointer',
              }}
            >Сбросить</button>
            <button
              onClick={() => { setResetFor(null); setNewPwd(''); setNewPwdConfirm(''); setResetError('') }}
              style={{ ...btnSecondary, flex: 1 }}
            >Отмена</button>
          </div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 10 }}>
            Пользователь будет обязан сменить пароль при следующем входе.
          </div>
        </Modal>
      )}

      {blockFor && (
        <Modal onClose={() => setBlockFor(null)} isMobile={isMobile}>
          <h3 style={modalTitleStyle}>Заблокировать @{blockFor.username}</h3>
          <label style={labelStyle}>Причина (необязательно)</label>
          <input
            value={blockReason}
            onChange={e => setBlockReason(e.target.value)}
            placeholder="Например: нарушение правил"
            style={{ ...inputStyle, width: '100%', marginBottom: 16 }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={doBlock}
              style={{ ...btnPrimary, flex: 1, background: '#d32f2f' }}
            >Заблокировать</button>
            <button onClick={() => setBlockFor(null)} style={{ ...btnSecondary, flex: 1 }}>Отмена</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Modal({ children, onClose, isMobile }: { children: React.ReactNode; onClose: () => void; isMobile: boolean }) {
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(0,0,0,0.45)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        zIndex: 500,
        padding: isMobile ? 0 : 16,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: '#fff',
          padding: 24,
          borderRadius: isMobile ? '16px 16px 0 0' : 16,
          width: isMobile ? '100%' : 440,
          maxWidth: '100%',
          maxHeight: '90vh',
          overflowY: 'auto',
          color: '#252423',
          boxShadow: '0 10px 40px rgba(0,0,0,0.15)',
          paddingBottom: isMobile ? 'max(24px, env(safe-area-inset-bottom))' : 24,
        }}
      >
        {children}
      </div>
    </div>
  )
}

// ====== Стили ======

const btnPrimary: React.CSSProperties = {
  padding: '10px 18px', background: '#6264a7', border: 0,
  color: '#fff', borderRadius: 8, cursor: 'pointer',
  fontWeight: 600, fontSize: 14, minHeight: 42,
  transition: 'background 0.15s',
}
const btnSecondary: React.CSSProperties = {
  padding: '10px 18px', background: '#fff', border: '1px solid #e1dfdd',
  color: '#252423', borderRadius: 8, cursor: 'pointer',
  fontWeight: 500, fontSize: 14, minHeight: 42,
}
const inputStyle: React.CSSProperties = {
  padding: '10px 14px', borderRadius: 8,
  border: '1px solid #e1dfdd', background: '#fff',
  color: '#252423', fontSize: 14, outline: 'none',
  minHeight: 42, boxSizing: 'border-box',
}
const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: 13, fontWeight: 500,
  color: '#605e5c', marginBottom: 6,
}
const modalTitleStyle: React.CSSProperties = {
  margin: '0 0 16px', fontSize: 18, fontWeight: 700, color: '#252423',
}
const thStyle: React.CSSProperties = {
  padding: '12px 14px', textAlign: 'left',
  fontSize: 12, fontWeight: 600, color: '#605e5c',
  textTransform: 'uppercase', letterSpacing: 0.5,
  whiteSpace: 'nowrap',
}
const tdStyle: React.CSSProperties = {
  padding: '14px',
  verticalAlign: 'middle',
}
function tabStyle(active: boolean): React.CSSProperties {
  return {
    padding: '10px 18px', background: 'transparent', border: 0,
    borderBottom: active ? '2px solid #6264a7' : '2px solid transparent',
    color: active ? '#6264a7' : '#605e5c',
    fontWeight: active ? 600 : 500, fontSize: 14,
    cursor: 'pointer', marginBottom: -1,
  }
}
function statCardStyle(color: string): React.CSSProperties {
  return {
    background: '#fff', padding: '16px 18px',
    borderRadius: 12, borderLeft: `4px solid ${color}`,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  }
}
const statNumStyle: React.CSSProperties = {
  fontSize: 28, fontWeight: 700, color: '#252423', lineHeight: 1.1,
}
const statLabelStyle: React.CSSProperties = {
  fontSize: 12, color: '#605e5c', marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.4,
}
function actionBtnStyle(color: string): React.CSSProperties {
  return {
    padding: 0, width: 36, height: 36, marginRight: 4,
    background: '#f5f5f5', border: 0, borderRadius: 8,
    cursor: 'pointer', fontSize: 16,
    color, transition: 'background 0.15s',
  }
}
function actionBadgeStyle(action: string): React.CSSProperties {
  const colors: Record<string, string> = {
    create_user: '#6264a7', block_user: '#d32f2f', unblock_user: '#2a8c3a',
    reset_password: '#f0a500', change_role: '#7a5af5', delete_user: '#d32f2f',
    edit_user: '#6264a7',
  }
  return {
    display: 'inline-block', padding: '3px 10px',
    borderRadius: 12, fontSize: 11, fontWeight: 600,
    background: `${colors[action] || '#666'}15`,
    color: colors[action] || '#666',
  }
}
