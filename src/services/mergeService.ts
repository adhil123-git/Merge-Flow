import type {
  BackupDirectory,
  DestinationDirectory,
  ExecutionLogEntry,
  MergePlanItem,
  MergeProgressState,
  SourceDirectory,
} from '@/types/mergeflow';
import { generateId } from '@/utils/pathValidation';
import {
  backupDestinationFile,
  createBackupSessionFolder,
} from '@/services/backupService';
import { computeSha256 } from '@/services/comparisonService';
import {
  ensureDirectoryPermission,
  getFileByRelativePath,
  writeFileContent,
} from '@/services/fileSystemService';

export interface ExecuteMergeParams {
  planItems: MergePlanItem[];
  sources: SourceDirectory[];
  destination: DestinationDirectory;
  backupDirectory: BackupDirectory | null;
  backupBeforeReplacing: boolean;
  abortSignal: AbortSignal;
  onProgress: (progress: MergeProgressState) => void;
  onLog: (entry: ExecutionLogEntry) => void;
}

function logEntry(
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

export async function executeMergePlan(
  params: ExecuteMergeParams
): Promise<MergeProgressState> {
  const {
    planItems,
    sources,
    destination,
    backupDirectory,
    backupBeforeReplacing,
    abortSignal,
    onProgress,
    onLog,
  } = params;

  if (!destination.handle) {
    throw new Error('Destination directory is not selected.');
  }

  const actionableItems = planItems.filter(
    (item) =>
      item.included &&
      (item.executionAction === 'copy' || item.executionAction === 'replace') &&
      item.sourceHandle
  );

  // Check permissions before modifying anything
  const destGranted = await ensureDirectoryPermission(
    destination.handle,
    'readwrite'
  );
  if (!destGranted) {
    throw new Error(
      'Write permission was denied for the destination directory.'
    );
  }

  const involvedSourceIds = new Set(actionableItems.map((i) => i.sourceId));
  for (const source of sources) {
    if (involvedSourceIds.has(source.id) && source.handle) {
      const ok = await ensureDirectoryPermission(source.handle, 'read');
      if (!ok) {
        throw new Error(
          `Read permission was denied for source "${source.alias}".`
        );
      }
    }
  }

  const hasReplacements = actionableItems.some(
    (i) => i.executionAction === 'replace'
  );

  let backupSessionDir: FileSystemDirectoryHandle | null = null;
  let backupFolderName: string | undefined;

  if (backupBeforeReplacing && hasReplacements) {
    if (!backupDirectory?.handle) {
      throw new Error(
        'Backup before replacing is enabled, but no backup directory is selected.'
      );
    }
    const backupGranted = await ensureDirectoryPermission(
      backupDirectory.handle,
      'readwrite'
    );
    if (!backupGranted) {
      throw new Error(
        'Read/write permission was denied for the backup directory.'
      );
    }

    const session = await createBackupSessionFolder(backupDirectory.handle);
    backupSessionDir = session.dirHandle;
    backupFolderName = session.folderName;
    onLog(
      logEntry(
        'BACKUP',
        `Created backup folder "${backupDirectory.folderName}/${backupFolderName}"`
      )
    );
  }

  const backedUpKeys = new Set<string>();
  const totalFiles = actionableItems.length;
  let processedFiles = 0;
  let copiedFiles = 0;
  let replacedFiles = 0;
  let skippedFiles = planItems.filter((i) => !i.included).length;
  let failedFiles = 0;
  let lastLoggedSource = '';

  const emitProgress = (
    status: MergeProgressState['status'],
    currentSource: string,
    currentFilename: string
  ): MergeProgressState => {
    const percentage =
      totalFiles === 0 ? 100 : Math.round((processedFiles / totalFiles) * 100);
    const state: MergeProgressState = {
      status,
      percentage,
      currentSource,
      currentFilename,
      totalFiles,
      processedFiles,
      copiedFiles,
      replacedFiles,
      skippedFiles,
      failedFiles,
      backupFolderName,
    };
    onProgress(state);
    return state;
  };

  onLog(
    logEntry(
      'INFO',
      `Starting merge execution for ${totalFiles} selected operation(s)...`
    )
  );
  emitProgress('running', '', '');

  for (const item of actionableItems) {
    if (abortSignal.aborted) {
      onLog(
        logEntry(
          'WARN',
          'Merge cancelled by user. Remaining operations were stopped; previously written files were not rolled back.'
        )
      );
      return emitProgress('cancelled', item.sourceAlias, item.sourceFileName);
    }

    if (item.sourceAlias !== lastLoggedSource) {
      lastLoggedSource = item.sourceAlias;
      onLog(logEntry('INFO', `Processing ${item.sourceAlias}`));
    }

    emitProgress('running', item.sourceAlias, item.sourceFileName);

    try {
      if (!item.sourceHandle) {
        throw new Error('Missing source file handle.');
      }

      // Revalidate source file hasn't changed unexpectedly since scan
      const sourceFile = await item.sourceHandle.getFile();
      if (
        typeof item.sourceSize === 'number' &&
        sourceFile.size !== item.sourceSize
      ) {
        onLog(
          logEntry(
            'WARN',
            `Source file "${item.sourceRelativePath}" size changed since scan (${item.sourceSize} B -> ${sourceFile.size} B); using latest source content.`
          )
        );
      }

      // Revalidate destination state
      const currentDest = await getFileByRelativePath(
        destination.handle,
        item.destinationRelativePath
      );

      if (item.executionAction === 'replace') {
        if (backupBeforeReplacing && currentDest) {
          if (!backupSessionDir) {
            throw new Error('Backup session folder is unavailable.');
          }
          try {
            const didBackup = await backupDestinationFile(
              backupSessionDir,
              item.destinationRelativePath,
              currentDest.fileHandle,
              backedUpKeys
            );
            if (didBackup) {
              onLog(
                logEntry('BACKUP', `Backed up ${item.destinationRelativePath}`)
              );
            }
          } catch (backupErr) {
            const backupMsg =
              backupErr instanceof Error
                ? backupErr.message
                : 'Unknown backup failure';
            throw new Error(
              `Backup failed for "${item.destinationRelativePath}" (${backupMsg}). Destination file was NOT replaced.`
            );
          }
        }
      } else if (item.executionAction === 'copy' && currentDest) {
        // Re-check if destination appeared after scan
        if (backupBeforeReplacing && backupSessionDir) {
          await backupDestinationFile(
            backupSessionDir,
            item.destinationRelativePath,
            currentDest.fileHandle,
            backedUpKeys
          );
        }
      }

      // Write file to destination
      const writtenHandle = await writeFileContent(
        destination.handle,
        item.destinationRelativePath,
        sourceFile
      );

      // Verify written file
      const writtenFile = await writtenHandle.getFile();
      if (writtenFile.size !== sourceFile.size) {
        throw new Error(
          `Verification failed for "${item.destinationRelativePath}": expected ${sourceFile.size} B, got ${writtenFile.size} B.`
        );
      }

      // For files <= 25 MB, also verify SHA-256 integrity after write
      if (sourceFile.size <= 25 * 1024 * 1024) {
        const expectedHash = item.sourceHash ?? (await computeSha256(sourceFile));
        const actualHash = await computeSha256(writtenFile);
        if (expectedHash !== actualHash) {
          throw new Error(
            `Checksum verification failed after writing "${item.destinationRelativePath}".`
          );
        }
      }

      if (item.executionAction === 'copy') {
        copiedFiles += 1;
        onLog(
          logEntry(
            'COPY',
            item.mappingType === 'file'
              ? `${item.sourceRelativePath} -> ${item.destinationRelativePath}`
              : item.destinationRelativePath
          )
        );
      } else {
        replacedFiles += 1;
        onLog(
          logEntry(
            'REPLACE',
            item.mappingType === 'file'
              ? `${item.sourceRelativePath} -> ${item.destinationRelativePath}`
              : item.destinationRelativePath
          )
        );
      }
    } catch (err) {
      failedFiles += 1;
      const msg = err instanceof Error ? err.message : 'Unknown write error';
      onLog(
        logEntry('ERROR', `${item.destinationRelativePath}: ${msg}`)
      );
    } finally {
      processedFiles += 1;
      emitProgress('running', item.sourceAlias, item.sourceFileName);
    }
  }

  // Log skipped missing folders from plan summary for completeness
  const missingItems = planItems.filter((i) => i.action === 'missing_folder');
  if (missingItems.length > 0) {
    onLog(
      logEntry(
        'SKIP',
        `${missingItems.length} missing source folder/file mapping(s) skipped.`
      )
    );
  }

  if (failedFiles > 0) {
    onLog(
      logEntry(
        'WARN',
        `Merge completed with errors: ${copiedFiles} copied, ${replacedFiles} replaced, ${skippedFiles} skipped, ${failedFiles} failed.`
      )
    );
    return emitProgress('completed_with_errors', '', '');
  }

  onLog(
    logEntry(
      'SUCCESS',
      `Merge completed: ${copiedFiles} copied, ${replacedFiles} replaced, ${skippedFiles} skipped.`
    )
  );
  return emitProgress('completed', '', '');
}
