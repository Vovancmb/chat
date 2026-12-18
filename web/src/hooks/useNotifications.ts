import { useState, useEffect, useCallback } from 'react'

export interface Settings {
  notificationsEnabled: boolean
  soundEnabled: boolean
}

const STORAGE_KEY = 'a22_settings'

const defaultSettings: Settings = {
  notificationsEnabled: true,
  soundEnabled: true,
}

export function useNotifications() {
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw ? { ...defaultSettings, ...JSON.parse(raw) } : defaultSettings
    } catch {
      return defaultSettings
    }
  })
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  )

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  }, [settings])

  async function requestPermission() {
    if (typeof Notification === 'undefined') return 'denied'
    const p = await Notification.requestPermission()
    setPermission(p)
    return p
  }

  function updateSettings(patch: Partial<Settings>) {
    setSettings(prev => ({ ...prev, ...patch }))
  }

  function playBeep() {
    if (!settings.soundEnabled) return
    try {
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext
      if (!Ctx) return
      const ctx = new Ctx()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.type = 'sine'
      osc.frequency.setValueAtTime(800, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.15)
      gain.gain.setValueAtTime(0.25, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3)
      osc.start(ctx.currentTime)
      osc.stop(ctx.currentTime + 0.3)
      setTimeout(() => ctx.close(), 500)
    } catch (e) { console.error('sound err', e) }
  }

  const notify = useCallback((title: string, body: string, tag?: string) => {
    // Звук играет рендерер (не зависит от системных настроек)
    playBeep()
    if (!settings.notificationsEnabled) return

    // === Electron: нативные уведомления (без permission prompt) ===
    if (typeof window !== 'undefined' && window.electronAPI?.isElectron) {
      try {
        window.electronAPI.notify(title, body)
      } catch (e) { console.error('electron notif err', e) }
      return
    }

    // === Web: браузерные Notification ===
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, {
          body,
          tag,
          icon: '/favicon.ico',
          badge: '/favicon.ico',
        })
      } catch (e) { console.error('notif err', e) }
    }
  }, [settings])

  return {
    settings,
    permission,
    updateSettings,
    requestPermission,
    notify,
    playBeep,
  }
}
