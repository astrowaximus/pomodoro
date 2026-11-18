'use strict';

const {
  app, BrowserWindow, Menu, Notification, ipcMain, nativeTheme, screen,
} = require('electron');
const path = require('path');
const fs = require('fs');

const SIZE = 180;
const ICON = path.join(__dirname, 'assets', 'icon.png');
// A packaged exe already carries its own icon; only pass the PNG in dev.
const WINDOW_ICON = app.isPackaged ? undefined : ICON;
const DEFAULTS = { focus: 25, break: 5, long: 15, autoStart: true, x: null, y: null };

app.setAppUserModelId('com.pomodoro.tile');
nativeTheme.themeSource = 'dark';

let win = null;
let settingsWin = null;
let settings = { ...DEFAULTS };
let saveTimer = null;
let drag = null;

// ---------- settings persistence ----------

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function clampMinutes(value, fallback) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(99, Math.max(1, n)) : fallback;
}

function sanitize(s) {
  return {
    focus: clampMinutes(s.focus, DEFAULTS.focus),
    break: clampMinutes(s.break, DEFAULTS.break),
    long: clampMinutes(s.long, DEFAULTS.long),
    autoStart: typeof s.autoStart === 'boolean' ? s.autoStart : DEFAULTS.autoStart,
    x: Number.isFinite(s.x) ? s.x : null,
    y: Number.isFinite(s.y) ? s.y : null,
  };
}

function loadSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    settings = sanitize({ ...DEFAULTS, ...raw });
  } catch {
    settings = { ...DEFAULTS };
  }
}

function flushSettings() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('Could not save settings:', err.message);
  }
}

function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSettings, 250);
}

const publicSettings = () => ({
  focus: settings.focus,
  break: settings.break,
  long: settings.long,
  autoStart: settings.autoStart,
});

function broadcastSettings() {
  if (win && !win.isDestroyed()) win.webContents.send('settings:changed', publicSettings());
}

// ---------- windows ----------

function initialPosition() {
  const { x, y } = settings;
  if (x !== null && y !== null) {
    const area = screen.getDisplayMatching({ x, y, width: SIZE, height: SIZE }).workArea;
    const margin = 40; // require a visible chunk so it can't be lost off-screen
    const visible = x + SIZE > area.x + margin && x < area.x + area.width - margin
      && y + SIZE > area.y + margin && y < area.y + area.height - margin;
    if (visible) return { x, y };
  }
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - SIZE - 24, y: wa.y + 24 };
}

const webPreferences = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  backgroundThrottling: false,
  autoplayPolicy: 'no-user-gesture-required',
};

function lockNavigation(contents) {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (e) => e.preventDefault());
}

function createWindow() {
  const { x, y } = initialPosition();
  win = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    x,
    y,
    useContentSize: true,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    title: 'Pomodoro',
    icon: WINDOW_ICON,
    webPreferences,
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  lockNavigation(win.webContents);
  win.once('ready-to-show', () => win.show());
  win.on('move', () => {
    const [px, py] = win.getPosition();
    settings.x = px;
    settings.y = py;
    saveSettings();
  });
  win.on('closed', () => {
    win = null;
    stopDrag();
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function openSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 300,
    height: 340,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    title: 'Edit durations',
    backgroundColor: '#15171c',
    icon: WINDOW_ICON,
    webPreferences,
  });
  settingsWin.setMenu(null);
  lockNavigation(settingsWin.webContents);
  settingsWin.on('closed', () => { settingsWin = null; });
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
}

// ---------- dragging (manual, so clicks still reach the page) ----------

function stopDrag() {
  if (drag) clearInterval(drag.timer);
  drag = null;
}

ipcMain.on('drag:start', (event) => {
  if (!win || event.sender !== win.webContents) return;
  stopDrag();
  const start = screen.getCursorScreenPoint();
  const [wx, wy] = win.getPosition();
  drag = {
    timer: setInterval(() => {
      if (!win || win.isDestroyed()) { stopDrag(); return; }
      const p = screen.getCursorScreenPoint();
      // setBounds with a fixed size avoids size drift on fractional DPI scaling
      win.setBounds({ x: wx + p.x - start.x, y: wy + p.y - start.y, width: SIZE, height: SIZE });
    }, 8),
  };
});

ipcMain.on('drag:end', (event) => {
  if (!win || event.sender !== win.webContents) return;
  stopDrag();
  flushSettings();
});

// ---------- context menu ----------

ipcMain.on('menu:show', (event, state) => {
  if (!win || event.sender !== win.webContents) return;
  const running = Boolean(state && state.running);
  const send = (command) => () => win && win.webContents.send('command', command);
  const canLaunchAtLogin = app.isPackaged;

  const menu = Menu.buildFromTemplate([
    { label: running ? 'Pause' : 'Start', click: send('toggle') },
    { label: 'Reset', click: send('reset') },
    { label: 'Skip to next', click: send('skip') },
    { type: 'separator' },
    { label: 'Edit durations…', click: openSettingsWindow },
    {
      label: 'Auto-start next session',
      type: 'checkbox',
      checked: settings.autoStart,
      click: (item) => {
        settings.autoStart = item.checked;
        saveSettings();
        broadcastSettings();
      },
    },
    {
      label: canLaunchAtLogin ? 'Launch at login' : 'Launch at login (installed app only)',
      type: 'checkbox',
      enabled: canLaunchAtLogin,
      checked: canLaunchAtLogin && app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]);
  menu.popup({ window: win });
});

// ---------- misc IPC ----------

ipcMain.handle('settings:get', () => publicSettings());

ipcMain.on('settings:save', (event, durations) => {
  if (!settingsWin || event.sender !== settingsWin.webContents || !durations) return;
  settings.focus = clampMinutes(durations.focus, settings.focus);
  settings.break = clampMinutes(durations.break, settings.break);
  settings.long = clampMinutes(durations.long, settings.long);
  flushSettings();
  broadcastSettings();
  settingsWin.close();
});

ipcMain.on('settings:close', (event) => {
  if (settingsWin && event.sender === settingsWin.webContents) settingsWin.close();
});

ipcMain.on('notify', (event, payload) => {
  if (!win || event.sender !== win.webContents || !Notification.isSupported()) return;
  const title = String((payload && payload.title) || 'Pomodoro').slice(0, 80);
  const body = String((payload && payload.body) || '').slice(0, 200);
  // silent: the renderer plays its own soft chime
  new Notification({ title, body, silent: true, icon: WINDOW_ICON }).show();
});

ipcMain.on('app:quit', (event) => {
  if (win && event.sender === win.webContents) app.quit();
});

// ---------- lifecycle ----------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) win.showInactive();
  });
  app.whenReady().then(() => {
    loadSettings();
    createWindow();
  });
  app.on('before-quit', flushSettings);
  app.on('window-all-closed', () => app.quit());
}
