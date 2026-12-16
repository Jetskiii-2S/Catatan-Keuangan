import { Banknote, Landmark, Plus, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { db } from '../db/database';
import type { Account, AccountType, Transaction } from '../types/finance';
import { calculateAllAccountBalances } from '../utils/balance';
import { formatNumberInput, formatRupiah, parseRupiahInput } from '../utils/currency';

interface BalanceOverviewProps {
  accounts: Account[];
  transactions: Transaction[];
}

function getAccountMeta(type: AccountType) {
  switch (type) {
    case 'cash':
      return { label: 'Tunai', icon: Banknote, badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' };
    case 'bank':
      return { label: 'Rekening', icon: Landmark, badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' };
    case 'ewallet':
      return { label: 'E-Wallet', icon: Smartphone, badge: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300' };
  }
}

export function BalanceOverview({ accounts, transactions }: BalanceOverviewProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<AccountType>('bank');
  const [newInitialBalance, setNewInitialBalance] = useState(0);
  const [error, setError] = useState('');

  const balanceMap = calculateAllAccountBalances(accounts, transactions);
  const visibleAccounts = accounts.filter((a) => !a.isHidden);
  const totalBalance = visibleAccounts.reduce(
    (sum, acc) => sum + (acc.id !== undefined ? (balanceMap.get(acc.id) ?? acc.initialBalance) : acc.initialBalance),
    0
  );

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setError('Nama saldo wajib diisi.');
      return;
    }
    setError('');
    await db.accounts.add({
      name: newName.trim(),
      type: newType,
      initialBalance: Math.trunc(newInitialBalance),
      isHidden: false,
      sortOrder: accounts.length + 1,
      createdAt: Date.now(),
    });
    setNewName('');
    setNewType('bank');
    setNewInitialBalance(0);
    setShowAddModal(false);
  };

  return (
    <div className="space-y-5">
      {/* Total Saldo Card */}
      <div className="rounded-3xl bg-gradient-to-br from-teal-600 to-teal-700 dark:from-teal-700 dark:to-teal-900 text-white p-6 shadow-sm">
        <p className="text-sm font-medium text-teal-100">Total Saldo Aktif</p>
        <p className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-1">
          {formatRupiah(totalBalance)}
        </p>
        <p className="text-xs text-teal-100/90 mt-2">
          Dihitung otomatis dari saldo awal + riwayat transaksi ({visibleAccounts.length} akun aktif)
        </p>
      </div>

      {/* Daftar Akun / Saldo */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Daftar Saldo
          </h2>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="px-3.5 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            Tambah Saldo
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibleAccounts.map((acc) => {
            const meta = getAccountMeta(acc.type);
            const Icon = meta.icon;
            const currentBalance =
              acc.id !== undefined
                ? (balanceMap.get(acc.id) ?? acc.initialBalance)
                : acc.initialBalance;

            return (
              <div
                key={acc.id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${meta.badge}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {acc.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {meta.label}
                    </p>
                  </div>
                </div>
                <p className="font-bold text-base text-slate-900 dark:text-white shrink-0">
                  {formatRupiah(currentBalance)}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal Tambah Saldo */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <form
            onSubmit={handleAddAccount}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-4 border border-slate-200 dark:border-slate-800"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Tambah Saldo Baru
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['cash', 'bank', 'ewallet'] as AccountType[]).map((t) => {
                const meta = getAccountMeta(t);
                const Icon = meta.icon;
                const active = newType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNewType(t)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 border transition ${
                      active
                        ? 'border-teal-600 bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {meta.label}
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                Nama Saldo
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: SeaBank / OVO / Dompet"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                Saldo Awal
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatNumberInput(newInitialBalance)}
                  onChange={(e) => setNewInitialBalance(parseRupiahInput(e.target.value))}
                  placeholder="0"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm transition"
            >
              Simpan Saldo
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
