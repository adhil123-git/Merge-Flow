export type PermissionStateStatus =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'missing'
  | 'unsupported';

export interface SourceDirectory {
  id: string;
  alias: string;
  folderName: string;
  handle: FileSystemDirectoryHandle | null;
  enabled: boolean;
  order: number;
  permissionStatus: PermissionStateStatus;
  fileCount: number;
  subfolderCount: number;
  topLevelFolders: string[];
  detectedFiles: string[];
  lastScannedAt?: number;
  error?: string;
}

export interface DestinationDirectory {
  folderName: string;
  handle: FileSystemDirectoryHandle | null;
  permissionStatus: PermissionStateStatus;
  topLevelFolders: string[];
  detectedFiles: string[];
  error?: string;
}

export interface BackupDirectory {
  folderName: string;
  handle: FileSystemDirectoryHandle | null;
  permissionStatus: PermissionStateStatus;
  error?: string;
}

export interface FolderMapping {
  id: string;
  fromFolder: string;
  toFolder: string;
  enabled: boolean;
}

export interface FileMapping {
  id: string;
  sourceId: string;
  fromFile: string;
  toFile: string;
  enabled: boolean;
}

export interface MergeOptionsConfig {
  copyNewFiles: boolean;
  replaceExistingFiles: boolean;
  skipIdenticalFiles: boolean;
  includeSubfolders: boolean;
  backupBeforeReplacing: boolean;
}

export type PreviewAction =
  | 'copy'
  | 'replace'
  | 'skip'
  | 'missing_folder'
  | 'conflict'
  | 'error';

export type ExecutionAction = 'copy' | 'replace' | 'skip' | 'none';

export interface ConflictSourceInfo {
  sourceId: string;
  sourceAlias: string;
  sourceRelativePath: string;
  sourceOrder: number;
}

export interface MergePlanItem {
  id: string;
  sourceId: string;
  sourceAlias: string;
  sourceOrder: number;
  sourceHandle?: FileSystemFileHandle;
  sourceFileName: string;
  sourceRelativePath: string;
  destinationRelativePath: string;
  destinationFolder: string;
  destinationHandle?: FileSystemFileHandle;
  action: PreviewAction;
  executionAction: ExecutionAction;
  included: boolean;
  reason: string;
  sourceSize?: number;
  sourceLastModified?: number;
  destinationSize?: number;
  sourceHash?: string;
  destinationHash?: string;
  mappingType: 'folder' | 'file' | 'missing_folder' | 'missing_file' | 'error';
  hasConflict?: boolean;
  conflictSources?: ConflictSourceInfo[];
  winningSourceAlias?: string;
  errorMessage?: string;
}

export interface ScanSummary {
  totalSources: number;
  newFiles: number;
  filesToReplace: number;
  identicalFiles: number;
  missingFoldersSkipped: number;
  duplicateDestinationFiles: number;
  errors: number;
  totalOperations: number;
  scannedAt: number;
}

export type ExecutionLogLevel =
  | 'INFO'
  | 'COPY'
  | 'REPLACE'
  | 'SKIP'
  | 'BACKUP'
  | 'WARN'
  | 'ERROR'
  | 'SUCCESS';

export interface ExecutionLogEntry {
  id: string;
  timestamp: number;
  level: ExecutionLogLevel;
  message: string;
}

export type MergeStatus =
  | 'idle'
  | 'running'
  | 'completed'
  | 'completed_with_errors'
  | 'cancelled';

export interface MergeProgressState {
  status: MergeStatus;
  percentage: number;
  currentSource: string;
  currentFilename: string;
  totalFiles: number;
  processedFiles: number;
  copiedFiles: number;
  replacedFiles: number;
  skippedFiles: number;
  failedFiles: number;
  backupFolderName?: string;
}

export interface SavedSourceRecord {
  id: string;
  alias: string;
  folderName: string;
  enabled: boolean;
  order: number;
  handle?: FileSystemDirectoryHandle | null;
}

export interface SavedDirectoryRecord {
  folderName: string;
  handle?: FileSystemDirectoryHandle | null;
}

export interface SavedConfiguration {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  sources: SavedSourceRecord[];
  destination: SavedDirectoryRecord | null;
  backupDirectory: SavedDirectoryRecord | null;
  folderMappings: FolderMapping[];
  fileMappings: FileMapping[];
  mergeOptions: MergeOptionsConfig;
}

export interface ExportedConfiguration {
  version: 1;
  exportedAt: string;
  name: string;
  sources: Array<{
    id: string;
    alias: string;
    folderName: string;
    enabled: boolean;
    order: number;
  }>;
  destination: { folderName: string } | null;
  backupDirectory: { folderName: string } | null;
  folderMappings: FolderMapping[];
  fileMappings: FileMapping[];
  mergeOptions: MergeOptionsConfig;
}

export interface UIPreferences {
  selectedConfigId: string | null;
  collapsedSections: Record<string, boolean>;
}

export interface BrowserCompatibilityResult {
  supported: boolean;
  isSecureContext: boolean;
  hasDirectoryPicker: boolean;
  hasWebCrypto: boolean;
  hasIndexedDB: boolean;
  reasons: string[];
}
