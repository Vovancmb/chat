import { useEffect, useRef } from 'react'
import type { Participant } from '../hooks/useCall'
import { useIsMobile } from '../hooks/useIsMobile'

interface Props {
  localStream: MediaStream | null
  participants: Record<string, Participant>
  onHangup: () => void
  onAddParticipant: () => void
}

function VideoTile({ stream, name, muted }: { stream: MediaStream | null; name: string; muted?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream
    }
  }, [stream])

  return (
    <div style={{ position: 'relative', background: '#000', borderRadius: 8, overflow: 'hidden', minHeight: 120 }}>
      {stream ? (
        <video
          ref={ref}
          autoPlay
          playsInline
          muted={muted}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <div style={{
          width: '100%', height: '100%', display: 'flex',
          alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 32,
        }}>
          {name.charAt(0).toUpperCase()}
        </div>
      )}
      <div style={{
        position: 'absolute', bottom: 6, left: 8, color: '#fff', fontSize: 12,
        textShadow: '0 1px 2px #000', background: 'rgba(0,0,0,0.5)',
        padding: '2px 6px', borderRadius: 4,
      }}>
        {name}
      </div>
    </div>
  )
}

export default function CallModal({ localStream, participants, onHangup, onAddParticipant }: Props) {
  const isMobile = useIsMobile()
  const all = [
    { id: 'me', name: 'Вы', stream: localStream, muted: true },
    ...Object.values(participants).map(p => ({ id: p.userId, name: p.name, stream: p.stream, muted: false })),
  ]

  const cols = isMobile
    ? 1
    : all.length <= 1 ? 1 : all.length <= 4 ? 2 : 3

  return (
    <div style={{
      position: 'fixed', inset: 0, background: '#1a1a2e', zIndex: 300,
      display: 'flex', flexDirection: 'column',
      padding: isMobile ? 8 : 20,
      paddingTop: isMobile ? 'max(8px, env(safe-area-inset-top))' : 20,
    }}>
      <div style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gridAutoRows: '1fr',
        gap: isMobile ? 6 : 12,
        flex: 1,
        maxWidth: 1200,
        margin: '0 auto',
        width: '100%',
        overflow: 'auto',
      }}>
        {all.map(p => (
          <VideoTile key={p.id} stream={p.stream} name={p.name} muted={p.muted} />
        ))}
      </div>
      <div className="safe-bottom" style={{
        display: 'flex', justifyContent: 'center', gap: isMobile ? 10 : 16,
        padding: isMobile ? 12 : 20,
      }}>
        <button onClick={onAddParticipant} style={{
          padding: isMobile ? '14px 20px' : '12px 24px',
          background: '#2a8c3a', border: 0, color: '#fff',
          borderRadius: 30, cursor: 'pointer', fontWeight: 600,
          fontSize: isMobile ? 14 : 16, minHeight: 44, flex: isMobile ? 1 : 'initial',
        }}>+ Добавить</button>
        <button onClick={onHangup} style={{
          padding: isMobile ? '14px 20px' : '12px 24px',
          background: '#a33', border: 0, color: '#fff',
          borderRadius: 30, cursor: 'pointer', fontWeight: 600,
          fontSize: isMobile ? 14 : 16, minHeight: 44, flex: isMobile ? 1 : 'initial',
        }}>Завершить</button>
      </div>
    </div>
  )
}
