import { DOWNLOAD_URL } from '../api'

const MAC_URL = 'https://chat.a22mail.ru/downloads/a22-messenger-macos.dmg'
const ANDROID_URL = 'https://chat.a22mail.ru/downloads/a22-messenger-android.apk'
const WINDOWS_URL = DOWNLOAD_URL

type Platform = 'auto' | 'windows' | 'macos' | 'android'

interface Props {
  variant?: 'light' | 'dark'
  platform?: Platform
}

const PLATFORMS: Record<Exclude<Platform, 'auto'>, { url: string; label: string; icon: string }> = {
  windows: { url: WINDOWS_URL, label: 'Скачать для Windows', icon: '🪟' },
  macos: { url: MAC_URL, label: 'Скачать для macOS', icon: '🍎' },
  android: { url: ANDROID_URL, label: 'Скачать для Android', icon: '🤖' },
}

function detectPlatform(): Exclude<Platform, 'auto'> {
  if (typeof navigator === 'undefined') return 'windows'
  const ua = navigator.userAgent
  if (/Android/i.test(ua)) return 'android'
  if (/Mac/i.test(ua) && !/iPhone|iPad/i.test(ua)) return 'macos'
  return 'windows'
}

export default function DownloadButton({ variant = 'light', platform = 'auto' }: Props) {
  const resolved = platform === 'auto' ? detectPlatform() : platform
  const { url, label, icon } = PLATFORMS[resolved]

  const styles: React.CSSProperties =
    variant === 'light'
      ? {
          display: 'inline-flex', alignItems: 'center', gap: 8,
          padding: '10px 16px', background: '#fff', color: '#252423',
          border: '1px solid #e1dfdd', borderRadius: 8,
          fontWeight: 600, fontSize: 13, cursor: 'pointer',
          textDecoration: 'none', transition: 'background 0.15s',
        }
      : {
          display: 'inline-flex', alignItems: 'center', gap: 8,
          padding: '10px 16px', background: 'rgba(255,255,255,0.1)', color: '#fff',
          border: '1px solid rgba(255,255,255,0.2)', borderRadius: 8,
          fontWeight: 600, fontSize: 13, cursor: 'pointer',
          textDecoration: 'none', transition: 'background 0.15s',
        }

  return (
    <a
      href={url}
      download
      style={styles}
      onMouseEnter={e => {
        e.currentTarget.style.background = variant === 'light' ? '#f5f5f5' : 'rgba(255,255,255,0.18)'
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = variant === 'light' ? '#fff' : 'rgba(255,255,255,0.1)'
      }}
    >
      <span style={{ fontSize: 16 }}>{icon}</span>
      {label}
    </a>
  )
}
