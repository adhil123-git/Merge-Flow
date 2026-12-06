import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  FolderSync,
  Pencil,
  Plus,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  DestinationDirectory,
  FolderMapping,
  SourceDirectory,
} from '@/types/mergeflow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { validateRelativePath } from '@/utils/pathValidation';

interface FolderMappingTableProps {
  mappings: FolderMapping[];
  sources: SourceDirectory[];
  destination: DestinationDirectory | null;
  collapsed: boolean;
  disabled: boolean;
  onToggleCollapse: () => void;
  onAddMapping: (fromFolder: string, toFolder: string) => void;
  onUpdateMapping: (id: string, fromFolder: string, toFolder: string) => void;
  onDeleteMapping: (id: string) => void;
  onToggleMapping: (id: string, enabled: boolean) => void;
  onAutoMap: () => void;
}

export const FolderMappingTable: React.FC<FolderMappingTableProps> = ({
  mappings,
  sources,
  destination,
  collapsed,
  disabled,
  onToggleCollapse,
  onAddMapping,
  onUpdateMapping,
  onDeleteMapping,
  onToggleMapping,
  onAutoMap,
}) => {
  const [newFrom, setNewFrom] = useState('');
  const [newTo, setNewTo] = useState('');
  const [addError, setAddError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFrom, setEditFrom] = useState('');
  const [editTo, setEditTo] = useState('');
  const [editError, setEditError] = useState('');

  const availableSourceFolders = useMemo(() => {
    const set = new Set<string>();
    for (const src of sources) {
      for (const folder of src.topLevelFolders) {
        set.add(folder);
      }
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
  }, [sources]);

  const availableDestFolders = useMemo(() => {
    return destination?.topLevelFolders ?? [];
  }, [destination]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const fromCheck = validateRelativePath(newFrom, { label: 'FROM folder' });
    if (!fromCheck.valid) {
      setAddError(fromCheck.error ?? 'Invalid FROM folder.');
      return;
    }
    const toTarget = newTo.trim() ? newTo : fromCheck.normalized;
    const toCheck = validateRelativePath(toTarget, { label: 'TO folder' });
    if (!toCheck.valid) {
      setAddError(toCheck.error ?? 'Invalid TO folder.');
      return;
    }

    onAddMapping(fromCheck.normalized, toCheck.normalized);
    setNewFrom('');
    setNewTo('');
    setAddError('');
  };

  const startEdit = (m: FolderMapping) => {
    setEditingId(m.id);
    setEditFrom(m.fromFolder);
    setEditTo(m.toFolder);
    setEditError('');
  };

  const saveEdit = (id: string) => {
    const fromCheck = validateRelativePath(editFrom, { label: 'FROM folder' });
    if (!fromCheck.valid) {
      setEditError(fromCheck.error ?? 'Invalid FROM folder.');
      return;
    }
    const toCheck = validateRelativePath(editTo, { label: 'TO folder' });
    if (!toCheck.valid) {
      setEditError(toCheck.error ?? 'Invalid TO folder.');
      return;
    }
    onUpdateMapping(id, fromCheck.normalized, toCheck.normalized);
    setEditingId(null);
    setEditError('');
  };

  const enabledCount = mappings.filter((m) => m.enabled).length;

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
          <CardTitle>3. Common Folder Mapping</CardTitle>
          <Badge variant="primary">{enabledCount} enabled</Badge>
        </button>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={disabled || availableSourceFolders.length === 0}
            onClick={onAutoMap}
            title="Automatically map matching top-level subfolders found across enabled sources"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Auto Map
          </Button>
        </div>
      </CardHeader>

      {!collapsed && (
        <CardContent className="space-y-3 p-3">
          <form
            onSubmit={handleAdd}
            className="flex flex-wrap items-end gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5"
          >
            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                FROM Folder (Source)
              </label>
              <Input
                list="mf-source-folder-options"
                value={newFrom}
                disabled={disabled}
                onChange={(e) => {
                  setNewFrom(e.target.value);
                  setAddError('');
                }}
                placeholder="e.g. data_set"
              />
            </div>

            <div className="hidden pb-1.5 text-[#64748B] sm:block">
              <ArrowRight className="h-4 w-4" />
            </div>

            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                TO Folder (Destination)
              </label>
              <Input
                list="mf-dest-folder-options"
                value={newTo}
                disabled={disabled}
                onChange={(e) => {
                  setNewTo(e.target.value);
                  setAddError('');
                }}
                placeholder="Defaults to FROM folder name"
              />
            </div>

            <Button type="submit" size="default" disabled={disabled}>
              <Plus className="h-3.5 w-3.5" />
              Add Mapping
            </Button>

            {addError && (
              <p className="w-full text-xs text-[#DC2626]">{addError}</p>
            )}
          </form>

          <datalist id="mf-source-folder-options">
            {availableSourceFolders.map((folder) => (
              <option key={folder} value={folder} />
            ))}
          </datalist>
          <datalist id="mf-dest-folder-options">
            {availableDestFolders.map((folder) => (
              <option key={folder} value={folder} />
            ))}
          </datalist>

          {mappings.length === 0 ? (
            <div className="mf-subtle-inset flex items-center justify-center gap-2 rounded-lg border-dashed py-5 text-xs text-[#64748B]">
              <FolderSync className="h-4 w-4 text-[#0F766E]/70" />
              <span>
                No folder mappings configured. Add a mapping above or click{' '}
                <strong>Auto Map</strong> after adding source folders.
              </span>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B]">
                  <tr className="border-b border-[#E2E8F0]">
                    <th className="w-10 px-3 py-2 text-center">On</th>
                    <th className="px-3 py-2">FROM Folder</th>
                    <th className="w-8 px-1 py-2 text-center"></th>
                    <th className="px-3 py-2">TO Folder</th>
                    <th className="w-24 px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {mappings.map((m) => {
                    const isEditing = editingId === m.id;
                    return (
                      <tr
                        key={m.id}
                        className={!m.enabled ? 'bg-[#F8FAFC]/60 opacity-60' : undefined}
                      >
                        <td className="px-3 py-1.5 text-center">
                          <Checkbox
                            checked={m.enabled}
                            disabled={disabled}
                            onCheckedChange={(checked) =>
                              onToggleMapping(m.id, Boolean(checked))
                            }
                            aria-label={`Enable mapping ${m.fromFolder}`}
                          />
                        </td>

                        <td className="px-3 py-1.5 font-mono text-xs text-[#172B4D]">
                          {isEditing ? (
                            <Input
                              list="mf-source-folder-options"
                              value={editFrom}
                              onChange={(e) => {
                                setEditFrom(e.target.value);
                                setEditError('');
                              }}
                              className="h-7 font-mono"
                            />
                          ) : (
                            m.fromFolder
                          )}
                        </td>

                        <td className="px-1 py-1.5 text-center text-[#94A3B8]">
                          <ArrowRight className="mx-auto h-3.5 w-3.5" />
                        </td>

                        <td className="px-3 py-1.5 font-mono text-xs text-[#0F766E] font-medium">
                          {isEditing ? (
                            <Input
                              list="mf-dest-folder-options"
                              value={editTo}
                              onChange={(e) => {
                                setEditTo(e.target.value);
                                setEditError('');
                              }}
                              className="h-7 font-mono"
                            />
                          ) : (
                            m.toFolder
                          )}
                        </td>

                        <td className="px-3 py-1.5 text-right">
                          {isEditing ? (
                            <div className="flex justify-end gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => saveEdit(m.id)}
                                title="Save"
                                className="text-[#16A34A]"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => {
                                  setEditingId(null);
                                  setEditError('');
                                }}
                                title="Cancel"
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <div className="flex justify-end gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                disabled={disabled}
                                onClick={() => startEdit(m)}
                                title="Edit mapping"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                disabled={disabled}
                                onClick={() => onDeleteMapping(m.id)}
                                title="Delete mapping"
                                className="text-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {editError && (
                <p className="border-t border-[#E2E8F0] bg-[#FEF2F2] px-3 py-1.5 text-xs text-[#DC2626]">
                  {editError}
                </p>
              )}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
};
