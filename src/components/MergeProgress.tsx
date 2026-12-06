import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Square,
  XCircle,
} from 'lucide-react';
import type { MergeProgressState } from '@/types/mergeflow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface MergeProgressProps {
  progress: MergeProgressState;
  onCancelMerge: () => void;
}

function getStatusBadge(status: MergeProgressState['status']) {
  switch (status) {
    case 'running':
      return (
        <Badge variant="primary">
          <Loader2 className="h-3 w-3 animate-spin" />
          Merging...
        </Badge>
      );
    case 'completed':
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" />
          Completed
        </Badge>
      );
    case 'completed_with_errors':
      return (
        <Badge variant="error">
          <AlertTriangle className="h-3 w-3" />
          Completed with Errors
        </Badge>
      );
    case 'cancelled':
      return (
        <Badge variant="warning">
          <XCircle className="h-3 w-3" />
          Cancelled
        </Badge>
      );
    default:
      return <Badge variant="neutral">Ready</Badge>;
  }
}

export const MergeProgress: React.FC<MergeProgressProps> = ({
  progress,
  onCancelMerge,
}) => {
  const isRunning = progress.status === 'running';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {getStatusBadge(progress.status)}
          {progress.backupFolderName && (
            <Badge variant="primary">
              Backup: {progress.backupFolderName}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-3">
          {isRunning && (
            <Button size="sm" variant="destructive" onClick={onCancelMerge}>
              <Square className="h-3 w-3 fill-current" />
              Cancel Merge
            </Button>
          )}
          <span className="text-xs font-semibold text-[#172B4D]">
            {progress.percentage}%
          </span>
        </div>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
        <div
          className={`h-full transition-all duration-200 ${
            progress.status === 'completed_with_errors'
              ? 'bg-[#D97706]'
              : progress.status === 'cancelled'
              ? 'bg-[#64748B]'
              : 'bg-[#0F766E]'
          }`}
          style={{ width: `${progress.percentage}%` }}
        />
      </div>

      {isRunning && (
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B]">
          <span>
            Current Source:{' '}
            <strong className="text-[#172B4D]">
              {progress.currentSource || '—'}
            </strong>
          </span>
          <span>
            Current File:{' '}
            <strong className="font-mono text-[#172B4D]">
              {progress.currentFilename || '—'}
            </strong>
          </span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
          <div className="text-[10px] text-[#64748B]">Total</div>
          <div className="text-xs font-bold text-[#172B4D]">
            {progress.totalFiles}
          </div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
          <div className="text-[10px] text-[#64748B]">Processed</div>
          <div className="text-xs font-bold text-[#172B4D]">
            {progress.processedFiles}
          </div>
        </div>
        <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1.5">
          <div className="text-[10px] text-[#16A34A]">Copied</div>
          <div className="text-xs font-bold text-[#16A34A]">
            {progress.copiedFiles}
          </div>
        </div>
        <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5">
          <div className="text-[10px] text-[#D97706]">Replaced</div>
          <div className="text-xs font-bold text-[#D97706]">
            {progress.replacedFiles}
          </div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
          <div className="text-[10px] text-[#64748B]">Skipped</div>
          <div className="text-xs font-bold text-[#64748B]">
            {progress.skippedFiles}
          </div>
        </div>
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5">
          <div className="text-[10px] text-[#DC2626]">Failed</div>
          <div className="text-xs font-bold text-[#DC2626]">
            {progress.failedFiles}
          </div>
        </div>
      </div>
    </div>
  );
};
