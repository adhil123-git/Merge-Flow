import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FolderSearch,
  Play,
  Save,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  BackupDirectory,
  DestinationDirectory,
  ExecutionLogEntry,
  FileMapping,
  FolderMapping,
  MergeOptionsConfig,
  MergePlanItem,
  MergeProgressState,
  SavedConfiguration,
  ScanSummary,
  SourceDirectory,
} from '@/types/mergeflow';
import { checkBrowserCompatibility } from '@/utils/browserSupport';
import { generateId } from '@/utils/pathValidation';
import {
  checkHandleRelationship,
  extractDroppedDirectoryHandles,
  pickDirectory,
  queryDirectoryPermission,
  requestDirectoryPermission,
} from '@/services/fileSystemService';
import { inspectDirectorySummary } from '@/services/directoryScanner';
import {
  buildAutoFolderMappings,
  buildMergePlan,
} from '@/services/mappingService';
import { executeMergePlan } from '@/services/mergeService';
import {
  DEFAULT_MERGE_OPTIONS,
  deleteConfiguration,
  exportConfigurationToJson,
  getAllConfigurations,
  loadExecutionLogs,
  loadUIPreferences,
  loadWorkingDraft,
  parseImportedConfiguration,
  saveCollapsedSections,
  saveConfiguration,
  saveExecutionLogs,
  saveSelectedConfigId,
  saveWorkingDraft,
} from '@/services/storageService';
import { Header } from '@/components/Header';
import {
  ManageConfigsDialog,
  SaveConfigDialog,
} from '@/components/ConfigurationManager';
import { SourceDirectoryList } from '@/components/SourceDirectoryList';
import { DestinationSelector } from '@/components/DestinationSelector';
import { FolderMappingTable } from '@/components/FolderMappingTable';
import { FileMappingTable } from '@/components/FileMappingTable';
import { MergeOptions } from '@/components/MergeOptions';
import { MergePreview } from '@/components/MergePreview';
import { FileComparison } from '@/components/FileComparison';
import { MergeProgress } from '@/components/MergeProgress';
import { ExecutionLogs } from '@/components/ExecutionLogs';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const INITIAL_PROGRESS: MergeProgressState = {
  status: 'idle',
  percentage: 0,
  currentSource: '',
  currentFilename: '',
  totalFiles: 0,
  processedFiles: 0,
  copiedFiles: 0,
  replacedFiles: 0,
  skippedFiles: 0,
  failedFiles: 0,
};

interface BannerMessage {
  type: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

export function App() {
  const browserSupport = useMemo(() => checkBrowserCompatibility(), []);

  const [hydrated, setHydrated] = useState(false);
  const [configurations, setConfigurations] = useState<SavedConfiguration[]>([]);
  const [selectedConfigId, setSelectedConfigId] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [sources, setSources] = useState<SourceDirectory[]>([]);
  const [destination, setDestination] = useState<DestinationDirectory | null>(
    null
  );
  const [backupDirectory, setBackupDirectory] =
    useState<BackupDirectory | null>(null);
  const [folderMappings, setFolderMappings] = useState<FolderMapping[]>([]);
  const [fileMappings, setFileMappings] = useState<FileMapping[]>([]);
  const [mergeOptions, setMergeOptions] = useState<MergeOptionsConfig>(
    DEFAULT_MERGE_OPTIONS
  );

  const [banner, setBanner] = useState<BannerMessage | null>(null);

  // Scan & preview state
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatusText, setScanStatusText] = useState('');
  const [planItems, setPlanItems] = useState<MergePlanItem[]>([]);
  const [scanSummary, setScanSummary] = useState<ScanSummary | null>(null);
  const [isScanStale, setIsScanStale] = useState(false);

  // Execution state
  const [progress, setProgress] = useState<MergeProgressState>(INITIAL_PROGRESS);
  const [logs, setLogs] = useState<ExecutionLogEntry[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Dialogs
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [manageDialogOpen, setManageDialogOpen] = useState(false);
  const [confirmMergeOpen, setConfirmMergeOpen] = useState(false);
  const [compareItem, setCompareItem] = useState<MergePlanItem | null>(null);

  const isMerging = progress.status === 'running';
  const isBusy = isScanning || isMerging;

  const markConfigModified = useCallback(() => {
    setHasUnsavedChanges(true);
    setIsScanStale(true);
  }, []);

  const appendLog = useCallback((entry: ExecutionLogEntry) => {
    setLogs((prev) => [...prev.slice(-1999), entry]);
  }, []);

  const hydrateConfigIntoWorkspace = useCallback(
    async (cfg: {
      sources: SavedConfiguration['sources'];
      destination: SavedConfiguration['destination'];
      backupDirectory: SavedConfiguration['backupDirectory'];
      folderMappings: FolderMapping[];
      fileMappings: FileMapping[];
      mergeOptions: MergeOptionsConfig;
    }) => {
      const restoredSources: SourceDirectory[] = await Promise.all(
        [...cfg.sources]
          .sort((a, b) => a.order - b.order)
          .map(async (s, idx) => {
            const handle = s.handle ?? null;
            const perm = await queryDirectoryPermission(handle, 'read');
            let fileCount = 0;
            let subfolderCount = 0;
            let topLevelFolders: string[] = [];
            let detectedFiles: string[] = [];
            if (handle && perm === 'granted') {
              try {
                const summary = await inspectDirectorySummary(handle);
                fileCount = summary.fileCount;
                subfolderCount = summary.subfolderCount;
                topLevelFolders = summary.topLevelFolders;
                detectedFiles = summary.detectedFiles;
              } catch {
                // Handle inspection failure gracefully
              }
            }
            return {
              id: s.id,
              alias: s.alias,
              folderName: s.folderName,
              handle,
              enabled: s.enabled,
              order: idx,
              permissionStatus: perm,
              fileCount,
              subfolderCount,
              topLevelFolders,
              detectedFiles,
            };
          })
      );

      let restoredDest: DestinationDirectory | null = null;
      if (cfg.destination) {
        const handle = cfg.destination.handle ?? null;
        const perm = await queryDirectoryPermission(handle, 'readwrite');
        let topLevelFolders: string[] = [];
        let detectedFiles: string[] = [];
        if (handle && perm === 'granted') {
          try {
            const summary = await inspectDirectorySummary(handle);
            topLevelFolders = summary.topLevelFolders;
            detectedFiles = summary.detectedFiles;
          } catch {
            // Ignore inspection failures
          }
        }
        restoredDest = {
          folderName: cfg.destination.folderName,
          handle,
          permissionStatus: perm,
          topLevelFolders,
          detectedFiles,
        };
      }

      let restoredBackup: BackupDirectory | null = null;
      if (cfg.backupDirectory) {
        const handle = cfg.backupDirectory.handle ?? null;
        const perm = await queryDirectoryPermission(handle, 'readwrite');
        restoredBackup = {
          folderName: cfg.backupDirectory.folderName,
          handle,
          permissionStatus: perm,
        };
      }

      setSources(restoredSources);
      setDestination(restoredDest);
      setBackupDirectory(restoredBackup);
      setFolderMappings(cfg.folderMappings);
      setFileMappings(cfg.fileMappings);
      setMergeOptions({ ...DEFAULT_MERGE_OPTIONS, ...cfg.mergeOptions });
      setPlanItems([]);
      setScanSummary(null);
      setIsScanStale(false);
    },
    []
  );

  // Initial load from LocalStorage + IndexedDB
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const prefs = loadUIPreferences();
        if (!active) return;
        setCollapsedSections(prefs.collapsedSections);

        const [allConfigs, savedLogs, draft] = await Promise.all([
          getAllConfigurations(),
          loadExecutionLogs(),
          loadWorkingDraft(),
        ]);

        if (!active) return;
        setConfigurations(allConfigs);
        setLogs(savedLogs);

        const matchedConfig = prefs.selectedConfigId
          ? allConfigs.find((c) => c.id === prefs.selectedConfigId) ?? null
          : null;

        if (matchedConfig) {
          setSelectedConfigId(matchedConfig.id);
          await hydrateConfigIntoWorkspace(matchedConfig);
          setHasUnsavedChanges(false);
        } else if (draft) {
          setSelectedConfigId(null);
          saveSelectedConfigId(null);
          await hydrateConfigIntoWorkspace(draft);
        }
      } catch (err) {
        if (active) {
          setBanner({
            type: 'warning',
            text:
              err instanceof Error
                ? `Could not restore previous session: ${err.message}`
                : 'Could not restore previous session from IndexedDB.',
          });
        }
      } finally {
        if (active) {
          setHydrated(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [hydrateConfigIntoWorkspace]);

  // Persist working draft automatically
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      saveWorkingDraft({
        sources: sources.map((s) => ({
          id: s.id,
          alias: s.alias,
          folderName: s.folderName,
          enabled: s.enabled,
          order: s.order,
          handle: s.handle,
        })),
        destination: destination
          ? { folderName: destination.folderName, handle: destination.handle }
          : null,
        backupDirectory: backupDirectory
          ? {
              folderName: backupDirectory.folderName,
              handle: backupDirectory.handle,
            }
          : null,
        folderMappings,
        fileMappings,
        mergeOptions,
      }).catch(() => {
        // Ignore background draft persistence failures
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [
    hydrated,
    sources,
    destination,
    backupDirectory,
    folderMappings,
    fileMappings,
    mergeOptions,
  ]);

  // Persist execution logs
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      saveExecutionLogs(logs).catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
  }, [hydrated, logs]);

  const toggleSection = (sectionKey: string) => {
    setCollapsedSections((prev) => {
      const next = { ...prev, [sectionKey]: !prev[sectionKey] };
      saveCollapsedSections(next);
      return next;
    });
  };

  // Validate handle against destination/backup/sources
  const validateSourceHandleSafe = useCallback(
    async (
      handle: FileSystemDirectoryHandle,
      ignoreSourceId?: string
    ): Promise<string | null> => {
      if (destination?.handle) {
        const rel = await checkHandleRelationship(handle, destination.handle);
        if (rel !== 'disjoint') {
          return 'Source directory cannot be the same as or overlap with the destination directory.';
        }
      }
      if (backupDirectory?.handle) {
        const rel = await checkHandleRelationship(handle, backupDirectory.handle);
        if (rel !== 'disjoint') {
          return 'Source directory cannot be the same as or overlap with the backup directory.';
        }
      }
      for (const existing of sources) {
        if (existing.id === ignoreSourceId || !existing.handle) continue;
        const rel = await checkHandleRelationship(handle, existing.handle);
        if (rel === 'same') {
          return `Folder "${handle.name}" is already added as "${existing.alias}".`;
        }
      }
      return null;
    },
    [destination, backupDirectory, sources]
  );

  const buildSourceFromHandle = async (
    handle: FileSystemDirectoryHandle,
    order: number,
    existingId?: string,
    existingAlias?: string
  ): Promise<SourceDirectory> => {
    const perm = await queryDirectoryPermission(handle, 'read');
    let fileCount = 0;
    let subfolderCount = 0;
    let topLevelFolders: string[] = [];
    let detectedFiles: string[] = [];
    let error: string | undefined;

    if (perm === 'granted') {
      try {
        const summary = await inspectDirectorySummary(handle);
        fileCount = summary.fileCount;
        subfolderCount = summary.subfolderCount;
        topLevelFolders = summary.topLevelFolders;
        detectedFiles = summary.detectedFiles;
      } catch (err) {
        error =
          err instanceof Error ? err.message : 'Unable to scan folder contents.';
      }
    }

    return {
      id: existingId ?? generateId(),
      alias: existingAlias ?? handle.name,
      folderName: handle.name,
      handle,
      enabled: true,
      order,
      permissionStatus: perm,
      fileCount,
      subfolderCount,
      topLevelFolders,
      detectedFiles,
      lastScannedAt: Date.now(),
      error,
    };
  };

  const handleAddSourceFolder = async () => {
    if (!browserSupport.supported) return;
    try {
      const handle = await pickDirectory('read');
      const overlapError = await validateSourceHandleSafe(handle);
      if (overlapError) {
        setBanner({ type: 'error', text: overlapError });
        return;
      }
      const newSource = await buildSourceFromHandle(handle, sources.length);
      setSources((prev) => [...prev, newSource]);
      markConfigModified();
      setBanner(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to select source folder.',
      });
    }
  };

  const handleDropSourceFolders = async (dataTransfer: DataTransfer) => {
    if (!browserSupport.supported) return;
    const handles = await extractDroppedDirectoryHandles(dataTransfer);
    if (handles.length === 0) {
      setBanner({
        type: 'warning',
        text: 'No folders detected in drop. Use Add Folder or drop folders from desktop Explorer.',
      });
      return;
    }

    const added: SourceDirectory[] = [];
    for (const handle of handles) {
      const perm = await requestDirectoryPermission(handle, 'read');
      if (perm !== 'granted') {
        setBanner({
          type: 'warning',
          text: `Read permission not granted for dropped folder "${handle.name}".`,
        });
        continue;
      }
      const overlapError = await validateSourceHandleSafe(handle);
      if (overlapError) {
        setBanner({ type: 'error', text: overlapError });
        continue;
      }
      const item = await buildSourceFromHandle(
        handle,
        sources.length + added.length
      );
      added.push(item);
    }

    if (added.length > 0) {
      setSources((prev) => [...prev, ...added]);
      markConfigModified();
    }
  };

  const handleChangeSourceFolder = async (sourceId: string) => {
    if (!browserSupport.supported) return;
    const existing = sources.find((s) => s.id === sourceId);
    if (!existing) return;

    try {
      const handle = await pickDirectory('read');
      const overlapError = await validateSourceHandleSafe(handle, sourceId);
      if (overlapError) {
        setBanner({ type: 'error', text: overlapError });
        return;
      }
      // Preserve stable sourceId, alias, enabled state, and order
      const updated = await buildSourceFromHandle(
        handle,
        existing.order,
        existing.id,
        existing.alias
      );
      updated.enabled = existing.enabled;

      setSources((prev) =>
        prev.map((s) => (s.id === sourceId ? updated : s))
      );
      markConfigModified();
      setBanner(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to change source folder.',
      });
    }
  };

  const handleRemoveSource = (sourceId: string) => {
    setSources((prev) =>
      prev
        .filter((s) => s.id !== sourceId)
        .map((s, idx) => ({ ...s, order: idx }))
    );
    markConfigModified();
  };

  const handleToggleSourceEnabled = (sourceId: string, enabled: boolean) => {
    setSources((prev) =>
      prev.map((s) => (s.id === sourceId ? { ...s, enabled } : s))
    );
    markConfigModified();
  };

  const handleRenameSourceAlias = (sourceId: string, alias: string) => {
    setSources((prev) =>
      prev.map((s) => (s.id === sourceId ? { ...s, alias } : s))
    );
    markConfigModified();
  };

  const handleReorderSources = (fromIndex: number, toIndex: number) => {
    setSources((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next.map((s, idx) => ({ ...s, order: idx }));
    });
    markConfigModified();
  };

  const handleRefreshSource = async (sourceId: string) => {
    const src = sources.find((s) => s.id === sourceId);
    if (!src?.handle) return;
    const updated = await buildSourceFromHandle(
      src.handle,
      src.order,
      src.id,
      src.alias
    );
    updated.enabled = src.enabled;
    setSources((prev) => prev.map((s) => (s.id === sourceId ? updated : s)));
    setIsScanStale(true);
  };

  const handleGrantSourceAccess = async (sourceId: string) => {
    const src = sources.find((s) => s.id === sourceId);
    if (!src?.handle) return;
    const perm = await requestDirectoryPermission(src.handle, 'read');
    if (perm === 'granted') {
      await handleRefreshSource(sourceId);
      setBanner(null);
    } else {
      setSources((prev) =>
        prev.map((s) =>
          s.id === sourceId ? { ...s, permissionStatus: perm } : s
        )
      );
      setBanner({
        type: 'warning',
        text: `Read permission was not granted for "${src.alias}".`,
      });
    }
  };

  const applyDestinationHandle = async (handle: FileSystemDirectoryHandle) => {
    for (const src of sources) {
      if (!src.handle) continue;
      const rel = await checkHandleRelationship(handle, src.handle);
      if (rel !== 'disjoint') {
        setBanner({
          type: 'error',
          text: `Destination folder cannot be the same as or overlap with source "${src.alias}".`,
        });
        return;
      }
    }
    if (backupDirectory?.handle) {
      const rel = await checkHandleRelationship(handle, backupDirectory.handle);
      if (rel !== 'disjoint') {
        setBanner({
          type: 'error',
          text: 'Destination folder cannot overlap with the backup directory.',
        });
        return;
      }
    }

    const perm = await queryDirectoryPermission(handle, 'readwrite');
    let topLevelFolders: string[] = [];
    let detectedFiles: string[] = [];
    let error: string | undefined;

    if (perm === 'granted') {
      try {
        const summary = await inspectDirectorySummary(handle);
        topLevelFolders = summary.topLevelFolders;
        detectedFiles = summary.detectedFiles;
      } catch (err) {
        error =
          err instanceof Error
            ? err.message
            : 'Unable to inspect destination directory.';
      }
    }

    setDestination({
      folderName: handle.name,
      handle,
      permissionStatus: perm,
      topLevelFolders,
      detectedFiles,
      error,
    });
    markConfigModified();
    setBanner(null);
  };

  const handleSelectDestination = async () => {
    if (!browserSupport.supported) return;
    try {
      const handle = await pickDirectory('readwrite');
      await applyDestinationHandle(handle);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to select destination folder.',
      });
    }
  };

  const handleDropDestination = async (dataTransfer: DataTransfer) => {
    if (!browserSupport.supported) return;
    const handles = await extractDroppedDirectoryHandles(dataTransfer);
    if (handles.length === 0) return;
    const handle = handles[0];
    const perm = await requestDirectoryPermission(handle, 'readwrite');
    if (perm !== 'granted') {
      setBanner({
        type: 'warning',
        text: `Read/write permission was not granted for "${handle.name}".`,
      });
      return;
    }
    await applyDestinationHandle(handle);
  };

  const handleRefreshDestination = async () => {
    if (!destination?.handle) return;
    await applyDestinationHandle(destination.handle);
  };

  const handleGrantDestinationAccess = async () => {
    if (!destination?.handle) return;
    const perm = await requestDirectoryPermission(
      destination.handle,
      'readwrite'
    );
    if (perm === 'granted') {
      await applyDestinationHandle(destination.handle);
    } else {
      setDestination((prev) =>
        prev ? { ...prev, permissionStatus: perm } : prev
      );
      setBanner({
        type: 'warning',
        text: 'Read/write permission was not granted for the destination folder.',
      });
    }
  };

  const handleSelectBackupDirectory = async () => {
    if (!browserSupport.supported) return;
    try {
      const handle = await pickDirectory('readwrite');
      if (destination?.handle) {
        const rel = await checkHandleRelationship(handle, destination.handle);
        if (rel !== 'disjoint') {
          setBanner({
            type: 'error',
            text: 'Backup directory must be separate from the destination directory.',
          });
          return;
        }
      }
      for (const src of sources) {
        if (!src.handle) continue;
        const rel = await checkHandleRelationship(handle, src.handle);
        if (rel !== 'disjoint') {
          setBanner({
            type: 'error',
            text: `Backup directory cannot overlap with source "${src.alias}".`,
          });
          return;
        }
      }

      const perm = await queryDirectoryPermission(handle, 'readwrite');
      setBackupDirectory({
        folderName: handle.name,
        handle,
        permissionStatus: perm,
      });
      markConfigModified();
      setBanner(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to select backup folder.',
      });
    }
  };

  const handleGrantBackupAccess = async () => {
    if (!backupDirectory?.handle) return;
    const perm = await requestDirectoryPermission(
      backupDirectory.handle,
      'readwrite'
    );
    setBackupDirectory((prev) =>
      prev ? { ...prev, permissionStatus: perm } : prev
    );
  };

  // Folder mapping handlers
  const handleAddFolderMapping = (fromFolder: string, toFolder: string) => {
    setFolderMappings((prev) => [
      ...prev,
      { id: generateId(), fromFolder, toFolder, enabled: true },
    ]);
    markConfigModified();
  };

  const handleUpdateFolderMapping = (
    id: string,
    fromFolder: string,
    toFolder: string
  ) => {
    setFolderMappings((prev) =>
      prev.map((m) => (m.id === id ? { ...m, fromFolder, toFolder } : m))
    );
    markConfigModified();
  };

  const handleDeleteFolderMapping = (id: string) => {
    setFolderMappings((prev) => prev.filter((m) => m.id !== id));
    markConfigModified();
  };

  const handleToggleFolderMapping = (id: string, enabled: boolean) => {
    setFolderMappings((prev) =>
      prev.map((m) => (m.id === id ? { ...m, enabled } : m))
    );
    markConfigModified();
  };

  const handleAutoMapFolders = () => {
    const next = buildAutoFolderMappings(sources, folderMappings);
    const addedCount = next.length - folderMappings.length;
    setFolderMappings(next);
    if (addedCount > 0) {
      markConfigModified();
      setBanner({
        type: 'success',
        text: `Auto-mapped ${addedCount} matching folder(s) from selected sources.`,
      });
    } else {
      setBanner({
        type: 'info',
        text: 'All detected source subfolders are already mapped.',
      });
    }
  };

  // File mapping handlers
  const handleAddFileMapping = (
    sourceId: string,
    fromFile: string,
    toFile: string
  ) => {
    setFileMappings((prev) => [
      ...prev,
      { id: generateId(), sourceId, fromFile, toFile, enabled: true },
    ]);
    markConfigModified();
  };

  const handleUpdateFileMapping = (
    id: string,
    sourceId: string,
    fromFile: string,
    toFile: string
  ) => {
    setFileMappings((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, sourceId, fromFile, toFile } : m
      )
    );
    markConfigModified();
  };

  const handleDeleteFileMapping = (id: string) => {
    setFileMappings((prev) => prev.filter((m) => m.id !== id));
    markConfigModified();
  };

  const handleToggleFileMapping = (id: string, enabled: boolean) => {
    setFileMappings((prev) =>
      prev.map((m) => (m.id === id ? { ...m, enabled } : m))
    );
    markConfigModified();
  };

  // Configuration persistence actions
  const buildConfigPayload = (
    id: string,
    name: string,
    createdAt: number
  ): SavedConfiguration => ({
    id,
    name,
    createdAt,
    updatedAt: Date.now(),
    sources: sources.map((s) => ({
      id: s.id,
      alias: s.alias,
      folderName: s.folderName,
      enabled: s.enabled,
      order: s.order,
      handle: s.handle,
    })),
    destination: destination
      ? { folderName: destination.folderName, handle: destination.handle }
      : null,
    backupDirectory: backupDirectory
      ? {
          folderName: backupDirectory.folderName,
          handle: backupDirectory.handle,
        }
      : null,
    folderMappings,
    fileMappings,
    mergeOptions,
  });

  const handleSaveNewConfig = async (name: string) => {
    const id = generateId();
    const payload = buildConfigPayload(id, name, Date.now());
    const saved = await saveConfiguration(payload);
    setConfigurations((prev) => [saved, ...prev]);
    setSelectedConfigId(saved.id);
    saveSelectedConfigId(saved.id);
    setHasUnsavedChanges(false);
    setBanner({
      type: 'success',
      text: `Saved configuration "${saved.name}".`,
    });
  };

  const handleQuickUpdateConfig = async () => {
    if (!selectedConfigId) return;
    const existing = configurations.find((c) => c.id === selectedConfigId);
    if (!existing) return;
    const payload = buildConfigPayload(
      existing.id,
      existing.name,
      existing.createdAt
    );
    const saved = await saveConfiguration(payload);
    setConfigurations((prev) =>
      prev.map((c) => (c.id === saved.id ? saved : c))
    );
    setHasUnsavedChanges(false);
    setBanner({
      type: 'success',
      text: `Updated configuration "${saved.name}".`,
    });
  };

  const handleSelectConfig = async (configId: string) => {
    if (!configId) {
      setSelectedConfigId(null);
      saveSelectedConfigId(null);
      return;
    }
    const target = configurations.find((c) => c.id === configId);
    if (!target) return;

    setSelectedConfigId(target.id);
    saveSelectedConfigId(target.id);
    await hydrateConfigIntoWorkspace(target);
    setHasUnsavedChanges(false);

    const needsReconnect =
      target.sources.some((s) => !s.handle) ||
      (target.destination && !target.destination.handle);
    if (needsReconnect) {
      setBanner({
        type: 'info',
        text: `Loaded "${target.name}". Some directories require reconnecting or granting browser access.`,
      });
    } else {
      setBanner({
        type: 'success',
        text: `Loaded configuration "${target.name}".`,
      });
    }
  };

  const handleRenameConfig = async (id: string, newName: string) => {
    const target = configurations.find((c) => c.id === id);
    if (!target) return;
    const updated = await saveConfiguration({ ...target, name: newName });
    setConfigurations((prev) =>
      prev.map((c) => (c.id === id ? updated : c))
    );
  };

  const handleDeleteConfig = async (id: string) => {
    await deleteConfiguration(id);
    setConfigurations((prev) => prev.filter((c) => c.id !== id));
    if (selectedConfigId === id) {
      setSelectedConfigId(null);
      saveSelectedConfigId(null);
    }
  };

  const handleExportConfig = () => {
    const active = selectedConfigId
      ? configurations.find((c) => c.id === selectedConfigId)
      : null;
    const payload = buildConfigPayload(
      active?.id ?? 'export',
      active?.name ?? 'MergeFlow Configuration',
      active?.createdAt ?? Date.now()
    );
    const json = exportConfigurationToJson(payload);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = payload.name
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-|-$/g, '');
    a.download = `${safeName || 'mergeflow-config'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportConfigFile = async (file: File) => {
    try {
      const text = await file.text();
      const imported = parseImportedConfiguration(text);
      const saved = await saveConfiguration(imported);
      setConfigurations((prev) => [saved, ...prev]);
      setSelectedConfigId(saved.id);
      saveSelectedConfigId(saved.id);
      await hydrateConfigIntoWorkspace(saved);
      setHasUnsavedChanges(false);
      setBanner({
        type: 'info',
        text: `Imported "${saved.name}". Please select/reconnect the local source, destination, and backup folders to grant browser access.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to import configuration file.',
      });
    }
  };

  // Scan & Preview
  const handleScanPreview = async () => {
    if (!browserSupport.supported || isBusy) return;
    if (!destination?.handle) {
      setBanner({
        type: 'warning',
        text: 'Please select a destination directory before scanning.',
      });
      return;
    }

    setIsScanning(true);
    setScanStatusText('Starting scan...');
    setBanner(null);

    try {
      const result = await buildMergePlan({
        sources,
        destination,
        folderMappings,
        fileMappings,
        mergeOptions,
        onProgress: (_count, text) => setScanStatusText(text),
      });

      setPlanItems(result.items);
      setScanSummary(result.summary);
      setIsScanStale(false);
      setLogs((prev) => [...prev, ...result.logs].slice(-2000));
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Scan failed.',
      });
    } finally {
      setIsScanning(false);
      setScanStatusText('');
    }
  };

  const handleToggleItemIncluded = (itemId: string, included: boolean) => {
    setPlanItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, included } : item))
    );
  };

  const handleSelectAllEligible = (selectAll: boolean) => {
    setPlanItems((prev) =>
      prev.map((item) =>
        item.executionAction === 'copy' || item.executionAction === 'replace'
          ? { ...item, included: selectAll }
          : item
      )
    );
  };

  const selectedOperations = useMemo(
    () =>
      planItems.filter(
        (i) =>
          i.included &&
          (i.executionAction === 'copy' || i.executionAction === 'replace')
      ),
    [planItems]
  );

  const selectedCopyCount = useMemo(
    () => selectedOperations.filter((i) => i.executionAction === 'copy').length,
    [selectedOperations]
  );

  const selectedReplaceCount = useMemo(
    () =>
      selectedOperations.filter((i) => i.executionAction === 'replace').length,
    [selectedOperations]
  );

  const canMerge =
    browserSupport.supported &&
    !isBusy &&
    Boolean(scanSummary) &&
    !isScanStale &&
    selectedOperations.length > 0 &&
    Boolean(destination?.handle);

  const handleRequestMerge = () => {
    if (!canMerge) return;

    if (
      mergeOptions.backupBeforeReplacing &&
      selectedReplaceCount > 0 &&
      !backupDirectory?.handle
    ) {
      setBanner({
        type: 'warning',
        text: 'Backup before replacing is enabled. Please select a local backup directory first.',
      });
      return;
    }

    setConfirmMergeOpen(true);
  };

  const handleExecuteMerge = async () => {
    if (!destination?.handle || isMerging) return;
    setConfirmMergeOpen(false);
    setBanner(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const finalProgress = await executeMergePlan({
        planItems,
        sources,
        destination,
        backupDirectory,
        backupBeforeReplacing: mergeOptions.backupBeforeReplacing,
        abortSignal: controller.signal,
        onProgress: (p) => setProgress(p),
        onLog: appendLog,
      });

      setProgress(finalProgress);

      if (finalProgress.status === 'completed') {
        setBanner({
          type: 'success',
          text: `Merge completed successfully (${finalProgress.copiedFiles} copied, ${finalProgress.replacedFiles} replaced).`,
        });
      } else if (finalProgress.status === 'completed_with_errors') {
        setBanner({
          type: 'warning',
          text: `Merge completed with ${finalProgress.failedFiles} error(s). Check the execution log below for details.`,
        });
      } else if (finalProgress.status === 'cancelled') {
        setBanner({
          type: 'warning',
          text: 'Merge was cancelled. Already written files were not rolled back.',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Merge execution failed.';
      appendLog({
        id: generateId(),
        timestamp: Date.now(),
        level: 'ERROR',
        message: msg,
      });
      setProgress((prev) => ({
        ...prev,
        status: 'completed_with_errors',
        failedFiles: prev.failedFiles + 1,
      }));
      setBanner({ type: 'error', text: msg });
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleCancelMerge = () => {
    abortControllerRef.current?.abort();
  };

  const enabledSourcesCount = sources.filter((s) => s.enabled).length;
  const enabledFolderMappingsCount = folderMappings.filter((m) => m.enabled).length;

  return (
    <div className="min-h-screen bg-[#F5F7FA] pb-24 text-[#172B4D]">
      <Header
        configurations={configurations}
        selectedConfigId={selectedConfigId}
        hasUnsavedChanges={hasUnsavedChanges}
        onSelectConfig={handleSelectConfig}
        onOpenSaveDialog={() => setSaveDialogOpen(true)}
        onQuickUpdateConfig={handleQuickUpdateConfig}
        onOpenManageDialog={() => setManageDialogOpen(true)}
        onImportConfigFile={handleImportConfigFile}
        onExportConfig={handleExportConfig}
      />

      <main className="mx-auto max-w-[1440px] space-y-4 px-4 py-4 sm:px-6">
        {!browserSupport.supported && (
          <div
            role="alert"
            className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B] shadow-sm"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-[#DC2626]">
                  Unsupported Browser or Context
                </h2>
                <p>
                  MergeFlow requires native local filesystem access via the File System Access API. Please open this application in desktop <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> over <strong>HTTPS</strong> or <strong>localhost</strong>.
                </p>
                <ul className="list-disc pl-4 text-[11px]">
                  {browserSupport.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {banner && (
          <div
            role="status"
            className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
              banner.type === 'error'
                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                : banner.type === 'warning'
                ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                : banner.type === 'success'
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                : 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'error' && <AlertCircle className="h-4 w-4 shrink-0" />}
              {banner.type === 'warning' && (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              {banner.type === 'success' && (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="rounded p-0.5 hover:bg-black/5"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <SourceDirectoryList
          sources={sources}
          collapsed={Boolean(collapsedSections.sources)}
          disabled={!browserSupport.supported || isBusy}
          onToggleCollapse={() => toggleSection('sources')}
          onAddFolder={handleAddSourceFolder}
          onDropFolders={handleDropSourceFolders}
          onChangeFolder={handleChangeSourceFolder}
          onRemoveFolder={handleRemoveSource}
          onToggleEnabled={handleToggleSourceEnabled}
          onRenameAlias={handleRenameSourceAlias}
          onRefreshSource={handleRefreshSource}
          onGrantAccess={handleGrantSourceAccess}
          onReorderSources={handleReorderSources}
        />

        <DestinationSelector
          destination={destination}
          collapsed={Boolean(collapsedSections.destination)}
          disabled={!browserSupport.supported || isBusy}
          onToggleCollapse={() => toggleSection('destination')}
          onSelectDestination={handleSelectDestination}
          onDropDestination={handleDropDestination}
          onRefreshDestination={handleRefreshDestination}
          onGrantAccess={handleGrantDestinationAccess}
        />

        <FolderMappingTable
          mappings={folderMappings}
          sources={sources}
          destination={destination}
          collapsed={Boolean(collapsedSections.folderMappings)}
          disabled={isBusy}
          onToggleCollapse={() => toggleSection('folderMappings')}
          onAddMapping={handleAddFolderMapping}
          onUpdateMapping={handleUpdateFolderMapping}
          onDeleteMapping={handleDeleteFolderMapping}
          onToggleMapping={handleToggleFolderMapping}
          onAutoMap={handleAutoMapFolders}
        />

        <FileMappingTable
          fileMappings={fileMappings}
          sources={sources}
          destination={destination}
          collapsed={Boolean(collapsedSections.fileMappings)}
          disabled={isBusy}
          onToggleCollapse={() => toggleSection('fileMappings')}
          onAddFileMapping={handleAddFileMapping}
          onUpdateFileMapping={handleUpdateFileMapping}
          onDeleteFileMapping={handleDeleteFileMapping}
          onToggleFileMapping={handleToggleFileMapping}
        />

        <MergeOptions
          options={mergeOptions}
          backupDirectory={backupDirectory}
          collapsed={Boolean(collapsedSections.mergeOptions)}
          disabled={isBusy}
          onToggleCollapse={() => toggleSection('mergeOptions')}
          onChangeOptions={(next) => {
            setMergeOptions(next);
            markConfigModified();
          }}
          onSelectBackupDirectory={handleSelectBackupDirectory}
          onGrantBackupAccess={handleGrantBackupAccess}
        />

        <MergePreview
          items={planItems}
          summary={scanSummary}
          isScanning={isScanning}
          scanStatusText={scanStatusText}
          isScanStale={isScanStale}
          collapsed={Boolean(collapsedSections.preview)}
          disabled={isBusy}
          onToggleCollapse={() => toggleSection('preview')}
          onToggleItemIncluded={handleToggleItemIncluded}
          onSelectAllEligible={handleSelectAllEligible}
          onCompareItem={(item) => setCompareItem(item)}
        />

        <Card>
          <CardHeader className="py-2.5">
            <button
              type="button"
              onClick={() => toggleSection('execution')}
              className="flex items-center gap-2 text-left"
            >
              {collapsedSections.execution ? (
                <ChevronRight className="h-4 w-4 text-[#64748B]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#64748B]" />
              )}
              <CardTitle>7. Execution Result &amp; Logs</CardTitle>
            </button>
          </CardHeader>

          {!collapsedSections.execution && (
            <CardContent className="space-y-4 p-3">
              <MergeProgress
                progress={progress}
                onCancelMerge={handleCancelMerge}
              />
              <ExecutionLogs
                logs={logs}
                onClearLogs={() => setLogs([])}
              />
            </CardContent>
          )}
        </Card>
      </main>

      {/* Sticky Bottom Action Bar */}
      <footer className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#64748B]">
            <span>
              Sources:{' '}
              <strong className="text-[#172B4D]">{enabledSourcesCount}</strong>
            </span>
            <span>
              Folder Mappings:{' '}
              <strong className="text-[#172B4D]">
                {enabledFolderMappingsCount}
              </strong>
            </span>
            <span>
              Destination:{' '}
              <strong className="text-[#0F766E]">
                {destination?.folderName || 'Not selected'}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="default"
              disabled={isBusy}
              onClick={() => setSaveDialogOpen(true)}
            >
              <Save className="h-3.5 w-3.5" />
              Save Configuration
            </Button>

            <Button
              variant="secondary"
              size="default"
              disabled={!browserSupport.supported || isBusy}
              onClick={handleScanPreview}
            >
              <FolderSearch className="h-3.5 w-3.5" />
              {isScanning ? 'Scanning...' : 'Scan & Preview'}
            </Button>

            <Button
              variant="default"
              size="default"
              disabled={!canMerge}
              onClick={handleRequestMerge}
            >
              <Play className="h-3.5 w-3.5" />
              {isMerging
                ? 'Merging...'
                : `Merge Files${
                    selectedOperations.length > 0
                      ? ` (${selectedOperations.length})`
                      : ''
                  }`}
            </Button>
          </div>
        </div>
      </footer>

      {/* Dialogs */}
      <SaveConfigDialog
        open={saveDialogOpen}
        onOpenChange={setSaveDialogOpen}
        defaultName={
          configurations.find((c) => c.id === selectedConfigId)?.name ?? ''
        }
        onSave={handleSaveNewConfig}
      />

      <ManageConfigsDialog
        open={manageDialogOpen}
        onOpenChange={setManageDialogOpen}
        configurations={configurations}
        selectedConfigId={selectedConfigId}
        onLoadConfig={handleSelectConfig}
        onRenameConfig={handleRenameConfig}
        onDeleteConfig={handleDeleteConfig}
      />

      <FileComparison
        item={compareItem}
        open={Boolean(compareItem)}
        onOpenChange={(open) => {
          if (!open) setCompareItem(null);
        }}
      />

      <Dialog open={confirmMergeOpen} onOpenChange={setConfirmMergeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Merge Execution</DialogTitle>
            <DialogDescription>
              Review the planned filesystem operations for{' '}
              <strong>{destination?.folderName}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 text-xs">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1">
              <div className="flex justify-between">
                <span className="text-[#64748B]">New files to copy:</span>
                <strong className="text-[#16A34A]">{selectedCopyCount}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Existing files to replace:</span>
                <strong className="text-[#D97706]">{selectedReplaceCount}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Destination directory:</span>
                <strong className="font-mono text-[#0F766E]">
                  {destination?.folderName}
                </strong>
              </div>
              {mergeOptions.backupBeforeReplacing && selectedReplaceCount > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Backup folder:</span>
                  <strong className="font-mono text-[#172B4D]">
                    {backupDirectory?.folderName}
                  </strong>
                </div>
              )}
            </div>

            {!mergeOptions.backupBeforeReplacing && selectedReplaceCount > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[#B45309]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                <span>
                  <strong>Warning:</strong> Backup is disabled.{' '}
                  {selectedReplaceCount} existing destination file(s) will be overwritten without a backup.
                </span>
              </div>
            )}

            <p className="text-[11px] text-[#64748B]">
              Source files will never be modified or deleted. All operations run locally in your browser.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="outline"
              onClick={() => setConfirmMergeOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleExecuteMerge}>
              <Play className="h-3.5 w-3.5" />
              Start Merge
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default App;
