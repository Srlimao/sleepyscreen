const { app, BrowserWindow, screen, globalShortcut, Tray, Menu, ipcMain, nativeImage } = require('electron');
const path = require('path');
const Store = require('./store');

// Prevent garbage collection
let tray = null;
let settingsWindow = null;

// Map of displayId -> { overlay: BrowserWindow, dimLevel: 0-100, enabled: bool }
const overlays = new Map();
const store = new Store();

// ─── Schedule Engine ──────────────────────────────────────────────────────────
let scheduleInterval = null;

function startScheduleEngine() {
  if (scheduleInterval) clearInterval(scheduleInterval);
  scheduleInterval = setInterval(checkSchedule, 30000); // check every 30s
  checkSchedule(); // also check immediately
}

function checkSchedule() {
  const schedule = store.get('schedule');
  if (!schedule || !schedule.enabled) return;

  const now = new Date();
  const day = now.getDay(); // 0=Sun, 6=Sat
  if (!schedule.days.includes(day)) return;

  const hhmm = (h, m) => h * 60 + m;
  const currentMinutes = hhmm(now.getHours(), now.getMinutes());

  const [startH, startM] = schedule.startTime.split(':').map(Number);
  const [endH, endM] = schedule.endTime.split(':').map(Number);
  const startMinutes = hhmm(startH, startM);
  const endMinutes = hhmm(endH, endM);

  const inSchedule = startMinutes <= endMinutes
    ? currentMinutes >= startMinutes && currentMinutes < endMinutes
    : currentMinutes >= startMinutes || currentMinutes < endMinutes; // overnight

  if (inSchedule) {
    setAllDimLevel(schedule.dimLevel, true);
  } else {
    setAllDimLevel(0, false);
  }
}

// ─── Overlay Management ───────────────────────────────────────────────────────
function createOverlayForDisplay(display) {
  const { id } = display;
  const bounds = display.bounds;

  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  win.setIgnoreMouseEvents(true, { forward: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  win.loadFile('overlay.html');

  // Restore saved dim level
  const savedLevels = store.get('dimLevels') || {};
  const dimLevel = savedLevels[id] ?? 0;
  const enabled = dimLevel > 0;

  overlays.set(id, { win, dimLevel, enabled });

  win.webContents.on('did-finish-load', () => {
    applyDimToWindow(id, dimLevel, enabled);
  });

  // Restore saved custom bounds immediately — setBounds can be called at any time
  const customBounds = (store.get('customBounds') || {})[id];
  if (customBounds) {
    try { win.setBounds(customBounds); } catch (e) {
      console.warn('Could not restore custom bounds for display', id, e.message);
    }
  }

  return win;
}

function applyDimToWindow(displayId, level, enabled) {
  const entry = overlays.get(displayId);
  if (!entry) return;
  entry.dimLevel = level;
  entry.enabled = enabled;
  const opacity = enabled ? (level / 100) : 0;
  if (entry.win && !entry.win.isDestroyed()) {
    entry.win.webContents.send('set-dim', opacity);
  }
}

function destroyOverlaysForDisplayId(displayId) {
  const entry = overlays.get(displayId);
  if (entry && !entry.win.isDestroyed()) {
    entry.win.close();
  }
  overlays.delete(displayId);
}

function rebuildOverlays() {
  const displays = screen.getAllDisplays();
  const currentIds = new Set(displays.map(d => d.id));

  // Remove overlays for disconnected displays
  for (const [id] of overlays) {
    if (!currentIds.has(id)) {
      destroyOverlaysForDisplayId(id);
    }
  }

  // Add overlays for new displays
  for (const display of displays) {
    if (!overlays.has(display.id)) {
      createOverlayForDisplay(display);
    }
  }
}

function setAllDimLevel(level, enabled) {
  for (const [id] of overlays) {
    applyDimToWindow(id, level, enabled);
  }
  saveDimLevels();
}

function toggleAllDim() {
  // If any monitor is dimmed -> turn all off; else turn all on at last level
  const anyEnabled = [...overlays.values()].some(e => e.enabled);
  const settings = store.get('settings') || {};
  const defaultLevel = settings.defaultDimLevel ?? 60;

  if (anyEnabled) {
    setAllDimLevel(0, false);
  } else {
    setAllDimLevel(defaultLevel, true);
  }
}

function toggleDisplayDim(displayIndex) {
  const displays = screen.getAllDisplays();
  if (displayIndex >= displays.length) return;
  const display = displays[displayIndex];
  const entry = overlays.get(display.id);
  if (!entry) return;

  const settings = store.get('settings') || {};
  const defaultLevel = settings.defaultDimLevel ?? 60;

  if (entry.enabled) {
    applyDimToWindow(display.id, 0, false);
  } else {
    applyDimToWindow(display.id, entry.dimLevel > 0 ? entry.dimLevel : defaultLevel, true);
  }
  saveDimLevels();
}

function saveDimLevels() {
  const levels = {};
  for (const [id, entry] of overlays) {
    levels[id] = entry.enabled ? entry.dimLevel : 0;
  }
  store.set('dimLevels', levels);
}

// ─── Settings Window ──────────────────────────────────────────────────────────
function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 820,
    height: 680,
    minWidth: 700,
    minHeight: 580,
    title: 'SleepyScreen Settings',
    backgroundColor: '#0d0e16',
    frame: false,
    titleBarStyle: 'hidden',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  settingsWindow.loadFile('settings.html');

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

// ─── IPC Handlers ─────────────────────────────────────────────────────────────
ipcMain.handle('get-displays', () => {
  const displays = screen.getAllDisplays();
  const savedCustomBounds = store.get('customBounds') || {};
  return displays.map(d => {
    const entry = overlays.get(d.id);
    const custom = savedCustomBounds[d.id] || null;
    return {
      id: d.id,
      label: `Display ${d.id}`,
      bounds: d.bounds,
      customBounds: custom,      // null if not customised
      dimLevel: entry?.dimLevel ?? 0,
      enabled: entry?.enabled ?? false,
    };
  });
});

ipcMain.handle('get-settings', () => {
  return {
    settings: store.get('settings') || getDefaultSettings(),
    schedule: store.get('schedule') || getDefaultSchedule(),
  };
});

ipcMain.on('set-dim-level', (event, { displayId, level, enabled }) => {
  applyDimToWindow(displayId, level, enabled);
  saveDimLevels();
});

ipcMain.on('set-all-dim', (event, { level, enabled }) => {
  setAllDimLevel(level, enabled);
});

ipcMain.on('set-overlay-bounds', (event, { displayId, bounds }) => {
  const entry = overlays.get(displayId);
  if (!entry || entry.win.isDestroyed()) return;
  try { entry.win.setBounds(bounds); } catch (e) { console.warn('setBounds failed:', e.message); }
  const customBounds = store.get('customBounds') || {};
  customBounds[displayId] = bounds;
  store.set('customBounds', customBounds);
});

ipcMain.on('reset-overlay-bounds', (event, { displayId }) => {
  const entry = overlays.get(displayId);
  if (!entry || entry.win.isDestroyed()) return;
  const display = screen.getAllDisplays().find(d => d.id === displayId);
  if (display) {
    try { entry.win.setBounds(display.bounds); } catch (e) {}
  }
  const customBounds = store.get('customBounds') || {};
  delete customBounds[displayId];
  store.set('customBounds', customBounds);
});

ipcMain.on('save-settings', (event, { settings, schedule }) => {
  store.set('settings', settings);
  store.set('schedule', schedule);
  registerHotkeys(settings.hotkeys);
  startScheduleEngine();
});

ipcMain.on('close-settings', () => {
  if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.close();
});

ipcMain.on('minimize-settings', () => {
  if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.minimize();
});

// ─── Hotkeys ──────────────────────────────────────────────────────────────────
function registerHotkeys(hotkeys) {
  globalShortcut.unregisterAll();

  const toggleAll = hotkeys?.toggleAll || 'Ctrl+Shift+D';
  globalShortcut.register(toggleAll, () => toggleAllDim());

  // Per-monitor shortcuts
  for (let i = 0; i < 9; i++) {
    const key = hotkeys?.[`monitor${i + 1}`] || `Ctrl+Shift+${i + 1}`;
    const index = i;
    try {
      globalShortcut.register(key, () => toggleDisplayDim(index));
    } catch (e) {
      console.warn(`Could not register hotkey for monitor ${i + 1}: ${key}`);
    }
  }
}

// ─── Defaults ─────────────────────────────────────────────────────────────────
function getDefaultSettings() {
  return {
    defaultDimLevel: 60,
    hotkeys: {
      toggleAll: 'Ctrl+Shift+D',
      monitor1: 'Ctrl+Shift+1',
      monitor2: 'Ctrl+Shift+2',
      monitor3: 'Ctrl+Shift+3',
    },
    launchAtStartup: false,
  };
}

function getDefaultSchedule() {
  return {
    enabled: false,
    startTime: '20:00',
    endTime: '08:00',
    dimLevel: 70,
    days: [0, 1, 2, 3, 4, 5, 6],
  };
}

// ─── Tray ─────────────────────────────────────────────────────────────────────
function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray-icon.png');
  const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });

  tray = new Tray(icon);
  tray.setToolTip('SleepyScreen');
  updateTrayMenu();

  tray.on('double-click', () => openSettings());
  tray.on('click', () => openSettings());
}

function updateTrayMenu() {
  const anyDimmed = [...overlays.values()].some(e => e.enabled);
  const displays = screen.getAllDisplays();

  const displayItems = displays.map((d, i) => {
    const entry = overlays.get(d.id);
    return {
      label: `Monitor ${i + 1}${entry?.enabled ? ' ●' : ''}`,
      click: () => { toggleDisplayDim(i); updateTrayMenu(); },
    };
  });

  const menu = Menu.buildFromTemplate([
    {
      label: anyDimmed ? '☀  Turn Off Dimming' : '🌙  Dim All Screens',
      click: () => {
        toggleAllDim();
        updateTrayMenu();
      },
    },
    { type: 'separator' },
    ...displayItems,
    { type: 'separator' },
    { label: '⚙  Settings', click: () => openSettings() },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]);

  tray.setContextMenu(menu);
}

// ─── App Lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(() => {
  // Prevent the app from quitting when all windows are closed
  app.on('window-all-closed', e => e.preventDefault());

  createTray();

  // Create overlays for all current displays
  screen.getAllDisplays().forEach(createOverlayForDisplay);

  // Listen for display changes
  screen.on('display-added', () => rebuildOverlays());
  screen.on('display-removed', (e, display) => {
    destroyOverlaysForDisplayId(display.id);
    updateTrayMenu();
  });
  screen.on('display-metrics-changed', (e, display) => {
    // Resize overlay when resolution changes
    const entry = overlays.get(display.id);
    if (entry && !entry.win.isDestroyed()) {
      entry.win.setBounds(display.bounds);
    }
  });

  // Register default hotkeys
  const settings = store.get('settings') || getDefaultSettings();
  registerHotkeys(settings.hotkeys);

  // Start schedule engine
  startScheduleEngine();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (scheduleInterval) clearInterval(scheduleInterval);
});
