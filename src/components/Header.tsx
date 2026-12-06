import React, { useRef } from 'react';
import {
  Download,
  FolderGit2,
  Save,
  Settings2,
  Upload,
} from 'lucide-react';
import type { SavedConfiguration } from '@/types/mergeflow';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';

interface HeaderProps {
  configurations: SavedConfiguration[];
  selectedConfigId: string | null;
  hasUnsavedChanges: boolean;
  onSelectConfig: (configId: string) => void;
  onOpenSaveDialog: () => void;
  onQuickUpdateConfig: () => void;
  onOpenManageDialog: () => void;
  onImportConfigFile: (file: File) => void;
  onExportConfig: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  configurations,
  selectedConfigId,
  hasUnsavedChanges,
  onSelectConfig,
  onOpenSaveDialog,
  onQuickUpdateConfig,
  onOpenManageDialog,
  onImportConfigFile,
  onExportConfig,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportConfigFile(file);
    }
    e.target.value = '';
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F766E] text-white shadow-sm">
            <FolderGit2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-[#172B4D]">
                MergeFlow
              </h1>
              <span className="rounded bg-[#F0FDFA] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#0F766E] border border-[#CCFBF1]">
                Local-Only
              </span>
            </div>
            <p className="text-xs text-[#64748B]">Multi-source file merger</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="saved-config-select"
              className="sr-only"
            >
              Saved configuration
            </label>
            <Select
              id="saved-config-select"
              value={selectedConfigId ?? ''}
              onChange={(e) => onSelectConfig(e.target.value)}
              className="w-48 sm:w-56"
              aria-label="Saved configuration"
            >
              <option value="">-- Current Working Draft --</option>
              {configurations.map((cfg) => (
                <option key={cfg.id} value={cfg.id}>
                  {cfg.name}
                </option>
              ))}
            </Select>
          </div>

          {selectedConfigId && (
            <Button
              variant={hasUnsavedChanges ? 'default' : 'outline'}
              size="sm"
              onClick={onQuickUpdateConfig}
              title="Update selected configuration"
            >
              <Save className="h-3.5 w-3.5" />
              Update
            </Button>
          )}

          <Button
            variant={selectedConfigId ? 'outline' : 'default'}
            size="sm"
            onClick={onOpenSaveDialog}
          >
            <Save className="h-3.5 w-3.5" />
            Save Configuration
          </Button>

          {configurations.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenManageDialog}
              title="Rename or delete saved configurations"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Manage
            </Button>
          )}

          <div className="h-5 w-px bg-[#E2E8F0] hidden sm:block" />

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleFileChange}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            Import
          </Button>
          <Button variant="outline" size="sm" onClick={onExportConfig}>
            <Download className="h-3.5 w-3.5" />
            Export
          </Button>
        </div>
      </div>
    </header>
  );
};
