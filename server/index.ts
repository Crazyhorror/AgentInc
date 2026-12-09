import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import express, { type Request, type Response, type NextFunction } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { CompanyStore } from './db.js';
import { CompanyOrchestrator } from './orchestrator.js';

function tryOpenNativeFolderDialog(initialDir: string): Promise<{
  supported: boolean;
  cancelled: boolean;
  path: string | null;
}> {
  const runPicker = (cmd: string, args: string[]) =>
    new Promise<{ ok: boolean; missing: boolean; stdout: string }>((resolve) => {
      execFile(cmd, args, { timeout: 60_000 }, (err, stdout) => {
        if (err) {
          const code = (err as NodeJS.ErrnoException).code;
          resolve({ ok: false, missing: code === 'ENOENT', stdout: '' });
          return;
        }
        resolve({ ok: true, missing: false, stdout: stdout.trim() });
      });
    });

  return (async () => {
    if (process.platform === 'darwin') {
      const res = await runPicker('osascript', [
        '-e',
        `POSIX path of (choose folder with prompt "Select AgentInc Local Workspace Folder" default location POSIX file "${initialDir.replace(/"/g, '\\"')}")`,
      ]);
      if (res.missing) return { supported: false, cancelled: false, path: null };
      if (!res.ok || !res.stdout) return { supported: true, cancelled: true, path: null };
      return { supported: true, cancelled: false, path: res.stdout };
    }
    if (process.platform === 'win32') {
      const ps = `Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Select AgentInc Workspace Folder'; $d.SelectedPath = '${initialDir.replace(/'/g, "''")}'; if ($d.ShowDialog() -eq 'OK') { Write-Output $d.SelectedPath }`;
      const res = await runPicker('powershell', ['-NoProfile', '-STA', '-Command', ps]);
      if (res.missing) return { supported: false, cancelled: false, path: null };
      if (!res.ok || !res.stdout) return { supported: true, cancelled: true, path: null };
      return { supported: true, cancelled: false, path: res.stdout };
    }
    // Linux: try zenity, then kdialog
    const zRes = await runPicker('zenity', [
      '--file-selection',
      '--directory',
      '--title=Select AgentInc Local Workspace Folder',
      `--filename=${initialDir.endsWith('/') ? initialDir : initialDir + '/'}`,
    ]);
    if (!zRes.missing) {
      if (!zRes.ok || !zRes.stdout) return { supported: true, cancelled: true, path: null };
      return { supported: true, cancelled: false, path: zRes.stdout };
    }
    const kRes = await runPicker('kdialog', ['--getexistingdirectory', initialDir]);
    if (!kRes.missing) {
      if (!kRes.ok || !kRes.stdout) return { supported: true, cancelled: true, path: null };
      return { supported: true, cancelled: false, path: kRes.stdout };
    }
    return { supported: false, cancelled: false, path: null };
  })();
}

// Own variable: a generic PORT (set by many launchers) would collide with the Vite dev server.
const PORT = Number(process.env.AGENTINC_PORT ?? 3001);
const HOST = process.env.HOST ?? '127.0.0.1';
const DATA_DIR = path.resolve(process.env.AGENTINC_DATA_DIR ?? path.join(process.cwd(), 'data'));
const TOKEN_PATH = path.join(DATA_DIR, 'bridge-token.txt');

function loadOrCreateBridgeToken(): string {
  if (process.env.BRIDGE_TOKEN && process.env.BRIDGE_TOKEN.trim()) {
    return process.env.BRIDGE_TOKEN.trim();
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(TOKEN_PATH)) {
    const existing = fs.readFileSync(TOKEN_PATH, 'utf8').trim();
    if (existing.length >= 16) return existing;
  }
  const token = `agy_${crypto.randomBytes(16).toString('hex')}`;
  fs.writeFileSync(TOKEN_PATH, token + '\n', { mode: 0o600 });
  return token;
}

function isLocalDevOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return (
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]') &&
      (u.protocol === 'http:' || u.protocol === 'https:')
    );
  } catch {
    return false;
  }
}

function extractToken(req: http.IncomingMessage): string {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const headerToken = req.headers['x-agentinc-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    return (url.searchParams.get('token') ?? '').trim();
  } catch {
    return '';
  }
}

function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function bootstrap() {
  const bridgeToken = loadOrCreateBridgeToken();
  const store = new CompanyStore();
  const orchestrator = new CompanyOrchestrator(store);
  await orchestrator.init();

  const app = express();

  // CORS + Chrome Private Network Access (PNA) so a Cloudflare HTTPS frontend can connect to localhost:3001
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-AgentInc-Token'
    );
    if (req.headers['access-control-request-private-network'] === 'true') {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Public health check for companion discovery (never exposes token or private data)
  app.get('/api/health', (_req, res) => {
    const snap = orchestrator.getSnapshot();
    res.json({
      ok: true,
      bridge: true,
      version: '1.0.0',
      agyAvailable: snap.agyAvailable,
      claudeAvailable: snap.claudeAvailable,
      modelCount: snap.availableModels.length,
      requiresTokenForRemote: true,
    });
  });

  // Require pairing token when accessed from a remote hosted origin (e.g. Cloudflare Workers)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (isLocalDevOrigin(req.headers.origin)) {
      next();
      return;
    }
    const provided = extractToken(req);
    if (!provided || !safeTokenEqual(provided, bridgeToken)) {
      res.status(401).json({
        error: 'Invalid or missing Bridge Pairing Token. Copy the token from your local bridge terminal.',
      });
      return;
    }
    next();
  });

  app.get('/api/snapshot', (_req, res) => {
    res.json(orchestrator.getSnapshot());
  });

  // Settings
  app.patch('/api/settings', (req, res) => {
    const updated = orchestrator.updateSettings(req.body ?? {});
    res.json(updated);
  });

  // Agents
  app.patch('/api/agents/:id', (req, res) => {
    try {
      const updated = orchestrator.updateAgentConfig(req.params.id, req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: 'Agent not found' });
        return;
      }
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/agents', (req, res) => {
    try {
      res.status(201).json(orchestrator.hireEmployee(req.body ?? {}));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/agents/:id', (req, res) => {
    try {
      orchestrator.removeEmployee(req.params.id);
      res.json({ deleted: true });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Replace the whole team from the company designer
  app.put('/api/company', (req, res) => {
    try {
      orchestrator.rebuildCompany(req.body ?? {});
      res.json(orchestrator.getSnapshot());
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/agents/:id/chat', async (req, res) => {
    const message = String(req.body?.message ?? '').trim();
    if (!message) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }
    const agent = orchestrator.store.getAgent(req.params.id);
    if (!agent) {
      res.status(404).json({ error: 'Employee not found' });
      return;
    }
    if (orchestrator.isAgentBusy(agent.id)) {
      res.status(409).json({ error: `${agent.name} is busy right now — try again when they finish.` });
      return;
    }
    try {
      void orchestrator.chatWithAgent(req.params.id, message).catch((err) => {
        console.error('[chat error]', err);
      });
      res.json({ started: true });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Tasks
  app.post('/api/tasks', (req, res) => {
    const title = String(req.body?.title ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    if (!title) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }
    const task = orchestrator.createTask({
      title,
      description: description || title,
      priority: req.body?.priority ?? 'medium',
      assigneeId:
        typeof req.body?.assigneeId === 'string' && orchestrator.store.getAgent(req.body.assigneeId)
          ? req.body.assigneeId
          : undefined,
      startNow: Boolean(req.body?.startNow),
    });
    res.status(201).json(task);
  });

  app.post('/api/tasks/:id/run', (req, res) => {
    const task = orchestrator.store.getTask(req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    void orchestrator.executeTask(task.id).catch((err) => {
      console.error('[executeTask error]', err);
    });
    res.json({ started: true, taskId: task.id });
  });

  app.delete('/api/tasks/:id', (req, res) => {
    const ok = orchestrator.store.deleteTask(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    res.json({ deleted: true });
  });

  // Questions
  app.post('/api/questions/:id/answer', async (req, res) => {
    const answer = String(req.body?.answer ?? '').trim();
    if (!answer) {
      res.status(400).json({ error: 'Answer is required' });
      return;
    }
    try {
      const q = await orchestrator.answerQuestion(req.params.id, answer);
      res.json(q);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Company rituals & proactive triggers
  app.post('/api/rituals/standup', (_req, res) => {
    void orchestrator.runDailyStandup().catch((err) => {
      console.error('[standup error]', err);
    });
    res.json({ started: true });
  });

  app.post('/api/rituals/heartbeat', (req, res) => {
    const agentId = req.body?.agentId ? String(req.body.agentId) : undefined;
    void orchestrator.triggerProactiveHeartbeat(agentId).catch((err) => {
      console.error('[heartbeat error]', err);
    });
    res.json({ started: true });
  });

  app.post('/api/rituals/showcase', (_req, res) => {
    void orchestrator.runAnimationShowcase().catch((err) => {
      console.error('[showcase error]', err);
    });
    res.json({ started: true });
  });

  // Deliveries
  app.post('/api/deliveries/:id/open', (req, res) => {
    const opened = orchestrator.acknowledgeDelivery(req.params.id);
    if (!opened) {
      res.status(404).json({ error: 'Delivery not found' });
      return;
    }
    res.json(opened);
  });

  // Workspace folder management & rich file inspection
  app.get('/api/workspace/info', (_req, res) => {
    res.json(orchestrator.getWorkspaceInfo());
  });

  app.get('/api/workspace/browse', (req, res) => {
    try {
      const dir = typeof req.query.dir === 'string' ? req.query.dir : undefined;
      res.json(orchestrator.browseDirectory(dir));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/workspace/mkdir', (req, res) => {
    try {
      const parentPath = String(req.body?.parentPath ?? '');
      const name = String(req.body?.name ?? '');
      const createdPath = orchestrator.createSubfolder(parentPath, name);
      res.status(201).json({ path: createdPath });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/workspace/pick-native', async (_req, res) => {
    try {
      const result = await tryOpenNativeFolderDialog(orchestrator.getWorkspaceDir());
      res.json(result);
    } catch {
      res.json({ supported: false, cancelled: false, path: null });
    }
  });

  app.post('/api/workspace/select', (req, res) => {
    try {
      const targetPath = String(req.body?.path ?? '');
      const createIfMissing = Boolean(req.body?.createIfMissing);
      const info = orchestrator.setWorkspaceDir(targetPath, createIfMissing);
      res.json({ info, files: orchestrator.listWorkspaceFiles() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/workspace/files', (_req, res) => {
    res.json({ files: orchestrator.listWorkspaceFiles(), info: orchestrator.getWorkspaceInfo() });
  });

  app.get('/api/workspace/file', (req, res) => {
    const relPath = String(req.query.path ?? '');
    if (!relPath) {
      res.status(400).json({ error: 'path query param required' });
      return;
    }
    const file = orchestrator.readWorkspaceFile(relPath);
    if (!file) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.json(file);
  });

  app.get('/api/workspace/raw', (req, res) => {
    const relPath = String(req.query.path ?? '');
    if (!relPath) {
      res.status(400).json({ error: 'path query param required' });
      return;
    }
    const resolved = orchestrator.resolveWorkspaceFilePath(relPath);
    if (!resolved) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.setHeader('Content-Type', resolved.info.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(resolved.fullPath);
  });

  // Live static site mount for inspecting HTML websites with relative CSS/JS/images inside the workspace
  app.get(/^\/api\/workspace\/site\/(.*)$/, (req, res) => {
    const wildcard = decodeURIComponent((req.params as Record<string, string>)[0] ?? '');
    if (!wildcard) {
      res.status(400).json({ error: 'path required' });
      return;
    }
    const resolved = orchestrator.resolveWorkspaceFilePath(wildcard);
    if (!resolved) {
      res.status(404).send('Workspace asset not found');
      return;
    }
    res.setHeader('Content-Type', resolved.info.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(resolved.fullPath);
  });

  // Serve built Vite client if present (for standalone local server usage)
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api|\/ws).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    const origin = req.headers.origin;
    if (!isLocalDevOrigin(origin)) {
      const provided = extractToken(req);
      if (!provided || !safeTokenEqual(provided, bridgeToken)) {
        ws.close(4001, 'Unauthorized: invalid bridge token');
        return;
      }
    }
    const snapshot = orchestrator.getSnapshot();
    ws.send(JSON.stringify({ type: 'snapshot', payload: snapshot }));
  });

  orchestrator.subscribe((msg) => {
    const serialized = JSON.stringify(msg);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  });

  server.listen(PORT, HOST, () => {
    const snap = orchestrator.getSnapshot();
    const localUrl = `http://localhost:${PORT}`;
    const hostedUrl = process.env.HOSTED_UI_URL?.replace(/\/$/, '');
    console.log('');
    console.log('==============================================================');
    console.log('  AgentInc — Local Antigravity Companion Bridge');
    console.log('==============================================================');
    console.log(`  Bridge URL:    ${localUrl}`);
    console.log(`  Pairing Token: ${bridgeToken}`);
    console.log(
      `  Antigravity:   ${
        snap.agyAvailable
          ? `CONNECTED (${snap.availableModels.length} models ready)`
          : 'NOT FOUND'
      }`
    );
    console.log(
      `  Claude Code:   ${
        snap.claudeAvailable
          ? `CONNECTED (${snap.settings.runnerMode === 'claude' ? 'ACTIVE' : 'READY'})`
          : 'NOT FOUND'
      }`
    );
    if (hostedUrl) {
      console.log(
        `  Auto-Pair URL: ${hostedUrl}/#bridge=${encodeURIComponent(localUrl)}&token=${encodeURIComponent(bridgeToken)}`
      );
    }
    console.log('==============================================================');
    console.log('');
  });
}

bootstrap().catch((err) => {
  console.error('[AgentInc] Fatal startup error:', err);
  process.exit(1);
});
