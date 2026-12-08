import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  Code2,
  FileText,
  FolderOpen,
  FolderSync,
  Globe,
  Image as ImageIcon,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { WorkspaceFileEntry, WorkspaceFileKind } from '../../shared/types';
import { useCompanyStore } from '../store/useCompanyStore';

interface FileShelfModalProps {
  open: boolean;
  onClose: () => void;
  onInspectFile: (file: WorkspaceFileEntry) => void;
  onSwitchFolder: () => void;
}

type ShelfFilter = 'all' | 'website' | 'document' | 'image' | 'code';

const KIND_META: Record<
  WorkspaceFileKind,
  { label: string; color: string; spineText: string }
> = {
  website: { label: 'Website', color: '#10b981', spineText: 'WEB' },
  image: { label: 'Image', color: '#e11d48', spineText: 'IMG' },
  document: { label: 'Document', color: '#d99636', spineText: 'DOC' },
  pdf: { label: 'PDF', color: '#dc2626', spineText: 'PDF' },
  code: { label: 'Code', color: '#2563eb', spineText: 'CODE' },
  binary: { label: 'Asset', color: '#64748b', spineText: 'BIN' },
};

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function FileShelfModal({
  open,
  onClose,
  onInspectFile,
  onSwitchFolder,
}: FileShelfModalProps) {
  const { workspaceFiles, workspaceInfo, refreshWorkspaceFiles } = useCompanyStore();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const searchId = useId();

  const [filter, setFilter] = useState<ShelfFilter>('all');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [colsPerShelf, setColsPerShelf] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth <= 1024 ? 2 : 4
  );

  useEffect(() => {
    const onResize = () => setColsPerShelf(window.innerWidth <= 1024 ? 2 : 4);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      void refreshWorkspaceFiles();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, refreshWorkspaceFiles]);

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

  const counts = useMemo(() => {
    return {
      all: workspaceFiles.length,
      website: workspaceFiles.filter((f) => f.kind === 'website').length,
      document: workspaceFiles.filter((f) => f.kind === 'document' || f.kind === 'pdf').length,
      image: workspaceFiles.filter((f) => f.kind === 'image').length,
      code: workspaceFiles.filter((f) => f.kind === 'code').length,
    };
  }, [workspaceFiles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workspaceFiles.filter((f) => {
      if (filter === 'website' && f.kind !== 'website') return false;
      if (filter === 'document' && f.kind !== 'document' && f.kind !== 'pdf') return false;
      if (filter === 'image' && f.kind !== 'image') return false;
      if (filter === 'code' && f.kind !== 'code') return false;
      if (q && !f.path.toLowerCase().includes(q) && !f.extension.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [workspaceFiles, filter, query]);

  // Group files into physical wooden shelf rows matching the active column count so every row sits on wood
  const shelfRows = useMemo(() => {
    const rows: WorkspaceFileEntry[][] = [];
    for (let i = 0; i < filtered.length; i += colsPerShelf) {
      rows.push(filtered.slice(i, i + colsPerShelf));
    }
    return rows;
  }, [filtered, colsPerShelf]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshWorkspaceFiles();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="studio-dialog file-shelf-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {/* Brass Cabinet Crown Header */}
      <div className="shelf-cabinet-header">
        <div className="shelf-header-left">
          <div className="shelf-brass-emblem">
            <BookMarked size={20} />
          </div>
          <div>
            <span className="office-eyebrow">OFFICE ARCHIVE · WORK FOLDER</span>
            <h1 id={titleId} className="dialog-title">
              {workspaceInfo?.displayName || 'Workspace'} File Shelf
            </h1>
            <p className="shelf-path-sub" title={workspaceInfo?.currentPath}>
              {workspaceInfo?.currentPath || 'Local workspace'}
            </p>
          </div>
        </div>

        <div className="shelf-header-actions">
          <button
            type="button"
            className="studio-btn compact"
            onClick={() => {
              dialogRef.current?.close();
              onSwitchFolder();
            }}
          >
            <FolderSync size={14} />
            <span>Change Folder</span>
          </button>
          <button
            type="button"
            className="studio-icon-btn"
            onClick={() => void handleRefresh()}
            aria-label="Refresh file shelf"
            title="Rescan work folder"
          >
            <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
          </button>
          <button
            type="button"
            className="studio-icon-btn"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close file shelf"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {/* Category Index Plates & Search */}
      <div className="shelf-controls-strip">
        <div className="shelf-filter-tabs" role="tablist" aria-label="Filter files by category">
          {(
            [
              { id: 'all', label: 'All', count: counts.all, icon: FolderOpen },
              { id: 'website', label: 'Websites', count: counts.website, icon: Globe },
              { id: 'document', label: 'Documents', count: counts.document, icon: FileText },
              { id: 'image', label: 'Images', count: counts.image, icon: ImageIcon },
              { id: 'code', label: 'Code', count: counts.code, icon: Code2 },
            ] as const
          ).map(({ id, label, count, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              className={`shelf-tab-btn ${filter === id ? 'active' : ''}`}
              onClick={() => setFilter(id)}
            >
              <Icon size={13} />
              <span>{label}</span>
              <span className="shelf-tab-count">{count}</span>
            </button>
          ))}
        </div>

        <div className="shelf-search-wrap">
          <Search size={14} aria-hidden="true" />
          <label htmlFor={searchId} className="visually-hidden">
            Search workspace files
          </label>
          <input
            id={searchId}
            type="search"
            placeholder="Find a file on the shelf..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Illuminated Walnut Bookcase Shelves */}
      <div className="shelf-cabinet-body">
        {shelfRows.length === 0 ? (
          <div className="shelf-empty-bay">
            <BookMarked size={32} />
            <p>
              {workspaceFiles.length === 0
                ? 'This work folder is empty right now. Assign a task to your team and their finished deliverables will appear on this shelf!'
                : 'No files match that filter or search.'}
            </p>
          </div>
        ) : (
          <div className="wood-shelf-stack">
            {shelfRows.map((row, rIdx) => (
              <div key={rIdx} className="wood-shelf-tier">
                <div className="shelf-dossiers-row">
                  {row.map((file) => {
                    const meta = KIND_META[file.kind] ?? KIND_META.binary;
                    const folderPart = file.path.includes('/')
                      ? file.path.slice(0, file.path.lastIndexOf('/'))
                      : '/';
                    return (
                      <button
                        key={file.path}
                        type="button"
                        className={`shelf-dossier-card kind-${file.kind}`}
                        onClick={() => {
                          dialogRef.current?.close();
                          onInspectFile(file);
                        }}
                      >
                        {/* Die-cut top index tab sticking up like a physical manila folder */}
                        <span
                          className="dossier-top-tab"
                          style={{ backgroundColor: meta.color }}
                        >
                          {file.extension.toUpperCase() || meta.spineText}
                        </span>

                        <div className="dossier-folder-body">
                          <div className="dossier-spine-bar" style={{ backgroundColor: meta.color }} />
                          <div className="dossier-card-content">
                            <div className="dossier-card-top">
                              <span className="dossier-kind-tag">{meta.label}</span>
                              <span className="dossier-size">{formatSize(file.size)}</span>
                            </div>
                            <strong className="dossier-filename" title={file.name}>
                              {file.name}
                            </strong>
                            <span className="dossier-subpath" title={file.path}>
                              {folderPart}
                            </span>
                            <span className="dossier-open-cue">Pull &amp; open 3D folder →</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {/* Physical beveled walnut wood shelf ledge */}
                <div className="wood-shelf-plank" aria-hidden="true" />
              </div>
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
}
