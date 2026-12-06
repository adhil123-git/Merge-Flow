import React from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FolderArchive,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import type { BackupDirectory, MergeOptionsConfig } from '@/types/mergeflow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';

interface MergeOptionsProps {
  options: MergeOptionsConfig;
  backupDirectory: BackupDirectory | null;
  collapsed: boolean;
  disabled: boolean;
  onToggleCollapse: () => void;
  onChangeOptions: (next: MergeOptionsConfig) => void;
  onSelectBackupDirectory: () => void;
  onGrantBackupAccess: () => void;
}

export const MergeOptions: React.FC<MergeOptionsProps> = ({
  options,
  backupDirectory,
  collapsed,
  disabled,
  onToggleCollapse,
  onChangeOptions,
  onSelectBackupDirectory,
  onGrantBackupAccess,
}) => {
  const toggle = (key: keyof MergeOptionsConfig, value: boolean) => {
    onChangeOptions({ ...options, [key]: value });
  };

  return (
    <Card>
      <CardHeader className="py-2.5">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex items-center gap-2 text-left"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4 text-[#64748B]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#64748B]" />
          )}
          <CardTitle>5. Merge Options</CardTitle>
          {options.backupBeforeReplacing ? (
            <Badge variant="success">Backup On</Badge>
          ) : (
            <Badge variant="warning">Backup Off</Badge>
          )}
        </button>

        <span className="text-[11px] text-[#64748B]">
          Missing mapped source subfolders are always skipped automatically
        </span>
      </CardHeader>

      {!collapsed && (
        <CardContent className="space-y-3 p-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/70 px-3 py-2 text-xs text-[#172B4D] hover:bg-[#F1F5F9]/70">
              <Checkbox
                checked={options.copyNewFiles}
                disabled={disabled}
                onCheckedChange={(v) => toggle('copyNewFiles', Boolean(v))}
              />
              <span>Copy new files</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/70 px-3 py-2 text-xs text-[#172B4D] hover:bg-[#F1F5F9]/70">
              <Checkbox
                checked={options.replaceExistingFiles}
                disabled={disabled}
                onCheckedChange={(v) => toggle('replaceExistingFiles', Boolean(v))}
              />
              <span>Replace existing files</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/70 px-3 py-2 text-xs text-[#172B4D] hover:bg-[#F1F5F9]/70">
              <Checkbox
                checked={options.skipIdenticalFiles}
                disabled={disabled}
                onCheckedChange={(v) => toggle('skipIdenticalFiles', Boolean(v))}
              />
              <span>Skip identical files</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/70 px-3 py-2 text-xs text-[#172B4D] hover:bg-[#F1F5F9]/70">
              <Checkbox
                checked={options.includeSubfolders}
                disabled={disabled}
                onCheckedChange={(v) => toggle('includeSubfolders', Boolean(v))}
              />
              <span>Include subfolders</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F0FDFA]/50 px-3 py-2 text-xs font-medium text-[#172B4D] hover:bg-[#F0FDFA]">
              <Checkbox
                checked={options.backupBeforeReplacing}
                disabled={disabled}
                onCheckedChange={(v) => toggle('backupBeforeReplacing', Boolean(v))}
              />
              <span>Backup existing files before replacing</span>
            </label>
          </div>

          {options.backupBeforeReplacing ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#CCFBF1] bg-[#F0FDFA]/70 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <FolderArchive className="h-4 w-4 shrink-0 text-[#0F766E]" />
                <div className="min-w-0 text-xs">
                  <span className="font-medium text-[#172B4D]">
                    Backup Directory:{' '}
                  </span>
                  {backupDirectory ? (
                    <span className="font-mono text-[#0F766E]">
                      {backupDirectory.folderName}
                    </span>
                  ) : (
                    <span className="text-[#D97706]">
                      Not selected (required before replacing files)
                    </span>
                  )}
                </div>
                {backupDirectory?.permissionStatus === 'granted' && (
                  <Badge variant="success">
                    <ShieldCheck className="h-3 w-3" />
                    Ready
                  </Badge>
                )}
                {backupDirectory &&
                  (backupDirectory.permissionStatus === 'prompt' ||
                    backupDirectory.permissionStatus === 'denied') && (
                    <Badge variant="warning">Permission Needed</Badge>
                  )}
                {backupDirectory?.permissionStatus === 'missing' && (
                  <Badge variant="neutral">Reconnect Needed</Badge>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {backupDirectory &&
                  (backupDirectory.permissionStatus === 'prompt' ||
                    backupDirectory.permissionStatus === 'denied') &&
                  backupDirectory.handle && (
                    <Button
                      size="sm"
                      variant="warning"
                      disabled={disabled}
                      onClick={onGrantBackupAccess}
                    >
                      <KeyRound className="h-3 w-3" />
                      Grant Access
                    </Button>
                  )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={disabled}
                  onClick={onSelectBackupDirectory}
                >
                  {backupDirectory?.handle
                    ? 'Change Backup Folder'
                    : 'Select Backup Folder'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#B45309]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" />
              <span>
                Backup is disabled. Existing destination files will be overwritten without creating a backup copy.
              </span>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
};
