import { Calculator, Check, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { syncAllocationsInDb } from '../db/allocationSync';
import { db } from '../db/database';
import type {
  Account,
  Category,
  PriorityGroup,
  Transaction,
} from '../types/finance';
import { buildAllocationSnapshot } from '../utils/allocation';
import { calculateAllAccountBalances } from '../utils/balance';
import { formatNumberInput, formatRupiah, parseRupiahInput } from '../utils/currency';
import { buildIncomeFromBalancePlan } from '../utils/incomeFromBalance';

interface IncomeFromBalanceModalProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  priorityGroups: PriorityGroup[];
  onClose: () => void;
}

export function IncomeFromBalanceModal({
  accounts,
  categories,
  transactions,
  priorityGroups,
  onClose,
}: IncomeFromBalanceModalProps) {
  const visibleAccounts = useMemo(
    () => accounts.filter((a) => !a.isHidden && a.id !== undefined),
    [accounts]
  );

  const incomeCategories = useMemo(
    () =>
      categories
        .filter((c) => !c.isHidden && c.type === 'income' && !c.systemRole)
        .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999)),
    [categories]
  );

  const balanceMap = useMemo(
    () => calculateAllAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  const [actuals, setActuals] = useState<Record<number, number>>(() => {
    const init: Record<number, number> = {};
    for (const acc of visibleAccounts) {
      if (acc.id !== undefined) {
        init[acc.id] = balanceMap.get(acc.id) ?? acc.initialBalance;
      }
    }
    return init;
  });

  const [nonIncomeInflow, setNonIncomeInflow] = useState<number>(0);
  const [categoryId, setCategoryId] = useState<number>(
    incomeCategories[0]?.id ?? 0
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const totalDiff = visibleAccounts.reduce((sum, acc) => {
    const rec = balanceMap.get(acc.id!) ?? 0;
    const act = actuals[acc.id!] ?? rec;
    return sum + (act - rec);
  }, 0);

  const calculatedIncome = totalDiff - nonIncomeInflow;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const selectedCat = incomeCategories.find((c) => c.id === categoryId);
    if (!selectedCat) {
      setError('Pilih kategori pendapatan terlebih dahulu.');
      return;
    }

    const batchGroupId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const snapshot =
      priorityGroups.length > 0
        ? buildAllocationSnapshot(priorityGroups)
        : undefined;

    const result = buildIncomeFromBalancePlan({
      entries: visibleAccounts.map((acc) => ({
        accountId: acc.id!,
        recordedBalance: balanceMap.get(acc.id!) ?? 0,
        actualBalance: actuals[acc.id!] ?? (balanceMap.get(acc.id!) ?? 0),
      })),
      nonIncomeInflow,
      incomeCategory: selectedCat,
      allocationSnapshot: snapshot,
      batchGroupId,
    });

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setSaving(true);
    try {
      await db.transactions.bulkAdd(result.plan.transactions);
      await syncAllocationsInDb();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <form
        onSubmit={handleSave}
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calculator className="w-5 h-5 text-teal-600" />
            Hitung Pendapatan dari Saldo
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Isi saldo asli tiap rekening/dompet. Sistem menghitung pendapatan dan membuat transfer penyesuaian otomatis yang saling terkait.
        </p>

        <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
          {visibleAccounts.map((acc) => {
            const rec = balanceMap.get(acc.id!) ?? 0;
            const act = actuals[acc.id!] ?? rec;
            return (
              <div
                key={acc.id}
                className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {acc.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Catatan: {formatRupiah(rec)}
                  </p>
                </div>
                <div className="relative w-36 shrink-0">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatNumberInput(act)}
                    onChange={(e) =>
                      setActuals((prev) => ({
                        ...prev,
                        [acc.id!]: parseRupiahInput(e.target.value),
                      }))
                    }
                    placeholder="0"
                    className="w-full pl-8 pr-2.5 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Uang Masuk Non-Pendapatan
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberInput(nonIncomeInflow)}
                onChange={(e) => setNonIncomeInflow(parseRupiahInput(e.target.value))}
                placeholder="0"
                className="w-full pl-9 pr-3 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Kategori Pendapatan
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(Number(e.target.value))}
              className="w-full px-3 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {incomeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          className={`p-3.5 rounded-2xl border flex items-center justify-between ${
            calculatedIncome > 0
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
          }`}
        >
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Hasil Pendapatan
          </span>
          <span
            className={`text-lg font-extrabold ${
              calculatedIncome > 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatRupiah(calculatedIncome)}
          </span>
        </div>

        {calculatedIncome <= 0 && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            Peringatan: Hasil pendapatan harus lebih dari 0 agar dapat disimpan.
          </p>
        )}

        {error && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving || calculatedIncome <= 0}
          className="w-full py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2"
        >
          <Check className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Pendapatan & Penyesuaian'}
        </button>
      </form>
    </div>
  );
}
