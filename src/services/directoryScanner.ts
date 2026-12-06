export interface DirectoryInspectionResult {
  fileCount: number;
  subfolderCount: number;
  topLevelFolders: string[];
  detectedFiles: string[];
}

export interface CollectedFileEntry {
  relativePath: string;
  fileName: string;
  fileHandle: FileSystemFileHandle;
}

const MAX_DETECTED_FILES_FOR_SUGGESTIONS = 5000;

export async function inspectDirectorySummary(
  rootHandle: FileSystemDirectoryHandle
): Promise<DirectoryInspectionResult> {
  let fileCount = 0;
  let subfolderCount = 0;
  const topLevelFolders: string[] = [];
  const detectedFiles: string[] = [];

  async function walk(
    dirHandle: FileSystemDirectoryHandle,
    prefix: string,
    depth: number
  ): Promise<void> {
    for await (const [name, entry] of dirHandle.entries()) {
      const relPath = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === 'directory') {
        subfolderCount += 1;
        if (depth === 0) {
          topLevelFolders.push(name);
        }
        await walk(entry as FileSystemDirectoryHandle, relPath, depth + 1);
      } else if (entry.kind === 'file') {
        fileCount += 1;
        if (detectedFiles.length < MAX_DETECTED_FILES_FOR_SUGGESTIONS) {
          detectedFiles.push(relPath);
        }
      }
    }
  }

  await walk(rootHandle, '', 0);
  topLevelFolders.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  detectedFiles.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

  return {
    fileCount,
    subfolderCount,
    topLevelFolders,
    detectedFiles,
  };
}

export async function collectFilesInDirectory(
  dirHandle: FileSystemDirectoryHandle,
  includeSubfolders: boolean
): Promise<CollectedFileEntry[]> {
  const results: CollectedFileEntry[] = [];

  async function walk(
    current: FileSystemDirectoryHandle,
    prefix: string
  ): Promise<void> {
    for await (const [name, entry] of current.entries()) {
      const relPath = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === 'file') {
        results.push({
          relativePath: relPath,
          fileName: name,
          fileHandle: entry as FileSystemFileHandle,
        });
      } else if (entry.kind === 'directory' && includeSubfolders) {
        await walk(entry as FileSystemDirectoryHandle, relPath);
      }
    }
  }

  await walk(dirHandle, '');
  return results;
}
