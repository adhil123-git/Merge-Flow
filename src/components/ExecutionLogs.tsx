import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Trash2 } from 'lucide-react';
import type { ExecutionLogEntry } from '@/types/mergeflow';
import { Button } from '@/components/ui/button';

interface ExecutionLogsProps {
  logs: ExecutionLogEntry[];
  onClearLogs: () => void;
}

function getLevelColor(level: ExecutionLogEntry['level']): string {
  switch (level) {
    case 'COPY':
    case 'SUCCESS':
      return 'text-[#16A34A]';
    case 'REPLACE':
    case 'WARN':
      return 'text-[#D97706]';
    case 'BACKUP':
    case 'INFO':
      return 'text-[#0F766E]';
    case 'ERROR':
      return 'text-[#DC2626]';
    case 'SKIP':
    default:
      return 'text-[#64748B]';
  }
}

function formatLogText(logs: ExecutionLogEntry[]): string {
  return logs
    .map((entry) => {
      const time = new Date(entry.timestamp).toLocaleTimeString();
      return `${time} [${entry.level}] ${entry.message}`;
    })
    .join('\n');
}

export const ExecutionLogs: React.FC<ExecutionLogsProps> = ({
  logs,
  onClearLogs,
}) => {
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [logs.length]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatLogText(logs));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleDownload = () => {
    const blob = new Blob([formatLogText(logs)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mergeflow-logs-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#172B4D]">
          Execution Log ({logs.length})
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            disabled={logs.length === 0}
            onClick={handleCopy}
          >
            {copied ? (
              <Check className="h-3 w-3 text-[#16A34A]" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            {copied ? 'Copied' : 'Copy Logs'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={logs.length === 0}
            onClick={handleDownload}
          >
            <Download className="h-3 w-3" />
            Download Logs
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={logs.length === 0}
            onClick={onClearLogs}
          >
            <Trash2 className="h-3 w-3" />
            Clear Logs
          </Button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="h-52 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 font-mono text-[11px] leading-5"
      >
        {logs.length === 0 ? (
          <div className="py-12 text-center font-sans text-xs text-[#64748B]">
            Execution logs will appear here when scanning or merging files.
          </div>
        ) : (
          logs.map((entry) => (
            <div key={entry.id} className="flex gap-2">
              <span className="shrink-0 text-[#94A3B8]">
                {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
              <span className={`shrink-0 font-semibold ${getLevelColor(entry.level)}`}>
                [{entry.level}]
              </span>
              <span className="break-all text-[#172B4D]">{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
