import type { PermissionStateStatus } from '@/types/mergeflow';
import { normalizeRelativePath, splitParentAndName } from '@/utils/pathValidation';

type PermissionMode = 'read' | 'readwrite';

interface DirectoryHandleExt {
  queryPermission?: (descriptor?: { mode?: PermissionMode }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: PermissionMode }) => Promise<PermissionState>;
  resolve?: (possibleDescendant: FileSystemHandle) => Promise<string[] | null>;
}

interface DataTransferItemWithHandle extends DataTransferItem {
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
}

export async function pickDirectory(
  mode: PermissionMode
): Promise<FileSystemDirectoryHandle> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (options?: {
        mode?: PermissionMode;
      }) => Promise<FileSystemDirectoryHandle>;
    }
  ).showDirectoryPicker;

  if (typeof picker !== 'function') {
    throw new Error(
      'File System Access API (showDirectoryPicker) is not supported in this browser.'
    );
  }

  return picker({ mode });
}

export async function queryDirectoryPermission(
  handle: FileSystemDirectoryHandle | null | undefined,
  mode: PermissionMode
): Promise<PermissionStateStatus> {
  if (!handle) return 'missing';
  const ext = handle as unknown as DirectoryHandleExt;
  if (typeof ext.queryPermission !== 'function') {
    return 'granted';
  }
  try {
    const state = await ext.queryPermission({ mode });
    if (state === 'granted' || state === 'prompt' || state === 'denied') {
      return state;
    }
    return 'prompt';
  } catch {
    return 'denied';
  }
}

export async function requestDirectoryPermission(
  handle: FileSystemDirectoryHandle | null | undefined,
  mode: PermissionMode
): Promise<PermissionStateStatus> {
  if (!handle) return 'missing';
  const ext = handle as unknown as DirectoryHandleExt;
  if (typeof ext.requestPermission !== 'function') {
    return 'granted';
  }
  try {
    const state = await ext.requestPermission({ mode });
    if (state === 'granted' || state === 'prompt' || state === 'denied') {
      return state;
    }
    return 'denied';
  } catch {
    return 'denied';
  }
}

export async function ensureDirectoryPermission(
  handle: FileSystemDirectoryHandle | null | undefined,
  mode: PermissionMode
): Promise<boolean> {
  if (!handle) return false;
  const current = await queryDirectoryPermission(handle, mode);
  if (current === 'granted') return true;
  if (current === 'denied') return false;
  const requested = await requestDirectoryPermission(handle, mode);
  return requested === 'granted';
}

export async function checkHandleRelationship(
  a: FileSystemDirectoryHandle,
  b: FileSystemDirectoryHandle
): Promise<'same' | 'a_inside_b' | 'b_inside_a' | 'disjoint'> {
  try {
    if (typeof a.isSameEntry === 'function' && (await a.isSameEntry(b))) {
      return 'same';
    }
  } catch {
    // Ignore errors when comparing handles across states
  }

  const extA = a as unknown as DirectoryHandleExt;
  const extB = b as unknown as DirectoryHandleExt;

  try {
    if (typeof extA.resolve === 'function') {
      const resolvedBInA = await extA.resolve(b);
      if (resolvedBInA !== null) {
        return resolvedBInA.length === 0 ? 'same' : 'b_inside_a';
      }
    }
  } catch {
    // Ignore resolve errors
  }

  try {
    if (typeof extB.resolve === 'function') {
      const resolvedAInB = await extB.resolve(a);
      if (resolvedAInB !== null) {
        return resolvedAInB.length === 0 ? 'same' : 'a_inside_b';
      }
    }
  } catch {
    // Ignore resolve errors
  }

  return 'disjoint';
}

export async function findEntryCaseInsensitive(
  dirHandle: FileSystemDirectoryHandle,
  targetName: string,
  kind: 'file' | 'directory'
): Promise<FileSystemFileHandle | FileSystemDirectoryHandle | null> {
  // Fast path: try direct lookup first
  try {
    if (kind === 'directory') {
      return await dirHandle.getDirectoryHandle(targetName, { create: false });
    }
    return await dirHandle.getFileHandle(targetName, { create: false });
  } catch {
    // Fallback to case-insensitive scan of entries in this directory
  }

  const targetLower = targetName.toLowerCase();
  try {
    for await (const [name, entry] of dirHandle.entries()) {
      if (entry.kind === kind && name.toLowerCase() === targetLower) {
        return entry as FileSystemFileHandle | FileSystemDirectoryHandle;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function getDirectoryByRelativePath(
  root: FileSystemDirectoryHandle,
  relativePath: string,
  create: boolean
): Promise<FileSystemDirectoryHandle | null> {
  const normalized = normalizeRelativePath(relativePath);
  if (!normalized) return root;

  const segments = normalized.split('/').filter(Boolean);
  let current = root;

  for (const segment of segments) {
    if (create) {
      const existing = (await findEntryCaseInsensitive(
        current,
        segment,
        'directory'
      )) as FileSystemDirectoryHandle | null;
      if (existing) {
        current = existing;
      } else {
        current = await current.getDirectoryHandle(segment, { create: true });
      }
    } else {
      const existing = (await findEntryCaseInsensitive(
        current,
        segment,
        'directory'
      )) as FileSystemDirectoryHandle | null;
      if (!existing) return null;
      current = existing;
    }
  }

  return current;
}

export async function getFileByRelativePath(
  root: FileSystemDirectoryHandle,
  relativePath: string
): Promise<{ fileHandle: FileSystemFileHandle; actualRelativePath: string } | null> {
  const normalized = normalizeRelativePath(relativePath);
  if (!normalized) return null;

  const { parentSegments, fileName } = splitParentAndName(normalized);
  if (!fileName) return null;

  let current = root;
  const actualSegments: string[] = [];

  for (const segment of parentSegments) {
    const dir = (await findEntryCaseInsensitive(
      current,
      segment,
      'directory'
    )) as FileSystemDirectoryHandle | null;
    if (!dir) return null;
    actualSegments.push(dir.name || segment);
    current = dir;
  }

  const file = (await findEntryCaseInsensitive(
    current,
    fileName,
    'file'
  )) as FileSystemFileHandle | null;
  if (!file) return null;

  actualSegments.push(file.name || fileName);
  return {
    fileHandle: file,
    actualRelativePath: actualSegments.join('/'),
  };
}

export async function writeFileContent(
  destRoot: FileSystemDirectoryHandle,
  relativePath: string,
  sourceFile: File
): Promise<FileSystemFileHandle> {
  const normalized = normalizeRelativePath(relativePath);
  const { parentSegments, fileName } = splitParentAndName(normalized);
  if (!fileName) {
    throw new Error(`Invalid destination file path: "${relativePath}"`);
  }

  const targetDir = await getDirectoryByRelativePath(
    destRoot,
    parentSegments.join('/'),
    true
  );
  if (!targetDir) {
    throw new Error(`Could not create destination directory for "${relativePath}".`);
  }

  // Prefer existing case-matched handle if replacing on case-insensitive filesystem
  const existing = (await findEntryCaseInsensitive(
    targetDir,
    fileName,
    'file'
  )) as FileSystemFileHandle | null;

  const targetHandle =
    existing ?? (await targetDir.getFileHandle(fileName, { create: true }));

  const writable = await targetHandle.createWritable();
  try {
    await writable.write(sourceFile);
    await writable.close();
    return targetHandle;
  } catch (err) {
    try {
      await writable.abort();
    } catch {
      // Ignore abort errors
    }
    throw err;
  }
}

export async function extractDroppedDirectoryHandles(
  dataTransfer: DataTransfer
): Promise<FileSystemDirectoryHandle[]> {
  const handles: FileSystemDirectoryHandle[] = [];
  const items = Array.from(dataTransfer.items ?? []);

  for (const item of items) {
    const extItem = item as DataTransferItemWithHandle;
    if (typeof extItem.getAsFileSystemHandle === 'function') {
      try {
        const handle = await extItem.getAsFileSystemHandle();
        if (handle && handle.kind === 'directory') {
          handles.push(handle as FileSystemDirectoryHandle);
        }
      } catch {
        // Ignore items that fail handle extraction
      }
    }
  }

  return handles;
}
