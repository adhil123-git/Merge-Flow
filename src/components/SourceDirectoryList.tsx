import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  GripVertical,
  KeyRound,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { SourceDirectory } from '@/types/mergeflow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { cn } from '@/utils/cn';

interface SourceDirectoryListProps {
  sources: SourceDirectory[];
  collapsed: boolean;
  disabled: boolean;
  onToggleCollapse: () => void;
  onAddFolder: () => void;
  onDropFolders: (dataTransfer: DataTransfer) => void;
  onChangeFolder: (sourceId: string) => void;
  onRemoveFolder: (sourceId: string) => void;
  onToggleEnabled: (sourceId: string, enabled: boolean) => void;
  onRenameAlias: (sourceId: string, alias: string) => void;
  onRefreshSource: (sourceId: string) => void;
  onGrantAccess: (sourceId: string) => void;
  onReorderSources: (fromIndex: number, toIndex: number) => void;
}

function getPermissionBadge(status: SourceDirectory['permissionStatus']) {
  switch (status) {
    case 'granted':
      return <Badge variant="success">Read Access</Badge>;
    case 'prompt':
      return <Badge variant="warning">Grant Access</Badge>;
    case 'denied':
      return <Badge variant="error">Denied</Badge>;
    case 'missing':
      return <Badge variant="neutral">Reconnect Needed</Badge>;
    default:
      return <Badge variant="neutral">{status}</Badge>;
  }
}

export const SourceDirectoryList: React.FC<SourceDirectoryListProps> = ({
  sources,
  collapsed,
  disabled,
  onToggleCollapse,
  onAddFolder,
  onDropFolders,
  onChangeFolder,
  onRemoveFolder,
  onToggleEnabled,
  onRenameAlias,
  onRefreshSource,
  onGrantAccess,
  onReorderSources,
}) => {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);

  const handleContainerDragOver = (e: React.DragEvent) => {
    if (draggedIndex !== null) return;
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsExternalDragOver(true);
    }
  };

  const handleContainerDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsExternalDragOver(false);
    }
  };

  const handleContainerDrop = (e: React.DragEvent) => {
    if (draggedIndex !== null) return;
    if (e.dataTransfer.files?.length || e.dataTransfer.items?.length) {
      e.preventDefault();
      setIsExternalDragOver(false);
      if (!disabled) {
        onDropFolders(e.dataTransfer);
      }
    }
  };

  return (
    <Card
      onDragOver={handleContainerDragOver}
      onDragLeave={handleContainerDragLeave}
      onDrop={handleContainerDrop}
      className={cn(
        'transition-colors',
        isExternalDragOver && 'border-[#0F766E] ring-2 ring-[#0F766E]/20'
      )}
    >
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
          <CardTitle>1. Source Directories (FROM)</CardTitle>
          <Badge variant="primary">{sources.filter((s) => s.enabled).length} active</Badge>
        </button>

        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] text-[#64748B] md:inline">
            Top-to-bottom order • Last source takes priority
          </span>
          <Button
            size="sm"
            onClick={onAddFolder}
            disabled={disabled}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Add Folder
          </Button>
        </div>
      </CardHeader>

      {!collapsed && (
        <CardContent className="p-3">
          {sources.length === 0 ? (
            <div className="mf-subtle-inset flex flex-col items-center justify-center rounded-lg border-dashed px-4 py-6 text-center">
              <FolderOpen className="mb-2 h-7 w-7 text-[#0F766E]/70" />
              <p className="text-xs font-medium text-[#172B4D]">
                No source directories selected
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Click <strong>Add Folder</strong> or drag &amp; drop local folders here to begin.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {sources.map((source, index) => (
                <div
                  key={source.id}
                  draggable={!disabled}
                  onDragStart={(e) => {
                    setDraggedIndex(index);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', source.id);
                  }}
                  onDragOver={(e) => {
                    if (draggedIndex === null) return;
                    e.preventDefault();
                    setDropTargetIndex(index);
                  }}
                  onDrop={(e) => {
                    if (draggedIndex === null) return;
                    e.preventDefault();
                    if (draggedIndex !== index) {
                      onReorderSources(draggedIndex, index);
                    }
                    setDraggedIndex(null);
                    setDropTargetIndex(null);
                  }}
                  onDragEnd={() => {
                    setDraggedIndex(null);
                    setDropTargetIndex(null);
                  }}
                  className={cn(
                    'flex flex-wrap items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/70 px-3 py-2 transition-colors',
                    !source.enabled && 'opacity-60',
                    dropTargetIndex === index &&
                      draggedIndex !== null &&
                      draggedIndex !== index &&
                      'border-[#0F766E] bg-[#F0FDFA]/50'
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="cursor-grab text-[#94A3B8] hover:text-[#64748B]"
                      title="Drag to reorder priority"
                    >
                      <GripVertical className="h-4 w-4" />
                    </span>
                    <span className="flex h-5 w-5 items-center justify-center rounded bg-white text-[11px] font-semibold text-[#64748B] border border-[#E2E8F0]">
                      {index + 1}
                    </span>
                    <Checkbox
                      checked={source.enabled}
                      disabled={disabled}
                      onCheckedChange={(checked) =>
                        onToggleEnabled(source.id, Boolean(checked))
                      }
                      aria-label={`Enable ${source.alias}`}
                    />
                  </div>

                  <div className="w-36 sm:w-44">
                    <Input
                      value={source.alias}
                      disabled={disabled}
                      onChange={(e) => onRenameAlias(source.id, e.target.value)}
                      placeholder="Source Name"
                      aria-label="Source alias"
                      className="h-7 bg-white font-medium"
                    />
                  </div>

                  <div className="min-w-[180px] flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                      <span className="truncate text-xs font-medium text-[#172B4D]">
                        {source.folderName || '(Folder not connected)'}
                      </span>
                      {getPermissionBadge(source.permissionStatus)}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[11px] text-[#64748B]">
                      <span>{source.fileCount.toLocaleString()} files</span>
                      <span>{source.subfolderCount.toLocaleString()} subfolders</span>
                      {source.error && (
                        <span className="text-[#DC2626]">{source.error}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={disabled || index === 0}
                      onClick={() => onReorderSources(index, index - 1)}
                      title="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={disabled || index === sources.length - 1}
                      onClick={() => onReorderSources(index, index + 1)}
                      title="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>

                    {(source.permissionStatus === 'prompt' ||
                      source.permissionStatus === 'denied') &&
                      source.handle && (
                        <Button
                          size="sm"
                          variant="warning"
                          disabled={disabled}
                          onClick={() => onGrantAccess(source.id)}
                        >
                          <KeyRound className="h-3 w-3" />
                          Grant Access
                        </Button>
                      )}

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={disabled || !source.handle}
                      onClick={() => onRefreshSource(source.id)}
                      title="Refresh folder contents"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span className="hidden sm:inline">Refresh</span>
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={disabled}
                      onClick={() => onChangeFolder(source.id)}
                    >
                      {source.handle ? 'Change Folder' : 'Reconnect Folder'}
                    </Button>

                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={disabled}
                      onClick={() => onRemoveFolder(source.id)}
                      title="Remove source"
                      className="text-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
};
