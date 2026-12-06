import { describe, expect, it } from 'vitest';
import { MockDirectoryHandle } from '@/test/mockFileSystem';
import { buildAutoFolderMappings, buildMergePlan } from '@/services/mappingService';
import { executeMergePlan } from '@/services/mergeService';
import { inspectDirectorySummary } from '@/services/directoryScanner';
import {
  checkHandleRelationship,
  requestDirectoryPermission,
} from '@/services/fileSystemService';
import {
  DEFAULT_MERGE_OPTIONS,
  exportConfigurationToJson,
  getAllConfigurations,
  parseImportedConfiguration,
  saveConfiguration,
} from '@/services/storageService';
import { validateRelativePath } from '@/utils/pathValidation';
import type {
  DestinationDirectory,
  FileMapping,
  FolderMapping,
  SavedConfiguration,
  SourceDirectory,
} from '@/types/mergeflow';

async function createSource(
  id: string,
  alias: string,
  order: number,
  files: Record<string, string>,
  permission: PermissionState = 'granted'
): Promise<{ dir: MockDirectoryHandle; source: SourceDirectory }> {
  const dir = new MockDirectoryHandle(alias, permission);
  await dir.seedFiles(files);
  const summary =
    permission === 'granted'
      ? await inspectDirectorySummary(dir)
      : { fileCount: 0, subfolderCount: 0, topLevelFolders: [], detectedFiles: [] };

  return {
    dir,
    source: {
      id,
      alias,
      folderName: dir.name,
      handle: dir,
      enabled: true,
      order,
      permissionStatus: permission,
      fileCount: summary.fileCount,
      subfolderCount: summary.subfolderCount,
      topLevelFolders: summary.topLevelFolders,
      detectedFiles: summary.detectedFiles,
    },
  };
}

async function createDestination(
  name: string,
  files: Record<string, string> = {},
  permission: PermissionState = 'granted'
): Promise<{ dir: MockDirectoryHandle; dest: DestinationDirectory }> {
  const dir = new MockDirectoryHandle(name, permission);
  await dir.seedFiles(files);
  const summary =
    permission === 'granted'
      ? await inspectDirectorySummary(dir)
      : { topLevelFolders: [], detectedFiles: [] };
  return {
    dir,
    dest: {
      folderName: name,
      handle: dir,
      permissionStatus: permission,
      topLevelFolders: summary.topLevelFolders,
      detectedFiles: summary.detectedFiles,
    },
  };
}

describe('MergeFlow core merge, mapping, backup, storage, and safety logic', () => {
  it('merges multiple sources with same-name and different-name mappings, skips missing folders, renames individual manifests, preserves destination-only files, and respects last-source priority', async () => {
    const s1 = await createSource('src-core', 'R4M Core', 0, {
      'application/app1.json': '{"id":"app1"}',
      'data_set/ds1.json': '{"ds":"core"}',
      'layout/shared.json': '{"owner":"core-v1"}',
      'manifest.json': '{"name":"core"}',
      'unmapped_root.txt': 'should not copy',
    });

    const s2 = await createSource('src-tt', 'R4M TT', 1, {
      'data_set/ds2.json': '{"ds":"tt"}',
      'layout/shared.json': '{"owner":"tt-v2"}',
      'layout/nested/sub.json': '{"nested":true}',
      'manifest.json': '{"name":"tt"}',
    });

    const s3 = await createSource('src-trade', 'R4M Trade', 2, {
      'layout/shared.json': '{"owner":"trade-v3"}',
      'notification/n1.json': '{"notify":1}',
      'manifest.json': '{"name":"trade"}',
    });

    const { dir: destDir, dest } = await createDestination('Remit', {
      'dataset/ds1.json': '{"ds":"core"}', // identical -> should skip
      'layout/shared.json': '{"owner":"old-dest"}', // modified -> should replace with s3 winner
      'destination_only/keep.json': '{"keep":true}', // destination-only -> untouched
    });

    const backupDir = new MockDirectoryHandle('MergeFlowBackups');

    const folderMappings: FolderMapping[] = [
      { id: 'fm-app', fromFolder: 'application', toFolder: 'application', enabled: true },
      { id: 'fm-ds', fromFolder: 'data_set', toFolder: 'dataset', enabled: true },
      { id: 'fm-layout', fromFolder: 'layout', toFolder: 'layout', enabled: true },
      { id: 'fm-notif', fromFolder: 'notification', toFolder: 'notification', enabled: true },
      { id: 'fm-missing', fromFolder: 'report_template', toFolder: 'report_template', enabled: true },
    ];

    const fileMappings: FileMapping[] = [
      { id: 'f1', sourceId: 'src-core', fromFile: 'manifest.json', toFile: 'coremanifest.json', enabled: true },
      { id: 'f2', sourceId: 'src-tt', fromFile: 'manifest.json', toFile: 'r4mttmanifest.json', enabled: true },
      { id: 'f3', sourceId: 'src-trade', fromFile: 'manifest.json', toFile: 'trademanifest.json', enabled: true },
    ];

    const plan = await buildMergePlan({
      sources: [s1.source, s2.source, s3.source],
      destination: dest,
      folderMappings,
      fileMappings,
      mergeOptions: DEFAULT_MERGE_OPTIONS,
    });

    // Verify conflict detection & winner for layout/shared.json
    const sharedItem = plan.items.find(
      (i) => i.destinationRelativePath === 'layout/shared.json'
    );
    expect(sharedItem).toBeDefined();
    expect(sharedItem?.hasConflict).toBe(true);
    expect(sharedItem?.winningSourceAlias).toBe('R4M Trade');
    expect(sharedItem?.executionAction).toBe('replace');

    // Verify identical file skipped
    const identicalItem = plan.items.find(
      (i) => i.destinationRelativePath === 'dataset/ds1.json'
    );
    expect(identicalItem?.executionAction).toBe('skip');

    // Verify missing folders skipped without error
    expect(plan.summary.missingFoldersSkipped).toBeGreaterThan(0);
    expect(plan.summary.errors).toBe(0);

    // Execute merge with backup
    const controller = new AbortController();
    const result = await executeMergePlan({
      planItems: plan.items,
      sources: [s1.source, s2.source, s3.source],
      destination: dest,
      backupDirectory: {
        folderName: backupDir.name,
        handle: backupDir,
        permissionStatus: 'granted',
      },
      backupBeforeReplacing: true,
      abortSignal: controller.signal,
      onProgress: () => {},
      onLog: () => {},
    });

    expect(result.status).toBe('completed');
    expect(result.failedFiles).toBe(0);
    expect(result.backupFolderName).toMatch(/^Merge_\d{8}_\d{6}$/);

    const finalDestFiles = await destDir.dumpFiles();
    // Same-name & different-name mappings copied
    expect(finalDestFiles['application/app1.json']).toBe('{"id":"app1"}');
    expect(finalDestFiles['dataset/ds2.json']).toBe('{"ds":"tt"}');
    expect(finalDestFiles['layout/nested/sub.json']).toBe('{"nested":true}');
    expect(finalDestFiles['notification/n1.json']).toBe('{"notify":1}');
    // Last source priority won
    expect(finalDestFiles['layout/shared.json']).toBe('{"owner":"trade-v3"}');
    // Individual manifest renames
    expect(finalDestFiles['coremanifest.json']).toBe('{"name":"core"}');
    expect(finalDestFiles['r4mttmanifest.json']).toBe('{"name":"tt"}');
    expect(finalDestFiles['trademanifest.json']).toBe('{"name":"trade"}');
    // Destination-only preserved, unmapped root excluded, missing folder not created
    expect(finalDestFiles['destination_only/keep.json']).toBe('{"keep":true}');
    expect(finalDestFiles['unmapped_root.txt']).toBeUndefined();
    expect(finalDestFiles['data_set/ds2.json']).toBeUndefined();

    // Backup contains original replaced layout/shared.json only
    const backupDump = await backupDir.dumpFiles();
    const backupKey = `${result.backupFolderName}/layout/shared.json`;
    expect(backupDump[backupKey]).toBe('{"owner":"old-dest"}');
    // Identical or new files are NOT backed up
    expect(backupDump[`${result.backupFolderName}/dataset/ds1.json`]).toBeUndefined();
    expect(backupDump[`${result.backupFolderName}/application/app1.json`]).toBeUndefined();
  });

  it('aborts replacing destination file if backup creation fails', async () => {
    const s1 = await createSource('src-1', 'Core', 0, {
      'layout/a.json': '{"new":true}',
    });
    const { dest, dir: destDir } = await createDestination('Dest', {
      'layout/a.json': '{"original":true}',
    });

    // Backup directory that throws on write
    const failingBackupDir = new MockDirectoryHandle('BrokenBackup');
    failingBackupDir.setForceWriteFailure(true);

    const plan = await buildMergePlan({
      sources: [s1.source],
      destination: dest,
      folderMappings: [
        { id: 'm1', fromFolder: 'layout', toFolder: 'layout', enabled: true },
      ],
      fileMappings: [],
      mergeOptions: DEFAULT_MERGE_OPTIONS,
    });

    const result = await executeMergePlan({
      planItems: plan.items,
      sources: [s1.source],
      destination: dest,
      backupDirectory: {
        folderName: failingBackupDir.name,
        handle: failingBackupDir,
        permissionStatus: 'granted',
      },
      backupBeforeReplacing: true,
      abortSignal: new AbortController().signal,
      onProgress: () => {},
      onLog: () => {},
    });

    expect(result.status).toBe('completed_with_errors');
    expect(result.failedFiles).toBe(1);
    const destDump = await destDir.dumpFiles();
    // Original destination file must remain intact
    expect(destDump['layout/a.json']).toBe('{"original":true}');
  });

  it('stops further file operations when cancelled via AbortController', async () => {
    const s1 = await createSource('src-1', 'Core', 0, {
      'app/1.json': '1',
      'app/2.json': '2',
      'app/3.json': '3',
    });
    const { dest, dir: destDir } = await createDestination('Dest');

    const plan = await buildMergePlan({
      sources: [s1.source],
      destination: dest,
      folderMappings: [
        { id: 'm1', fromFolder: 'app', toFolder: 'app', enabled: true },
      ],
      fileMappings: [],
      mergeOptions: DEFAULT_MERGE_OPTIONS,
    });

    const controller = new AbortController();
    const result = await executeMergePlan({
      planItems: plan.items,
      sources: [s1.source],
      destination: dest,
      backupDirectory: null,
      backupBeforeReplacing: false,
      abortSignal: controller.signal,
      onProgress: (p) => {
        if (p.copiedFiles === 1) {
          controller.abort();
        }
      },
      onLog: () => {},
    });

    expect(result.status).toBe('cancelled');
    expect(result.copiedFiles).toBe(1);
    const destDump = await destDir.dumpFiles();
    expect(Object.keys(destDump)).toHaveLength(1);
  });

  it('handles permission errors and allows permission renewal', async () => {
    const s1 = await createSource(
      'src-1',
      'Core',
      0,
      { 'app/a.json': '1' },
      'prompt'
    );
    const { dest } = await createDestination('Dest');

    const plan = await buildMergePlan({
      sources: [s1.source],
      destination: dest,
      folderMappings: [
        { id: 'm1', fromFolder: 'app', toFolder: 'app', enabled: true },
      ],
      fileMappings: [],
      mergeOptions: DEFAULT_MERGE_OPTIONS,
    });

    expect(plan.summary.errors).toBe(1);
    expect(plan.items[0].action).toBe('error');

    // Renew permission
    const renewed = await requestDirectoryPermission(s1.dir, 'read');
    expect(renewed).toBe('granted');
    s1.source.permissionStatus = renewed;

    const plan2 = await buildMergePlan({
      sources: [s1.source],
      destination: dest,
      folderMappings: [
        { id: 'm1', fromFolder: 'app', toFolder: 'app', enabled: true },
      ],
      fileMappings: [],
      mergeOptions: DEFAULT_MERGE_OPTIONS,
    });
    expect(plan2.summary.errors).toBe(0);
    expect(plan2.summary.newFiles).toBe(1);
  });

  it('auto-maps folders and detects source/destination overlap and path traversal', async () => {
    const s1 = await createSource('src-1', 'Core', 0, {
      'application/a.json': '1',
      'data_set/b.json': '2',
    });
    const auto = buildAutoFolderMappings([s1.source], []);
    expect(auto.map((m) => m.fromFolder)).toEqual(['application', 'data_set']);

    // Path traversal rejection
    expect(validateRelativePath('../secret').valid).toBe(false);
    expect(validateRelativePath('C:\\Windows\\System32').valid).toBe(false);
    expect(validateRelativePath('CON').valid).toBe(false);
    expect(validateRelativePath('dataset/sub').valid).toBe(true);

    // Handle overlap check
    const subDir = (await s1.dir.getDirectoryHandle(
      'application'
    )) as MockDirectoryHandle;
    expect(await checkHandleRelationship(s1.dir, s1.dir)).toBe('same');
    expect(await checkHandleRelationship(s1.dir, subDir)).toBe('b_inside_a');
    expect(await checkHandleRelationship(subDir, s1.dir)).toBe('a_inside_b');
  });

  it('persists configurations to IndexedDB and supports JSON export/import without handles', async () => {
    const config: SavedConfiguration = {
      id: 'cfg-test-1',
      name: 'R4M Complete Merge',
      createdAt: 1000,
      updatedAt: 1000,
      sources: [
        {
          id: 'src-core',
          alias: 'R4M Core',
          folderName: 'R4M Core Solution',
          enabled: true,
          order: 0,
          handle: null,
        },
      ],
      destination: { folderName: 'Remit', handle: null },
      backupDirectory: { folderName: 'MergeFlowBackups', handle: null },
      folderMappings: [
        { id: 'm1', fromFolder: 'data_set', toFolder: 'dataset', enabled: true },
      ],
      fileMappings: [
        {
          id: 'f1',
          sourceId: 'src-core',
          fromFile: 'manifest.json',
          toFile: 'coremanifest.json',
          enabled: true,
        },
      ],
      mergeOptions: DEFAULT_MERGE_OPTIONS,
    };

    await saveConfiguration(config);
    const loaded = await getAllConfigurations();
    expect(loaded.some((c) => c.name === 'R4M Complete Merge')).toBe(true);

    const exportedJson = exportConfigurationToJson(config);
    expect(exportedJson).not.toContain('handle');

    const imported = parseImportedConfiguration(exportedJson);
    expect(imported.name).toBe('R4M Complete Merge');
    expect(imported.sources[0].handle).toBeNull();
    expect(imported.folderMappings[0].toFolder).toBe('dataset');
    expect(imported.fileMappings[0].toFile).toBe('coremanifest.json');
  });

  it('efficiently scans 2,500 files without errors', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 2500; i++) {
      files[`dataset/item_${i}.json`] = `{"index":${i}}`;
    }
    const s1 = await createSource('src-bulk', 'BulkSource', 0, files);
    const { dest } = await createDestination('BulkDest');

    const plan = await buildMergePlan({
      sources: [s1.source],
      destination: dest,
      folderMappings: [
        { id: 'm1', fromFolder: 'dataset', toFolder: 'dataset', enabled: true },
      ],
      fileMappings: [],
      mergeOptions: DEFAULT_MERGE_OPTIONS,
    });

    expect(plan.summary.newFiles).toBe(2500);
    expect(plan.summary.errors).toBe(0);
  });
});
