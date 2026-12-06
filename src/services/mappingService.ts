import type {
  ConflictSourceInfo,
  DestinationDirectory,
  ExecutionLogEntry,
  FileMapping,
  FolderMapping,
  MergeOptionsConfig,
  MergePlanItem,
  ScanSummary,
  SourceDirectory,
} from '@/types/mergeflow';
import {
  generateId,
  joinRelativePath,
  normalizeRelativePath,
  splitParentAndName,
  toCaseInsensitiveKey,
  validateRelativePath,
} from '@/utils/pathValidation';
import { compareFiles, computeSha256 } from '@/services/comparisonService';
import { collectFilesInDirectory } from '@/services/directoryScanner';
import {
  getDirectoryByRelativePath,
  getFileByRelativePath,
  queryDirectoryPermission,
} from '@/services/fileSystemService';

export function buildAutoFolderMappings(
  sources: SourceDirectory[],
  existingMappings: FolderMapping[]
): FolderMapping[] {
  const existingKeys = new Set(
    existingMappings.map((m) => toCaseInsensitiveKey(m.fromFolder))
  );
  const discovered = new Map<string, string>();

  for (const source of sources) {
    if (!source.enabled) continue;
    for (const folder of source.topLevelFolders) {
      const key = toCaseInsensitiveKey(folder);
      if (!existingKeys.has(key) && !discovered.has(key)) {
        discovered.set(key, folder);
      }
    }
  }

  const additions: FolderMapping[] = Array.from(discovered.values())
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
    .map((folderName) => ({
      id: generateId(),
      fromFolder: folderName,
      toFolder: folderName,
      enabled: true,
    }));

  return [...existingMappings, ...additions];
}

export interface MappingValidationIssue {
  id: string;
  message: string;
}

export function validateMappings(
  folderMappings: FolderMapping[],
  fileMappings: FileMapping[]
): MappingValidationIssue[] {
  const issues: MappingValidationIssue[] = [];

  for (const fm of folderMappings) {
    if (!fm.enabled) continue;
    const fromCheck = validateRelativePath(fm.fromFolder, { label: 'FROM folder' });
    if (!fromCheck.valid) {
      issues.push({ id: fm.id, message: fromCheck.error ?? 'Invalid FROM folder.' });
    }
    const toCheck = validateRelativePath(fm.toFolder, { label: 'TO folder' });
    if (!toCheck.valid) {
      issues.push({ id: fm.id, message: toCheck.error ?? 'Invalid TO folder.' });
    }
  }

  for (const fileMap of fileMappings) {
    if (!fileMap.enabled) continue;
    const fromCheck = validateRelativePath(fileMap.fromFile, { label: 'FROM file' });
    if (!fromCheck.valid) {
      issues.push({ id: fileMap.id, message: fromCheck.error ?? 'Invalid FROM file.' });
    }
    const toCheck = validateRelativePath(fileMap.toFile, { label: 'TO file' });
    if (!toCheck.valid) {
      issues.push({ id: fileMap.id, message: toCheck.error ?? 'Invalid TO file.' });
    }
  }

  return issues;
}

interface CandidateEntry {
  sourceId: string;
  sourceAlias: string;
  sourceOrder: number;
  sourceHandle: FileSystemFileHandle;
  sourceFileName: string;
  sourceRelativePath: string;
  destinationRelativePath: string;
  destinationFolder: string;
  mappingType: 'folder' | 'file';
}

class DestinationLookupCache {
  private dirEntryCache = new Map<
    string,
    Map<string, FileSystemFileHandle | FileSystemDirectoryHandle>
  >();
  private root: FileSystemDirectoryHandle;

  constructor(root: FileSystemDirectoryHandle) {
    this.root = root;
  }

  private async getDirEntries(
    dirPathKey: string,
    dirHandle: FileSystemDirectoryHandle
  ): Promise<Map<string, FileSystemFileHandle | FileSystemDirectoryHandle>> {
    const cached = this.dirEntryCache.get(dirPathKey);
    if (cached) return cached;

    const map = new Map<string, FileSystemFileHandle | FileSystemDirectoryHandle>();
    for await (const [name, entry] of dirHandle.entries()) {
      map.set(name.toLowerCase(), entry as FileSystemFileHandle | FileSystemDirectoryHandle);
    }
    this.dirEntryCache.set(dirPathKey, map);
    return map;
  }

  async findFile(
    relativePath: string
  ): Promise<{ fileHandle: FileSystemFileHandle; actualRelativePath: string } | null> {
    const normalized = normalizeRelativePath(relativePath);
    if (!normalized) return null;

    const { parentSegments, fileName } = splitParentAndName(normalized);
    if (!fileName) return null;

    let currentDir = this.root;
    let currentKey = '';
    const actualSegments: string[] = [];

    for (const seg of parentSegments) {
      const entries = await this.getDirEntries(currentKey, currentDir);
      const match = entries.get(seg.toLowerCase());
      if (!match || match.kind !== 'directory') {
        return null;
      }
      actualSegments.push(match.name || seg);
      currentDir = match as FileSystemDirectoryHandle;
      currentKey = currentKey ? `${currentKey}/${seg.toLowerCase()}` : seg.toLowerCase();
    }

    const leafEntries = await this.getDirEntries(currentKey, currentDir);
    const fileMatch = leafEntries.get(fileName.toLowerCase());
    if (!fileMatch || fileMatch.kind !== 'file') {
      return null;
    }

    actualSegments.push(fileMatch.name || fileName);
    return {
      fileHandle: fileMatch as FileSystemFileHandle,
      actualRelativePath: actualSegments.join('/'),
    };
  }
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index++;
      await worker(items[current]);
    }
  });
  await Promise.all(workers);
}

export interface BuildMergePlanParams {
  sources: SourceDirectory[];
  destination: DestinationDirectory;
  folderMappings: FolderMapping[];
  fileMappings: FileMapping[];
  mergeOptions: MergeOptionsConfig;
  onProgress?: (scannedCount: number, phaseText: string) => void;
}

export interface BuildMergePlanResult {
  items: MergePlanItem[];
  summary: ScanSummary;
  logs: ExecutionLogEntry[];
}

function makeLog(
  level: ExecutionLogEntry['level'],
  message: string
): ExecutionLogEntry {
  return {
    id: generateId(),
    timestamp: Date.now(),
    level,
    message,
  };
}

export async function buildMergePlan(
  params: BuildMergePlanParams
): Promise<BuildMergePlanResult> {
  const {
    sources,
    destination,
    folderMappings,
    fileMappings,
    mergeOptions,
    onProgress,
  } = params;

  if (!destination.handle) {
    throw new Error('Please select a destination directory before scanning.');
  }

  const enabledSources = [...sources]
    .filter((s) => s.enabled)
    .sort((a, b) => a.order - b.order);

  if (enabledSources.length === 0) {
    throw new Error('Please add and enable at least one source directory.');
  }

  const enabledFolderMappings = folderMappings.filter((m) => m.enabled);
  const enabledFileMappings = fileMappings.filter((m) => m.enabled);

  if (enabledFolderMappings.length === 0 && enabledFileMappings.length === 0) {
    throw new Error(
      'Please configure and enable at least one common folder mapping or individual file mapping.'
    );
  }

  const validationIssues = validateMappings(enabledFolderMappings, enabledFileMappings);
  if (validationIssues.length > 0) {
    throw new Error(validationIssues[0].message);
  }

  const logs: ExecutionLogEntry[] = [];
  const items: MergePlanItem[] = [];
  const candidatesByDestKey = new Map<string, CandidateEntry[]>();

  let missingFoldersSkipped = 0;
  let errors = 0;
  let scannedCount = 0;

  const destPerm = await queryDirectoryPermission(destination.handle, 'readwrite');
  if (destPerm !== 'granted') {
    throw new Error(
      `Destination directory "${destination.folderName}" does not have read/write permission. Please grant access.`
    );
  }

  for (const source of enabledSources) {
    onProgress?.(scannedCount, `Scanning ${source.alias}...`);
    logs.push(makeLog('INFO', `Scanning ${source.alias}`));

    if (!source.handle) {
      const msg = `Source "${source.alias}" is not connected to a local folder.`;
      errors += 1;
      logs.push(makeLog('ERROR', msg));
      items.push({
        id: generateId(),
        sourceId: source.id,
        sourceAlias: source.alias,
        sourceOrder: source.order,
        sourceFileName: source.folderName || '(unconnected)',
        sourceRelativePath: '',
        destinationRelativePath: '',
        destinationFolder: '',
        action: 'error',
        executionAction: 'none',
        included: false,
        reason: msg,
        mappingType: 'error',
        errorMessage: msg,
      });
      continue;
    }

    const perm = await queryDirectoryPermission(source.handle, 'read');
    if (perm !== 'granted') {
      const msg = `Read permission not granted for "${source.alias}" (${source.folderName}).`;
      errors += 1;
      logs.push(makeLog('ERROR', msg));
      items.push({
        id: generateId(),
        sourceId: source.id,
        sourceAlias: source.alias,
        sourceOrder: source.order,
        sourceFileName: source.folderName,
        sourceRelativePath: '',
        destinationRelativePath: '',
        destinationFolder: '',
        action: 'error',
        executionAction: 'none',
        included: false,
        reason: msg,
        mappingType: 'error',
        errorMessage: msg,
      });
      continue;
    }

    // 1. Apply common folder mappings
    for (const mapping of enabledFolderMappings) {
      const fromFolder = normalizeRelativePath(mapping.fromFolder);
      const toFolder = normalizeRelativePath(mapping.toFolder);

      try {
        const mappedDir = await getDirectoryByRelativePath(
          source.handle,
          fromFolder,
          false
        );

        if (!mappedDir) {
          missingFoldersSkipped += 1;
          logs.push(
            makeLog('SKIP', `${fromFolder} - folder not available in ${source.alias}`)
          );
          items.push({
            id: generateId(),
            sourceId: source.id,
            sourceAlias: source.alias,
            sourceOrder: source.order,
            sourceFileName: fromFolder,
            sourceRelativePath: fromFolder,
            destinationRelativePath: toFolder,
            destinationFolder: toFolder.split('/')[0] ?? toFolder,
            action: 'missing_folder',
            executionAction: 'skip',
            included: false,
            reason: `Folder "${fromFolder}" not present in ${source.alias} (skipped)`,
            mappingType: 'missing_folder',
          });
          continue;
        }

        const collected = await collectFilesInDirectory(
          mappedDir,
          mergeOptions.includeSubfolders
        );

        for (const entry of collected) {
          scannedCount += 1;
          if (scannedCount % 100 === 0) {
            onProgress?.(scannedCount, `Scanning ${source.alias}/${fromFolder}...`);
          }

          const sourceRelPath = joinRelativePath(fromFolder, entry.relativePath);
          const destRelPath = joinRelativePath(toFolder, entry.relativePath);
          const destKey = toCaseInsensitiveKey(destRelPath);
          const destTopFolder = destRelPath.split('/')[0] ?? toFolder;

          const list = candidatesByDestKey.get(destKey) ?? [];
          list.push({
            sourceId: source.id,
            sourceAlias: source.alias,
            sourceOrder: source.order,
            sourceHandle: entry.fileHandle,
            sourceFileName: entry.fileName,
            sourceRelativePath: sourceRelPath,
            destinationRelativePath: destRelPath,
            destinationFolder: destTopFolder,
            mappingType: 'folder',
          });
          candidatesByDestKey.set(destKey, list);
        }
      } catch (err) {
        errors += 1;
        const msg =
          err instanceof Error
            ? err.message
            : `Failed reading "${fromFolder}" in ${source.alias}`;
        logs.push(makeLog('ERROR', `${source.alias}/${fromFolder}: ${msg}`));
        items.push({
          id: generateId(),
          sourceId: source.id,
          sourceAlias: source.alias,
          sourceOrder: source.order,
          sourceFileName: fromFolder,
          sourceRelativePath: fromFolder,
          destinationRelativePath: toFolder,
          destinationFolder: toFolder.split('/')[0] ?? toFolder,
          action: 'error',
          executionAction: 'none',
          included: false,
          reason: msg,
          mappingType: 'error',
          errorMessage: msg,
        });
      }
    }

    // 2. Apply individual file mappings for this source
    const sourceFileMaps = enabledFileMappings.filter((m) => m.sourceId === source.id);
    for (const fileMap of sourceFileMaps) {
      const fromFile = normalizeRelativePath(fileMap.fromFile);
      const toFile = normalizeRelativePath(fileMap.toFile);

      try {
        const located = await getFileByRelativePath(source.handle, fromFile);
        if (!located) {
          missingFoldersSkipped += 1;
          logs.push(
            makeLog(
              'SKIP',
              `${fromFile} - mapped file not available in ${source.alias}`
            )
          );
          items.push({
            id: generateId(),
            sourceId: source.id,
            sourceAlias: source.alias,
            sourceOrder: source.order,
            sourceFileName: fromFile.split('/').pop() ?? fromFile,
            sourceRelativePath: fromFile,
            destinationRelativePath: toFile,
            destinationFolder: toFile.includes('/')
              ? toFile.split('/')[0]
              : '(root)',
            action: 'missing_folder',
            executionAction: 'skip',
            included: false,
            reason: `Mapped file "${fromFile}" not present in ${source.alias} (skipped)`,
            mappingType: 'missing_file',
          });
          continue;
        }

        scannedCount += 1;
        const destKey = toCaseInsensitiveKey(toFile);
        const destTopFolder = toFile.includes('/') ? toFile.split('/')[0] : '(root)';

        const list = candidatesByDestKey.get(destKey) ?? [];
        list.push({
          sourceId: source.id,
          sourceAlias: source.alias,
          sourceOrder: source.order,
          sourceHandle: located.fileHandle,
          sourceFileName: located.actualRelativePath.split('/').pop() ?? fromFile,
          sourceRelativePath: located.actualRelativePath,
          destinationRelativePath: toFile,
          destinationFolder: destTopFolder,
          mappingType: 'file',
        });
        candidatesByDestKey.set(destKey, list);
      } catch (err) {
        errors += 1;
        const msg =
          err instanceof Error
            ? err.message
            : `Failed reading mapped file "${fromFile}" in ${source.alias}`;
        logs.push(makeLog('ERROR', `${source.alias}/${fromFile}: ${msg}`));
        items.push({
          id: generateId(),
          sourceId: source.id,
          sourceAlias: source.alias,
          sourceOrder: source.order,
          sourceFileName: fromFile,
          sourceRelativePath: fromFile,
          destinationRelativePath: toFile,
          destinationFolder: '(root)',
          action: 'error',
          executionAction: 'none',
          included: false,
          reason: msg,
          mappingType: 'error',
          errorMessage: msg,
        });
      }
    }
  }

  // 3. Resolve destination comparisons and source priority (last source wins)
  const destCache = new DestinationLookupCache(destination.handle);
  const candidateGroups = Array.from(candidatesByDestKey.values());
  let comparedCount = 0;
  let newFiles = 0;
  let filesToReplace = 0;
  let identicalFiles = 0;
  let duplicateDestinationFiles = 0;

  const resolvedItems: MergePlanItem[] = [];

  await runWithConcurrency(candidateGroups, 6, async (candidates) => {
    comparedCount += 1;
    if (comparedCount % 50 === 0) {
      onProgress?.(
        scannedCount,
        `Comparing files (${comparedCount}/${candidateGroups.length})...`
      );
    }

    // Last source in displayed order takes priority
    const winner = candidates[candidates.length - 1];

    try {
      const winnerFile = await winner.sourceHandle.getFile();

      let hasConflict = false;
      let conflictSources: ConflictSourceInfo[] | undefined;
      let winnerHashCache: string | undefined;

      if (candidates.length > 1) {
        const allInfo: ConflictSourceInfo[] = candidates.map((c) => ({
          sourceId: c.sourceId,
          sourceAlias: c.sourceAlias,
          sourceRelativePath: c.sourceRelativePath,
          sourceOrder: c.sourceOrder,
        }));

        // Check if earlier candidates differ in content from winner.
        // If all candidates are identical, consolidate silently into one operation.
        let differsFromAny = false;
        for (let i = 0; i < candidates.length - 1; i++) {
          const otherFile = await candidates[i].sourceHandle.getFile();
          if (otherFile.size !== winnerFile.size) {
            differsFromAny = true;
            break;
          }
          if (!winnerHashCache) {
            winnerHashCache = await computeSha256(winnerFile);
          }
          const otherHash = await computeSha256(otherFile);
          if (otherHash !== winnerHashCache) {
            differsFromAny = true;
            break;
          }
        }

        if (differsFromAny) {
          hasConflict = true;
          conflictSources = allInfo;
          duplicateDestinationFiles += 1;
          logs.push(
            makeLog(
              'WARN',
              `Duplicate destination "${winner.destinationRelativePath}" from [${allInfo
                .map((s) => s.sourceAlias)
                .join(', ')}] — ${winner.sourceAlias} takes priority`
            )
          );
        }
      }

      const existingDest = await destCache.findFile(winner.destinationRelativePath);
      const destFile = existingDest ? await existingDest.fileHandle.getFile() : null;
      const comparison = await compareFiles(winnerFile, destFile);
      const sourceHash = comparison.sourceHash ?? winnerHashCache;

      if (!existingDest) {
        if (mergeOptions.copyNewFiles) {
          newFiles += 1;
          resolvedItems.push({
            id: `plan:${toCaseInsensitiveKey(winner.destinationRelativePath)}`,
            sourceId: winner.sourceId,
            sourceAlias: winner.sourceAlias,
            sourceOrder: winner.sourceOrder,
            sourceHandle: winner.sourceHandle,
            sourceFileName: winner.sourceFileName,
            sourceRelativePath: winner.sourceRelativePath,
            destinationRelativePath: winner.destinationRelativePath,
            destinationFolder: winner.destinationFolder,
            action: hasConflict ? 'conflict' : 'copy',
            executionAction: 'copy',
            included: true,
            reason: hasConflict
              ? `Multiple sources differ; ${winner.sourceAlias} selected (New)`
              : comparison.reason,
            sourceSize: winnerFile.size,
            sourceLastModified: winnerFile.lastModified,
            sourceHash,
            mappingType: winner.mappingType,
            hasConflict,
            conflictSources,
            winningSourceAlias: winner.sourceAlias,
          });
        } else {
          identicalFiles += 1;
          resolvedItems.push({
            id: `plan:${toCaseInsensitiveKey(winner.destinationRelativePath)}`,
            sourceId: winner.sourceId,
            sourceAlias: winner.sourceAlias,
            sourceOrder: winner.sourceOrder,
            sourceHandle: winner.sourceHandle,
            sourceFileName: winner.sourceFileName,
            sourceRelativePath: winner.sourceRelativePath,
            destinationRelativePath: winner.destinationRelativePath,
            destinationFolder: winner.destinationFolder,
            action: 'skip',
            executionAction: 'skip',
            included: false,
            reason: 'New file skipped (Copy new files disabled)',
            sourceSize: winnerFile.size,
            sourceLastModified: winnerFile.lastModified,
            sourceHash,
            mappingType: winner.mappingType,
            hasConflict,
            conflictSources,
            winningSourceAlias: winner.sourceAlias,
          });
        }
        return;
      }

      if (comparison.identical) {
        if (mergeOptions.skipIdenticalFiles || !mergeOptions.replaceExistingFiles) {
          identicalFiles += 1;
          resolvedItems.push({
            id: `plan:${toCaseInsensitiveKey(winner.destinationRelativePath)}`,
            sourceId: winner.sourceId,
            sourceAlias: winner.sourceAlias,
            sourceOrder: winner.sourceOrder,
            sourceHandle: winner.sourceHandle,
            sourceFileName: winner.sourceFileName,
            sourceRelativePath: winner.sourceRelativePath,
            destinationRelativePath: existingDest.actualRelativePath,
            destinationFolder: winner.destinationFolder,
            destinationHandle: existingDest.fileHandle,
            action: 'skip',
            executionAction: 'skip',
            included: false,
            reason: comparison.reason,
            sourceSize: winnerFile.size,
            sourceLastModified: winnerFile.lastModified,
            destinationSize: destFile?.size,
            sourceHash: comparison.sourceHash,
            destinationHash: comparison.destinationHash,
            mappingType: winner.mappingType,
            hasConflict,
            conflictSources,
            winningSourceAlias: winner.sourceAlias,
          });
        } else {
          filesToReplace += 1;
          resolvedItems.push({
            id: `plan:${toCaseInsensitiveKey(winner.destinationRelativePath)}`,
            sourceId: winner.sourceId,
            sourceAlias: winner.sourceAlias,
            sourceOrder: winner.sourceOrder,
            sourceHandle: winner.sourceHandle,
            sourceFileName: winner.sourceFileName,
            sourceRelativePath: winner.sourceRelativePath,
            destinationRelativePath: existingDest.actualRelativePath,
            destinationFolder: winner.destinationFolder,
            destinationHandle: existingDest.fileHandle,
            action: hasConflict ? 'conflict' : 'replace',
            executionAction: 'replace',
            included: true,
            reason: 'Identical content (Replace forced because Skip identical is off)',
            sourceSize: winnerFile.size,
            sourceLastModified: winnerFile.lastModified,
            destinationSize: destFile?.size,
            sourceHash: comparison.sourceHash,
            destinationHash: comparison.destinationHash,
            mappingType: winner.mappingType,
            hasConflict,
            conflictSources,
            winningSourceAlias: winner.sourceAlias,
          });
        }
        return;
      }

      // Different content
      if (mergeOptions.replaceExistingFiles) {
        filesToReplace += 1;
        resolvedItems.push({
          id: `plan:${toCaseInsensitiveKey(winner.destinationRelativePath)}`,
          sourceId: winner.sourceId,
          sourceAlias: winner.sourceAlias,
          sourceOrder: winner.sourceOrder,
          sourceHandle: winner.sourceHandle,
          sourceFileName: winner.sourceFileName,
          sourceRelativePath: winner.sourceRelativePath,
          destinationRelativePath: existingDest.actualRelativePath,
          destinationFolder: winner.destinationFolder,
          destinationHandle: existingDest.fileHandle,
          action: hasConflict ? 'conflict' : 'replace',
          executionAction: 'replace',
          included: true,
          reason: hasConflict
            ? `Multiple sources differ; ${winner.sourceAlias} selected (${comparison.reason})`
            : comparison.reason,
          sourceSize: winnerFile.size,
          sourceLastModified: winnerFile.lastModified,
          destinationSize: destFile?.size,
          sourceHash: comparison.sourceHash,
          destinationHash: comparison.destinationHash,
          mappingType: winner.mappingType,
          hasConflict,
          conflictSources,
          winningSourceAlias: winner.sourceAlias,
        });
      } else {
        identicalFiles += 1;
        resolvedItems.push({
          id: `plan:${toCaseInsensitiveKey(winner.destinationRelativePath)}`,
          sourceId: winner.sourceId,
          sourceAlias: winner.sourceAlias,
          sourceOrder: winner.sourceOrder,
          sourceHandle: winner.sourceHandle,
          sourceFileName: winner.sourceFileName,
          sourceRelativePath: winner.sourceRelativePath,
          destinationRelativePath: existingDest.actualRelativePath,
          destinationFolder: winner.destinationFolder,
          destinationHandle: existingDest.fileHandle,
          action: 'skip',
          executionAction: 'skip',
          included: false,
          reason: 'Modified file skipped (Replace existing files disabled)',
          sourceSize: winnerFile.size,
          sourceLastModified: winnerFile.lastModified,
          destinationSize: destFile?.size,
          sourceHash: comparison.sourceHash,
          destinationHash: comparison.destinationHash,
          mappingType: winner.mappingType,
          hasConflict,
          conflictSources,
          winningSourceAlias: winner.sourceAlias,
        });
      }
    } catch (err) {
      errors += 1;
      const msg =
        err instanceof Error
          ? err.message
          : `Failed comparing "${winner.destinationRelativePath}"`;
      logs.push(makeLog('ERROR', `${winner.destinationRelativePath}: ${msg}`));
      resolvedItems.push({
        id: `err:${toCaseInsensitiveKey(winner.destinationRelativePath)}`,
        sourceId: winner.sourceId,
        sourceAlias: winner.sourceAlias,
        sourceOrder: winner.sourceOrder,
        sourceHandle: winner.sourceHandle,
        sourceFileName: winner.sourceFileName,
        sourceRelativePath: winner.sourceRelativePath,
        destinationRelativePath: winner.destinationRelativePath,
        destinationFolder: winner.destinationFolder,
        action: 'error',
        executionAction: 'none',
        included: false,
        reason: msg,
        mappingType: 'error',
        errorMessage: msg,
      });
    }
  });

  // Sort resolved items deterministically: destination path, then missing/errors
  resolvedItems.sort((a, b) =>
    a.destinationRelativePath.localeCompare(b.destinationRelativePath, undefined, {
      sensitivity: 'base',
    })
  );

  const allItems = [...resolvedItems, ...items];

  logs.push(
    makeLog(
      'INFO',
      `Scan complete: ${newFiles} new, ${filesToReplace} to replace, ${identicalFiles} skipped/identical, ${missingFoldersSkipped} missing skipped, ${duplicateDestinationFiles} conflicts, ${errors} errors`
    )
  );

  return {
    items: allItems,
    summary: {
      totalSources: enabledSources.length,
      newFiles,
      filesToReplace,
      identicalFiles,
      missingFoldersSkipped,
      duplicateDestinationFiles,
      errors,
      totalOperations: newFiles + filesToReplace,
      scannedAt: Date.now(),
    },
    logs,
  };
}
