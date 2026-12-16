import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Pencil,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { syncAllocationsInDb } from '../db/allocationSync';
import { db } from '../db/database';
import type { Account, Category, TargetItem, Transaction } from '../types/finance';
import { formatRupiah } from '../utils/currency';
import { formatTransactionTime } from '../utils/datetime';
import { TransactionForm } from './TransactionForm';

interface TransactionHistoryProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  targetItems?: TargetItem[];
  title?: string;
}

export function TransactionHistory({
  accounts,
  categories,
  transactions,
  targetItems = [],
  title = 'Riwayat Transaksi',
}: TransactionHistoryProps) {
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState(false);

  const accountMap = useMemo(() => {
    const map = new Map<number, Account>();
    for (const acc of accounts) {
      if (acc.id !== undefined) map.set(acc.id, acc);
    }
    return map;
  }, [accounts]);

  const categoryMap = useMemo(() => {
    const map = new Map<number, Category>();
    for (const cat of categories) {
      if (cat.id !== undefined) map.set(cat.id, cat);
    }
    return map;
  }, [categories]);

  const sortedTransactions = useMemo(
    () =>
      [...transactions].sort((a, b) => {
        if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
        return (b.id ?? 0) - (a.id ?? 0);
      }),
    [transactions]
  );

  const handleConfirmDelete = async () => {
    if (!deletingTx?.id) return;
    setDeleting(true);
    try {
      let hadIncome = deletingTx.type === 'income';
      if (deletingTx.batchGroupId) {
        const linked = await db.transactions
          .where('batchGroupId')
          .equals(deletingTx.batchGroupId)
          .toArray();
        hadIncome = hadIncome || linked.some((t) => t.type === 'income');
        await db.transactions
          .where('batchGroupId')
          .equals(deletingTx.batchGroupId)
          .delete();
      } else {
        await db.transactions.delete(deletingTx.id);
      }
      if (hadIncome) {
        await syncAllocationsInDb();
      }
      setDeletingTx(null);
    } finally {
      setDeleting(false);
    }
  };

  const renderBadgeAndTitle = (tx: Transaction) => {
    const fromName = accountMap.get(tx.accountId)?.name ?? 'Saldo';
    if (tx.type === 'transfer') {
      const toName =
        tx.toAccountId !== undefined
          ? (accountMap.get(tx.toAccountId)?.name ?? 'Saldo')
          : 'Saldo';
      return {
        icon: ArrowLeftRight,
        iconBg: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
        title: `Transfer: ${fromName} → ${toName}`,
        subtitle: tx.adminFee
          ? `Biaya admin: ${formatRupiah(tx.adminFee)} (pengeluaran)`
          : 'Transfer antar saldo',
        amountText: formatRupiah(tx.amount),
        amountClass: 'text-blue-600 dark:text-blue-400',
      };
    }

    if (tx.type === 'adjustment') {
      const sign = tx.amount >= 0 ? '+' : '';
      return {
        icon: SlidersHorizontal,
        iconBg: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
        title: `Koreksi Saldo · ${fromName}`,
        subtitle: 'Penyesuaian saldo (non-arus kas)',
        amountText: `${sign}${formatRupiah(tx.amount)}`,
        amountClass:
          tx.amount >= 0
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-rose-600 dark:text-rose-400',
      };
    }

    const cat =
      tx.categoryId !== undefined ? categoryMap.get(tx.categoryId) : undefined;

    if (tx.type === 'income') {
      return {
        icon: ArrowDownLeft,
        iconBg:
          'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
        title: tx.debtPersonName
          ? `${cat?.name ?? 'Pemasukan'} (${tx.debtPersonName})`
          : (cat?.name ?? 'Pemasukan'),
        subtitle: fromName,
        amountText: `+${formatRupiah(tx.amount)}`,
        amountClass: 'text-emerald-600 dark:text-emerald-400',
      };
    }

    return {
      icon: ArrowUpRight,
      iconBg: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
      title: tx.debtPersonName
        ? `${cat?.name ?? 'Pengeluaran'} (${tx.debtPersonName})`
        : (cat?.name ?? 'Pengeluaran'),
      subtitle: fromName,
      amountText: `-${formatRupiah(tx.amount)}`,
      amountClass: 'text-rose-600 dark:text-rose-400',
    };
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {title}
        </h2>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {sortedTransactions.length} catatan
        </span>
      </div>

      {sortedTransactions.length === 0 ? (
        <div className="p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Belum ada transaksi tercatat. Gunakan form di atas untuk mencatat pemasukan, pengeluaran, transfer, atau koreksi saldo.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {sortedTransactions.map((tx) => {
            const meta = renderBadgeAndTitle(tx);
            const Icon = meta.icon;
            return (
              <div
                key={tx.id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${meta.iconBg}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {meta.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {meta.subtitle}
                    </p>
                    {tx.note && (
                      <p className="text-xs text-slate-700 dark:text-slate-300 break-words">
                        &ldquo;{tx.note}&rdquo;
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      {formatTransactionTime(tx.timestamp)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-2 shrink-0">
                  <p className={`font-bold text-sm sm:text-base ${meta.amountClass}`}>
                    {meta.amountText}
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingTx(tx)}
                      aria-label="Edit transaksi"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingTx(tx)}
                      aria-label="Hapus transaksi"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Edit Transaksi */}
      {editingTx && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 overflow-y-auto">
          <div className="w-full sm:max-w-lg bg-slate-50 dark:bg-slate-950 rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 max-h-[92vh] overflow-y-auto space-y-3 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Edit Transaksi
              </h3>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <TransactionForm
              accounts={accounts}
              categories={categories}
              transactions={transactions}
              targetItems={targetItems}
              initialTransaction={editingTx}
              onSuccess={() => setEditingTx(null)}
              onCancel={() => setEditingTx(null)}
            />
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deletingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-6 space-y-4 border border-slate-200 dark:border-slate-800 shadow-lg">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Hapus Transaksi?
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Transaksi{' '}
              <span className="font-semibold">
                {renderBadgeAndTitle(deletingTx).title}
              </span>{' '}
              sebesar{' '}
              <span className="font-bold">
                {formatRupiah(Math.abs(deletingTx.amount))}
              </span>{' '}
              akan dihapus dan saldo langsung diperbarui.
            </p>
            {deletingTx.batchGroupId && (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-xl border border-amber-200 dark:border-amber-800">
                Catatan ini terhubung dengan{' '}
                {transactions.filter((t) => t.batchGroupId === deletingTx.batchGroupId).length - 1}{' '}
                catatan otomatis lainnya. Menghapus satu akan menghapus semuanya.
              </p>
            )}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDeletingTx(null)}
                disabled={deleting}
                className="flex-1 py-2.5 px-4 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex-1 py-2.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-semibold text-sm transition"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
