// AgentInc desktop shell: starts the bundled local server, then shows it in a window.
const { app, BrowserWindow, dialog, shell } = require('electron');
const { fork, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SERVER_SCRIPT = path.join(ROOT, 'dist-server', 'server.cjs');

let server = null;
let quitting = false;

/** Apps opened from a desktop menu get a minimal PATH; add where `claude` and `agy` usually live. */
function userPath() {
  const extra = [
    path.join(os.homedir(), '.local', 'bin'),
    path.join(os.homedir(), '.npm-global', 'bin'),
    path.join(os.homedir(), '.claude', 'local'),
    '/usr/local/bin',
    '/opt/homebrew/bin',
  ];
  if (process.platform === 'win32') extra.push(path.join(process.env.APPDATA ?? '', 'npm'));
  let shellPath = '';
  if (process.platform !== 'win32' && process.env.SHELL) {
    try {
      // Login shell PATH picks up nvm/asdf installs of the CLIs.
      shellPath = execFileSync(process.env.SHELL, ['-ilc', 'printf %s "$PATH"'], {
        timeout: 4000,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      /* fall back to the defaults above */
    }
  }
  return [shellPath, process.env.PATH ?? '', ...extra].filter(Boolean).join(path.delimiter);
}

function stopServer() {
  if (!server || server.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-server.pid, 'SIGTERM');
    }
  } catch {
    server.kill();
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, timeoutMs = 30_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (!server || server.exitCode !== null) throw new Error('The AgentInc server stopped while starting.');
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('The AgentInc server took too long to start.');
}

async function startServer() {
  const port = await freePort();
  const dataDir = path.join(app.getPath('userData'), 'data');
  const workspaceDir = path.join(app.getPath('documents'), 'AgentInc');
  fs.mkdirSync(workspaceDir, { recursive: true });

  server = fork(SERVER_SCRIPT, [], {
    cwd: ROOT, // the server finds dist/ and its schema relative to here
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      AGENTINC_PORT: String(port),
      AGENTINC_DATA_DIR: dataDir,
      AGENTINC_WORKSPACE_DIR: workspaceDir,
      PATH: userPath(),
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    // Own process group on macOS/Linux so quitting also stops the claude/agy runs it started.
    detached: process.platform !== 'win32',
  });
  // Server output stays in this process (it includes the pairing token); only errors are surfaced.
  server.stderr.on('data', (chunk) => process.stderr.write(chunk));
  server.on('exit', (code) => {
    if (quitting) return;
    dialog.showErrorBox('AgentInc stopped', `The AgentInc server exited unexpectedly (code ${code}).`);
    app.quit();
  });

  const url = `http://127.0.0.1:${port}`;
  await waitForServer(url);
  return url;
}

function createWindow(url) {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'AgentInc',
    backgroundColor: '#1b1410',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const isLocal = (target) => target.startsWith(`${url}/`) || target === url;
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//.test(target) && !isLocal(target)) void shell.openExternal(target);
    return { action: isLocal(target) ? 'allow' : 'deny' };
  });
  win.webContents.on('will-navigate', (event, target) => {
    if (!isLocal(target)) {
      event.preventDefault();
      if (/^https?:\/\//.test(target)) void shell.openExternal(target);
    }
  });
  void win.loadURL(url);
  return win;
}

if (!app.requestSingleInstanceLock()) {
  app.quit(); // one window per user: both copies would share the same database
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const url = await startServer();
      createWindow(url);
      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow(url);
      });
    } catch (err) {
      dialog.showErrorBox('AgentInc could not start', err instanceof Error ? err.message : String(err));
      app.quit();
    }
  });

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    quitting = true;
    stopServer();
  });
}
