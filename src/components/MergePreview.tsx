import React, { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Eye,
  FileSearch,
  Search,
} from 'lucide-react';
import type { MergePlanItem, PreviewAction, ScanSummary } from '@/types/mergeflow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { formatBytes, isTextFile } from '@/utils/pathValidation';

interface MergePreviewProps {
  items: MergePlanItem[];
  summary: ScanSummary | null;
  isScanning: boolean;
  scanStatusText: string;
  isScanStale: boolean;
  collapsed: boolean;
  disabled: boolean;
  onToggleCollapse: () => void;
  onToggleItemIncluded: (itemId: string, included: boolean) => void;
  onSelectAllEligible: (selectAll: boolean) => void;
  onCompareItem: (item: MergePlanItem) => void;
}

function renderActionBadge(item: MergePlanItem) {
  switch (item.action) {
    case 'copy':
      return <Badge variant="success">New</Badge>;
    case 'replace':
      return <Badge variant="warning">Replace</Badge>;
    case 'skip':
      return <Badge variant="neutral">Identical</Badge>;
    case 'missing_folder':
      return <Badge variant="neutral">Missing folder</Badge>;
    case 'conflict':
      return (
        <div className="flex items-center gap-1">
          <Badge variant="warning">Conflict</Badge>
          <span className="text-[10px] text-[#64748B]">
            ({item.executionAction === 'copy' ? 'Copy' : 'Replace'})
          </span>
        </div>
      );
    case 'error':
      return <Badge variant="error">Error</Badge>;
    default:
      return <Badge variant="neutral">{item.action}</Badge>;
  }
}

export const MergePreview: React.FC<MergePreviewProps> = ({
  items,
  summary,
  isScanning,
  scanStatusText,
  isScanStale,
  collapsed,
  disabled,
  onToggleCollapse,
  onToggleItemIncluded,
  onSelectAllEligible,
  onCompareItem,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [folderFilter, setFolderFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState<'all' | PreviewAction>('all');

  const debouncedSearch = useDebouncedValue(searchQuery, 180);
  const parentRef = useRef<HTMLDivElement>(null);

  const uniqueSources = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      map.set(item.sourceId, item.sourceAlias);
    }
    return Array.from(map.entries());
  }, [items]);

  const uniqueFolders = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.destinationFolder) {
        set.add(item.destinationFolder);
      }
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
  }, [items]);

  const conflictItems = useMemo(
    () => items.filter((item) => item.hasConflict),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (sourceFilter !== 'all' && item.sourceId !== sourceFilter) return false;
      if (folderFilter !== 'all' && item.destinationFolder !== folderFilter)
        return false;
      if (actionFilter !== 'all') {
        if (actionFilter === 'conflict') {
          if (!item.hasConflict && item.action !== 'conflict') return false;
        } else if (item.action !== actionFilter) {
          return false;
        }
      }
      if (q) {
        const matches =
          item.sourceFileName.toLowerCase().includes(q) ||
          item.sourceRelativePath.toLowerCase().includes(q) ||
          item.destinationRelativePath.toLowerCase().includes(q) ||
          item.sourceAlias.toLowerCase().includes(q) ||
          item.sourceId.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [items, sourceFilter, folderFilter, actionFilter, debouncedSearch]);

  const eligibleItems = useMemo(
    () =>
      items.filter(
        (i) => i.executionAction === 'copy' || i.executionAction === 'replace'
      ),
    [items]
  );
  const selectedEligibleCount = useMemo(
    () => eligibleItems.filter((i) => i.included).length,
    [eligibleItems]
  );

  const rowVirtualizer = useVirtualizer({
    count: filteredItems.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 46,
    overscan: 12,
  });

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
          <CardTitle>6. Merge Preview</CardTitle>
          {summary && (
            <Badge variant="primary">
              {selectedEligibleCount} / {eligibleItems.length} selected
            </Badge>
          )}
          {isScanStale && summary && (
            <Badge variant="warning">Configuration changed — re-scan required</Badge>
          )}
        </button>

        {isScanning && (
          <span className="text-xs font-medium text-[#0F766E]">
            {scanStatusText || 'Scanning...'}
          </span>
        )}
      </CardHeader>

      {!collapsed && (
        <CardContent className="space-y-3 p-3">
          {!summary && !isScanning ? (
            <div className="mf-subtle-inset flex flex-col items-center justify-center rounded-lg border-dashed px-4 py-8 text-center">
              <FileSearch className="mb-2 h-7 w-7 text-[#0F766E]/70" />
              <p className="text-xs font-medium text-[#172B4D]">
                No scan preview generated yet
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Click <strong>Scan &amp; Preview</strong> to inspect files across all enabled sources without modifying any files.
              </p>
            </div>
          ) : null}

          {summary && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2">
                  <div className="text-[11px] text-[#64748B]">Sources</div>
                  <div className="text-sm font-bold text-[#172B4D]">
                    {summary.totalSources}
                  </div>
                </div>
                <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-2">
                  <div className="text-[11px] text-[#16A34A]">New Files</div>
                  <div className="text-sm font-bold text-[#16A34A]">
                    {summary.newFiles.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-2">
                  <div className="text-[11px] text-[#D97706]">To Replace</div>
                  <div className="text-sm font-bold text-[#D97706]">
                    {summary.filesToReplace.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2">
                  <div className="text-[11px] text-[#64748B]">Identical</div>
                  <div className="text-sm font-bold text-[#64748B]">
                    {summary.identicalFiles.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2">
                  <div className="text-[11px] text-[#64748B]">Missing Skipped</div>
                  <div className="text-sm font-bold text-[#64748B]">
                    {summary.missingFoldersSkipped.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-2">
                  <div className="text-[11px] text-[#D97706]">Duplicates</div>
                  <div className="text-sm font-bold text-[#D97706]">
                    {summary.duplicateDestinationFiles.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-2">
                  <div className="text-[11px] text-[#DC2626]">Errors</div>
                  <div className="text-sm font-bold text-[#DC2626]">
                    {summary.errors.toLocaleString()}
                  </div>
                </div>
              </div>

              {conflictItems.length > 0 && (
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-xs text-[#92400E]">
                  <div className="flex items-center gap-1.5 font-semibold text-[#B45309]">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" />
                    <span>
                      {conflictItems.length} duplicate destination file(s) detected across multiple sources (last source in order wins)
                    </span>
                  </div>
                  <ul className="mt-1.5 max-h-24 space-y-1 overflow-y-auto pl-5 text-[11px] list-disc">
                    {conflictItems.slice(0, 20).map((ci) => (
                      <li key={ci.id}>
                        <span className="font-mono font-medium">
                          {ci.destinationRelativePath}
                        </span>
                        {' — sources: '}
                        {ci.conflictSources?.map((s) => s.sourceAlias).join(', ')}
                        {' -> winner: '}
                        <strong>{ci.winningSourceAlias}</strong>
                      </li>
                    ))}
                    {conflictItems.length > 20 && (
                      <li>...and {conflictItems.length - 20} more conflict(s).</li>
                    )}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative min-w-[200px] flex-1 max-w-xs">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search filename, path, or UUID..."
                      className="pl-8"
                    />
                  </div>

                  <Select
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                    className="w-40"
                    aria-label="Filter by source"
                  >
                    <option value="all">All Sources</option>
                    {uniqueSources.map(([id, alias]) => (
                      <option key={id} value={id}>
                        {alias}
                      </option>
                    ))}
                  </Select>

                  <Select
                    value={folderFilter}
                    onChange={(e) => setFolderFilter(e.target.value)}
                    className="w-40"
                    aria-label="Filter by folder"
                  >
                    <option value="all">All Folders</option>
                    {uniqueFolders.map((folder) => (
                      <option key={folder} value={folder}>
                        {folder}
                      </option>
                    ))}
                  </Select>

                  <Select
                    value={actionFilter}
                    onChange={(e) =>
                      setActionFilter(e.target.value as 'all' | PreviewAction)
                    }
                    className="w-40"
                    aria-label="Filter by action"
                  >
                    <option value="all">All Actions</option>
                    <option value="copy">New (Copy)</option>
                    <option value="replace">Replace</option>
                    <option value="skip">Identical / Skip</option>
                    <option value="missing_folder">Missing Folder</option>
                    <option value="conflict">Conflict</option>
                    <option value="error">Error</option>
                  </Select>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={disabled || eligibleItems.length === 0}
                    onClick={() => onSelectAllEligible(true)}
                  >
                    Select All Eligible
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={disabled || selectedEligibleCount === 0}
                    onClick={() => onSelectAllEligible(false)}
                  >
                    Clear Selection
                  </Button>
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
                <div className="grid grid-cols-[40px_130px_1fr_1fr_140px_76px] items-center border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[11px] font-semibold text-[#64748B]">
                  <div className="text-center">Inc</div>
                  <div>Source</div>
                  <div>Filename &amp; Source Path</div>
                  <div>Destination Path</div>
                  <div>Action</div>
                  <div className="text-right">Compare</div>
                </div>

                {filteredItems.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#64748B]">
                    No items match the current filters.
                  </div>
                ) : (
                  <div
                    ref={parentRef}
                    className="max-h-[380px] overflow-auto"
                  >
                    <div
                      style={{
                        height: `${rowVirtualizer.getTotalSize()}px`,
                        position: 'relative',
                        width: '100%',
                      }}
                    >
                      {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                        const item = filteredItems[virtualRow.index];
                        const isEligible =
                          item.executionAction === 'copy' ||
                          item.executionAction === 'replace';
                        const canCompare =
                          (item.executionAction === 'replace' ||
                            item.action === 'conflict') &&
                          isTextFile(item.sourceFileName) &&
                          Boolean(item.sourceHandle);

                        return (
                          <div
                            key={item.id}
                            style={{
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              width: '100%',
                              height: `${virtualRow.size}px`,
                              transform: `translateY(${virtualRow.start}px)`,
                            }}
                            className="grid grid-cols-[40px_130px_1fr_1fr_140px_76px] items-center border-b border-[#E2E8F0] px-3 text-xs hover:bg-[#F8FAFC]"
                          >
                            <div className="flex justify-center">
                              <Checkbox
                                checked={item.included}
                                disabled={disabled || !isEligible}
                                onCheckedChange={(v) =>
                                  onToggleItemIncluded(item.id, Boolean(v))
                                }
                                aria-label={`Include ${item.destinationRelativePath}`}
                              />
                            </div>

                            <div
                              className="truncate pr-2 font-medium text-[#172B4D]"
                              title={item.sourceAlias}
                            >
                              {item.sourceAlias}
                            </div>

                            <div className="min-w-0 pr-3">
                              <div
                                className="truncate font-medium text-[#172B4D]"
                                title={item.sourceRelativePath}
                              >
                                {item.sourceFileName}
                              </div>
                              <div
                                className="truncate font-mono text-[10px] text-[#64748B]"
                                title={item.sourceRelativePath}
                              >
                                {item.sourceRelativePath}
                                {typeof item.sourceSize === 'number'
                                  ? ` (${formatBytes(item.sourceSize)})`
                                  : ''}
                              </div>
                            </div>

                            <div className="min-w-0 pr-3">
                              <div
                                className="truncate font-mono text-[11px] text-[#0F766E]"
                                title={item.destinationRelativePath}
                              >
                                {item.destinationRelativePath || '—'}
                              </div>
                              <div
                                className="truncate text-[10px] text-[#64748B]"
                                title={item.reason}
                              >
                                {item.reason}
                              </div>
                            </div>

                            <div>{renderActionBadge(item)}</div>

                            <div className="flex justify-end">
                              {canCompare ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => onCompareItem(item)}
                                  title="Compare source and destination content"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  Diff
                                </Button>
                              ) : (
                                <span className="text-[11px] text-[#CBD5E1]">—</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </CardContent>
      )}
    </Card>
  );
};
