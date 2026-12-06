import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DestinationDirectory,
  FileMapping,
  SourceDirectory,
} from '@/types/mergeflow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { validateRelativePath } from '@/utils/pathValidation';

interface FileMappingTableProps {
  fileMappings: FileMapping[];
  sources: SourceDirectory[];
  destination: DestinationDirectory | null;
  collapsed: boolean;
  disabled: boolean;
  onToggleCollapse: () => void;
  onAddFileMapping: (sourceId: string, fromFile: string, toFile: string) => void;
  onUpdateFileMapping: (
    id: string,
    sourceId: string,
    fromFile: string,
    toFile: string
  ) => void;
  onDeleteFileMapping: (id: string) => void;
  onToggleFileMapping: (id: string, enabled: boolean) => void;
}

export const FileMappingTable: React.FC<FileMappingTableProps> = ({
  fileMappings,
  sources,
  destination,
  collapsed,
  disabled,
  onToggleCollapse,
  onAddFileMapping,
  onUpdateFileMapping,
  onDeleteFileMapping,
  onToggleFileMapping,
}) => {
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [newFromFile, setNewFromFile] = useState('');
  const [newToFile, setNewToFile] = useState('');
  const [addError, setAddError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSourceId, setEditSourceId] = useState('');
  const [editFromFile, setEditFromFile] = useState('');
  const [editToFile, setEditToFile] = useState('');
  const [editError, setEditError] = useState('');

  const effectiveSourceId =
    selectedSourceId && sources.some((s) => s.id === selectedSourceId)
      ? selectedSourceId
      : sources[0]?.id ?? '';

  const sourceMap = useMemo(() => {
    const map = new Map<string, SourceDirectory>();
    for (const s of sources) {
      map.set(s.id, s);
    }
    return map;
  }, [sources]);

  const activeSourceFiles =
    sourceMap.get(effectiveSourceId)?.detectedFiles ?? [];
  const editSourceFiles = sourceMap.get(editSourceId)?.detectedFiles ?? [];
  const destFiles = destination?.detectedFiles ?? [];

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSourceId) {
      setAddError('Please add at least one source directory first.');
      return;
    }
    const fromCheck = validateRelativePath(newFromFile, { label: 'FROM file' });
    if (!fromCheck.valid) {
      setAddError(fromCheck.error ?? 'Invalid FROM file.');
      return;
    }
    const toTarget = newToFile.trim() ? newToFile : fromCheck.normalized;
    const toCheck = validateRelativePath(toTarget, { label: 'TO file' });
    if (!toCheck.valid) {
      setAddError(toCheck.error ?? 'Invalid TO file.');
      return;
    }

    onAddFileMapping(effectiveSourceId, fromCheck.normalized, toCheck.normalized);
    setNewFromFile('');
    setNewToFile('');
    setAddError('');
  };

  const startEdit = (fm: FileMapping) => {
    setEditingId(fm.id);
    setEditSourceId(fm.sourceId);
    setEditFromFile(fm.fromFile);
    setEditToFile(fm.toFile);
    setEditError('');
  };

  const saveEdit = (id: string) => {
    const fromCheck = validateRelativePath(editFromFile, { label: 'FROM file' });
    if (!fromCheck.valid) {
      setEditError(fromCheck.error ?? 'Invalid FROM file.');
      return;
    }
    const toCheck = validateRelativePath(editToFile, { label: 'TO file' });
    if (!toCheck.valid) {
      setEditError(toCheck.error ?? 'Invalid TO file.');
      return;
    }
    onUpdateFileMapping(id, editSourceId, fromCheck.normalized, toCheck.normalized);
    setEditingId(null);
    setEditError('');
  };

  const enabledCount = fileMappings.filter((m) => m.enabled).length;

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
          <CardTitle>4. Individual File Mapping</CardTitle>
          <Badge variant="primary">{enabledCount} enabled</Badge>
        </button>

        <span className="text-[11px] text-[#64748B]">
          Root-level files are copied only when explicitly mapped here
        </span>
      </CardHeader>

      {!collapsed && (
        <CardContent className="space-y-3 p-3">
          <form
            onSubmit={handleAdd}
            className="flex flex-wrap items-end gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5"
          >
            <div className="min-w-[150px] sm:w-44">
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                Source Directory
              </label>
              <Select
                value={effectiveSourceId}
                disabled={disabled || sources.length === 0}
                onChange={(e) => {
                  setSelectedSourceId(e.target.value);
                  setAddError('');
                }}
              >
                {sources.length === 0 ? (
                  <option value="">No sources added</option>
                ) : (
                  sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.alias}
                    </option>
                  ))
                )}
              </Select>
            </div>

            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                FROM File (Source)
              </label>
              <Input
                list="mf-source-file-options"
                value={newFromFile}
                disabled={disabled}
                onChange={(e) => {
                  setNewFromFile(e.target.value);
                  setAddError('');
                }}
                placeholder="e.g. manifest.json"
              />
            </div>

            <div className="hidden pb-1.5 text-[#64748B] sm:block">
              <ArrowRight className="h-4 w-4" />
            </div>

            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                TO File (Destination)
              </label>
              <Input
                list="mf-dest-file-options"
                value={newToFile}
                disabled={disabled}
                onChange={(e) => {
                  setNewToFile(e.target.value);
                  setAddError('');
                }}
                placeholder="e.g. coremanifest.json"
              />
            </div>

            <Button
              type="submit"
              size="default"
              disabled={disabled || sources.length === 0}
            >
              <Plus className="h-3.5 w-3.5" />
              Add File Mapping
            </Button>

            {addError && (
              <p className="w-full text-xs text-[#DC2626]">{addError}</p>
            )}
          </form>

          <datalist id="mf-source-file-options">
            {activeSourceFiles.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
          <datalist id="mf-edit-source-file-options">
            {editSourceFiles.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
          <datalist id="mf-dest-file-options">
            {destFiles.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>

          {fileMappings.length === 0 ? (
            <div className="mf-subtle-inset flex items-center justify-center gap-2 rounded-lg border-dashed py-5 text-xs text-[#64748B]">
              <FileCode2 className="h-4 w-4 text-[#0F766E]/70" />
              <span>
                No individual file mappings configured (e.g. mapping{' '}
                <code>manifest.json</code> to source-specific filenames).
              </span>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B]">
                  <tr className="border-b border-[#E2E8F0]">
                    <th className="w-10 px-3 py-2 text-center">On</th>
                    <th className="px-3 py-2">Source</th>
                    <th className="px-3 py-2">FROM File</th>
                    <th className="w-8 px-1 py-2 text-center"></th>
                    <th className="px-3 py-2">TO File</th>
                    <th className="w-24 px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {fileMappings.map((fm) => {
                    const isEditing = editingId === fm.id;
                    const src = sourceMap.get(fm.sourceId);
                    return (
                      <tr
                        key={fm.id}
                        className={!fm.enabled ? 'bg-[#F8FAFC]/60 opacity-60' : undefined}
                      >
                        <td className="px-3 py-1.5 text-center">
                          <Checkbox
                            checked={fm.enabled}
                            disabled={disabled}
                            onCheckedChange={(checked) =>
                              onToggleFileMapping(fm.id, Boolean(checked))
                            }
                            aria-label={`Enable file mapping ${fm.fromFile}`}
                          />
                        </td>

                        <td className="px-3 py-1.5 font-medium text-[#172B4D]">
                          {isEditing ? (
                            <Select
                              value={editSourceId}
                              onChange={(e) => setEditSourceId(e.target.value)}
                              className="h-7"
                            >
                              {sources.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.alias}
                                </option>
                              ))}
                            </Select>
                          ) : src ? (
                            src.alias
                          ) : (
                            <span className="text-[#DC2626]">Removed Source</span>
                          )}
                        </td>

                        <td className="px-3 py-1.5 font-mono text-xs text-[#172B4D]">
                          {isEditing ? (
                            <Input
                              list="mf-edit-source-file-options"
                              value={editFromFile}
                              onChange={(e) => {
                                setEditFromFile(e.target.value);
                                setEditError('');
                              }}
                              className="h-7 font-mono"
                            />
                          ) : (
                            fm.fromFile
                          )}
                        </td>

                        <td className="px-1 py-1.5 text-center text-[#94A3B8]">
                          <ArrowRight className="mx-auto h-3.5 w-3.5" />
                        </td>

                        <td className="px-3 py-1.5 font-mono text-xs font-medium text-[#0F766E]">
                          {isEditing ? (
                            <Input
                              list="mf-dest-file-options"
                              value={editToFile}
                              onChange={(e) => {
                                setEditToFile(e.target.value);
                                setEditError('');
                              }}
                              className="h-7 font-mono"
                            />
                          ) : (
                            fm.toFile
                          )}
                        </td>

                        <td className="px-3 py-1.5 text-right">
                          {isEditing ? (
                            <div className="flex justify-end gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => saveEdit(fm.id)}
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
                                onClick={() => startEdit(fm)}
                                title="Edit file mapping"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                disabled={disabled}
                                onClick={() => onDeleteFileMapping(fm.id)}
                                title="Delete file mapping"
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
