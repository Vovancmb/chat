const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,

  // Уведомления
  notify: (title, body) => ipcRenderer.send('notify-show', { title, body }),

  // Окно
  showWindow: () => ipcRenderer.send('window-show'),
  hideWindow: () => ipcRenderer.send('window-hide'),

  // macOS Dock badge
  setDockBadge: (count) => ipcRenderer.send('dock-badge', count),

  // Автозапуск
  setAutoLaunch: (enabled) => ipcRenderer.invoke('set-auto-launch', enabled),
  getAutoLaunch: () => ipcRenderer.invoke('get-auto-launch'),
});
