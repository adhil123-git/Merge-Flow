import { writeFileContent } from '@/services/fileSystemService';
import {
  formatTimestampForFolder,
  toCaseInsensitiveKey,
} from '@/utils/pathValidation';

export async function createBackupSessionFolder(
  backupRootHandle: FileSystemDirectoryHandle,
  date: Date = new Date()
): Promise<{ folderName: string; dirHandle: FileSystemDirectoryHandle }> {
  const folderName = `Merge_${formatTimestampForFolder(date)}`;
  const dirHandle = await backupRootHandle.getDirectoryHandle(folderName, {
    create: true,
  });
  return { folderName, dirHandle };
}

export async function backupDestinationFile(
  backupSessionDir: FileSystemDirectoryHandle,
  destRelativePath: string,
  destFileHandle: FileSystemFileHandle,
  backedUpKeys: Set<string>
): Promise<boolean> {
  const key = toCaseInsensitiveKey(destRelativePath);
  if (backedUpKeys.has(key)) {
    return false;
  }

  const existingFile = await destFileHandle.getFile();
  await writeFileContent(backupSessionDir, destRelativePath, existingFile);
  backedUpKeys.add(key);
  return true;
}
