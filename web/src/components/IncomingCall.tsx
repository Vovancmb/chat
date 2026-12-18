import { useIsMobile } from '../hooks/useIsMobile'

interface Props {
  fromName: string
  onAccept: () => void
  onReject: () => void
}

export default function IncomingCall({ fromName, onAccept, onReject }: Props) {
  const isMobile = useIsMobile()

  return (
    <div style={{
      position: 'fixed',
      top: isMobile ? 'auto' : 20,
      bottom: isMobile ? 0 : 'auto',
      right: isMobile ? 0 : 20,
      left: isMobile ? 0 : 'auto',
      zIndex: 400,
      background: '#fff',
      padding: 20,
      borderRadius: isMobile ? '16px 16px 0 0' : 12,
      boxShadow: '0 -4px 20px rgba(0,0,0,0.3)',
      width: isMobile ? '100%' : 'auto',
      minWidth: isMobile ? 0 : 280,
      paddingBottom: isMobile ? 'max(20px, env(safe-area-inset-bottom))' : 20,
    }}>
      <div style={{ fontWeight: 600, marginBottom: 8, fontSize: 16 }}>📞 Входящий видеозвонок</div>
      <div style={{ marginBottom: 16, fontSize: 15, color: '#605e5c' }}>{fromName}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={onAccept} style={{
          flex: 1, padding: '14px 16px', background: '#2a8c3a', border: 0, color: '#fff',
          borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 15, minHeight: 48,
        }}>Принять</button>
        <button onClick={onReject} style={{
          flex: 1, padding: '14px 16px', background: '#a33', border: 0, color: '#fff',
          borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 15, minHeight: 48,
        }}>Отклонить</button>
      </div>
    </div>
  )
}
