import { create } from 'zustand';
import type {
  ActivityEvent,
  AgentProfile,
  AgentQuestion,
  CompanyMessage,
  CompanySettings,
  CompanySnapshot,
  LightingPreset,
  ServerWsMessage,
  TaskItem,
  WorkDelivery,
  WorkspaceBrowseEntry,
  WorkspaceFileContent,
  WorkspaceFileEntry,
  WorkspaceInfo,
} from '../../shared/types';
import { classifyFile } from '../../shared/fileTypes';
import { normalizeAgentModelAndEffort } from '../../shared/models';
import {
  buildAgentFromSpec,
  deskZone,
  getLeadAgent,
  MAX_EMPLOYEES,
  planTeam,
  validateEmployeeSpec,
  type EmployeeSpec,
} from '../../shared/company';
import type { FolderInspectionTarget } from '../components/InteractiveFolder3D';
import {
  createInitialSandboxSnapshot,
  INITIAL_VIRTUAL_FILES,
  runSandboxChat,
  runSandboxShowcase,
  runSandboxStandup,
  runSandboxTask,
  virtualFilesToEntries,
  type SandboxCallbacks,
} from './localDemoEngine';

export interface StreamLine {
  id: string;
  kind: 'delta' | 'thought' | 'tool' | 'done' | 'error';
  text: string;
  toolName?: string;
  timestamp: string;
}

export type ConnectionMode = 'sandbox' | 'connecting' | 'bridge';

export interface BridgeConfig {
  url: string; // '' means same-origin (Vite dev / local standalone)
  token: string;
}

export interface BridgeTestResult {
  reachable: boolean;
  authorized: boolean;
  agyAvailable: boolean;
  claudeAvailable: boolean;
  modelCount: number;
  message: string;
}

interface BrowserLocalFile {
  path: string;
  name: string;
  size: number;
  updatedAt: string;
  file: File;
  objectUrl?: string;
}

const STORAGE_KEY = 'agentinc_bridge_config_v1';

function normalizeBridgeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return `http://${trimmed}`;
  return trimmed;
}

function loadSavedBridge(): BridgeConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BridgeConfig>;
    if (typeof parsed.url === 'string') {
      return { url: normalizeBridgeUrl(parsed.url), token: String(parsed.token ?? '') };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveBridge(cfg: BridgeConfig | null) {
  try {
    if (!cfg) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // ignore storage errors
  }
}

function parseAutoPairHash(): BridgeConfig | null {
  try {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash || !hash.includes('bridge=')) return null;
    const params = new URLSearchParams(hash);
    const bridge = params.get('bridge');
    const token = params.get('token') ?? '';
    if (!bridge) return null;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    return { url: normalizeBridgeUrl(bridge), token: token.trim() };
  } catch {
    return null;
  }
}

function isLocalhostHost(): boolean {
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

function buildWsUrl(bridgeUrl: string, token: string): string {
  let wsBase: string;
  if (!bridgeUrl) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    wsBase = `${proto}//${window.location.host}/ws`;
  } else {
    const u = new URL(bridgeUrl);
    const proto = u.protocol === 'https:' ? 'wss:' : 'ws:';
    wsBase = `${proto}//${u.host}/ws`;
  }
  if (token) {
    return `${wsBase}?token=${encodeURIComponent(token)}`;
  }
  return wsBase;
}

function withBridgeUrl(baseUrl: string, relUrl: string | null): string | null {
  if (!relUrl) return null;
  if (!baseUrl) return relUrl;
  return `${baseUrl}${relUrl}`;
}

type ModalKind = null | 'new-task' | 'questions' | 'settings' | 'connect' | 'workspace' | 'shelf' | 'company';

/** Profile fields the user may edit on an employee. */
export type AgentEdit = Partial<
  Pick<
    AgentProfile,
    | 'name'
    | 'title'
    | 'department'
    | 'role'
    | 'systemPrompt'
    | 'model'
    | 'effort'
    | 'maxDailyRuns'
    | 'accentColor'
    | 'shirtColor'
    | 'hairColor'
    | 'skinTone'
  >
>;

interface CompanyState {
  connectionMode: ConnectionMode;
  connected: boolean;
  bridgeUrl: string;
  bridgeToken: string;
  bridgeError: string | null;
  loading: boolean;
  toast: string | null;
  settings: CompanySettings | null;
  agents: AgentProfile[];
  tasks: TaskItem[];
  questions: AgentQuestion[];
  messages: CompanyMessage[];
  activities: ActivityEvent[];
  deliveries: WorkDelivery[];
  availableModels: Array<{ id: string; label: string }>;
  agyAvailable: boolean;
  claudeAvailable: boolean;
  streamsByAgent: Record<string, StreamLine[]>;
  workspaceInfo: WorkspaceInfo | null;
  workspaceReady: boolean;
  workspaceFiles: WorkspaceFileEntry[];
  virtualFiles: Record<string, string>;
  browserLocalFiles: Record<string, BrowserLocalFile>;

  // Interactive 3D Folder & Delivery Handoff State
  arrivedDelivery: WorkDelivery | null;
  activeFolder: FolderInspectionTarget | null;

  // UI state
  selectedAgentId: string | null;
  followSelected: boolean;
  activeTab: 'agent' | 'board' | 'feed';
  panelOpen: boolean;
  lighting: LightingPreset;
  openModal: ModalKind;

  // Actions
  connect: () => () => void;
  testBridgeConnection: (url: string, token: string) => Promise<BridgeTestResult>;
  connectBridge: (url: string, token: string) => Promise<void>;
  disconnectBridge: () => void;
  readWorkspaceFile: (relPath: string) => Promise<WorkspaceFileContent>;
  resolveSandboxWebsiteHtml: (file: WorkspaceFileContent) => string;
  setToast: (msg: string | null) => void;
  selectAgent: (id: string | null, openPanel?: boolean) => void;
  setFollowSelected: (v: boolean) => void;
  setActiveTab: (tab: 'agent' | 'board' | 'feed') => void;
  setPanelOpen: (open: boolean) => void;
  cycleLighting: () => void;
  setOpenModal: (m: ModalKind) => void;
  refreshWorkspaceFiles: () => Promise<void>;

  // Local workspace folder selection
  browseLocalDirectory: (dirPath?: string) => Promise<{
    currentPath: string;
    parentPath: string | null;
    entries: WorkspaceBrowseEntry[];
  }>;
  createLocalSubfolder: (parentPath: string, name: string) => Promise<string>;
  pickNativeLocalDirectory: () => Promise<{ supported: boolean; cancelled: boolean; path: string | null }>;
  selectLocalWorkspace: (targetPath: string, createIfMissing?: boolean) => Promise<void>;
  pickBrowserLocalDirectory: () => Promise<boolean>;
  loadBrowserDirectoryFiles: (fileList: FileList) => Promise<void>;
  useDefaultSandboxWorkspace: () => void;

  // 3D Folder & Delivery handoff controls
  notifyDeliveryArrived: (agentId: string) => void;
  dismissHandoffBanner: () => void;
  openDeliveryFolder: (delivery: WorkDelivery) => Promise<void>;
  openAgentDelivery: (agentId: string) => Promise<void>;
  openFileInFolder: (relPath: string, opts?: { title?: string; startOpen?: boolean }) => void;
  closeActiveFolder: () => void;

  // Company mutations
  updateSettings: (patch: Partial<CompanySettings>) => Promise<void>;
  updateAgent: (agentId: string, patch: AgentEdit) => Promise<void>;
  hireEmployee: (spec: EmployeeSpec) => Promise<void>;
  removeEmployee: (agentId: string) => Promise<void>;
  rebuildCompany: (input: { companyName: string; mission: string; employees: EmployeeSpec[] }) => Promise<void>;
  createTask: (input: {
    title: string;
    description: string;
    priority: TaskItem['priority'];
    assigneeId: string;
    startNow: boolean;
  }) => Promise<void>;
  runTask: (taskId: string) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  chatWithAgent: (agentId: string, message: string) => Promise<void>;
  answerQuestion: (questionId: string, answer: string) => Promise<void>;
  triggerStandup: () => Promise<void>;
  triggerHeartbeat: (agentId?: string) => Promise<void>;
  triggerShowcase: () => Promise<void>;
}

let activeWs: WebSocket | null = null;
// Preview-mode runs in flight. Like the server's busy set, team changes wait for these:
// a run finishing later would write its task back under a removed employee.
let sandboxRunsInFlight = 0;
function trackSandboxRun(run: Promise<unknown>) {
  sandboxRunsInFlight += 1;
  void run.finally(() => {
    sandboxRunsInFlight -= 1;
  });
}
let activeReconnectTimer: ReturnType<typeof setTimeout> | null = null;

function stopActiveSocket() {
  if (activeReconnectTimer) {
    clearTimeout(activeReconnectTimer);
    activeReconnectTimer = null;
  }
  if (activeWs) {
    activeWs.onclose = null;
    activeWs.close();
    activeWs = null;
  }
}

function revokeBrowserObjectUrls(map: Record<string, BrowserLocalFile>) {
  for (const item of Object.values(map)) {
    if (item.objectUrl) {
      URL.revokeObjectURL(item.objectUrl);
    }
  }
}

function browserFilesToEntries(map: Record<string, BrowserLocalFile>): WorkspaceFileEntry[] {
  return Object.values(map)
    .map((item) => {
      const info = classifyFile(item.path);
      return {
        path: item.path,
        name: item.name,
        size: item.size,
        updatedAt: item.updatedAt,
        kind: info.kind,
        extension: info.extension,
        mimeType: info.mimeType,
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export const useCompanyStore = create<CompanyState>((set, get) => {
  const bridgeFetch = async <T = unknown>(
    path: string,
    init?: RequestInit,
    override?: BridgeConfig
  ): Promise<T> => {
    const baseUrl = override ? normalizeBridgeUrl(override.url) : get().bridgeUrl;
    const token = override ? override.token : get().bridgeToken;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((init?.headers as Record<string, string>) ?? {}),
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-AgentInc-Token'] = token;
    }
    const res = await fetch(`${baseUrl}${path}`, { ...init, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data as T;
  };

  const applySnapshot = (snap: CompanySnapshot) => {
    set({
      loading: false,
      settings: snap.settings,
      agents: snap.agents,
      tasks: snap.tasks,
      questions: snap.questions,
      messages: snap.messages,
      activities: snap.activities,
      deliveries: snap.deliveries ?? [],
      availableModels: snap.availableModels,
      agyAvailable: snap.agyAvailable,
      claudeAvailable: Boolean(snap.claudeAvailable),
      workspaceInfo: snap.workspaceInfo,
      workspaceReady: Boolean(snap.workspaceInfo?.configured),
    });
  };

  const enterSandboxMode = (reason?: string) => {
    stopActiveSocket();
    const snap = createInitialSandboxSnapshot();
    applySnapshot(snap);
    set({
      connectionMode: 'sandbox',
      connected: false,
      bridgeError: reason ?? null,
      virtualFiles: { ...INITIAL_VIRTUAL_FILES },
      workspaceFiles: virtualFilesToEntries(INITIAL_VIRTUAL_FILES),
      workspaceReady: false,
    });
  };

  const makeSandboxCallbacks = (): SandboxCallbacks => ({
    getAgents: () => get().agents,
    getTasks: () => get().tasks,
    updateAgent: (id, patch) =>
      set((s) => ({
        agents: s.agents.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      })),
    upsertTask: (task) =>
      set((s) => {
        const exists = s.tasks.some((t) => t.id === task.id);
        return {
          tasks: exists ? s.tasks.map((t) => (t.id === task.id ? task : t)) : [task, ...s.tasks],
        };
      }),
    addQuestion: (q) =>
      set((s) => ({
        questions: [q, ...s.questions.filter((x) => x.id !== q.id)],
      })),
    addMessage: (m) =>
      set((s) => ({
        messages: [...s.messages.slice(-79), m],
      })),
    addActivity: (a) =>
      set((s) => ({
        activities: [...s.activities.slice(-99), a],
      })),
    addDelivery: (d) =>
      set((s) => ({
        deliveries: [d, ...s.deliveries.filter((x) => x.id !== d.id)].slice(0, 30),
        toast: `${d.agentName} is walking to your desk with "${d.taskTitle}"!`,
      })),
    pushStream: (agentId, line) =>
      set((s) => {
        const prev = s.streamsByAgent[agentId] ?? [];
        const entry: StreamLine = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          ...line,
        };
        return {
          streamsByAgent: { ...s.streamsByAgent, [agentId]: [...prev.slice(-45), entry] },
        };
      }),
    upsertVirtualFile: (filePath, content) =>
      set((s) => {
        const nextFiles = { ...s.virtualFiles, [filePath]: content };
        const hasBrowserLocal = Object.keys(s.browserLocalFiles).length > 0;
        return {
          virtualFiles: nextFiles,
          workspaceFiles: hasBrowserLocal
            ? [...virtualFilesToEntries({ [filePath]: content }), ...s.workspaceFiles.filter((f) => f.path !== filePath)]
            : virtualFilesToEntries(nextFiles),
        };
      }),
    setToast: (msg) => set({ toast: msg }),
  });

  const openBridgeSocket = (cfg: BridgeConfig) => {
    stopActiveSocket();
    set({
      connectionMode: 'connecting',
      bridgeUrl: cfg.url,
      bridgeToken: cfg.token,
      bridgeError: null,
    });

    const wsUrl = buildWsUrl(cfg.url, cfg.token);
    const ws = new WebSocket(wsUrl);
    activeWs = ws;

    ws.onopen = () => {
      set({ connected: true, connectionMode: 'bridge', bridgeError: null });
      void get().refreshWorkspaceFiles();
    };

    ws.onmessage = (ev) => {
      let msg: ServerWsMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerWsMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'snapshot':
          applySnapshot(msg.payload);
          void get().refreshWorkspaceFiles();
          break;
        case 'settings_updated':
          set((s) => ({
            settings: msg.payload,
            workspaceReady: Boolean(msg.payload.workspaceConfigured) || s.workspaceReady,
          }));
          break;
        case 'workspace_updated':
          set({
            workspaceInfo: msg.payload.info,
            workspaceFiles: msg.payload.files,
            workspaceReady: Boolean(msg.payload.info.configured),
          });
          break;
        case 'work_delivered':
          set((s) => ({
            deliveries: [msg.payload, ...s.deliveries.filter((d) => d.id !== msg.payload.id)].slice(0, 30),
            toast: `${msg.payload.agentName} is walking over to hand you "${msg.payload.taskTitle}"!`,
          }));
          void get().refreshWorkspaceFiles();
          break;
        case 'agent_updated':
          set((s) => ({
            agents: s.agents.map((a) => (a.id === msg.payload.id ? msg.payload : a)),
          }));
          break;
        case 'task_updated':
          set((s) => {
            const exists = s.tasks.some((t) => t.id === msg.payload.id);
            const tasks = exists
              ? s.tasks.map((t) => (t.id === msg.payload.id ? msg.payload : t))
              : [msg.payload, ...s.tasks];
            return { tasks };
          });
          if (msg.payload.status === 'done') {
            void get().refreshWorkspaceFiles();
          }
          break;
        case 'question_created':
          set((s) => ({
            questions: [msg.payload, ...s.questions.filter((q) => q.id !== msg.payload.id)],
            toast: `${s.agents.find((a) => a.id === msg.payload.agentId)?.name ?? 'Someone'} has a question for you`,
          }));
          break;
        case 'question_answered':
          set((s) => ({
            questions: s.questions.map((q) => (q.id === msg.payload.id ? msg.payload : q)),
          }));
          break;
        case 'message_created':
          set((s) => ({
            messages: [...s.messages.slice(-79), msg.payload],
          }));
          break;
        case 'activity':
          set((s) => ({
            activities: [...s.activities.slice(-99), msg.payload],
          }));
          break;
        case 'agent_stream':
          set((s) => {
            const { agentId, kind, text, toolName } = msg.payload;
            const prev = s.streamsByAgent[agentId] ?? [];
            if (kind === 'delta' && prev.length > 0 && prev[prev.length - 1].kind === 'delta') {
              const updated = [...prev];
              updated[updated.length - 1] = {
                ...updated[updated.length - 1],
                text: (updated[updated.length - 1].text + text).slice(-1400),
              };
              return { streamsByAgent: { ...s.streamsByAgent, [agentId]: updated } };
            }
            const nextLine: StreamLine = {
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              kind,
              text,
              toolName,
              timestamp: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
            };
            return {
              streamsByAgent: {
                ...s.streamsByAgent,
                [agentId]: [...prev.slice(-45), nextLine],
              },
            };
          });
          break;
      }
    };

    ws.onclose = (ev) => {
      if (activeWs !== ws) return;
      if (ev.code === 4001) {
        set({
          connected: false,
          connectionMode: 'sandbox',
          bridgeError: 'Pairing token rejected by local bridge.',
        });
        enterSandboxMode('Pairing token rejected by local bridge.');
        return;
      }
      set({ connected: false });
      activeReconnectTimer = setTimeout(() => {
        if (get().connectionMode !== 'sandbox') {
          openBridgeSocket(cfg);
        }
      }, 2500);
    };
  };

  return {
    connectionMode: 'sandbox',
    connected: false,
    bridgeUrl: '',
    bridgeToken: '',
    bridgeError: null,
    loading: true,
    toast: null,
    settings: null,
    agents: [],
    tasks: [],
    questions: [],
    messages: [],
    activities: [],
    deliveries: [],
    availableModels: [],
    agyAvailable: false,
    claudeAvailable: false,
    streamsByAgent: {},
    workspaceInfo: null,
    workspaceReady: false,
    workspaceFiles: [],
    virtualFiles: { ...INITIAL_VIRTUAL_FILES },
    browserLocalFiles: {},

    arrivedDelivery: null,
    activeFolder: null,

    selectedAgentId: null,
    followSelected: false,
    activeTab: 'board',
    panelOpen: typeof window !== 'undefined' ? window.innerWidth >= 1120 : true,
    lighting: 'day',
    openModal: null,

    setToast: (msg) => set({ toast: msg }),

    selectAgent: (id, openPanel = true) =>
      set((s) => ({
        selectedAgentId: id,
        activeTab: id ? 'agent' : s.activeTab,
        panelOpen: id && openPanel ? true : s.panelOpen,
      })),

    setFollowSelected: (v) => set({ followSelected: v }),
    setActiveTab: (tab) => set({ activeTab: tab, panelOpen: true }),
    setPanelOpen: (open) => set({ panelOpen: open }),
    cycleLighting: () =>
      set((s) => ({
        lighting: s.lighting === 'day' ? 'sunset' : s.lighting === 'sunset' ? 'night' : 'day',
      })),
    setOpenModal: (m) => set({ openModal: m }),

    refreshWorkspaceFiles: async () => {
      if (get().connectionMode !== 'bridge') {
        const localMap = get().browserLocalFiles;
        if (Object.keys(localMap).length > 0) {
          set({ workspaceFiles: browserFilesToEntries(localMap) });
        } else {
          set((s) => ({ workspaceFiles: virtualFilesToEntries(s.virtualFiles) }));
        }
        return;
      }
      try {
        const data = await bridgeFetch<{ files: WorkspaceFileEntry[]; info?: WorkspaceInfo }>(
          '/api/workspace/files'
        );
        set((s) => ({
          workspaceFiles: data.files,
          workspaceInfo: data.info ?? s.workspaceInfo,
        }));
      } catch {
        // ignore transient errors
      }
    },

    readWorkspaceFile: async (relPath: string): Promise<WorkspaceFileContent> => {
      const state = get();
      if (state.connectionMode !== 'bridge') {
        // 1. Check mounted Browser Local Folder files first
        const localItem = state.browserLocalFiles[relPath];
        if (localItem) {
          const info = classifyFile(relPath);
          let content: string | null = null;
          if (info.isText && localItem.size <= 512 * 1024) {
            content = await localItem.file.text();
          }
          let rawUrl = localItem.objectUrl ?? null;
          if (!rawUrl && (info.kind === 'image' || info.kind === 'pdf' || info.kind === 'binary')) {
            rawUrl = URL.createObjectURL(localItem.file);
            localItem.objectUrl = rawUrl;
          }
          return {
            path: relPath,
            name: localItem.name,
            size: localItem.size,
            updatedAt: localItem.updatedAt,
            kind: info.kind,
            extension: info.extension,
            mimeType: info.mimeType,
            content,
            rawUrl,
            siteUrl: null,
          };
        }

        // 2. Fallback to virtual sandbox files
        const content = state.virtualFiles[relPath];
        if (content === undefined) throw new Error(`File not found: ${relPath}`);
        const info = classifyFile(relPath);
        return {
          path: relPath,
          name: relPath.split('/').pop() ?? relPath,
          size: new Blob([content]).size,
          updatedAt: new Date().toISOString(),
          kind: info.kind,
          extension: info.extension,
          mimeType: info.mimeType,
          content,
          rawUrl: null,
          siteUrl: null,
        };
      }

      const data = await bridgeFetch<WorkspaceFileContent>(
        `/api/workspace/file?path=${encodeURIComponent(relPath)}`
      );
      return {
        ...data,
        rawUrl: withBridgeUrl(state.bridgeUrl, data.rawUrl),
        siteUrl: withBridgeUrl(state.bridgeUrl, data.siteUrl),
      };
    },

    resolveSandboxWebsiteHtml: (file: WorkspaceFileContent): string => {
      if (!file.content) return '';
      const dir = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/') + 1) : '';
      const vfiles = get().virtualFiles;
      let html = file.content;
      // Inline relative <link rel="stylesheet" href="..."> from virtual files if present
      html = html.replace(
        /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi,
        (match, href: string) => {
          const candidate = vfiles[`${dir}${href}`] ?? vfiles[href.replace(/^\.\//, '')];
          return candidate ? `<style>\n${candidate}\n</style>` : match;
        }
      );
      html = html.replace(
        /<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
        (match, src: string) => {
          const candidate = vfiles[`${dir}${src}`] ?? vfiles[src.replace(/^\.\//, '')];
          return candidate ? `<script>\n${candidate}\n</script>` : match;
        }
      );
      return html;
    },

    browseLocalDirectory: async (dirPath?: string) => {
      const qs = dirPath ? `?dir=${encodeURIComponent(dirPath)}` : '';
      return bridgeFetch<{
        currentPath: string;
        parentPath: string | null;
        entries: WorkspaceBrowseEntry[];
      }>(`/api/workspace/browse${qs}`);
    },

    createLocalSubfolder: async (parentPath: string, name: string) => {
      const res = await bridgeFetch<{ path: string }>('/api/workspace/mkdir', {
        method: 'POST',
        body: JSON.stringify({ parentPath, name }),
      });
      return res.path;
    },

    pickNativeLocalDirectory: async () => {
      return bridgeFetch<{ supported: boolean; cancelled: boolean; path: string | null }>(
        '/api/workspace/pick-native',
        { method: 'POST' }
      );
    },

    selectLocalWorkspace: async (targetPath: string, createIfMissing = false) => {
      const res = await bridgeFetch<{ info: WorkspaceInfo; files: WorkspaceFileEntry[] }>(
        '/api/workspace/select',
        {
          method: 'POST',
          body: JSON.stringify({ path: targetPath, createIfMissing }),
        }
      );
      set({
        workspaceInfo: res.info,
        workspaceFiles: res.files,
        workspaceReady: true,
        toast: `Workspace mounted: ${res.info.displayName} (${res.files.length} files on shelf)`,
      });
    },

    pickBrowserLocalDirectory: async () => {
      const picker = (
        window as unknown as {
          showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      if (!picker) return false;
      const dirHandle = await picker({ mode: 'read' });
      const collected: Record<string, BrowserLocalFile> = {};
      let count = 0;
      const walk = async (handle: FileSystemDirectoryHandle, prefix: string, depth: number) => {
        if (depth > 6 || count >= 350) return;
        const iter = (
          handle as unknown as {
            entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
          }
        ).entries();
        for await (const [name, entry] of iter) {
          if (count >= 350) break;
          if (name.startsWith('.') || name === 'node_modules' || name === 'dist') continue;
          const rel = prefix ? `${prefix}/${name}` : name;
          if (entry.kind === 'directory') {
            await walk(entry as FileSystemDirectoryHandle, rel, depth + 1);
          } else {
            const file = await (entry as FileSystemFileHandle).getFile();
            collected[rel] = {
              path: rel,
              name,
              size: file.size,
              updatedAt: new Date(file.lastModified).toISOString(),
              file,
            };
            count++;
          }
        }
      };
      await walk(dirHandle, '', 0);
      revokeBrowserObjectUrls(get().browserLocalFiles);
      const entries = browserFilesToEntries(collected);
      set({
        browserLocalFiles: collected,
        workspaceFiles: entries,
        workspaceReady: true,
        workspaceInfo: {
          currentPath: `Local Folder / ${dirHandle.name}`,
          displayName: dirHandle.name,
          configured: true,
          defaultPath: 'sample-studio-workspace',
          homePath: '',
          recentPaths: [],
          exists: true,
          fileCount: entries.length,
        },
        toast: `Mounted local folder "${dirHandle.name}" (${entries.length} files on shelf)!`,
      });
      return true;
    },

    loadBrowserDirectoryFiles: async (fileList: FileList) => {
      const collected: Record<string, BrowserLocalFile> = {};
      let rootName = 'Local Workspace';
      const maxFiles = Math.min(fileList.length, 350);
      for (let i = 0; i < maxFiles; i++) {
        const file = fileList[i];
        const webkitRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
        const parts = webkitRel.split('/').filter(Boolean);
        if (parts.length > 1) {
          rootName = parts[0];
        }
        const rel = parts.length > 1 ? parts.slice(1).join('/') : file.name;
        if (rel.startsWith('.') || rel.includes('/.') || rel.includes('node_modules/')) continue;
        collected[rel] = {
          path: rel,
          name: file.name,
          size: file.size,
          updatedAt: new Date(file.lastModified).toISOString(),
          file,
        };
      }
      revokeBrowserObjectUrls(get().browserLocalFiles);
      const entries = browserFilesToEntries(collected);
      set({
        browserLocalFiles: collected,
        workspaceFiles: entries,
        workspaceReady: true,
        workspaceInfo: {
          currentPath: `Local Folder / ${rootName}`,
          displayName: rootName,
          configured: true,
          defaultPath: 'sample-studio-workspace',
          homePath: '',
          recentPaths: [],
          exists: true,
          fileCount: entries.length,
        },
        toast: `Mounted local folder "${rootName}" (${entries.length} files on shelf)!`,
      });
    },

    useDefaultSandboxWorkspace: () => {
      revokeBrowserObjectUrls(get().browserLocalFiles);
      const entries = virtualFilesToEntries(get().virtualFiles);
      set({
        browserLocalFiles: {},
        workspaceFiles: entries,
        workspaceReady: true,
        workspaceInfo: {
          currentPath: 'sample-studio-workspace',
          displayName: 'sample-studio-workspace',
          configured: true,
          defaultPath: 'sample-studio-workspace',
          homePath: '',
          recentPaths: [],
          exists: true,
          fileCount: entries.length,
        },
        toast: 'Studio workspace ready — click the 3D File Shelf anytime!',
      });
    },

    notifyDeliveryArrived: (agentId: string) => {
      const s = get();
      const latest =
        s.deliveries.find((d) => d.agentId === agentId && !d.opened) ??
        s.deliveries.find((d) => d.agentId === agentId);
      if (latest) {
        set({ arrivedDelivery: latest });
      }
    },

    dismissHandoffBanner: () => set({ arrivedDelivery: null }),

    openDeliveryFolder: async (delivery: WorkDelivery) => {
      set((s) => ({
        arrivedDelivery: null,
        deliveries: s.deliveries.map((d) => (d.id === delivery.id ? { ...d, opened: true } : d)),
        activeFolder: {
          title: delivery.taskTitle,
          authorName: delivery.agentName,
          authorRole: delivery.agentTitle,
          authorAccent: delivery.agentAccent,
          summary: delivery.summary,
          deliveredAt: delivery.deliveredAt,
          delivery,
          filePaths: delivery.deliverablePaths,
          initialFilePath: delivery.deliverablePaths[0],
          startOpen: false, // Starts shut so the user can physically drag/click it open!
        },
      }));

      if (get().connectionMode === 'bridge') {
        void bridgeFetch(`/api/deliveries/${delivery.id}/open`, { method: 'POST' }).catch(() => {});
      } else {
        const agent = get().agents.find((a) => a.id === delivery.agentId);
        if (agent && agent.visualState === 'DELIVERING') {
          set((s) => ({
            agents: s.agents.map((a) =>
              a.id === agent.id
                ? { ...a, visualState: 'TASK_FINISHED', statusDetail: 'Deliverable handed over!' }
                : a
            ),
          }));
          setTimeout(() => {
            const curr = get().agents.find((a) => a.id === agent.id);
            if (curr && curr.visualState === 'TASK_FINISHED') {
              set((s) => ({
                agents: s.agents.map((a) =>
                  a.id === agent.id
                    ? { ...a, visualState: 'IDLE', targetZone: deskZone(a.id), statusDetail: 'Ready for next task' }
                    : a
                ),
              }));
            }
          }, 3000);
        }
      }
    },

    openAgentDelivery: async (agentId: string) => {
      const s = get();
      const match =
        s.deliveries.find((d) => d.agentId === agentId && !d.opened) ??
        s.deliveries.find((d) => d.agentId === agentId) ??
        s.deliveries[0];
      if (match) {
        await get().openDeliveryFolder(match);
      }
    },

    openFileInFolder: (relPath: string, opts?: { title?: string; startOpen?: boolean }) => {
      const name = relPath.split('/').pop() ?? relPath;
      set({
        activeFolder: {
          title: opts?.title ?? name,
          authorName: get().workspaceInfo?.displayName ?? 'Workspace Shelf',
          authorRole: 'Work Folder Archive',
          authorAccent: '#d4a359',
          filePaths: [relPath],
          initialFilePath: relPath,
          startOpen: opts?.startOpen ?? false,
        },
      });
    },

    closeActiveFolder: () => set({ activeFolder: null }),

    testBridgeConnection: async (rawUrl: string, rawToken: string): Promise<BridgeTestResult> => {
      const url = normalizeBridgeUrl(rawUrl);
      const token = rawToken.trim();
      try {
        const healthRes = await fetch(`${url}/api/health`);
        if (!healthRes.ok) {
          return {
            reachable: false,
            authorized: false,
            agyAvailable: false,
            claudeAvailable: false,
            modelCount: 0,
            message: `Bridge returned HTTP ${healthRes.status}.`,
          };
        }
        const health = (await healthRes.json()) as {
          ok?: boolean;
          agyAvailable?: boolean;
          claudeAvailable?: boolean;
          modelCount?: number;
        };

        try {
          await bridgeFetch<CompanySnapshot>('/api/snapshot', undefined, { url, token });
          const clis = [
            health.claudeAvailable ? 'Claude Code' : null,
            health.agyAvailable ? 'Antigravity (agy)' : null,
          ].filter(Boolean);
          return {
            reachable: true,
            authorized: true,
            agyAvailable: Boolean(health.agyAvailable),
            claudeAvailable: Boolean(health.claudeAvailable),
            modelCount: Number(health.modelCount ?? 0),
            message:
              clis.length > 0
                ? `Connected! ${clis.join(' & ')} ready (${health.modelCount ?? 0} models).`
                : 'Bridge reachable & authorized (no local CLI detected, Demo Sim available).',
          };
        } catch (authErr) {
          return {
            reachable: true,
            authorized: false,
            agyAvailable: Boolean(health.agyAvailable),
            claudeAvailable: Boolean(health.claudeAvailable),
            modelCount: Number(health.modelCount ?? 0),
            message:
              authErr instanceof Error
                ? authErr.message
                : 'Bridge is running, but the Pairing Token was rejected.',
          };
        }
      } catch {
        return {
          reachable: false,
          authorized: false,
          agyAvailable: false,
          claudeAvailable: false,
          modelCount: 0,
          message: `Cannot reach ${url || 'local server'}. Run "npm run bridge" on your computer first.`,
        };
      }
    },

    connectBridge: async (rawUrl: string, rawToken: string) => {
      const cfg: BridgeConfig = { url: normalizeBridgeUrl(rawUrl), token: rawToken.trim() };
      const snap = await bridgeFetch<CompanySnapshot>('/api/snapshot', undefined, cfg);
      saveBridge(cfg);
      applySnapshot(snap);
      openBridgeSocket(cfg);
      set({
        toast: snap.claudeAvailable && snap.settings.runnerMode === 'claude'
          ? `Connected to Local Bridge — Claude Code CLI ready (${snap.availableModels.length} models)!`
          : snap.agyAvailable
            ? `Connected to your Local Antigravity Bridge (${snap.availableModels.length} models ready)!`
            : 'Connected to local AgentInc bridge!',
      });
    },

    disconnectBridge: () => {
      saveBridge(null);
      set({ bridgeUrl: '', bridgeToken: '', streamsByAgent: {} });
      enterSandboxMode();
      set({ toast: 'Disconnected from local bridge — switched to Browser Sandbox mode.' });
    },

    connect: () => {
      let cancelled = false;

      const boot = async () => {
        const hashCfg = parseAutoPairHash();
        if (hashCfg) {
          try {
            await get().connectBridge(hashCfg.url, hashCfg.token);
            return;
          } catch (err) {
            enterSandboxMode(err instanceof Error ? err.message : 'Auto-pair failed');
            return;
          }
        }

        const saved = loadSavedBridge();
        if (saved) {
          try {
            const snap = await bridgeFetch<CompanySnapshot>('/api/snapshot', undefined, saved);
            if (cancelled) return;
            applySnapshot(snap);
            openBridgeSocket(saved);
            return;
          } catch {
            if (cancelled) return;
            enterSandboxMode('Saved local bridge is offline. Start "npm run bridge" or click Connect.');
            return;
          }
        }

        if (isLocalhostHost()) {
          try {
            const health = await fetch('/api/health');
            if (health.ok) {
              const snap = await bridgeFetch<CompanySnapshot>('/api/snapshot', undefined, {
                url: '',
                token: '',
              });
              if (cancelled) return;
              applySnapshot(snap);
              openBridgeSocket({ url: '', token: '' });
              return;
            }
          } catch {
            // Fall through cleanly to Browser Sandbox
          }
        }

        if (!cancelled) {
          enterSandboxMode();
        }
      };

      void boot();

      return () => {
        cancelled = true;
        stopActiveSocket();
      };
    },

    updateSettings: async (patch) => {
      if (get().connectionMode !== 'bridge') {
        set((s) => ({
          settings: s.settings ? { ...s.settings, ...patch } : null,
        }));
        return;
      }
      const updated = await bridgeFetch<CompanySettings>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      set({ settings: updated });
    },

    updateAgent: async (agentId, patch) => {
      const state = get();
      const existing = state.agents.find((a) => a.id === agentId);
      const syncedPatch = { ...patch };
      if (existing && (patch.model !== undefined || patch.effort !== undefined)) {
        const synced = normalizeAgentModelAndEffort(
          state.availableModels,
          patch.model ?? existing.model,
          patch.effort ?? existing.effort,
          patch.effort !== undefined && patch.model === undefined
        );
        syncedPatch.model = synced.model;
        syncedPatch.effort = synced.effort;
      }

      if (state.connectionMode !== 'bridge') {
        set((s) => ({
          agents: s.agents.map((a) => (a.id === agentId ? { ...a, ...syncedPatch } : a)),
        }));
        return;
      }
      const updated = await bridgeFetch<AgentProfile>(`/api/agents/${agentId}`, {
        method: 'PATCH',
        body: JSON.stringify(syncedPatch),
      });
      set((s) => ({
        agents: s.agents.map((a) => (a.id === agentId ? updated : a)),
      }));
    },

    hireEmployee: async (spec) => {
      const err = validateEmployeeSpec(spec);
      if (err) throw new Error(err);
      if (get().connectionMode !== 'bridge') {
        const { agents, availableModels } = get();
        if (agents.length >= MAX_EMPLOYEES) throw new Error(`The office has room for ${MAX_EMPLOYEES} people.`);
        const lead = getLeadAgent(agents);
        const defaults = normalizeAgentModelAndEffort(
          availableModels,
          lead?.model ?? availableModels[0]?.id ?? '',
          lead?.effort ?? 'medium'
        );
        const hire = buildAgentFromSpec({ ...spec, id: undefined }, agents.length, new Set(agents.map((a) => a.id)), defaults);
        set({ agents: [...agents, hire], toast: `${hire.name} joined the team` });
        return;
      }
      await bridgeFetch('/api/agents', { method: 'POST', body: JSON.stringify(spec) });
      set({ toast: `${spec.name} joined the team` });
    },

    removeEmployee: async (agentId) => {
      const gone = get().agents.find((a) => a.id === agentId);
      if (get().connectionMode !== 'bridge') {
        const rest = get().agents.filter((a) => a.id !== agentId);
        if (rest.length === 0) throw new Error('A company needs at least one employee.');
        // shortcut: preview runs aren't tracked per person, so any run blocks removal; track per agent if this annoys.
        if (sandboxRunsInFlight > 0 && gone) {
          throw new Error(`${gone.name} or a teammate is in the middle of something. Try again when they finish.`);
        }
        const leadId = getLeadAgent(rest)?.id ?? null;
        set((s) => ({
          agents: rest,
          tasks: s.tasks.map((t) => (t.assigneeId === agentId && t.status !== 'done' ? { ...t, assigneeId: leadId } : t)),
          selectedAgentId: s.selectedAgentId === agentId ? null : s.selectedAgentId,
          toast: gone ? `${gone.name} left the team` : null,
        }));
        return;
      }
      await bridgeFetch(`/api/agents/${encodeURIComponent(agentId)}`, { method: 'DELETE' });
      set((s) => ({
        selectedAgentId: s.selectedAgentId === agentId ? null : s.selectedAgentId,
        toast: gone ? `${gone.name} left the team` : null,
      }));
    },

    rebuildCompany: async (input) => {
      for (const spec of input.employees) {
        const err = validateEmployeeSpec(spec);
        if (err) throw new Error(err);
      }
      if (input.employees.length === 0) throw new Error('Add at least one employee.');
      if (input.employees.length > MAX_EMPLOYEES) throw new Error(`The office has room for ${MAX_EMPLOYEES} people.`);
      if (get().connectionMode !== 'bridge') {
        if (sandboxRunsInFlight > 0) {
          throw new Error('Wait for everyone to finish their current work before reorganising the company.');
        }
        const { agents, availableModels } = get();
        const lead = getLeadAgent(agents);
        const defaults = normalizeAgentModelAndEffort(
          availableModels,
          lead?.model ?? availableModels[0]?.id ?? '',
          lead?.effort ?? 'medium'
        );
        const next = planTeam(agents, input.employees, defaults).map((a) => ({ ...a, lastActiveAt: new Date().toISOString() }));
        const ids = new Set(next.map((a) => a.id));
        const leadId = getLeadAgent(next)?.id ?? null;
        set((s) => ({
          agents: next,
          tasks: s.tasks.map((t) =>
            t.assigneeId && !ids.has(t.assigneeId) && t.status !== 'done' ? { ...t, assigneeId: leadId } : t
          ),
          settings: s.settings
            ? {
                ...s.settings,
                companyName: input.companyName.trim() || s.settings.companyName,
                mission: input.mission.trim() || s.settings.mission,
              }
            : s.settings,
          selectedAgentId: s.selectedAgentId && ids.has(s.selectedAgentId) ? s.selectedAgentId : null,
          toast: 'Company updated',
        }));
        return;
      }
      const snap = await bridgeFetch<CompanySnapshot>('/api/company', { method: 'PUT', body: JSON.stringify(input) });
      applySnapshot(snap);
      set({ toast: 'Company updated' });
    },

    createTask: async (input) => {
      if (get().connectionMode !== 'bridge') {
        const now = new Date().toISOString();
        const created: TaskItem = {
          id: `sandbox_task_${Date.now()}`,
          title: input.title,
          description: input.description,
          status: input.assigneeId ? 'assigned' : 'backlog',
          priority: input.priority,
          assigneeId: input.assigneeId,
          createdBy: 'ceo',
          parentTaskId: null,
          depth: 0,
          resultSummary: null,
          deliverablePaths: [],
          createdAt: now,
          updatedAt: now,
        };
        set((s) => ({ tasks: [created, ...s.tasks], toast: `Task "${input.title}" added to the board` }));
        if (input.startNow) {
          trackSandboxRun(runSandboxTask(created, makeSandboxCallbacks()));
        }
        return;
      }
      await bridgeFetch('/api/tasks', { method: 'POST', body: JSON.stringify(input) });
      set({ toast: `Task "${input.title}" added to the board` });
    },

    runTask: async (taskId) => {
      if (get().connectionMode !== 'bridge') {
        const task = get().tasks.find((t) => t.id === taskId);
        if (task) trackSandboxRun(runSandboxTask(task, makeSandboxCallbacks()));
        return;
      }
      await bridgeFetch(`/api/tasks/${taskId}/run`, { method: 'POST' });
    },

    deleteTask: async (taskId) => {
      if (get().connectionMode !== 'bridge') {
        set((s) => ({ tasks: s.tasks.filter((t) => t.id !== taskId) }));
        return;
      }
      await bridgeFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      set((s) => ({ tasks: s.tasks.filter((t) => t.id !== taskId) }));
    },

    chatWithAgent: async (agentId, message) => {
      if (get().connectionMode !== 'bridge') {
        trackSandboxRun(runSandboxChat(agentId, message, makeSandboxCallbacks()));
        return;
      }
      await bridgeFetch(`/api/agents/${agentId}/chat`, {
        method: 'POST',
        body: JSON.stringify({ message }),
      });
    },

    answerQuestion: async (questionId, answer) => {
      if (get().connectionMode !== 'bridge') {
        const q = get().questions.find((x) => x.id === questionId);
        if (!q) return;
        const now = new Date().toISOString();
        set((s) => ({
          questions: s.questions.map((x) =>
            x.id === questionId ? { ...x, status: 'answered', answer, answeredAt: now } : x
          ),
          toast: 'Answer sent — employee resuming task!',
        }));
        const task = q.taskId ? get().tasks.find((t) => t.id === q.taskId) : null;
        if (task) {
          trackSandboxRun(runSandboxTask(task, makeSandboxCallbacks(), answer));
        } else {
          const agent = get().agents.find((a) => a.id === q.agentId);
          if (agent) {
            set((s) => ({
              agents: s.agents.map((a) =>
                a.id === agent.id
                  ? { ...a, visualState: 'IDLE', targetZone: deskZone(a.id), statusDetail: 'Got CEO guidance' }
                  : a
              ),
            }));
          }
        }
        return;
      }
      await bridgeFetch(`/api/questions/${questionId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ answer }),
      });
      set({ toast: 'Answer sent — agent resuming task!' });
    },

    triggerStandup: async () => {
      if (get().connectionMode !== 'bridge') {
        set({ toast: 'Team meeting started' });
        trackSandboxRun(runSandboxStandup(makeSandboxCallbacks(), get().settings?.mission ?? ''));
        return;
      }
      await bridgeFetch('/api/rituals/standup', { method: 'POST' });
      set({ toast: 'Team meeting started' });
    },

    triggerHeartbeat: async (agentId) => {
      if (get().connectionMode !== 'bridge') {
        const target = agentId ?? getLeadAgent(get().agents)?.id;
        const agent = get().agents.find((a) => a.id === target);
        if (agent) {
          trackSandboxRun(runSandboxChat(
            agent.id,
            'Quick proactive check-in: scan the workspace and suggest the next step.',
            makeSandboxCallbacks()
          ));
        }
        set({ toast: 'Triggered proactive check-in!' });
        return;
      }
      await bridgeFetch('/api/rituals/heartbeat', {
        method: 'POST',
        body: JSON.stringify({ agentId }),
      });
      set({ toast: 'Triggered proactive check-in!' });
    },

    triggerShowcase: async () => {
      if (get().connectionMode !== 'bridge') {
        set({ toast: 'Showcase running — watch the team move around the office' });
        trackSandboxRun(runSandboxShowcase(makeSandboxCallbacks()));
        return;
      }
      await bridgeFetch('/api/rituals/showcase', { method: 'POST' });
      set({ toast: 'Showcase running — watch the team move around the office' });
    },
  };
});
