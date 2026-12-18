import { useEffect, useRef, useState } from 'react'
import {
  getOfficeFiles, uploadOfficeFile, createOfficeFile,
  getOfficeFolders, createOfficeFolder, deleteOfficeFolder, moveOfficeDocument,
  type OfficeFolder,
} from '../api'
import { useIsMobile } from '../hooks/useIsMobile'

type CreateType = 'docx' | 'xlsx' | 'pptx' | 'folder'

export default function Files({ auth }: { auth: any }) {
  const token = auth.token
  const isMobile = useIsMobile()
  const [files, setFiles] = useState<any[]>([])
  const [folders, setFolders] = useState<OfficeFolder[]>([])
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [activeFolder, setActiveFolder] = useState<OfficeFolder | null>(null)

  const [createModal, setCreateModal] = useState<{ type: CreateType } | null>(null)
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const [showCreateMenu, setShowCreateMenu] = useState(false)
  const [menuFor, setMenuFor] = useState<{ kind: 'file' | 'folder'; id: string } | null>(null)
  const [moveModal, setMoveModal] = useState<{ docId: string; docName: string } | null>(null)

  async function refresh() {
    setLoading(true)
    try {
      const [f, fo] = await Promise.all([
        getOfficeFiles(token),
        getOfficeFolders(token),
      ])
      setFiles(f || [])
      setFolders(fo || [])
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }

  useEffect(() => { refresh() }, [token])

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return
    setUploading(true)
    try {
      await uploadOfficeFile(token, f)
      await refresh()
    } catch (err: any) { alert(err.message) }
    finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  function openCreate(type: CreateType) {
    setShowCreateMenu(false)
    setCreateError('')
    setNewName(type === 'folder' ? 'Новая папка' : type === 'docx' ? 'Новый документ' : type === 'xlsx' ? 'Новая таблица' : 'Новая презентация')
    setCreateModal({ type })
  }

  async function doCreate() {
    if (!createModal) return
    setCreateError('')
    setCreating(true)
    try {
      const name = newName.trim() || (createModal.type === 'folder' ? 'Новая папка' : 'Без названия')
      if (createModal.type === 'folder') {
        await createOfficeFolder(token, name)
        setCreateModal(null)
        await refresh()
      } else {
        const fileType = createModal.type as 'docx' | 'xlsx' | 'pptx'
        const res = await createOfficeFile(token, fileType, name)
        setCreateModal(null)
        await refresh()
      }
    } catch (e: any) {
      setCreateError(e.message || 'Ошибка')
    } finally { setCreating(false) }
  }

  async function doMove(docId: string, folderId: string | null) {
    try {
      await moveOfficeDocument(token, docId, folderId)
      setMoveModal(null)
      await refresh()
    } catch (e: any) { alert(e.message) }
  }

  async function doDeleteFolder(id: string, name: string) {
    if (!confirm(`Удалить папку "${name}"?\nФайлы будут перемещены в корень.`)) return
    try {
      await deleteOfficeFolder(token, id)
      if (activeFolder?.id === id) setActiveFolder(null)
      await refresh()
    } catch (e: any) { alert(e.message) }
  }

  const visibleFiles = files.filter(f => {
    if (activeFolder) return f.folder_id === activeFolder.id
    return !f.folder_id
  })

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#f5f5f5', height: '100%', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid #e1dfdd', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {activeFolder && (
            <button onClick={() => setActiveFolder(null)} style={{ background: 'transparent', border: 0, cursor: 'pointer', fontSize: 20, color: '#6264a7', padding: '0 6px' }} title="Назад">←</button>
          )}
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#252423' }}>
            {activeFolder ? `📁 ${activeFolder.name}` : '📁 Файлы'}
          </h2>
        </div>
        <div style={{ display: 'flex', gap: 8, position: 'relative' }}>
          <button onClick={() => setShowCreateMenu(v => !v)}
            style={{ padding: '8px 16px', background: '#6264a7', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>
            + Создать ▾
          </button>
          {showCreateMenu && (
            <>
              <div onClick={() => setShowCreateMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 99 }} />
              <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: 4, background: '#fff', border: '1px solid #e1dfdd', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.1)', minWidth: 220, zIndex: 100, overflow: 'hidden' }}>
                <div style={{ padding: '8px 12px', fontSize: 11, color: '#605e5c', fontWeight: 600, borderBottom: '1px solid #f0f0f0' }}>СОЗДАТЬ</div>
                <button onClick={() => openCreate('docx')} style={menuItemStyle}><span style={{ fontSize: 18 }}>📄</span><span>Документ Word</span></button>
                <button onClick={() => openCreate('xlsx')} style={menuItemStyle}><span style={{ fontSize: 18 }}>📊</span><span>Таблица Excel</span></button>
                <button onClick={() => openCreate('pptx')} style={menuItemStyle}><span style={{ fontSize: 18 }}>📽️</span><span>Презентация PowerPoint</span></button>
                <div style={{ borderTop: '1px solid #f0f0f0' }} />
                <button onClick={() => openCreate('folder')} style={menuItemStyle}><span style={{ fontSize: 18 }}>📁</span><span>Папка</span></button>
              </div>
            </>
          )}
          <input ref={fileInputRef} type="file" accept=".docx,.doc,.xlsx,.xls,.pptx,.ppt" style={{ display: 'none' }} onChange={handleFileChange} />
          <button onClick={() => fileInputRef.current?.click()} disabled={uploading}
            style={{ padding: '8px 16px', background: '#fff', color: '#6264a7', border: '1px solid #6264a7', borderRadius: 6, cursor: uploading ? 'wait' : 'pointer', fontWeight: 600, fontSize: 13, opacity: uploading ? 0.6 : 1 }}>
            {uploading ? '⏳ Загрузка...' : '📎 Загрузить'}
          </button>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
        {loading && files.length === 0 && (
          <div style={{ textAlign: 'center', color: '#888', padding: 40 }}>Загрузка...</div>
        )}

        {!activeFolder && folders.length > 0 && (
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 12, color: '#605e5c', fontWeight: 600, marginBottom: 10 }}>ПАПКИ</div>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
              {folders.map(folder => (
                <div key={folder.id} onClick={() => setActiveFolder(folder)}
                  style={{ background: '#fff', borderRadius: 8, padding: 14, border: '1px solid #e1dfdd', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ fontSize: 28 }}>📁</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: '#252423', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{folder.name}</div>
                    <div style={{ fontSize: 11, color: '#605e5c' }}>{folder.files_count} файл(ов)</div>
                  </div>
                  <button onClick={(e) => { e.stopPropagation(); doDeleteFolder(folder.id, folder.name) }} title="Удалить папку"
                    style={{ background: 'transparent', border: 0, cursor: 'pointer', fontSize: 16, color: '#d32f2f', padding: 4 }}>🗑️</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {visibleFiles.length === 0 && !loading && (activeFolder ? true : folders.length === 0) && (
          <div style={{ textAlign: 'center', color: '#888', padding: 40 }}>
            <div style={{ fontSize: 48, marginBottom: 8 }}>📄</div>
            <div style={{ marginBottom: 16 }}>{activeFolder ? 'В папке нет файлов' : 'Нет документов. Создайте первый файл или папку.'}</div>
          </div>
        )}
        {visibleFiles.length > 0 && (
          <div>
            {activeFolder && <div style={{ fontSize: 12, color: '#605e5c', fontWeight: 600, marginBottom: 10 }}>ФАЙЛЫ В ПАПКЕ</div>}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
              {visibleFiles.map(f => {
                const icon = (f.file_type === 'xlsx' || f.file_type === 'xls') ? '📊'
                  : (f.file_type === 'pptx' || f.file_type === 'ppt') ? '📽️' : '📄'
                return (
                  <div key={f.id} style={{ background: '#fff', borderRadius: 8, padding: 16, border: '1px solid #e1dfdd', display: 'flex', flexDirection: 'column', gap: 10, position: 'relative' }}>
                    <button onClick={() => setMenuFor(menuFor?.id === f.id ? null : { kind: 'file', id: f.id })}
                      style={{ position: 'absolute', top: 8, right: 8, background: 'transparent', border: 0, cursor: 'pointer', fontSize: 16, color: '#605e5c' }}>⋮</button>
                    {menuFor?.kind === 'file' && menuFor.id === f.id && (
                      <div style={{ position: 'absolute', top: 30, right: 8, background: '#fff', border: '1px solid #e1dfdd', borderRadius: 6, boxShadow: '0 2px 8px rgba(0,0,0,0.1)', zIndex: 20 }}>
                        <button onClick={() => { setMoveModal({ docId: f.id, docName: f.file_name }); setMenuFor(null) }}
                          style={{ display: 'block', padding: '8px 14px', background: 'transparent', border: 0, cursor: 'pointer', fontSize: 13, color: '#252423', whiteSpace: 'nowrap' }}>📁 Переместить</button>
                      </div>
                    )}
                    <div style={{ fontSize: 32 }}>{icon}</div>
                    <div style={{ fontWeight: 600, fontSize: 14, color: '#252423', wordBreak: 'break-word' }}>{f.file_name}</div>
                    <div style={{ fontSize: 11, color: '#605e5c' }}>{new Date(f.created_at).toLocaleDateString('ru-RU')}</div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                      <a href={officeUri(f.file_type, f.id, f.file_name)} style={{ ...btnSmall, textDecoration: 'none', textAlign: 'center', display: 'inline-block' }}>✏️ Открыть</a>
                      <a href={`https://chat.a22mail.ru/api/office/download/${f.id}`} download={f.file_name} style={{ ...btnSmall, background: '#f0f0f0', color: '#252423', textDecoration: 'none', textAlign: 'center', display: 'inline-block' }}>📥</a>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {createModal && (
        <div onClick={() => setCreateModal(null)} style={overlayStyle}>
          <div onClick={e => e.stopPropagation()} style={modalStyle}>
            <h3 style={{ marginTop: 0, color: '#fff' }}>
              {createModal.type === 'folder' ? '📁 Новая папка' :
               createModal.type === 'docx' ? '📄 Новый документ Word' :
               createModal.type === 'xlsx' ? '📊 Новая таблица Excel' :
               '📽️ Новая презентация PowerPoint'}
            </h3>
            <label style={{ display: 'block', fontSize: 12, opacity: 0.8, marginBottom: 6 }}>Название</label>
            <input value={newName} onChange={e => setNewName(e.target.value)} autoFocus
              onKeyDown={e => e.key === 'Enter' && doCreate()}
              style={{ width: '100%', padding: 10, borderRadius: 6, border: '1px solid #444', background: '#1a1a2e', color: '#fff', fontSize: 14, marginBottom: 12, boxSizing: 'border-box' }} />
            {createError && <div style={{ color: '#ff8888', fontSize: 12, marginBottom: 8 }}>{createError}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={doCreate} disabled={creating} style={{ flex: 1, padding: 12, background: '#6264a7', color: '#fff', border: 0, borderRadius: 6, cursor: creating ? 'wait' : 'pointer', fontWeight: 600, fontSize: 14, opacity: creating ? 0.6 : 1 }}>
                {creating ? 'Создание...' : createModal.type === 'folder' ? 'Создать папку' : 'Создать и открыть'}
              </button>
              <button onClick={() => setCreateModal(null)} style={{ flex: 1, padding: 12, background: '#444', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer', fontSize: 14 }}>Отмена</button>
            </div>
          </div>
        </div>
      )}

      {moveModal && (
        <div onClick={() => setMoveModal(null)} style={overlayStyle}>
          <div onClick={e => e.stopPropagation()} style={modalStyle}>
            <h3 style={{ marginTop: 0, color: '#fff' }}>Переместить «{moveModal.docName}»</h3>
            <div style={{ maxHeight: 300, overflowY: 'auto', marginBottom: 12 }}>
              <button onClick={() => doMove(moveModal.docId, null)} style={moveItemStyle}>📂 В корень</button>
              {folders.map(fo => (
                <button key={fo.id} onClick={() => doMove(moveModal.docId, fo.id)} style={moveItemStyle}>📁 {fo.name}</button>
              ))}
              {folders.length === 0 && <div style={{ color: '#888', fontSize: 12, padding: 10 }}>Папок пока нет</div>}
            </div>
            <button onClick={() => setMoveModal(null)} style={{ width: '100%', padding: 10, background: '#444', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer', fontSize: 13 }}>Отмена</button>
          </div>
        </div>
      )}
    </div>
  )
}

function openInOffice(ext: string, docID: string, filename: string) {
  const url = officeUri(ext, docID, filename)
  const a = document.createElement('a')
  a.href = url
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

function officeUri(ext: string, docID: string, filename: string): string {
  const scheme = (ext === 'xlsx' || ext === 'xls') ? 'ms-excel'
    : (ext === 'pptx' || ext === 'ppt') ? 'ms-powerpoint'
    : 'ms-word'
  const safeName = encodeURIComponent(filename)
  const url = `https://chat.a22mail.ru/webdav/${docID}/${safeName}`
  return `${scheme}:ofe|u|${url}`
}

const btnSmall: React.CSSProperties = { flex: 1, padding: '8px 10px', background: '#6264a7', color: '#fff', border: 0, borderRadius: 6, cursor: 'pointer', fontSize: 12, fontWeight: 600 }
const menuItemStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 16px', background: 'transparent', border: 0, cursor: 'pointer', fontSize: 14, color: '#252423', textAlign: 'left' }
const overlayStyle: React.CSSProperties = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500 }
const modalStyle: React.CSSProperties = { background: '#252545', padding: 24, borderRadius: 12, width: 440, maxWidth: '90vw', color: '#fff' }
const moveItemStyle: React.CSSProperties = { display: 'block', width: '100%', padding: '10px 12px', background: 'transparent', border: 0, color: '#fff', cursor: 'pointer', textAlign: 'left', fontSize: 14, borderRadius: 4 }
