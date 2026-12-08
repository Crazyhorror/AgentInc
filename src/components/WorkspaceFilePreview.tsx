import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Image as ImageIcon,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
  WrapText,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { WorkspaceFileContent } from '../../shared/types';

interface WorkspaceFilePreviewProps {
  file: WorkspaceFileContent | null;
  loading?: boolean;
  error?: string | null;
  /** Optional resolver for inlining relative assets inside HTML srcdoc when in sandbox/browser mode */
  resolveSandboxWebsiteHtml?: (file: WorkspaceFileContent) => string;
}

type ViewportPreset = 'desktop' | 'tablet' | 'mobile';

const CODE_KEYWORDS = new Set([
  'import', 'export', 'from', 'default', 'function', 'return', 'const', 'let', 'var',
  'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue', 'try', 'catch',
  'finally', 'throw', 'new', 'class', 'extends', 'implements', 'interface', 'type',
  'async', 'await', 'true', 'false', 'null', 'undefined', 'void', 'typeof', 'in', 'of',
  'def', 'elif', 'pass', 'with', 'as', 'lambda', 'yield', 'struct', 'enum', 'pub', 'fn',
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE',
]);

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineMarkdown(text: string): string {
  let out = escapeHtml(text);
  // Inline code first
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold + italic
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Safe http(s) / relative links only
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, href: string) => {
    const trimmed = href.trim();
    const safeHref = /^https?:\/\//i.test(trimmed) || trimmed.startsWith('#') || trimmed.startsWith('/')
      ? trimmed
      : '#';
    return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  return out;
}

function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let inList: 'ul' | 'ol' | null = null;
  let inTable = false;

  const closeList = () => {
    if (inList) {
      html.push(`</${inList}>`);
      inList = null;
    }
  };
  const closeTable = () => {
    if (inTable) {
      html.push('</tbody></table>');
      inTable = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      closeList();
      closeTable();
      if (inCodeBlock) {
        html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }
    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      closeTable();
      continue;
    }

    // Markdown table
    if (trimmed.includes('|') && trimmed.startsWith('|')) {
      const cells = trimmed
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) {
        continue; // separator row
      }
      if (!inTable) {
        closeList();
        const nextLine = lines[i + 1]?.trim() ?? '';
        const hasHeaderSep = /^\|?[\s:|-]+\|?$/.test(nextLine) && nextLine.includes('-');
        html.push('<table>');
        if (hasHeaderSep) {
          html.push(
            `<thead><tr>${cells.map((c) => `<th>${renderInlineMarkdown(c)}</th>`).join('')}</tr></thead><tbody>`
          );
          inTable = true;
          continue;
        }
        html.push('<tbody>');
        inTable = true;
      }
      html.push(`<tr>${cells.map((c) => `<td>${renderInlineMarkdown(c)}</td>`).join('')}</tr>`);
      continue;
    } else {
      closeTable();
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeList();
      const level = hMatch[1].length;
      html.push(`<h${level}>${renderInlineMarkdown(hMatch[2])}</h${level}>`);
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      closeList();
      html.push('<hr>');
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      closeList();
      html.push(`<blockquote>${renderInlineMarkdown(trimmed.replace(/^>\s?/, ''))}</blockquote>`);
      continue;
    }

    // Checklist / unordered list
    const ulMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      if (inList !== 'ul') {
        closeList();
        html.push('<ul>');
        inList = 'ul';
      }
      const itemBody = ulMatch[1]
        .replace(/^\[x\]\s+/i, '<span class="md-check checked">✓</span> ')
        .replace(/^\[\s\]\s+/, '<span class="md-check">○</span> ');
      html.push(`<li>${renderInlineMarkdown(itemBody).replace(/&lt;span class=&quot;md-check([^&]*)&quot;&gt;([^&]+)&lt;\/span&gt;/g, '<span class="md-check$1">$2</span>')}</li>`);
      continue;
    }

    // Ordered list
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inList !== 'ol') {
        closeList();
        html.push('<ol>');
        inList = 'ol';
      }
      html.push(`<li>${renderInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    html.push(`<p>${renderInlineMarkdown(trimmed)}</p>`);
  }

  closeList();
  closeTable();
  if (inCodeBlock && codeLines.length > 0) {
    html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }

  return html.join('\n');
}

const MD_SANITIZER_ELEMENTS = [
  'h1', 'h2', 'h3', 'h4', 'p', 'br', 'hr', 'strong', 'em', 'code', 'pre',
  'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'a', 'span',
];
const MD_SANITIZER_ATTRS = ['href', 'target', 'rel', 'class'];

function SanitizedMarkdownView({ markdown }: { markdown: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const renderedHtml = useMemo(() => markdownToHtml(markdown), [markdown]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    // Modern Web Guidance: prefer native Sanitizer API setHTML() when available
    if ('setHTML' in Element.prototype) {
      (el as unknown as { setHTML: (html: string, opts?: unknown) => void }).setHTML(
        renderedHtml,
        {
          sanitizer: {
            elements: MD_SANITIZER_ELEMENTS,
            attributes: MD_SANITIZER_ATTRS,
          },
        }
      );
    } else {
      // Safe fallback using DOMParser + explicit allowlist node cloning (no unsanitized innerHTML)
      const doc = new DOMParser().parseFromString(renderedHtml, 'text/html');
      const allowedTags = new Set(MD_SANITIZER_ELEMENTS);
      const allowedAttrs = new Set(MD_SANITIZER_ATTRS);
      const cloneSafe = (node: Node): Node | null => {
        if (node.nodeType === Node.TEXT_NODE) {
          return document.createTextNode(node.textContent ?? '');
        }
        if (node.nodeType === Node.ELEMENT_NODE) {
          const elem = node as Element;
          const tag = elem.tagName.toLowerCase();
          if (!allowedTags.has(tag)) return null;
          const out = document.createElement(tag);
          for (const attr of Array.from(elem.attributes)) {
            if (!allowedAttrs.has(attr.name)) continue;
            if (attr.name === 'href' && !/^(https?:\/\/|#|\/)/i.test(attr.value)) continue;
            out.setAttribute(attr.name, attr.value);
          }
          for (const child of Array.from(elem.childNodes)) {
            const safeChild = cloneSafe(child);
            if (safeChild) out.appendChild(safeChild);
          }
          return out;
        }
        return null;
      };
      const frag = document.createDocumentFragment();
      for (const child of Array.from(doc.body.childNodes)) {
        const safeChild = cloneSafe(child);
        if (safeChild) frag.appendChild(safeChild);
      }
      el.replaceChildren(frag);
    }
  }, [renderedHtml]);

  return <div ref={containerRef} className="doc-markdown-sheet" />;
}

function tokenizeCodeLine(line: string): Array<{ text: string; cls?: string }> {
  const tokens: Array<{ text: string; cls?: string }> = [];
  const regex =
    /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ text: line.slice(lastIdx, match.index) });
    }
    const tok = match[0];
    if (tok.startsWith('//') || tok.startsWith('#')) {
      tokens.push({ text: tok, cls: 'tok-comment' });
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      tokens.push({ text: tok, cls: 'tok-string' });
    } else if (/^\d/.test(tok)) {
      tokens.push({ text: tok, cls: 'tok-number' });
    } else if (CODE_KEYWORDS.has(tok)) {
      tokens.push({ text: tok, cls: 'tok-keyword' });
    } else if (/^[A-Z]/.test(tok)) {
      tokens.push({ text: tok, cls: 'tok-type' });
    } else {
      tokens.push({ text: tok });
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < line.length) {
    tokens.push({ text: line.slice(lastIdx) });
  }
  return tokens;
}

function CodeSheetView({ content, wrap }: { content: string; wrap: boolean }) {
  const lines = useMemo(() => content.replace(/\r\n/g, '\n').split('\n'), [content]);
  return (
    <div className={`code-preview-sheet ${wrap ? 'wrap' : ''}`}>
      <table className="code-lines-table">
        <tbody>
          {lines.map((line, idx) => (
            <tr key={idx}>
              <td className="code-ln" aria-hidden="true">
                {idx + 1}
              </td>
              <td className="code-src">
                {line.length === 0
                  ? '\u00A0'
                  : tokenizeCodeLine(line).map((tok, ti) =>
                      tok.cls ? (
                        <span key={ti} className={tok.cls}>
                          {tok.text}
                        </span>
                      ) : (
                        tok.text
                      )
                    )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CsvTableView({ content }: { content: string }) {
  const rows = useMemo(() => {
    return content
      .replace(/\r\n/g, '\n')
      .split('\n')
      .filter((l) => l.trim().length > 0)
      .slice(0, 200)
      .map((line) => line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, '')));
  }, [content]);

  if (rows.length === 0) return <p className="preview-empty-msg">Empty CSV file.</p>;
  const [header, ...body] = rows;

  return (
    <div className="csv-preview-wrap">
      <table className="csv-table">
        <thead>
          <tr>
            {header.map((col, idx) => (
              <th key={idx}>{col}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((r, ri) => (
            <tr key={ri}>
              {r.map((cell, ci) => (
                <td key={ci}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WorkspaceFilePreview({
  file,
  loading = false,
  error = null,
  resolveSandboxWebsiteHtml,
}: WorkspaceFilePreviewProps) {
  const [viewMode, setViewMode] = useState<'preview' | 'source'>('preview');
  const [viewport, setViewport] = useState<ViewportPreset>('desktop');
  const [zoom, setZoom] = useState(1);
  const [wrapCode, setWrapCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [iframeNonce, setIframeNonce] = useState(0);
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    setViewMode('preview');
    setZoom(1);
    setImgDims(null);
    setIframeNonce(0);
  }, [file?.path]);

  const handleCopy = async () => {
    if (!file?.content) return;
    try {
      await navigator.clipboard.writeText(file.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  if (loading) {
    return (
      <div className="preview-loading-state">
        <div className="preview-spinner" aria-hidden="true" />
        <span>Opening document from workspace...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="preview-empty-state">
        <FileText size={28} />
        <p>{error}</p>
      </div>
    );
  }

  if (!file) {
    return (
      <div className="preview-empty-state">
        <FileText size={28} />
        <p>Select a document to inspect inside this folder.</p>
      </div>
    );
  }

  const isMarkdown = file.extension === 'md' || file.extension === 'markdown' || file.extension === 'mdx';
  const isCsv = file.extension === 'csv';
  const isSvg = file.extension === 'svg';
  const hasDualMode = file.kind === 'website' || isMarkdown || isCsv || (isSvg && Boolean(file.content));
  const prettySize =
    file.size >= 1024 * 1024
      ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
      : file.size >= 1024
        ? `${(file.size / 1024).toFixed(1)} KB`
        : `${file.size} B`;

  const websiteSrcDoc =
    file.kind === 'website' && !file.siteUrl && file.content
      ? resolveSandboxWebsiteHtml
        ? resolveSandboxWebsiteHtml(file)
        : file.content
      : undefined;

  const svgDataUri =
    isSvg && !file.rawUrl && file.content
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(file.content)}`
      : null;

  return (
    <div className="workspace-preview-root">
      {/* Compact studio inspector toolbar */}
      <div className="preview-toolbar">
        <div className="preview-file-meta">
          <span className={`kind-stamp kind-${file.kind}`}>
            {file.kind === 'website' && <Globe size={12} />}
            {file.kind === 'image' && <ImageIcon size={12} />}
            {(file.kind === 'document' || file.kind === 'pdf') && <FileText size={12} />}
            {(file.kind === 'code' || file.kind === 'binary') && <Code2 size={12} />}
            <span>{file.extension.toUpperCase()}</span>
          </span>
          <span className="preview-rel-path" title={file.path}>
            {file.path}
          </span>
          <span className="preview-meta-chip">{prettySize}</span>
          {imgDims && (
            <span className="preview-meta-chip">
              {imgDims.w}×{imgDims.h}px
            </span>
          )}
        </div>

        <div className="preview-toolbar-actions">
          {hasDualMode && (
            <div className="segmented-mini" role="group" aria-label="View mode">
              <button
                type="button"
                className={viewMode === 'preview' ? 'active' : ''}
                onClick={() => setViewMode('preview')}
              >
                <Eye size={12} />
                <span>Preview</span>
              </button>
              <button
                type="button"
                className={viewMode === 'source' ? 'active' : ''}
                onClick={() => setViewMode('source')}
              >
                <Code2 size={12} />
                <span>Source</span>
              </button>
            </div>
          )}

          {file.kind === 'website' && viewMode === 'preview' && (
            <>
              <div className="segmented-mini" role="group" aria-label="Viewport size">
                <button
                  type="button"
                  className={viewport === 'desktop' ? 'active' : ''}
                  onClick={() => setViewport('desktop')}
                  title="Desktop viewport"
                >
                  <Monitor size={12} />
                </button>
                <button
                  type="button"
                  className={viewport === 'tablet' ? 'active' : ''}
                  onClick={() => setViewport('tablet')}
                  title="Tablet viewport (768px)"
                >
                  <Tablet size={12} />
                </button>
                <button
                  type="button"
                  className={viewport === 'mobile' ? 'active' : ''}
                  onClick={() => setViewport('mobile')}
                  title="Mobile viewport (390px)"
                >
                  <Smartphone size={12} />
                </button>
              </div>
              <button
                type="button"
                className="preview-tool-btn"
                onClick={() => setIframeNonce((n) => n + 1)}
                title="Reload website preview"
              >
                <RefreshCw size={13} />
              </button>
              {file.siteUrl && (
                <a
                  href={file.siteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="preview-tool-btn"
                  title="Open live page in new tab"
                >
                  <ExternalLink size={13} />
                </a>
              )}
            </>
          )}

          {file.kind === 'image' && viewMode === 'preview' && (
            <div className="segmented-mini" role="group" aria-label="Image zoom">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
                title="Zoom out"
              >
                <ZoomOut size={12} />
              </button>
              <button type="button" onClick={() => setZoom(1)} title="Reset zoom">
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                title="Zoom in"
              >
                <ZoomIn size={12} />
              </button>
            </div>
          )}

          {(file.kind === 'code' || viewMode === 'source') && file.content !== null && (
            <button
              type="button"
              className={`preview-tool-btn ${wrapCode ? 'active' : ''}`}
              onClick={() => setWrapCode((w) => !w)}
              title="Toggle word wrap"
            >
              <WrapText size={13} />
            </button>
          )}

          {file.content !== null && (
            <button
              type="button"
              className="preview-tool-btn"
              onClick={() => void handleCopy()}
              title="Copy file contents"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
            </button>
          )}
        </div>
      </div>

      {/* Main Preview Canvas */}
      <div className="preview-canvas-body">
        {/* 1. WEBSITE LIVE PREVIEW */}
        {file.kind === 'website' && viewMode === 'preview' && (
          <div className={`website-frame-stage vp-${viewport}`}>
            <div className="website-browser-chrome">
              <span className="chrome-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="chrome-address">{file.path}</span>
            </div>
            <iframe
              key={`${file.path}_${iframeNonce}`}
              title={`Live website preview: ${file.path}`}
              className="website-live-iframe"
              sandbox="allow-scripts allow-forms allow-modals allow-popups"
              src={file.siteUrl ? `${file.siteUrl}${file.siteUrl.includes('?') ? '&' : '?'}v=${iframeNonce}` : undefined}
              srcDoc={websiteSrcDoc}
            />
          </div>
        )}

        {/* 2. IMAGE PREVIEW */}
        {file.kind === 'image' && viewMode === 'preview' && (
          <div className="image-preview-stage">
            <img
              src={file.rawUrl ?? svgDataUri ?? ''}
              alt={file.name}
              style={{ transform: `scale(${zoom})` }}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  setImgDims({ w: img.naturalWidth, h: img.naturalHeight });
                }
              }}
            />
          </div>
        )}

        {/* 3. PDF DOCUMENT PREVIEW */}
        {file.kind === 'pdf' && file.rawUrl && (
          <iframe
            title={`PDF preview: ${file.name}`}
            src={file.rawUrl}
            className="pdf-preview-iframe"
          />
        )}

        {/* 4. MARKDOWN / CSV / PLAIN DOCUMENT PREVIEW */}
        {file.kind === 'document' && viewMode === 'preview' && file.content !== null && (
          <>
            {isMarkdown ? (
              <div className="paper-document-frame">
                <SanitizedMarkdownView markdown={file.content} />
              </div>
            ) : isCsv ? (
              <div className="paper-document-frame">
                <CsvTableView content={file.content} />
              </div>
            ) : (
              <div className="paper-document-frame">
                <pre className="plain-doc-pre">{file.content}</pre>
              </div>
            )}
          </>
        )}

        {/* 5. CODE FILE OR SOURCE MODE */}
        {(file.kind === 'code' || (hasDualMode && viewMode === 'source')) && file.content !== null && (
          <CodeSheetView content={file.content} wrap={wrapCode} />
        )}

        {/* 6. BINARY FALLBACK */}
        {file.kind === 'binary' && (
          <div className="preview-empty-state">
            <FileText size={32} />
            <p>
              <strong>{file.name}</strong> ({prettySize}) is a binary file.
            </p>
            {file.rawUrl && (
              <a
                href={file.rawUrl}
                download={file.name}
                className="studio-btn primary"
              >
                Download File
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
