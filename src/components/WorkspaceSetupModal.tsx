import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowUp,
  Briefcase,
  CheckCircle2,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Home,
  Sparkles,
  X,
} from 'lucide-react';
import type { WorkspaceBrowseEntry } from '../../shared/types';
import { useCompanyStore } from '../store/useCompanyStore';
import { AgentIncLogo } from './AgentIncLogo';

interface WorkspaceSetupModalProps {
  open: boolean;
  required: boolean;
  onClose: () => void;
}

export function WorkspaceSetupModal({ open, required, onClose }: WorkspaceSetupModalProps) {
  const {
    connectionMode,
    workspaceInfo,
    browseLocalDirectory,
    createLocalSubfolder,
    pickNativeLocalDirectory,
    selectLocalWorkspace,
    pickBrowserLocalDirectory,
    loadBrowserDirectoryFiles,
    useDefaultSandboxWorkspace,
    setToast,
  } = useCompanyStore();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const pathInputId = useId();

  const [browsePath, setBrowsePath] = useState('');
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<WorkspaceBrowseEntry[]>([]);
  const [manualPath, setManualPath] = useState('');
  const [loadingDir, setLoadingDir] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pickingNative, setPickingNative] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => {
      if (required) {
        e.preventDefault();
      }
    };
    const handleClose = () => {
      dialog.returnValue = '';
      if (!required) onClose();
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [required, onClose]);

  const loadDir = async (targetDir?: string) => {
    if (connectionMode !== 'bridge') return;
    setLoadingDir(true);
    setErrorMsg(null);
    try {
      const res = await browseLocalDirectory(targetDir);
      setBrowsePath(res.currentPath);
      setParentPath(res.parentPath);
      setEntries(res.entries);
      setManualPath(res.currentPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read folder.');
    } finally {
      setLoadingDir(false);
    }
  };

  useEffect(() => {
    if (open && connectionMode === 'bridge') {
      void loadDir(workspaceInfo?.currentPath || undefined);
    }
  }, [open, connectionMode]);

  const handleSelectBridgePath = async (targetPath: string, createIfMissing = false) => {
    if (!targetPath.trim() || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await selectLocalWorkspace(targetPath.trim(), createIfMissing);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to mount workspace folder.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNativePicker = async () => {
    if (pickingNative) return;
    setPickingNative(true);
    setErrorMsg(null);
    try {
      const res = await pickNativeLocalDirectory();
      if (!res.supported) {
        setToast('System dialog unavailable — use the Local Folder Browser right below.');
      } else if (!res.cancelled && res.path) {
        setManualPath(res.path);
        await loadDir(res.path);
      }
    } finally {
      setPickingNative(false);
    }
  };

  const handleCreateSubfolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim() || !browsePath) return;
    setErrorMsg(null);
    try {
      const created = await createLocalSubfolder(browsePath, newFolderName.trim());
      setNewFolderName('');
      setCreatingFolder(false);
      await loadDir(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create subfolder.');
    }
  };

  const handleBrowserFolderPick = async () => {
    setErrorMsg(null);
    if ('showDirectoryPicker' in window) {
      try {
        const picked = await pickBrowserLocalDirectory();
        if (picked) onClose();
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setErrorMsg(err instanceof Error ? err.message : 'Could not open local folder.');
        }
      }
    } else {
      fallbackInputRef.current?.click();
    }
  };

  const handleFallbackInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    setSubmitting(true);
    try {
      await loadBrowserDirectoryFiles(list);
      onClose();
    } finally {
      setSubmitting(false);
      e.target.value = '';
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="studio-dialog workspace-gate-dialog"
      aria-labelledby={titleId}
      {...({ closedby: required ? 'none' : 'any' } as Record<string, string>)}
    >
      <div className="workspace-gate-header">
        <div className="workspace-gate-brand">
          <AgentIncLogo size={46} />
          <div>
            <span className="office-eyebrow">
              {required ? 'STUDIO CHECK-IN · STEP 1' : 'WORKSPACE FOLDER'}
            </span>
            <h1 id={titleId} className="dialog-title">
              {required ? 'Select Your Local Office Workspace' : 'Switch Local Workspace Folder'}
            </h1>
            <p className="dialog-subtitle">
              Choose the local folder on your computer where Maya, Liam, Sofia, and Noah will read, build, and hand over deliverables.
            </p>
          </div>
        </div>
        {!required && (
          <button
            type="button"
            className="studio-icon-btn"
            aria-label="Close workspace picker"
            onClick={() => dialogRef.current?.close()}
          >
            <X size={17} />
          </button>
        )}
      </div>

      <div className="dialog-body workspace-gate-body">
        {connectionMode === 'bridge' ? (
          <>
            {/* Quick local pins + native picker */}
            <div className="workspace-quick-bar">
              <button
                type="button"
                className="studio-btn primary"
                disabled={pickingNative}
                onClick={() => void handleNativePicker()}
              >
                <HardDrive size={14} />
                <span>{pickingNative ? 'Opening OS Picker...' : 'Choose Folder (OS Dialog)'}</span>
              </button>

              {workspaceInfo?.homePath && (
                <button
                  type="button"
                  className="studio-btn compact"
                  onClick={() => void loadDir(workspaceInfo.homePath)}
                >
                  <Home size={13} />
                  <span>Home</span>
                </button>
              )}

              {workspaceInfo?.defaultPath && (
                <button
                  type="button"
                  className="studio-btn compact"
                  onClick={() => void loadDir(workspaceInfo.defaultPath)}
                >
                  <Briefcase size={13} />
                  <span>Default Workspace</span>
                </button>
              )}

              <button
                type="button"
                className="studio-btn compact"
                onClick={() => setCreatingFolder((v) => !v)}
              >
                <FolderPlus size={13} />
                <span>New Folder</span>
              </button>
            </div>

            {creatingFolder && (
              <form className="mkdir-inline-form" onSubmit={(e) => void handleCreateSubfolder(e)}>
                <input
                  type="text"
                  placeholder="New subfolder name (e.g., my-startup-app)"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="studio-btn primary compact">
                  Create
                </button>
                <button
                  type="button"
                  className="studio-btn compact"
                  onClick={() => setCreatingFolder(false)}
                >
                  Cancel
                </button>
              </form>
            )}

            {/* Local Directory Explorer */}
            <div className="local-dir-browser">
              <div className="dir-browser-bar">
                <button
                  type="button"
                  className="studio-icon-btn sm"
                  disabled={!parentPath || loadingDir}
                  onClick={() => parentPath && void loadDir(parentPath)}
                  title="Go to parent folder"
                  aria-label="Go to parent folder"
                >
                  <ArrowUp size={14} />
                </button>
                <code className="dir-current-path" title={browsePath}>
                  {browsePath || workspaceInfo?.currentPath || '...'}
                </code>
              </div>

              <div className="dir-entries-list">
                {loadingDir ? (
                  <div className="dir-empty">Scanning local folders...</div>
                ) : entries.length === 0 ? (
                  <div className="dir-empty">No subfolders inside this directory — you can mount it directly!</div>
                ) : (
                  entries.map((entry) => (
                    <button
                      key={entry.path}
                      type="button"
                      className="dir-entry-row"
                      onClick={() => void loadDir(entry.path)}
                    >
                      <Folder size={15} className="dir-folder-ico" />
                      <span className="dir-entry-name">{entry.name}</span>
                      <span className="dir-entry-hint">Open →</span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Direct path input & Recent workspaces */}
            <form
              className="workspace-manual-form"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSelectBridgePath(manualPath, true);
              }}
            >
              <label htmlFor={pathInputId} className="studio-field-label">
                Selected Local Folder Path
              </label>
              <div className="workspace-path-row">
                <input
                  id={pathInputId}
                  type="text"
                  value={manualPath}
                  onChange={(e) => setManualPath(e.target.value)}
                  placeholder="/path/to/your/project-folder"
                  spellCheck={false}
                />
                <button
                  type="submit"
                  className="studio-btn primary"
                  disabled={submitting || !manualPath.trim()}
                >
                  <CheckCircle2 size={15} />
                  <span>{submitting ? 'Opening Office...' : 'Open Office Here'}</span>
                </button>
              </div>
            </form>

            {workspaceInfo && workspaceInfo.recentPaths.length > 0 && (
              <div className="recent-workspaces-row">
                <span className="recent-label">Recent:</span>
                {workspaceInfo.recentPaths.slice(0, 4).map((rp) => (
                  <button
                    key={rp}
                    type="button"
                    className="recent-chip"
                    onClick={() => void handleSelectBridgePath(rp)}
                    title={rp}
                  >
                    <FolderOpen size={12} />
                    <span>{rp.split('/').pop() || rp}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          /* Browser Sandbox Mode: Real Local Folder Picker via File System Access API + fallback */
          <div className="sandbox-folder-cards">
            <input
              ref={fallbackInputRef}
              type="file"
              multiple
              style={{ display: 'none' }}
              {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
              onChange={(e) => void handleFallbackInput(e)}
            />

            <button
              type="button"
              className="workspace-choice-card featured"
              disabled={submitting}
              onClick={() => void handleBrowserFolderPick()}
            >
              <div className="choice-icon-badge">
                <FolderOpen size={24} />
              </div>
              <div className="choice-copy">
                <strong>Choose a Local Folder on This Computer</strong>
                <p>
                  Mount any local project folder right into your browser — its images, websites, docs, and code will appear immediately on the 3D File Shelf.
                </p>
              </div>
              <span className="choice-cta">Browse Local Folder →</span>
            </button>

            <button
              type="button"
              className="workspace-choice-card"
              onClick={() => {
                useDefaultSandboxWorkspace();
                onClose();
              }}
            >
              <div className="choice-icon-badge secondary">
                <Sparkles size={22} />
              </div>
              <div className="choice-copy">
                <strong>Start with Built-in Sample Studio Folder</strong>
                <p>
                  Explore immediately with a pre-loaded PulseBoard website, SVG mockup, PRD document, and TypeScript code files.
                </p>
              </div>
              <span className="choice-cta">Use Sample →</span>
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="bridge-status-banner err" role="alert">
            {errorMsg}
          </div>
        )}
      </div>
    </dialog>
  );
}
