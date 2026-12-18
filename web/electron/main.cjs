const {
  app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage,
} = require('electron');
const path = require('path');

const isDev = process.env.NODE_ENV === 'development';

let mainWindow = null;
let tray = null;
let isQuitting = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: 'A22 Messenger',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
      // Важно: не душим таймеры/аудио при свёрнутом окне
      backgroundThrottling: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  // === Перехватываем закрытие → прячем в трей ===
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      if (tray && process.platform === 'win32') {
        try {
          tray.displayBalloon({
            title: 'A22 Messenger',
            content: 'Приложение свёрнуто в трей. Уведомления продолжат приходить.',
          });
        } catch (_) {}
      }
    }
  });

  // На случай, если окно восстанавливают из трея
  mainWindow.on('show', () => {
    mainWindow.focus();
  });
}

function createTray() {
  const iconPath = path.join(__dirname, 'tray-icon.png');
  let icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) {
    // fallback — прозрачная точка, если файл не найден
    icon = nativeImage.createFromDataURL(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAOklEQVRYR+3OMQ0AIAwEwYMQ/h3gAqRfm3S7kH9mZmbPzMwB4B4eAAAAAAAAAAAAAAAAAAAAAAAA4F8H2AMBAAGMpwVkAAAAAElFTkSuQmCC'
    );
  }

  tray = new Tray(icon);
  tray.setToolTip('A22 Messenger');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Открыть A22 Messenger',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Выход',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);

  // Двойной/одиночный клик — показать/скрыть
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(() => {
  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
});

// Флаг, что пользователь реально хочет выйти (через меню трея)
app.on('before-quit', () => {
  isQuitting = true;
});

// Не выходим, когда закрывают окно — живём в трее
app.on('window-all-closed', () => {
  // намеренно пусто: закрытие окна не завершает приложение
});

// === IPC: нативные уведомления ===
ipcMain.on('notify-show', (_event, payload) => {
  const { title, body } = payload || {};
  if (!Notification.isSupported()) return;

  const n = new Notification({
    title: title || 'A22 Messenger',
    body: body || '',
    // silent: true, т.к. свой звук играет рендерер (управляется настройкой пользователя)
    silent: true,
  });

  n.on('click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  n.show();
});

// === IPC: показать/скрыть окно из рендерера (опционально) ===
ipcMain.on('window-show', () => {
  if (mainWindow) {
    mainWindow.show();
    mainWindow.focus();
  }
});

ipcMain.on('window-hide', () => {
  if (mainWindow) mainWindow.hide();
});

// === Автозапуск (Windows / Linux / macOS) ===
ipcMain.handle('set-auto-launch', async (_event, enabled) => {
  const { app } = require('electron');
  app.setLoginItemSettings({
    openAtLogin: !!enabled,
    // На Windows при автозапуске окно не должно всплывать
    args: enabled && process.platform === 'win32' ? ['--hidden'] : [],
  });
  return true;
});

ipcMain.handle('get-auto-launch', async () => {
  const { app } = require('electron');
  return app.getLoginItemSettings().openAtLogin;
});
