export {}

declare global {
  interface Window {
    electronAPI?: {
      isElectron: boolean
      platform: string
      // Уведомления
      notify: (title: string, body: string) => void
      // Окно
      showWindow: () => void
      hideWindow: () => void
      // macOS Dock badge
      setDockBadge: (count: number) => void
      // Автозапуск при старте системы
      setAutoLaunch: (enabled: boolean) => Promise<boolean>
      getAutoLaunch: () => Promise<boolean>
    }
  }
}
