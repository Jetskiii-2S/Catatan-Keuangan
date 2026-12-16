import { HandCoins, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { db } from '../db/database';
import type { Category, Debt, Transaction } from '../types/finance';
import { formatNumberInput, formatRupiah, parseRupiahInput } from '../utils/currency';
import { computeDebtSummaries } from '../utils/debt';

interface DebtModalProps {
  debts: Debt[];
  transactions: Transaction[];
  categories: Category[];
  onClose: () => void;
}

export function DebtModal({
  debts,
  transactions,
  categories,
  onClose,
}: DebtModalProps) {
  const summary = useMemo(
    () => computeDebtSummaries(debts, transactions, categories),
    [debts, transactions, categories]
  );

  const [personName, setPersonName] = useState('');
  const [initialAmount, setInitialAmount] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const handleAddInitialDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!personName.trim()) {
      setError('Nama orang wajib diisi.');
      return;
    }
    if (initialAmount <= 0) {
      setError('Nominal hutang awal harus lebih dari 0.');
      return;
    }

    await db.debts.add({
      personName: personName.trim(),
      initialAmount: Math.trunc(initialAmount),
      note: note.trim(),
      createdAt: Date.now(),
    });
    setPersonName('');
    setInitialAmount(0);
    setNote('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <HandCoins className="w-5 h-5 text-amber-600" />
            Catatan Hutang per Orang
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between">
          <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
            Total Sisa Hutang
          </span>
          <span className="text-xl font-extrabold text-amber-700 dark:text-amber-300">
            {formatRupiah(summary.totalRemaining)}
          </span>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Untuk menambah hutang baru atau membayar hutang, catat transaksi di Input memakai kategori <strong>Hutang Baru</strong> atau <strong>Bayar Hutang</strong>.
        </p>

        {/* Form Tambah Hutang Awal */}
        <form
          onSubmit={handleAddInitialDebt}
          className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5"
        >
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Tambah Hutang Awal (sebelum pakai aplikasi)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              placeholder="Nama orang..."
              className="px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberInput(initialAmount)}
                onChange={(e) => setInitialAmount(parseRupiahInput(e.target.value))}
                placeholder="Nominal"
                className="w-full pl-8 pr-2.5 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Catatan opsional..."
              className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah
            </button>
          </div>
          {error && (
            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}
        </form>

        {/* Daftar per Orang */}
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {summary.people.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
              Belum ada catatan hutang.
            </p>
          ) : (
            summary.people.map((p) => (
              <div
                key={p.normalizedKey}
                className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900 dark:text-white">
                    {p.displayName}
                  </span>
                  <span
                    className={`font-extrabold text-sm ${
                      p.remaining > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    Sisa: {formatRupiah(p.remaining)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Awal: {formatRupiah(p.initialDebt)}</span>
                  <span>Baru: {formatRupiah(p.newDebt)}</span>
                  <span>Bayar: {formatRupiah(p.paidDebt)}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Daftar Hutang Awal (bisa dihapus jika salah input) */}
        {debts.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Riwayat Input Hutang Awal
            </p>
            {debts.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300"
              >
                <span>
                  {d.personName} · {formatRupiah(d.initialAmount)}
                  {d.note ? ` (${d.note})` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => d.id !== undefined && db.debts.delete(d.id)}
                  className="p-1 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
