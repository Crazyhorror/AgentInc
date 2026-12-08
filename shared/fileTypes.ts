import type { WorkspaceFileKind } from './types.js';

export interface FileTypeInfo {
  kind: WorkspaceFileKind;
  extension: string;
  mimeType: string;
  language: string;
  isText: boolean;
}

const IMAGE_EXTS: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
};

const WEBSITE_EXTS: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
};

const DOC_EXTS: Record<string, string> = {
  md: 'text/markdown; charset=utf-8',
  markdown: 'text/markdown; charset=utf-8',
  mdx: 'text/markdown; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  rtf: 'application/rtf',
  log: 'text/plain; charset=utf-8',
};

const CODE_EXTS: Record<string, { mime: string; lang: string }> = {
  ts: { mime: 'text/typescript; charset=utf-8', lang: 'typescript' },
  tsx: { mime: 'text/typescript; charset=utf-8', lang: 'tsx' },
  js: { mime: 'application/javascript; charset=utf-8', lang: 'javascript' },
  jsx: { mime: 'application/javascript; charset=utf-8', lang: 'jsx' },
  mjs: { mime: 'application/javascript; charset=utf-8', lang: 'javascript' },
  cjs: { mime: 'application/javascript; charset=utf-8', lang: 'javascript' },
  css: { mime: 'text/css; charset=utf-8', lang: 'css' },
  scss: { mime: 'text/x-scss; charset=utf-8', lang: 'scss' },
  less: { mime: 'text/x-less; charset=utf-8', lang: 'css' },
  json: { mime: 'application/json; charset=utf-8', lang: 'json' },
  jsonc: { mime: 'application/json; charset=utf-8', lang: 'json' },
  py: { mime: 'text/x-python; charset=utf-8', lang: 'python' },
  go: { mime: 'text/x-go; charset=utf-8', lang: 'go' },
  rs: { mime: 'text/x-rust; charset=utf-8', lang: 'rust' },
  java: { mime: 'text/x-java; charset=utf-8', lang: 'java' },
  c: { mime: 'text/x-c; charset=utf-8', lang: 'c' },
  cpp: { mime: 'text/x-c++; charset=utf-8', lang: 'cpp' },
  h: { mime: 'text/x-c; charset=utf-8', lang: 'c' },
  sh: { mime: 'text/x-shellscript; charset=utf-8', lang: 'bash' },
  bash: { mime: 'text/x-shellscript; charset=utf-8', lang: 'bash' },
  zsh: { mime: 'text/x-shellscript; charset=utf-8', lang: 'bash' },
  sql: { mime: 'application/sql; charset=utf-8', lang: 'sql' },
  yaml: { mime: 'text/yaml; charset=utf-8', lang: 'yaml' },
  yml: { mime: 'text/yaml; charset=utf-8', lang: 'yaml' },
  toml: { mime: 'text/plain; charset=utf-8', lang: 'toml' },
  xml: { mime: 'application/xml; charset=utf-8', lang: 'xml' },
  env: { mime: 'text/plain; charset=utf-8', lang: 'bash' },
  gitignore: { mime: 'text/plain; charset=utf-8', lang: 'text' },
  dockerfile: { mime: 'text/plain; charset=utf-8', lang: 'bash' },
};

export function classifyFile(filePath: string): FileTypeInfo {
  const base = filePath.split('/').pop() ?? filePath;
  const lower = base.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx > 0 ? lower.slice(dotIdx + 1) : '';

  if (ext === 'pdf') {
    return { kind: 'pdf', extension: 'pdf', mimeType: 'application/pdf', language: 'pdf', isText: false };
  }
  if (ext && IMAGE_EXTS[ext]) {
    return {
      kind: 'image',
      extension: ext,
      mimeType: IMAGE_EXTS[ext],
      language: ext === 'svg' ? 'xml' : 'image',
      isText: ext === 'svg',
    };
  }
  if (ext && WEBSITE_EXTS[ext]) {
    return {
      kind: 'website',
      extension: ext,
      mimeType: WEBSITE_EXTS[ext],
      language: 'html',
      isText: true,
    };
  }
  if (ext && DOC_EXTS[ext]) {
    return {
      kind: 'document',
      extension: ext,
      mimeType: DOC_EXTS[ext],
      language: ext === 'md' || ext === 'markdown' || ext === 'mdx' ? 'markdown' : ext,
      isText: true,
    };
  }
  if (ext && CODE_EXTS[ext]) {
    return {
      kind: 'code',
      extension: ext,
      mimeType: CODE_EXTS[ext].mime,
      language: CODE_EXTS[ext].lang,
      isText: true,
    };
  }
  if (lower === 'dockerfile' || lower === 'makefile' || lower === 'license' || lower === 'readme') {
    return {
      kind: lower === 'readme' || lower === 'license' ? 'document' : 'code',
      extension: lower,
      mimeType: 'text/plain; charset=utf-8',
      language: 'text',
      isText: true,
    };
  }
  return {
    kind: 'binary',
    extension: ext || 'file',
    mimeType: 'application/octet-stream',
    language: 'binary',
    isText: false,
  };
}
