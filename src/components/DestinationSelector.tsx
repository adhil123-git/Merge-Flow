import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderCheck,
  FolderInput,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import type { DestinationDirectory } from '@/types/mergeflow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/utils/cn';

interface DestinationSelectorProps {
  destination: DestinationDirectory | null;
  collapsed: boolean;
  disabled: boolean;
  onToggleCollapse: () => void;
  onSelectDestination: () => void;
  onDropDestination: (dataTransfer: DataTransfer) => void;
  onRefreshDestination: () => void;
  onGrantAccess: () => void;
}

function getWritePermissionBadge(
  status: DestinationDirectory['permissionStatus']
) {
  switch (status) {
    case 'granted':
      return <Badge variant="success">Read &amp; Write Access</Badge>;
    case 'prompt':
      return <Badge variant="warning">Grant Write Access</Badge>;
    case 'denied':
      return <Badge variant="error">Permission Denied</Badge>;
    case 'missing':
      return <Badge variant="neutral">Reconnect Folder</Badge>;
    default:
      return <Badge variant="neutral">{status}</Badge>;
  }
}

export const DestinationSelector: React.FC<DestinationSelectorProps> = ({
  destination,
  collapsed,
  disabled,
  onToggleCollapse,
  onSelectDestination,
  onDropDestination,
  onRefreshDestination,
  onGrantAccess,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (e.dataTransfer.files?.length || e.dataTransfer.items?.length) {
      e.preventDefault();
      setIsDragOver(false);
      if (!disabled) {
        onDropDestination(e.dataTransfer);
      }
    }
  };

  return (
    <Card
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'transition-colors',
        isDragOver && 'border-[#0F766E] ring-2 ring-[#0F766E]/20'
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
          <CardTitle>2. Destination Directory (TO)</CardTitle>
          {destination?.folderName && (
            <Badge variant="primary">{destination.folderName}</Badge>
          )}
        </button>

        <Button
          size="sm"
          variant={destination?.handle ? 'outline' : 'default'}
          disabled={disabled}
          onClick={onSelectDestination}
        >
          <FolderInput className="h-3.5 w-3.5" />
          {destination?.handle
            ? 'Change Destination'
            : 'Select Destination Folder'}
        </Button>
      </CardHeader>

      {!collapsed && (
        <CardContent className="p-3">
          {!destination ? (
            <div className="mf-subtle-inset flex flex-col items-center justify-center rounded-lg border-dashed px-4 py-5 text-center">
              <FolderInput className="mb-1.5 h-6 w-6 text-[#0F766E]/70" />
              <p className="text-xs font-medium text-[#172B4D]">
                No destination directory selected
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Select the target folder where all mapped source files will be merged.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/70 px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <FolderCheck className="h-4 w-4 shrink-0 text-[#0F766E]" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-xs font-semibold text-[#172B4D]">
                      {destination.folderName}
                    </span>
                    {getWritePermissionBadge(destination.permissionStatus)}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">
                    {destination.topLevelFolders.length} top-level subfolder(s) detected
                    {destination.error ? ` • ${destination.error}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {(destination.permissionStatus === 'prompt' ||
                  destination.permissionStatus === 'denied') &&
                  destination.handle && (
                    <Button
                      size="sm"
                      variant="warning"
                      disabled={disabled}
                      onClick={onGrantAccess}
                    >
                      <KeyRound className="h-3 w-3" />
                      Grant Access
                    </Button>
                  )}

                <Button
                  size="sm"
                  variant="outline"
                  disabled={disabled || !destination.handle}
                  onClick={onRefreshDestination}
                >
                  <RefreshCw className="h-3 w-3" />
                  Refresh
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  disabled={disabled}
                  onClick={onSelectDestination}
                >
                  {destination.handle ? 'Change Folder' : 'Reconnect Folder'}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
};
