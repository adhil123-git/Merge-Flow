import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { MergePlanItem } from '@/types/mergeflow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatBytes } from '@/utils/pathValidation';

interface FileComparisonProps {
  item: MergePlanItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function tryFormatJson(text: string, filename: string): string {
  if (!filename.toLowerCase().endsWith('.json')) return text;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export const FileComparison: React.FC<FileComparisonProps> = ({
  item,
  open,
  onOpenChange,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [destText, setDestText] = useState('');
  const [formatJson, setFormatJson] = useState(true);

  useEffect(() => {
    if (!open || !item) return;

    let cancelled = false;
    setLoading(true);
    setError('');
    setSourceText('');
    setDestText('');

    (async () => {
      try {
        const srcText = item.sourceHandle
          ? await (await item.sourceHandle.getFile()).text()
          : '(Source file unavailable)';
        const dstText = item.destinationHandle
          ? await (await item.destinationHandle.getFile()).text()
          : '(File does not exist in destination yet)';

        if (!cancelled) {
          setSourceText(srcText);
          setDestText(dstText);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to read file contents.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, item]);

  if (!item) return null;

  const isJson = item.sourceFileName.toLowerCase().endsWith('.json');
  const displaySource = formatJson
    ? tryFormatJson(sourceText, item.sourceFileName)
    : sourceText;
  const displayDest = formatJson
    ? tryFormatJson(destText, item.sourceFileName)
    : destText;

  const srcLines = displaySource.split('\n');
  const dstLines = displayDest.split('\n');
  const maxLines = Math.max(srcLines.length, dstLines.length);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle className="text-sm font-semibold">
                Compare: {item.destinationRelativePath}
              </DialogTitle>
              <DialogDescription>
                Source ({item.sourceAlias}): {item.sourceRelativePath}
              </DialogDescription>
            </div>
            {isJson && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setFormatJson((v) => !v)}
              >
                {formatJson ? 'Show Raw' : 'Pretty JSON'}
              </Button>
            )}
          </div>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-xs text-[#64748B]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#0F766E]" />
            Loading file contents...
          </div>
        ) : error ? (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#DC2626]">
            {error}
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden md:grid-cols-2">
            <div className="flex min-h-0 flex-col rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-white px-3 py-2">
                <span className="text-xs font-semibold text-[#172B4D]">
                  Source ({item.sourceAlias})
                </span>
                <Badge variant="primary">
                  {typeof item.sourceSize === 'number'
                    ? formatBytes(item.sourceSize)
                    : 'Source'}
                </Badge>
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-2 font-mono text-[11px] leading-5">
                {Array.from({ length: maxLines }).map((_, idx) => {
                  const line = srcLines[idx];
                  const differs = line !== dstLines[idx];
                  if (line === undefined) return null;
                  return (
                    <div
                      key={idx}
                      className={`flex px-1.5 ${
                        differs ? 'bg-[#F0FDFA] text-[#0F766E]' : 'text-[#172B4D]'
                      }`}
                    >
                      <span className="w-8 shrink-0 select-none text-right pr-2 text-[#94A3B8]">
                        {idx + 1}
                      </span>
                      <span className="whitespace-pre-wrap break-all">{line}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex min-h-0 flex-col rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-white px-3 py-2">
                <span className="text-xs font-semibold text-[#172B4D]">
                  Destination (Current)
                </span>
                <Badge variant="neutral">
                  {typeof item.destinationSize === 'number'
                    ? formatBytes(item.destinationSize)
                    : 'Not present'}
                </Badge>
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-2 font-mono text-[11px] leading-5">
                {Array.from({ length: maxLines }).map((_, idx) => {
                  const line = dstLines[idx];
                  const differs = line !== srcLines[idx];
                  if (line === undefined) return null;
                  return (
                    <div
                      key={idx}
                      className={`flex px-1.5 ${
                        differs ? 'bg-[#FFFBEB] text-[#B45309]' : 'text-[#172B4D]'
                      }`}
                    >
                      <span className="w-8 shrink-0 select-none text-right pr-2 text-[#94A3B8]">
                        {idx + 1}
                      </span>
                      <span className="whitespace-pre-wrap break-all">{line}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
