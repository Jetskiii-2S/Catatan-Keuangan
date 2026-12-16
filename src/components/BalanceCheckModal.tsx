import { AlertTriangle, CheckCircle2, Scale, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { db } from '../db/database';
import type { Account, AppSettings, Category, Transaction } from '../types/finance';
import { calculateAllAccountBalances } from '../utils/balance';
import { analyzeAccountDiscrepancy } from '../utils/balanceCheck';
import { formatNumberInput, formatRupiah, parseRupiahInput } from '../utils/currency';
import { formatTransactionTime } from '../utils/datetime';

interface BalanceCheckModalProps {
  settings: AppSettings;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  onClose: () => void;
}

export function BalanceCheckModal({
  settings,
  accounts,
  categories,
  transactions,
  onClose,
}: BalanceCheckModalProps) {
  const visibleAccounts = useMemo(
    () => accounts.filter((a) => !a.isHidden && a.id !== undefined),
    [accounts]
  );

  const balanceMap = useMemo(
    () => calculateAllAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  const [selectedId, setSelectedId] = useState<number>(visibleAccounts[0]?.id ?? 0);
  const recordedBalance = balanceMap.get(selectedId) ?? 0;
  const [actualBalance, setActualBalance] = useState<number>(recordedBalance);
  const [saving, setSaving] = useState(false);

  const lastMatchedAt = settings.lastBalanceCheckAt?.[selectedId] ?? 0;
  const discrepancy = actualBalance - recordedBalance;

  const flaggedList = useMemo(
    () => analyzeAccountDiscrepancy(selectedId, transactions, lastMatchedAt, discrepancy),
    [selectedId, transactions, lastMatchedAt, discrepancy]
  );

  const catMap = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of categories) {
      if (c.id !== undefined) m.set(c.id, c.name);
    }
    return m;
  }, [categories]);

  const handleSelectAccount = (id: number) => {
    setSelectedId(id);
    setActualBalance(balanceMap.get(id) ?? 0);
  };

  const markMatchedNow = async () => {
    const nextMap = { ...(settings.lastBalanceCheckAt ?? {}), [selectedId]: Date.now() };
    await db.appSettings.update('default', { lastBalanceCheckAt: nextMap });
    onClose();
  };

  const handleCreateAdjustment = async () => {
    if (discrepancy === 0 || !selectedId) return;
    setSaving(true);
    try {
      const now = Date.now();
      await db.transactions.add({
        type: 'adjustment',
        amount: Math.trunc(discrepancy),
        accountId: selectedId,
        note: 'Koreksi hasil cek selisih',
        timestamp: now,
        createdAt: now,
        updatedAt: now,
      });
      const nextMap = { ...(settings.lastBalanceCheckAt ?? {}), [selectedId]: now };
      await db.appSettings.update('default', { lastBalanceCheckAt: nextMap });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Scale className="w-5 h-5 text-teal-600" />
            Cek Selisih Saldo
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Pilih Saldo
            </label>
            <select
              value={selectedId}
              onChange={(e) => handleSelectAccount(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {visibleAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatRupiah(balanceMap.get(a.id!) ?? 0)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Saldo Asli Saat Ini
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberInput(actualBalance)}
                onChange={(e) => setActualBalance(parseRupiahInput(e.target.value))}
                placeholder="0"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs sm:text-sm">
          <div>
            <p className="text-slate-500 dark:text-slate-400">
              Catatan: <strong>{formatRupiah(recordedBalance)}</strong>
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {lastMatchedAt > 0
                ? `Cek cocok terakhir: ${formatTransactionTime(lastMatchedAt)}`
                : 'Belum pernah ditandai cocok'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Selisih</p>
            <p
              className={`font-extrabold text-base ${
                discrepancy === 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {discrepancy > 0 ? `+${formatRupiah(discrepancy)}` : formatRupiah(discrepancy)}
            </p>
          </div>
        </div>

        {discrepancy === 0 ? (
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              Saldo asli cocok dengan catatan!
            </div>
            <button
              type="button"
              onClick={markMatchedNow}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
            >
              Simpan Waktu Cocok
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Transaksi sejak cek cocok terakhir ({flaggedList.length})
              </p>
              <button
                type="button"
                onClick={handleCreateAdjustment}
                disabled={saving}
                className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                {saving ? 'Menyimpan...' : 'Buat Koreksi Saldo'}
              </button>
            </div>

            {flaggedList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center">
                Tidak ada transaksi sejak cek cocok terakhir.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {flaggedList.map(({ transaction: tx, effectiveDelta, flags }) => (
                  <div
                    key={tx.id}
                    className={`p-3 rounded-2xl border text-xs flex items-start justify-between gap-2 ${
                      flags.length > 0
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {tx.categoryId !== undefined
                          ? (catMap.get(tx.categoryId) ?? tx.type)
                          : tx.type}
                        {tx.note ? ` · ${tx.note}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatTransactionTime(tx.timestamp)}
                      </p>
                      {flags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {flags.includes('exact_diff') && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 text-[10px] font-bold flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Sama dengan selisih
                            </span>
                          )}
                          {flags.includes('half_diff') && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-bold">
                              Setengah selisih (salah arah?)
                            </span>
                          )}
                          {flags.includes('duplicate') && (
                            <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 text-[10px] font-bold">
                              Tampak dobel
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <p
                      className={`font-bold shrink-0 ${
                        effectiveDelta >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {effectiveDelta >= 0
                        ? `+${formatRupiah(effectiveDelta)}`
                        : formatRupiah(effectiveDelta)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
