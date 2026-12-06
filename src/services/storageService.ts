import type {
  ExecutionLogEntry,
  ExportedConfiguration,
  MergeOptionsConfig,
  SavedConfiguration,
  UIPreferences,
} from '@/types/mergeflow';
import { generateId, validateRelativePath } from '@/utils/pathValidation';

const DB_NAME = 'mergeflow-db';
const DB_VERSION = 1;
const CONFIG_STORE = 'configurations';
const STATE_STORE = 'appState';

const LS_SELECTED_CONFIG_KEY = 'mergeflow_selected_config_id';
const LS_UI_PREFS_KEY = 'mergeflow_ui_prefs';

export const DEFAULT_MERGE_OPTIONS: MergeOptionsConfig = {
  copyNewFiles: true,
  replaceExistingFiles: true,
  skipIdenticalFiles: true,
  includeSubfolders: true,
  backupBeforeReplacing: true,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CONFIG_STORE)) {
        db.createObjectStore(CONFIG_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STATE_STORE)) {
        db.createObjectStore(STATE_STORE, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB database.'));
  });
}

function stripHandlesFromConfig(config: SavedConfiguration): SavedConfiguration {
  return {
    ...config,
    sources: config.sources.map((s) => ({ ...s, handle: null })),
    destination: config.destination
      ? { folderName: config.destination.folderName, handle: null }
      : null,
    backupDirectory: config.backupDirectory
      ? { folderName: config.backupDirectory.folderName, handle: null }
      : null,
  };
}

async function idbPut(storeName: string, value: unknown): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(value);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB write failed.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    };
  });
}

async function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => {
      resolve((req.result as T | undefined) ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB getAll failed.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

async function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB delete failed.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB delete transaction failed.'));
    };
  });
}

export async function saveConfiguration(
  config: SavedConfiguration
): Promise<SavedConfiguration> {
  const normalized: SavedConfiguration = {
    ...config,
    updatedAt: Date.now(),
  };

  try {
    await idbPut(CONFIG_STORE, normalized);
    return normalized;
  } catch (err) {
    // Fallback if handles are not cloneable in this environment
    if (err instanceof DOMException && err.name === 'DataCloneError') {
      const stripped = stripHandlesFromConfig(normalized);
      await idbPut(CONFIG_STORE, stripped);
      return stripped;
    }
    throw err;
  }
}

export async function getAllConfigurations(): Promise<SavedConfiguration[]> {
  const all = await idbGetAll<SavedConfiguration>(CONFIG_STORE);
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getConfigurationById(
  id: string
): Promise<SavedConfiguration | null> {
  return idbGet<SavedConfiguration>(CONFIG_STORE, id);
}

export async function deleteConfiguration(id: string): Promise<void> {
  await idbDelete(CONFIG_STORE, id);
}

export interface WorkingDraftState {
  key: 'workingDraft';
  updatedAt: number;
  sources: SavedConfiguration['sources'];
  destination: SavedConfiguration['destination'];
  backupDirectory: SavedConfiguration['backupDirectory'];
  folderMappings: SavedConfiguration['folderMappings'];
  fileMappings: SavedConfiguration['fileMappings'];
  mergeOptions: MergeOptionsConfig;
}

export async function saveWorkingDraft(
  draft: Omit<WorkingDraftState, 'key' | 'updatedAt'>
): Promise<void> {
  const record: WorkingDraftState = {
    key: 'workingDraft',
    updatedAt: Date.now(),
    ...draft,
  };
  try {
    await idbPut(STATE_STORE, record);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'DataCloneError') {
      await idbPut(STATE_STORE, {
        ...record,
        sources: record.sources.map((s) => ({ ...s, handle: null })),
        destination: record.destination
          ? { folderName: record.destination.folderName, handle: null }
          : null,
        backupDirectory: record.backupDirectory
          ? { folderName: record.backupDirectory.folderName, handle: null }
          : null,
      });
      return;
    }
    throw err;
  }
}

export async function loadWorkingDraft(): Promise<WorkingDraftState | null> {
  return idbGet<WorkingDraftState>(STATE_STORE, 'workingDraft');
}

interface LogsStateRecord {
  key: 'executionLogs';
  logs: ExecutionLogEntry[];
}

export async function saveExecutionLogs(logs: ExecutionLogEntry[]): Promise<void> {
  const capped = logs.slice(-2000);
  await idbPut(STATE_STORE, { key: 'executionLogs', logs: capped });
}

export async function loadExecutionLogs(): Promise<ExecutionLogEntry[]> {
  const record = await idbGet<LogsStateRecord>(STATE_STORE, 'executionLogs');
  return record?.logs ?? [];
}

export function exportConfigurationToJson(config: SavedConfiguration): string {
  const exported: ExportedConfiguration = {
    version: 1,
    exportedAt: new Date().toISOString(),
    name: config.name,
    sources: [...config.sources]
      .sort((a, b) => a.order - b.order)
      .map((s) => ({
        id: s.id,
        alias: s.alias,
        folderName: s.folderName,
        enabled: s.enabled,
        order: s.order,
      })),
    destination: config.destination ? { folderName: config.destination.folderName } : null,
    backupDirectory: config.backupDirectory
      ? { folderName: config.backupDirectory.folderName }
      : null,
    folderMappings: config.folderMappings.map((m) => ({ ...m })),
    fileMappings: config.fileMappings.map((m) => ({ ...m })),
    mergeOptions: { ...config.mergeOptions },
  };
  return JSON.stringify(exported, null, 2);
}

export function parseImportedConfiguration(jsonText: string): SavedConfiguration {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON file. Could not parse configuration.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid configuration format.');
  }

  const raw = parsed as Partial<ExportedConfiguration>;
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new Error('Configuration is missing a valid name.');
  }

  const sources = Array.isArray(raw.sources)
    ? raw.sources.map((s, idx) => ({
        id: typeof s.id === 'string' && s.id ? s.id : generateId(),
        alias: typeof s.alias === 'string' && s.alias.trim() ? s.alias.trim() : `Source ${idx + 1}`,
        folderName: typeof s.folderName === 'string' ? s.folderName : '',
        enabled: typeof s.enabled === 'boolean' ? s.enabled : true,
        order: typeof s.order === 'number' ? s.order : idx,
        handle: null,
      }))
    : [];

  const folderMappings = Array.isArray(raw.folderMappings)
    ? raw.folderMappings
        .filter((m) => m && typeof m.fromFolder === 'string' && typeof m.toFolder === 'string')
        .map((m) => {
          const fromCheck = validateRelativePath(m.fromFolder, { label: 'FROM folder' });
          const toCheck = validateRelativePath(m.toFolder, { label: 'TO folder' });
          if (!fromCheck.valid || !toCheck.valid) {
            throw new Error(
              `Unsafe folder mapping in imported file: ${fromCheck.error ?? toCheck.error}`
            );
          }
          return {
            id: typeof m.id === 'string' && m.id ? m.id : generateId(),
            fromFolder: fromCheck.normalized,
            toFolder: toCheck.normalized,
            enabled: typeof m.enabled === 'boolean' ? m.enabled : true,
          };
        })
    : [];

  const fileMappings = Array.isArray(raw.fileMappings)
    ? raw.fileMappings
        .filter(
          (m) =>
            m &&
            typeof m.sourceId === 'string' &&
            typeof m.fromFile === 'string' &&
            typeof m.toFile === 'string'
        )
        .map((m) => {
          const fromCheck = validateRelativePath(m.fromFile, { label: 'FROM file' });
          const toCheck = validateRelativePath(m.toFile, { label: 'TO file' });
          if (!fromCheck.valid || !toCheck.valid) {
            throw new Error(
              `Unsafe file mapping in imported file: ${fromCheck.error ?? toCheck.error}`
            );
          }
          return {
            id: typeof m.id === 'string' && m.id ? m.id : generateId(),
            sourceId: m.sourceId,
            fromFile: fromCheck.normalized,
            toFile: toCheck.normalized,
            enabled: typeof m.enabled === 'boolean' ? m.enabled : true,
          };
        })
    : [];

  const mergeOptions: MergeOptionsConfig = {
    ...DEFAULT_MERGE_OPTIONS,
    ...(raw.mergeOptions && typeof raw.mergeOptions === 'object' ? raw.mergeOptions : {}),
  };

  const now = Date.now();
  return {
    id: generateId(),
    name: raw.name.trim(),
    createdAt: now,
    updatedAt: now,
    sources,
    destination:
      raw.destination && typeof raw.destination.folderName === 'string'
        ? { folderName: raw.destination.folderName, handle: null }
        : null,
    backupDirectory:
      raw.backupDirectory && typeof raw.backupDirectory.folderName === 'string'
        ? { folderName: raw.backupDirectory.folderName, handle: null }
        : null,
    folderMappings,
    fileMappings,
    mergeOptions,
  };
}

export function loadUIPreferences(): UIPreferences {
  try {
    const selectedConfigId = localStorage.getItem(LS_SELECTED_CONFIG_KEY);
    const rawPrefs = localStorage.getItem(LS_UI_PREFS_KEY);
    const parsedPrefs = rawPrefs ? (JSON.parse(rawPrefs) as Partial<UIPreferences>) : {};
    return {
      selectedConfigId: selectedConfigId ?? null,
      collapsedSections:
        parsedPrefs.collapsedSections && typeof parsedPrefs.collapsedSections === 'object'
          ? parsedPrefs.collapsedSections
          : {},
    };
  } catch {
    return { selectedConfigId: null, collapsedSections: {} };
  }
}

export function saveSelectedConfigId(configId: string | null): void {
  try {
    if (configId) {
      localStorage.setItem(LS_SELECTED_CONFIG_KEY, configId);
    } else {
      localStorage.removeItem(LS_SELECTED_CONFIG_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function saveCollapsedSections(collapsedSections: Record<string, boolean>): void {
  try {
    localStorage.setItem(
      LS_UI_PREFS_KEY,
      JSON.stringify({ collapsedSections })
    );
  } catch {
    // Ignore storage quota errors
  }
}
