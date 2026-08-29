const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, spawnSync } = require('child_process');

const REPO_ROOT = path.join(__dirname, '..');
const WORKTREE = path.join(REPO_ROOT, '..');
const BASELINE_SCRIPT = path.join(REPO_ROOT, 'tools', 'scripts', 'argus_baseline.py');
const BRIDGE_SCRIPT = path.join(REPO_ROOT, 'tools', 'scripts', 'argus_bridge.py');
const ADVISE_SCRIPT = path.join(REPO_ROOT, 'tools', 'scripts', 'argus_advise.py');

function findPython() {
  for (const cmd of ['py', 'python', 'python3']) {
    const r = spawnSync(cmd, ['--version'], { encoding: 'utf-8', windowsHide: true });
    if (r.status === 0 || /Python/.test(r.stdout || r.stderr || '')) return cmd;
  }
  return null;
}
const PYTHON = findPython();

function runPython(args) {
  return new Promise((resolve) => {
    if (!PYTHON) {
      resolve({ ok: false, error: 'Python not found' });
      return;
    }
    const child = spawn(PYTHON, args, {
      cwd: REPO_ROOT,
      windowsHide: true,
      env: process.env,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      try {
        const line = stdout.trim().split(/\r?\n/).filter(Boolean).pop();
        const parsed = JSON.parse(line || '{}');
        resolve({ ok: !!parsed.ok, success: !!parsed.ok, ...parsed, code, stderr_tail: stderr.slice(-400) });
      } catch (e) {
        resolve({
          ok: false,
          error: e.message || 'parse failed',
          stdout_tail: stdout.slice(-500),
          stderr_tail: stderr.slice(-400),
          code,
        });
      }
    });
  });
}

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

ipcMain.handle('baseline-assess', async (_e, data) => {
  if (!fs.existsSync(BASELINE_SCRIPT)) {
    return { ok: false, error: `Missing ${BASELINE_SCRIPT}` };
  }
  const args = [BASELINE_SCRIPT, 'assess-mock'];
  if (data?.site) args.push('--site', String(data.site));
  if (data?.label) args.push('--label', String(data.label));
  return runPython(args);
});

ipcMain.handle('baseline-list', async (_e, data) => {
  if (!fs.existsSync(BASELINE_SCRIPT)) {
    return { ok: false, error: `Missing ${BASELINE_SCRIPT}` };
  }
  const args = [BASELINE_SCRIPT, 'list'];
  if (data?.site) args.push('--site', String(data.site));
  return runPython(args);
});

ipcMain.handle('baseline-compare', async (_e, data) => {
  if (!fs.existsSync(BASELINE_SCRIPT)) {
    return { ok: false, error: `Missing ${BASELINE_SCRIPT}` };
  }
  const args = [BASELINE_SCRIPT, 'compare'];
  if (data?.site) args.push('--site', String(data.site));
  if (data?.baseline) args.push('--baseline', String(data.baseline));
  if (data?.drift) args.push('--drift');
  return runPython(args);
});

ipcMain.handle('baseline-watchlist', async (_e, data) => {
  if (!fs.existsSync(BASELINE_SCRIPT)) {
    return { ok: false, error: `Missing ${BASELINE_SCRIPT}` };
  }
  const args = [BASELINE_SCRIPT, 'watchlist'];
  if (data?.site) args.push('--site', String(data.site));
  return runPython(args);
});

ipcMain.handle('bridge-connect', async (_e, data) => {
  if (!fs.existsSync(BRIDGE_SCRIPT)) return { ok: false, error: `Missing ${BRIDGE_SCRIPT}` };
  const args = [BRIDGE_SCRIPT, 'connect', '--bridge', String(data?.bridge || 'mock')];
  if (data?.statusPath) args.push('--status-path', String(data.statusPath));
  if (data?.mode) args.push('--mode', String(data.mode));
  return runPython(args);
});

ipcMain.handle('bridge-snapshot', async (_e, data) => {
  if (!fs.existsSync(BRIDGE_SCRIPT)) return { ok: false, error: `Missing ${BRIDGE_SCRIPT}` };
  const args = [BRIDGE_SCRIPT, 'snapshot', '--bridge', String(data?.bridge || 'mock')];
  if (data?.site) args.push('--site', String(data.site));
  if (data?.statusPath) args.push('--status-path', String(data.statusPath));
  if (data?.mode) args.push('--mode', String(data.mode));
  return runPython(args);
});

ipcMain.handle('bridge-capture-freeze', async (_e, data) => {
  if (!fs.existsSync(BRIDGE_SCRIPT)) return { ok: false, error: `Missing ${BRIDGE_SCRIPT}` };
  const args = [
    BRIDGE_SCRIPT, 'capture-freeze',
    '--bridge', String(data?.bridge || 'mock'),
    '--seconds', String(data?.seconds || 15),
    '--hz', String(data?.hz || 5),
  ];
  if (data?.site) args.push('--site', String(data.site));
  if (data?.statusPath) args.push('--status-path', String(data.statusPath));
  if (data?.label) args.push('--label', String(data.label));
  if (data?.mode) args.push('--mode', String(data.mode));
  return runPython(args);
});

ipcMain.handle('advise-explain', async (_e, data) => {
  if (!fs.existsSync(ADVISE_SCRIPT)) return { ok: false, error: `Missing ${ADVISE_SCRIPT}` };
  const tmpDir = path.join(REPO_ROOT, 'exports', 'advise');
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmp = path.join(tmpDir, `anomalies_${Date.now()}.json`);
  fs.writeFileSync(tmp, JSON.stringify({ anomalies: data?.anomalies || [] }, null, 2), 'utf8');
  const args = [ADVISE_SCRIPT, 'explain', '--file', tmp];
  if (data?.site) args.push('--site', String(data.site));
  if (data?.baselineStamp) args.push('--baseline-stamp', String(data.baselineStamp));
  const result = await runPython(args);
  try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ }
  return result;
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!mainWindow) createWindow(); });
