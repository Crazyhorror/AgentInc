import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  FileText,
  Globe,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Paperclip,
  X,
} from 'lucide-react';
import type { WorkDelivery, WorkspaceFileContent } from '../../shared/types';
import { AgentIncLogo } from './AgentIncLogo';
import { WorkspaceFilePreview } from './WorkspaceFilePreview';

export interface FolderInspectionTarget {
  title: string;
  subtitle?: string;
  authorName?: string;
  authorRole?: string;
  authorAccent?: string;
  summary?: string;
  deliveredAt?: string;
  delivery?: WorkDelivery | null;
  filePaths: string[];
  initialFilePath?: string;
  /** Starts closed (0) so user physically drags/clicks the 3D folder open! */
  startOpen?: boolean;
}

interface InteractiveFolder3DProps {
  target: FolderInspectionTarget | null;
  onClose: () => void;
  loadFile: (relPath: string) => Promise<WorkspaceFileContent>;
  resolveSandboxWebsiteHtml?: (file: WorkspaceFileContent) => string;
}

export function InteractiveFolder3D({
  target,
  onClose,
  loadFile,
  resolveSandboxWebsiteHtml,
}: InteractiveFolder3DProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // 0 = physically shut (0deg), 1 = physically laid open (-162deg)
  const [openProgress, setOpenProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [deskTilt, setDeskTilt] = useState({ rx: 6, ry: -4 });

  const [activePath, setActivePath] = useState<string | null>(null);
  const [loadedFile, setLoadedFile] = useState<WorkspaceFileContent | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startProgress: number;
    moved: boolean;
  } | null>(null);

  // Manage native <dialog> showModal / close cleanly
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (target && !dialog.open) {
      dialog.showModal();
    } else if (!target && dialog.open) {
      dialog.close();
    }
  }, [target]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  // Reset folder angle & active file whenever a new folder is handed to the user
  useEffect(() => {
    if (!target) {
      setLoadedFile(null);
      setActivePath(null);
      setExpanded(false);
      return;
    }
    setOpenProgress(target.startOpen ? 1 : 0);
    setExpanded(false);
    const first = target.initialFilePath ?? target.filePaths[0] ?? null;
    setActivePath(first);
  }, [target]);

  // Load currently selected file inside the folder
  useEffect(() => {
    if (!target || !activePath) {
      setLoadedFile(null);
      setFileError(null);
      return;
    }
    let cancelled = false;
    setLoadingFile(true);
    setFileError(null);
    loadFile(activePath)
      .then((res) => {
        if (!cancelled) setLoadedFile(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadedFile(null);
          setFileError(err instanceof Error ? err.message : `Unable to preview ${activePath}`);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [target, activePath, loadFile]);

  // Keyboard shortcuts for opening/closing folder smoothly
  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') {
        setOpenProgress(1);
      } else if (e.key === 'ArrowRight') {
        setOpenProgress(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target]);

  const handleCoverPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      // Ignore clicks on nested interactive buttons inside the opened cover
      if ((e.target as HTMLElement).closest('button, a, input')) return;
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startProgress: openProgress,
        moved: false,
      };
      setIsDragging(true);
    },
    [openProgress]
  );

  const handleCoverPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 6) drag.moved = true;
    // Dragging LEFT opens cover (0 -> 1); dragging RIGHT closes cover (1 -> 0)
    const span = Math.min(440, Math.max(240, window.innerWidth * 0.34));
    const next = Math.max(0, Math.min(1, drag.startProgress - dx / span));
    setOpenProgress(next);
  }, []);

  const handleCoverPointerUp = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    if (!drag.moved) {
      // Single click cleanly flips the folder open or shut like tapping a real folio
      setOpenProgress((prev) => (prev < 0.5 ? 1 : 0));
      return;
    }

    // Natural hinge snap thresholds
    setOpenProgress((curr) => {
      if (drag.startProgress < 0.5) {
        return curr > 0.28 ? 1 : 0;
      }
      return curr < 0.72 ? 0 : 1;
    });
  }, []);

  const handleStageMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isDragging || openProgress > 0.4) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      setDeskTilt({ rx: 6 - ny * 8, ry: -3 + nx * 10 });
    },
    [isDragging, openProgress]
  );

  const coverDeg = -(openProgress * 164);
  const isOpen = openProgress >= 0.65;
  const accent = target?.authorAccent ?? '#d4a359';
  const filePaths = target?.filePaths ?? [];

  const fileIconFor = (p: string) => {
    const ext = p.split('.').pop()?.toLowerCase() ?? '';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return <ImageIcon size={13} />;
    if (['html', 'htm'].includes(ext)) return <Globe size={13} />;
    if (['md', 'markdown', 'txt', 'pdf', 'csv'].includes(ext)) return <FileText size={13} />;
    return <FileCode2 size={13} />;
  };

  return (
    <dialog
      ref={dialogRef}
      className="folder-stage-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {target && (
        <div
          className={`folder-desk-stage ${isOpen ? 'is-open' : 'is-closed'} ${expanded ? 'is-expanded' : ''}`}
          onMouseMove={handleStageMouseMove}
          onMouseLeave={() => setDeskTilt({ rx: 6, ry: -4 })}
        >
          {/* Top Desk Action Strip */}
          <div className="folder-stage-topbar">
            <div className="folder-stage-heading">
              <span className="folder-accent-pip" style={{ backgroundColor: accent }} />
              <h1 id={titleId} className="folder-stage-title">
                {target.title}
              </h1>
              {target.authorName && (
                <span className="folder-stage-author">
                  Handed over by <strong>{target.authorName}</strong>
                  {target.authorRole ? ` · ${target.authorRole}` : ''}
                </span>
              )}
            </div>

            <div className="folder-stage-controls">
              <button
                type="button"
                className="studio-btn compact"
                onClick={() => setOpenProgress((p) => (p < 0.5 ? 1 : 0))}
              >
                {isOpen ? <BookOpenCheck size={14} /> : <BookOpen size={14} />}
                <span>{isOpen ? 'Close Folder' : 'Open Folder'}</span>
              </button>

              {isOpen && (
                <button
                  type="button"
                  className="studio-btn compact"
                  onClick={() => setExpanded((e) => !e)}
                  title={expanded ? 'Restore folder view' : 'Expand full workspace preview'}
                >
                  {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  <span>{expanded ? 'Folder View' : 'Full Preview'}</span>
                </button>
              )}

              <button
                type="button"
                className="studio-icon-btn"
                aria-label="Return to office"
                onClick={() => dialogRef.current?.close()}
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* 3D Perspective Stage holding the Real-Life Interactive Manila Dossier */}
          <div className="folder-3d-viewport">
            <div
              className={`folder-3d-rig ${isDragging ? 'dragging' : ''} ${isOpen ? 'spread-open' : ''}`}
              style={{
                transform: expanded
                  ? 'none'
                  : `translateX(${(openProgress * 49).toFixed(2)}%) rotateX(${
                      (deskTilt.rx * (1 - openProgress * 0.85)).toFixed(2)
                    }deg) rotateY(${(deskTilt.ry * (1 - openProgress * 0.85)).toFixed(2)}deg)`,
              }}
            >
              {/* RIGHT FOLIO BACKBOARD / DOCUMENT POCKET (Inside Preview Sheet) */}
              <div className="folder-back-board">
                {/* Die-cut right-side manila index tab */}
                <div className="folder-back-tab" style={{ borderTopColor: accent }}>
                  <span>{activePath ? activePath.split('/').pop() : 'DOSSIER'}</span>
                </div>

                {/* Stacked physical paper sheet edges */}
                <div className="folder-paper-stack" aria-hidden="true" />

                {/* Dynamic cast shadow from the swinging front cover */}
                <div
                  className="folder-inner-shadow"
                  aria-hidden="true"
                  style={{
                    opacity: Math.max(0, 0.72 * (1 - openProgress * 1.1)),
                  }}
                />

                {/* Crisp Inside Workspace Document / Website / Image / Code Preview */}
                <div
                  className="folder-document-cradle"
                  style={{
                    pointerEvents: openProgress > 0.35 ? 'auto' : 'none',
                  }}
                >
                  {filePaths.length === 0 && target.summary ? (
                    <div className="paper-document-frame">
                      <div className="doc-markdown-sheet">
                        <h1>{target.title}</h1>
                        <p>{target.summary}</p>
                        {target.authorName && (
                          <blockquote>
                            Prepared by {target.authorName} ({target.authorRole})
                          </blockquote>
                        )}
                      </div>
                    </div>
                  ) : (
                    <WorkspaceFilePreview
                      file={loadedFile}
                      loading={loadingFile}
                      error={fileError}
                      resolveSandboxWebsiteHtml={resolveSandboxWebsiteHtml}
                    />
                  )}
                </div>
              </div>

              {/* HINGED 3D FRONT COVER — DRAGGABLE BY MOUSE LIKE A REAL FOLDER! */}
              {!expanded && (
                <div
                  className={`folder-front-cover ${isDragging ? 'dragging' : ''}`}
                  style={{
                    transform: `rotateY(${coverDeg}deg)`,
                  }}
                  onPointerDown={handleCoverPointerDown}
                  onPointerMove={handleCoverPointerMove}
                  onPointerUp={handleCoverPointerUp}
                  onPointerCancel={handleCoverPointerUp}
                  role="button"
                  tabIndex={0}
                  aria-label={
                    isOpen
                      ? 'Folder cover open — drag right or click to close'
                      : 'Folder cover closed — drag left or click to open'
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setOpenProgress((p) => (p < 0.5 ? 1 : 0));
                    }
                  }}
                >
                  {/* OUTSIDE FACE OF FRONT COVER */}
                  <div className="folder-cover-face folder-cover-front">
                    <div className="folder-spine-crease" aria-hidden="true" />
                    <div className="folder-cover-band" style={{ backgroundColor: accent }} />

                    {/* Pull Tab on Front Right Edge */}
                    <div className="folder-front-pull-tab" style={{ backgroundColor: accent }}>
                      <ChevronLeft size={14} />
                      <span>OPEN</span>
                    </div>

                    <div className="folder-cover-header">
                      <AgentIncLogo size={42} />
                      <div className="folder-cover-stamp">
                        <span>AGENTINC STUDIO</span>
                        <strong>EXECUTIVE DOSSIER</strong>
                      </div>
                    </div>

                    {/* Typed archival label pasted onto the folder front */}
                    <div className="folder-typed-label">
                      <span className="label-kicker">
                        {target.delivery ? 'DELIVERED WORK' : 'WORKSPACE FILE'}
                      </span>
                      <h2>{target.title}</h2>
                      {target.summary && <p className="label-summary">{target.summary}</p>}
                      <div className="label-meta-grid">
                        <div>
                          <span>PREPARED BY</span>
                          <strong>{target.authorName ?? 'Workspace Shelf'}</strong>
                        </div>
                        <div>
                          <span>CONTENTS</span>
                          <strong>
                            {filePaths.length} {filePaths.length === 1 ? 'Document' : 'Documents'}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="folder-drag-prompt">
                      <ChevronLeft size={15} />
                      <span>Drag cover left or click to open file</span>
                    </div>
                  </div>

                  {/* INSIDE FACE OF FRONT COVER (Revealed as the cover swings open!) */}
                  <div className="folder-cover-face folder-cover-inside">
                    <div className="folder-inside-pocket-header">
                      <span className="folder-inside-kicker">DOSSIER BRIEFING</span>
                      <span className="folder-close-hint">
                        <span>Drag right to close</span>
                        <ChevronRight size={13} />
                      </span>
                    </div>

                    {/* Clipped Executive Memo Note from Agent */}
                    {target.summary && (
                      <div className="clipped-memo-note">
                        <span className="memo-paperclip" aria-hidden="true">
                          <Paperclip size={15} />
                        </span>
                        <div className="memo-from">
                          {target.authorName ?? 'Studio Agent'} · Memo
                        </div>
                        <p>{target.summary}</p>
                      </div>
                    )}

                    {/* Clickable Index of Documents Inside This Folder */}
                    {filePaths.length > 0 && (
                      <div className="folder-contents-index">
                        <div className="folder-index-heading">
                          ENCLOSED FILES ({filePaths.length})
                        </div>
                        <div className="folder-index-list">
                          {filePaths.map((p) => (
                            <button
                              key={p}
                              type="button"
                              className={`folder-index-item ${activePath === p ? 'active' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActivePath(p);
                              }}
                            >
                              {fileIconFor(p)}
                              <span>{p}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Bottom tactile drag strip to close folder */}
                    <div className="folder-inside-footer">
                      <span>Grab anywhere on this cover &amp; drag right to shut folder</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Tactile Hinge Control Bar (also lets users scrub the 3D cover angle smoothly!) */}
          <div className="folder-hinge-bar">
            <span className="hinge-label">Shut</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(openProgress * 100)}
              aria-label="Folder cover open angle"
              className="hinge-slider"
              onChange={(e) => {
                setExpanded(false);
                setOpenProgress(Number(e.target.value) / 100);
              }}
            />
            <span className="hinge-label">Open ({Math.round(openProgress * 164)}°)</span>
          </div>
        </div>
      )}
    </dialog>
  );
}
