const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

const REPO_ROOT = path.join(__dirname, '..');
const WORKTREE = path.join(REPO_ROOT, '..');

function configureElectronStorage() {
  const root = path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'ArgusDashboard'
  );
  const diskCache = path.join(root, 'disk-cache');
  const gpuCache = path.join(root, 'gpu-cache');
  for (const dir of [root, diskCache, gpuCache]) {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { /* ignore */ }
  }
  try {
    app.setPath('userData', root);
    app.setPath('sessionData', path.join(root, 'session'));
  } catch (_) { /* ignore */ }
  app.commandLine.appendSwitch('disk-cache-dir', diskCache);
  app.commandLine.appendSwitch('gpu-cache-dir', gpuCache);
  app.commandLine.appendSwitch('disable-gpu');
}

configureElectronStorage();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const wins = BrowserWindow.getAllWindows();
    if (wins.length) {
      const w = wins[0];
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
}

let mainWindow = null;

function createWindow() {
  const iconPng = path.join(__dirname, 'assets', 'ARGUS-icon.png');
  const iconIco = path.join(__dirname, 'assets', 'ARGUS.ico');
  const icon = fs.existsSync(iconIco) ? iconIco : (fs.existsSync(iconPng) ? iconPng : undefined);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#070b12',
    frame: false,
    title: 'ARGUS',
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(REPO_ROOT, 'dashboard', 'argus.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window-close', () => mainWindow?.close());

ipcMain.handle('get-paths', async () => ({
  argus: REPO_ROOT,
  siteForge: path.join(WORKTREE, 'FortnaPlus'),
  prism: path.join(WORKTREE, 'PRISM'),
}));

ipcMain.handle('open-sister', async (_e, which) => {
  const map = {
    siteforge: path.join(WORKTREE, 'Launch-FortnaPlus.bat'),
    fortna: path.join(WORKTREE, 'Launch-FortnaPlus.bat'),
    prism: path.join(WORKTREE, 'Launch-PRISM.bat'),
  };
  const bat = map[String(which || '').toLowerCase()];
  if (!bat || !fs.existsSync(bat)) {
    return { ok: false, error: `Launcher not found for ${which}` };
  }
  spawn('cmd.exe', ['/c', bat], {
    cwd: path.dirname(bat),
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  }).unref();
  return { ok: true, launched: bat };
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!mainWindow) createWindow(); });
