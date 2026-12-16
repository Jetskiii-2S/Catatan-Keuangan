import {
  ArrowDown,
  ArrowUp,
  Check,
  Pencil,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { syncAllocationsInDb } from '../db/allocationSync';
import { db } from '../db/database';
import type {
  AllocationEntry,
  PriorityGroup,
  TargetItem,
  Transaction,
} from '../types/finance';
import { computeTargetSummary } from '../utils/allocation';
import {
  formatNumberInput,
  formatRupiah,
  parseRupiahInput,
} from '../utils/currency';

interface TargetViewProps {
  priorityGroups: PriorityGroup[];
  targetItems: TargetItem[];
  allocationEntries: AllocationEntry[];
  transactions: Transaction[];
}

interface GroupDraft {
  id?: number;
  name: string;
  percentage: number;
  priorityOrder: number;
}

function formatDateShort(ts: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ts));
}

function toDateInput(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fromDateInput(val: string): number | undefined {
  if (!val) return undefined;
  const [y, m, d] = val.split('-').map(Number);
  if (!y || !m || !d) return undefined;
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

export function TargetView({
  priorityGroups,
  targetItems,
  allocationEntries,
  transactions,
}: TargetViewProps) {
  const summary = useMemo(
    () =>
      computeTargetSummary(
        priorityGroups,
        targetItems,
        allocationEntries,
        transactions
      ),
    [priorityGroups, targetItems, allocationEntries, transactions]
  );

  // State modal kelompok prioritas
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupDrafts, setGroupDrafts] = useState<GroupDraft[]>([]);
  const [groupError, setGroupError] = useState('');

  // State modal tambah/edit item rencana
  const [itemModalGroupId, setItemModalGroupId] = useState<number | null>(null);
  const [editingItem, setEditingItem] = useState<TargetItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemTarget, setItemTarget] = useState(0);
  const [itemDeadline, setItemDeadline] = useState('');
  const [itemError, setItemError] = useState('');

  const openGroupModal = () => {
    const sorted = [...priorityGroups].sort(
      (a, b) => a.priorityOrder - b.priorityOrder
    );
    setGroupDrafts(
      sorted.map((g, idx) => ({
        id: g.id,
        name: g.name,
        percentage: g.percentage,
        priorityOrder: idx + 1,
      }))
    );
    setGroupError('');
    setShowGroupModal(true);
  };

  const totalDraftPercent = groupDrafts.reduce(
    (s, g) => s + (Number.isFinite(g.percentage) ? g.percentage : 0),
    0
  );

  const handleMoveGroupDraft = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= groupDrafts.length) return;
    const copy = [...groupDrafts];
    [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
    setGroupDrafts(
      copy.map((g, i) => ({ ...g, priorityOrder: i + 1 }))
    );
  };

  const handleSaveGroups = async () => {
    if (groupDrafts.length === 0) {
      setGroupError('Minimal harus ada 1 kelompok prioritas.');
      return;
    }
    if (groupDrafts.some((g) => !g.name.trim())) {
      setGroupError('Semua kelompok harus memiliki nama.');
      return;
    }
    if (groupDrafts.some((g) => g.percentage < 0 || g.percentage > 100)) {
      setGroupError('Persentase harus antara 0% hingga 100%.');
      return;
    }
    if (totalDraftPercent !== 100) {
      setGroupError(`Total persentase harus 100% (saat ini ${totalDraftPercent}%).`);
      return;
    }

    const now = Date.now();
    await db.transaction(
      'rw',
      [db.priorityGroups, db.targetItems],
      async () => {
        const existingIds = new Set(
          priorityGroups.map((g) => g.id).filter((id): id is number => id !== undefined)
        );
        const keptIds = new Set(
          groupDrafts.map((g) => g.id).filter((id): id is number => id !== undefined)
        );

        // Hapus kelompok yang dihapus beserta itemnya
        for (const oldId of existingIds) {
          if (!keptIds.has(oldId)) {
            await db.targetItems.where('groupId').equals(oldId).delete();
            await db.priorityGroups.delete(oldId);
          }
        }

        // Update / tambah kelompok
        for (let i = 0; i < groupDrafts.length; i++) {
          const g = groupDrafts[i];
          if (g.id !== undefined) {
            await db.priorityGroups.update(g.id, {
              name: g.name.trim(),
              percentage: Math.trunc(g.percentage),
              priorityOrder: i + 1,
            });
          } else {
            await db.priorityGroups.add({
              name: g.name.trim(),
              percentage: Math.trunc(g.percentage),
              priorityOrder: i + 1,
              createdAt: now,
            });
          }
        }
      }
    );

    setShowGroupModal(false);
  };

  const openAddItemModal = (groupId: number) => {
    setEditingItem(null);
    setItemModalGroupId(groupId);
    setItemName('');
    setItemTarget(0);
    setItemDeadline('');
    setItemError('');
  };

  const openEditItemModal = (item: TargetItem) => {
    setEditingItem(item);
    setItemModalGroupId(item.groupId);
    setItemName(item.name);
    setItemTarget(item.targetAmount);
    setItemDeadline(toDateInput(item.deadline));
    setItemError('');
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemModalGroupId) return;
    if (!itemName.trim()) {
      setItemError('Nama item rencana wajib diisi.');
      return;
    }
    if (itemTarget <= 0) {
      setItemError('Nominal target harus lebih dari 0.');
      return;
    }

    const deadlineTs = fromDateInput(itemDeadline);
    if (editingItem?.id !== undefined) {
      await db.targetItems.update(editingItem.id, {
        name: itemName.trim(),
        targetAmount: Math.trunc(itemTarget),
        deadline: deadlineTs,
      });
    } else {
      const siblingCount = targetItems.filter(
        (i) => i.groupId === itemModalGroupId
      ).length;
      await db.targetItems.add({
        groupId: itemModalGroupId,
        name: itemName.trim(),
        targetAmount: Math.trunc(itemTarget),
        deadline: deadlineTs,
        sortOrder: siblingCount + 1,
        createdAt: Date.now(),
      });
    }

    await syncAllocationsInDb();
    setItemModalGroupId(null);
    setEditingItem(null);
  };

  const handleDeleteItem = async (item: TargetItem) => {
    if (item.id === undefined) return;
    await db.targetItems.delete(item.id);
    await syncAllocationsInDb();
  };

  const handleMoveItem = async (
    groupItems: TargetItem[],
    idx: number,
    dir: -1 | 1
  ) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= groupItems.length) return;
    const a = groupItems[idx];
    const b = groupItems[targetIdx];
    if (a.id === undefined || b.id === undefined) return;

    await db.transaction('rw', db.targetItems, async () => {
      await db.targetItems.update(a.id!, { sortOrder: targetIdx + 1 });
      await db.targetItems.update(b.id!, { sortOrder: idx + 1 });
    });
    await syncAllocationsInDb();
  };

  return (
    <div className="space-y-6">
      {/* Header Dana Bebas & Info Alokasi Virtual */}
      <div className="rounded-3xl bg-gradient-to-br from-indigo-600 to-teal-700 dark:from-indigo-800 dark:to-teal-900 text-white p-6 space-y-3 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-indigo-100 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              Dana Bebas (Sisa Alokasi)
            </p>
            <p className="text-3xl font-extrabold mt-1">
              {formatRupiah(summary.freeFund)}
            </p>
          </div>
          <button
            type="button"
            onClick={openGroupModal}
            className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Settings2 className="w-4 h-4" />
            Atur Kelompok
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-100/90 pt-1 border-t border-white/15">
          <span>Total pemasukan dialokasikan: {formatRupiah(summary.totalAllocated)}</span>
          <span>Alokasi virtual (tidak mengubah saldo rekening)</span>
        </div>
      </div>

      {/* Daftar Kelompok Prioritas & Item Rencana */}
      <div className="space-y-4">
        {summary.groups.map(({ group, items, totalTarget, totalCollected }) => {
          const rawGroupItems = items.map((i) => i.item);
          return (
            <div
              key={group.id}
              className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300">
                      Prioritas #{group.priorityOrder}
                    </span>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">
                      {group.name}
                    </h3>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      ({group.percentage}%)
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Terkumpul {formatRupiah(totalCollected)} dari target {formatRupiah(totalTarget)}
                  </p>
                </div>

                {group.id !== undefined && (
                  <button
                    type="button"
                    onClick={() => openAddItemModal(group.id!)}
                    className="px-3.5 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-xs font-semibold flex items-center gap-1.5 transition"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah Item
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Belum ada item rencana di kelompok ini. Jatah alokasi akan diteruskan ke prioritas berikutnya.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {items.map((stat, idx) => (
                    <div
                      key={stat.item.id}
                      className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-sm text-slate-900 dark:text-white">
                              {stat.item.name}
                            </p>
                            {stat.shortfall === 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                Terpenuhi
                              </span>
                            )}
                          </div>
                          {stat.item.deadline && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              Tenggat: {formatDateShort(stat.item.deadline)}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveItem(rawGroupItems, idx, -1)}
                            disabled={idx === 0}
                            aria-label="Naikkan urutan"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveItem(rawGroupItems, idx, 1)}
                            disabled={idx === items.length - 1}
                            aria-label="Turunkan urutan"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditItemModal(stat.item)}
                            aria-label="Edit item"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(stat.item)}
                            aria-label="Hapus item"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-1">
                        <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              stat.shortfall === 0
                                ? 'bg-emerald-500'
                                : 'bg-teal-600'
                            }`}
                            style={{ width: `${stat.progressPercent}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          <span>Progres: {stat.progressPercent}%</span>
                          <span>Target: {formatRupiah(stat.item.targetAmount)}</span>
                        </div>
                      </div>

                      {/* Angka Detail: Terkumpul, Terpakai, Kekurangan */}
                      <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            Terkumpul
                          </p>
                          <p className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
                            {formatRupiah(stat.collected)}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            Terpakai
                          </p>
                          <p className="font-bold text-rose-600 dark:text-rose-400 mt-0.5 truncate">
                            {formatRupiah(stat.spent)}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            Kekurangan
                          </p>
                          <p className="font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                            {formatRupiah(stat.shortfall)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal Kelola Kelompok Prioritas */}
      {showGroupModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Kelompok Prioritas
              </h3>
              <button
                type="button"
                onClick={() => setShowGroupModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Perubahan persentase hanya berlaku untuk pemasukan berikutnya. Total persentase harus tepat 100%.
            </p>

            <div className="space-y-2.5">
              {groupDrafts.map((g, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center gap-2"
                >
                  <div className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleMoveGroupDraft(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveGroupDraft(idx, 1)}
                      disabled={idx === groupDrafts.length - 1}
                      className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={g.name}
                    onChange={(e) =>
                      setGroupDrafts((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, name: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Nama kelompok"
                    className="flex-1 min-w-0 px-3 py-2 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />

                  <div className="relative w-20 shrink-0">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={g.percentage}
                      onChange={(e) =>
                        setGroupDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, percentage: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      className="w-full pl-2.5 pr-6 py-2 text-sm font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      %
                    </span>
                  </div>

                  {groupDrafts.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setGroupDrafts((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setGroupDrafts((prev) => [
                  ...prev,
                  {
                    name: '',
                    percentage: 0,
                    priorityOrder: prev.length + 1,
                  },
                ])
              }
              className="w-full py-2.5 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Tambah Kelompok Prioritas
            </button>

            <div
              className={`px-4 py-2.5 rounded-2xl flex items-center justify-between text-sm font-bold ${
                totalDraftPercent === 100
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
              }`}
            >
              <span>Total Persentase</span>
              <span>{totalDraftPercent}%</span>
            </div>

            {groupError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {groupError}
              </p>
            )}

            <button
              type="button"
              onClick={handleSaveGroups}
              className="w-full py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm flex items-center justify-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              Simpan Kelompok
            </button>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Item Rencana */}
      {itemModalGroupId !== null && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <form
            onSubmit={handleSaveItem}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-4 border border-slate-200 dark:border-slate-800"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingItem ? 'Edit Item Rencana' : 'Tambah Item Rencana'}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalGroupId(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Nama Rencana / Tabungan
              </label>
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Contoh: Dana Darurat / Beli Motor"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Nominal Target (Rupiah)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatNumberInput(itemTarget)}
                  onChange={(e) => setItemTarget(parseRupiahInput(e.target.value))}
                  placeholder="0"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Tenggat Waktu (opsional)
              </label>
              <input
                type="date"
                value={itemDeadline}
                onChange={(e) => setItemDeadline(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            {itemError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {itemError}
              </p>
            )}

            <button
              type="submit"
              className="w-full py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm"
            >
              Simpan Item
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
