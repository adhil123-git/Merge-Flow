import React, { useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { SavedConfiguration } from '@/types/mergeflow';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

interface SaveConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultName: string;
  onSave: (name: string) => void;
}

export const SaveConfigDialog: React.FC<SaveConfigDialogProps> = ({
  open,
  onOpenChange,
  defaultName,
  onSave,
}) => {
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setName(defaultName);
      setError('');
    }
  }, [open, defaultName]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a configuration name.');
      return;
    }
    onSave(trimmed);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Save Merge Configuration</DialogTitle>
          <DialogDescription>
            Save sources, folder mappings, file mappings, options, and directory handles locally in IndexedDB.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="config-name-input"
              className="mb-1 block text-xs font-medium text-[#172B4D]"
            >
              Configuration Name
            </label>
            <Input
              id="config-name-input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="e.g. R4M Complete Merge"
              autoFocus
            />
            {error && <p className="mt-1 text-xs text-[#DC2626]">{error}</p>}
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit">Save Configuration</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

interface ManageConfigsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  configurations: SavedConfiguration[];
  selectedConfigId: string | null;
  onLoadConfig: (id: string) => void;
  onRenameConfig: (id: string, newName: string) => void;
  onDeleteConfig: (id: string) => void;
}

export const ManageConfigsDialog: React.FC<ManageConfigsDialogProps> = ({
  open,
  onOpenChange,
  configurations,
  selectedConfigId,
  onLoadConfig,
  onRenameConfig,
  onDeleteConfig,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const startEdit = (cfg: SavedConfiguration) => {
    setEditingId(cfg.id);
    setEditingName(cfg.name);
  };

  const commitEdit = (id: string) => {
    const trimmed = editingName.trim();
    if (trimmed) {
      onRenameConfig(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Manage Saved Configurations</DialogTitle>
          <DialogDescription>
            Load, rename, or remove locally stored merge configurations.
          </DialogDescription>
        </DialogHeader>

        {configurations.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#64748B]">
            No saved configurations yet.
          </p>
        ) : (
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {configurations.map((cfg) => {
              const isSelected = cfg.id === selectedConfigId;
              const isEditing = editingId === cfg.id;
              return (
                <div
                  key={cfg.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitEdit(cfg.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="h-7"
                          autoFocus
                        />
                        <Button size="sm" onClick={() => commitEdit(cfg.id)}>
                          Save
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-[#172B4D]">
                            {cfg.name}
                          </span>
                          {isSelected && (
                            <span className="rounded bg-[#F0FDFA] px-1.5 py-0.5 text-[10px] font-medium text-[#0F766E] border border-[#99F6E4]">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#64748B]">
                          {cfg.sources.length} source(s) • {cfg.folderMappings.length} folder map(s) •{' '}
                          {cfg.fileMappings.length} file map(s)
                        </p>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1">
                      {!isSelected && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            onLoadConfig(cfg.id);
                            onOpenChange(false);
                          }}
                        >
                          Load
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Rename configuration"
                        onClick={() => startEdit(cfg)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Delete configuration"
                        className="text-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        onClick={() => onDeleteConfig(cfg.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
