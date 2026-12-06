const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

// eslint-disable-next-line no-control-regex
const INVALID_FILENAME_CHARS = /[<>:"|?*\x00-\x1f]/;

export interface PathValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function normalizeRelativePath(input: string): string {
  return input
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');
}

export function validateRelativePath(
  input: string,
  options: { allowEmpty?: boolean; label?: string } = {}
): PathValidationResult {
  const { allowEmpty = false, label = 'Path' } = options;
  const trimmed = input.trim();

  if (!trimmed) {
    if (allowEmpty) {
      return { valid: true, normalized: '' };
    }
    return { valid: false, normalized: '', error: `${label} cannot be empty.` };
  }

  // Reject Windows drive letters or UNC prefixes
  if (/^[a-zA-Z]:/.test(trimmed) || trimmed.startsWith('\\\\') || trimmed.startsWith('//')) {
    return {
      valid: false,
      normalized: '',
      error: `${label} must be a relative path, not an absolute path.`,
    };
  }

  if (trimmed.startsWith('/') || trimmed.startsWith('\\')) {
    return {
      valid: false,
      normalized: '',
      error: `${label} must be a relative path without a leading slash.`,
    };
  }

  const normalized = normalizeRelativePath(trimmed);
  if (!normalized) {
    return { valid: false, normalized: '', error: `${label} cannot be empty.` };
  }

  const segments = normalized.split('/');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') {
      return {
        valid: false,
        normalized: '',
        error: `${label} contains an invalid path traversal segment ("${segment || '/'}").`,
      };
    }

    if (INVALID_FILENAME_CHARS.test(segment)) {
      return {
        valid: false,
        normalized: '',
        error: `${label} contains invalid characters (< > : " | ? *).`,
      };
    }

    if (segment.endsWith('.') || segment.endsWith(' ')) {
      return {
        valid: false,
        normalized: '',
        error: `${label} segment "${segment}" cannot end with a space or period.`,
      };
    }

    const baseName = segment.split('.')[0].toUpperCase();
    if (WINDOWS_RESERVED_NAMES.has(baseName)) {
      return {
        valid: false,
        normalized: '',
        error: `${label} contains a reserved system name ("${segment}").`,
      };
    }
  }

  return { valid: true, normalized };
}

export function toCaseInsensitiveKey(relativePath: string): string {
  return normalizeRelativePath(relativePath).toLowerCase();
}

export function joinRelativePath(...parts: string[]): string {
  return parts
    .map((p) => normalizeRelativePath(p))
    .filter(Boolean)
    .join('/');
}

export function splitParentAndName(relativePath: string): {
  parentSegments: string[];
  fileName: string;
} {
  const normalized = normalizeRelativePath(relativePath);
  const parts = normalized.split('/').filter(Boolean);
  const fileName = parts.pop() ?? '';
  return { parentSegments: parts, fileName };
}

const TEXT_EXTENSIONS = new Set([
  'json',
  'txt',
  'xml',
  'csv',
  'md',
  'yml',
  'yaml',
  'html',
  'htm',
  'css',
  'scss',
  'js',
  'jsx',
  'ts',
  'tsx',
  'ini',
  'cfg',
  'conf',
  'log',
  'svg',
  'env',
  'properties',
  'sql',
]);

export function isTextFile(filename: string): boolean {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return TEXT_EXTENSIONS.has(ext);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${units[unitIndex]}`;
}

export function formatTimestampForFolder(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${y}${m}${d}_${hh}${mm}${ss}`;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
