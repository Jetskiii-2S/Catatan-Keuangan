import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { syncAllocationsInDb } from '../db/allocationSync';
import { db } from '../db/database';
import type {
  Account,
  Category,
  PriorityGroup,
  QuickTemplate,
  TargetItem,
  Transaction,
  TransactionType,
  WorkSession,
} from '../types/finance';
import { buildAllocationSnapshot } from '../utils/allocation';
import { calculateAllAccountBalances } from '../utils/balance';
import {
  formatNumberInput,
  formatRupiah,
  parseRupiahInput,
} from '../utils/currency';
import {
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '../utils/datetime';

interface TransactionFormProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  priorityGroups?: PriorityGroup[];
  targetItems?: TargetItem[];
  quickTemplates?: QuickTemplate[];
  existingDebtPeople?: string[];
  workSessions?: WorkSession[];
  initialTransaction?: Transaction | null;
  onSuccess?: () => void;
  onCancel?: () => void;
}

const TYPE_TABS: {
  type: TransactionType;
  label: string;
  icon: typeof ArrowUpRight;
  activeClass: string;
}[] = [
  {
    type: 'expense',
    label: 'Pengeluaran',
    icon: ArrowUpRight,
    activeClass: 'bg-rose-600 text-white shadow-sm',
  },
  {
    type: 'income',
    label: 'Pemasukan',
    icon: ArrowDownLeft,
    activeClass: 'bg-emerald-600 text-white shadow-sm',
  },
  {
    type: 'transfer',
    label: 'Transfer',
    icon: ArrowLeftRight,
    activeClass: 'bg-blue-600 text-white shadow-sm',
  },
  {
    type: 'adjustment',
    label: 'Koreksi',
    icon: SlidersHorizontal,
    activeClass: 'bg-amber-600 text-white shadow-sm',
  },
];

const QUICK_AMOUNTS = [10_000, 20_000, 50_000, 100_000];

export function TransactionForm({
  accounts,
  categories,
  transactions,
  priorityGroups = [],
  targetItems = [],
  quickTemplates = [],
  existingDebtPeople = [],
  workSessions = [],
  initialTransaction,
  onSuccess,
  onCancel,
}: TransactionFormProps) {
  const isEditing = Boolean(initialTransaction?.id);
  const visibleAccounts = useMemo(
    () => accounts.filter((a) => !a.isHidden && a.id !== undefined),
    [accounts]
  );

  const [type, setType] = useState<TransactionType>(
    initialTransaction?.type ?? 'expense'
  );
  const [amount, setAmount] = useState<number>(
    initialTransaction ? Math.abs(initialTransaction.amount) : 0
  );
  const [adjustmentDirection, setAdjustmentDirection] = useState<'plus' | 'minus'>(
    initialTransaction && initialTransaction.amount < 0 ? 'minus' : 'plus'
  );
  const [accountId, setAccountId] = useState<number>(
    initialTransaction?.accountId ?? visibleAccounts[0]?.id ?? 0
  );
  const [toAccountId, setToAccountId] = useState<number>(
    initialTransaction?.toAccountId ??
      visibleAccounts[1]?.id ??
      visibleAccounts[0]?.id ??
      0
  );
  const [adminFee, setAdminFee] = useState<number>(
    initialTransaction?.adminFee ?? 0
  );
  const [categoryId, setCategoryId] = useState<number | undefined>(
    initialTransaction?.categoryId
  );
  const [targetItemId, setTargetItemId] = useState<number | undefined>(
    initialTransaction?.targetItemId
  );
  const [workSessionId, setWorkSessionId] = useState<number | undefined>(
    initialTransaction?.workSessionId
  );
  const [debtPersonName, setDebtPersonName] = useState<string>(
    initialTransaction?.debtPersonName ?? ''
  );
  const [showSaveTemplate, setShowSaveTemplate] = useState<boolean>(false);
  const [templateName, setTemplateName] = useState<string>('');
  const [note, setNote] = useState<string>(initialTransaction?.note ?? '');
  const [dateTimeStr, setDateTimeStr] = useState<string>(() =>
    toDateTimeLocalValue(initialTransaction?.timestamp ?? Date.now())
  );
  const [error, setError] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [showQuickCat, setShowQuickCat] = useState<boolean>(false);
  const [quickCatName, setQuickCatName] = useState<string>('');
  const [quickCatWorkIncome, setQuickCatWorkIncome] = useState<boolean>(true);
  const [quickCatAlloc, setQuickCatAlloc] = useState<boolean>(true);
  const [quickCatError, setQuickCatError] = useState<string>('');

  const filteredCategories = useMemo(() => {
    if (type !== 'income' && type !== 'expense') return [];
    return categories
      .filter((c) => !c.isHidden && c.type === type)
      .sort(
        (a, b) =>
          (a.sortOrder ?? 999) - (b.sortOrder ?? 999) ||
          (a.id ?? 0) - (b.id ?? 0)
      );
  }, [categories, type]);

  // Sinkronkan default accountId jika daftar akun baru dimuat
  useEffect(() => {
    if (visibleAccounts.length > 0 && !visibleAccounts.some((a) => a.id === accountId)) {
      setAccountId(visibleAccounts[0].id!);
    }
    if (visibleAccounts.length > 1 && !visibleAccounts.some((a) => a.id === toAccountId)) {
      const other = visibleAccounts.find((a) => a.id !== accountId);
      setToAccountId(other?.id ?? visibleAccounts[0].id!);
    }
  }, [visibleAccounts, accountId, toAccountId]);

  // Sinkronkan kategori default saat tipe berubah
  useEffect(() => {
    if (type === 'income' || type === 'expense') {
      const stillValid = filteredCategories.some((c) => c.id === categoryId);
      if (!stillValid) {
        setCategoryId(filteredCategories[0]?.id);
      }
    } else {
      setCategoryId(undefined);
    }
  }, [type, filteredCategories, categoryId]);

  const balanceMap = useMemo(
    () => calculateAllAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  // Hitung proyeksi saldo akun asal setelah transaksi ini disimpan
  const negativeBalanceWarning = useMemo(() => {
    if (!accountId || amount <= 0) return null;
    const currentBalance = balanceMap.get(accountId) ?? 0;

    // Jika sedang edit, kembalikan dulu efek transaksi lama pada akun yang sama
    let baseBalance = currentBalance;
    if (initialTransaction?.id) {
      if (initialTransaction.type === 'income' && initialTransaction.accountId === accountId) {
        baseBalance -= initialTransaction.amount;
      } else if (initialTransaction.type === 'expense' && initialTransaction.accountId === accountId) {
        baseBalance += initialTransaction.amount;
      } else if (initialTransaction.type === 'transfer') {
        if (initialTransaction.accountId === accountId) {
          baseBalance += initialTransaction.amount + (initialTransaction.adminFee ?? 0);
        }
        if (initialTransaction.toAccountId === accountId) {
          baseBalance -= initialTransaction.amount;
        }
      } else if (initialTransaction.type === 'adjustment' && initialTransaction.accountId === accountId) {
        baseBalance -= initialTransaction.amount;
      }
    }

    let projected = baseBalance;
    if (type === 'income') {
      projected += amount;
    } else if (type === 'expense') {
      projected -= amount;
    } else if (type === 'transfer') {
      projected -= amount + adminFee;
    } else if (type === 'adjustment') {
      projected += adjustmentDirection === 'plus' ? amount : -amount;
    }

    if (projected < 0) {
      const accName =
        accounts.find((a) => a.id === accountId)?.name ?? 'Saldo terpilih';
      return { accName, projected };
    }
    return null;
  }, [
    accountId,
    amount,
    adminFee,
    type,
    adjustmentDirection,
    balanceMap,
    accounts,
    initialTransaction,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice('');

    if (visibleAccounts.length === 0) {
      setError('Belum ada saldo aktif. Tambahkan saldo terlebih dahulu.');
      return;
    }

    if (amount <= 0) {
      setError('Nominal harus lebih dari 0.');
      return;
    }

    if (type === 'transfer') {
      if (visibleAccounts.length < 2) {
        setError('Transfer membutuhkan minimal 2 saldo aktif.');
        return;
      }
      if (!toAccountId || accountId === toAccountId) {
        setError('Saldo asal dan saldo tujuan transfer tidak boleh sama.');
        return;
      }
    }

    if ((type === 'income' || type === 'expense') && !categoryId) {
      setError('Pilih kategori terlebih dahulu.');
      return;
    }

    const selectedCat = categories.find((c) => c.id === categoryId);
    const isDebtCategory =
      (type === 'income' || type === 'expense') &&
      (selectedCat?.systemRole === 'debt_new' ||
        selectedCat?.systemRole === 'debt_pay');

    if (isDebtCategory && !debtPersonName.trim()) {
      setError('Nama orang wajib diisi untuk transaksi hutang.');
      return;
    }

    const finalAmount =
      type === 'adjustment' && adjustmentDirection === 'minus'
        ? -Math.trunc(amount)
        : Math.trunc(amount);

    const now = Date.now();
    const timestamp = fromDateTimeLocalValue(dateTimeStr);

    const allocationSnapshot =
      type === 'income'
        ? (initialTransaction?.allocationSnapshot ??
            (priorityGroups.length > 0
              ? buildAllocationSnapshot(priorityGroups)
              : undefined))
        : undefined;

    const categoryChanged =
      isEditing && initialTransaction?.categoryId !== categoryId;

    const includeInAllocation =
      type === 'income'
        ? !categoryChanged && initialTransaction?.includeInAllocation !== undefined
          ? initialTransaction.includeInAllocation
          : (selectedCat?.includeInAllocation ?? true)
        : undefined;

    const isWorkIncome =
      type === 'income'
        ? !categoryChanged && initialTransaction?.isWorkIncome !== undefined
          ? initialTransaction.isWorkIncome
          : (selectedCat?.isWorkIncome ?? true)
        : undefined;

    const payload: Omit<Transaction, 'id'> = {
      type,
      amount: finalAmount,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      adminFee: type === 'transfer' && adminFee > 0 ? Math.trunc(adminFee) : undefined,
      categoryId: type === 'income' || type === 'expense' ? categoryId : undefined,
      targetItemId: type === 'expense' ? targetItemId : undefined,
      allocationSnapshot,
      includeInAllocation,
      isWorkIncome,
      workSessionId,
      debtPersonName: isDebtCategory ? debtPersonName.trim() : undefined,
      note: note.trim(),
      timestamp,
      createdAt: initialTransaction?.createdAt ?? now,
      updatedAt: now,
    };

    setSaving(true);
    try {
      if (isEditing && initialTransaction?.id !== undefined) {
        await db.transactions.update(initialTransaction.id, payload);
      } else {
        await db.transactions.add(payload);
        setAmount(0);
        setAdminFee(0);
        setTargetItemId(undefined);
        setDebtPersonName('');
        setNote('');
        setDateTimeStr(toDateTimeLocalValue(Date.now()));
        setSavedNotice('Transaksi tersimpan & saldo diperbarui.');
        setTimeout(() => setSavedNotice(''), 2500);
      }
      if (
        type === 'income' ||
        initialTransaction?.type === 'income'
      ) {
        await syncAllocationsInDb();
      }
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan transaksi.'
      );
    } finally {
      setSaving(false);
    }
  };

  const selectedCategoryObj = categories.find((c) => c.id === categoryId);
  const needsDebtPerson =
    (type === 'income' || type === 'expense') &&
    (selectedCategoryObj?.systemRole === 'debt_new' ||
      selectedCategoryObj?.systemRole === 'debt_pay');

  const applyTemplate = (tpl: QuickTemplate) => {
    setType(tpl.type);
    setAmount(Math.abs(tpl.amount));
    if (tpl.amount < 0) setAdjustmentDirection('minus');
    setAccountId(tpl.accountId);
    if (tpl.toAccountId !== undefined) setToAccountId(tpl.toAccountId);
    if (tpl.categoryId !== undefined) setCategoryId(tpl.categoryId);
    setNote(tpl.note);
    setError('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5"
    >
      {/* Transaksi Cepat (Template) */}
      {!isEditing && quickTemplates.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Transaksi Cepat
          </p>
          <div className="flex flex-wrap gap-1.5">
            {quickTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="inline-flex items-center rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/50"
                >
                  {tpl.name} · {formatRupiah(tpl.amount)}
                </button>
                <button
                  type="button"
                  onClick={() => tpl.id !== undefined && db.quickTemplates.delete(tpl.id)}
                  aria-label="Hapus template"
                  className="px-1.5 py-1.5 text-teal-600/70 hover:text-rose-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Tab Tipe Transaksi */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {TYPE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = type === tab.type;
          return (
            <button
              key={tab.type}
              type="button"
              onClick={() => {
                setType(tab.type);
                setError('');
              }}
              className={`py-3 px-3 rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
                active
                  ? tab.activeClass
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Arah Koreksi Saldo */}
      {type === 'adjustment' && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setAdjustmentDirection('plus')}
            className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition ${
              adjustmentDirection === 'plus'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            + Tambah Koreksi
          </button>
          <button
            type="button"
            onClick={() => setAdjustmentDirection('minus')}
            className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition ${
              adjustmentDirection === 'minus'
                ? 'border-rose-600 bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            - Kurangi Koreksi
          </button>
        </div>
      )}

      {/* Nominal */}
      <div className="space-y-2">
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
          Nominal (Rupiah)
        </label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-bold text-slate-400">
            Rp
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={formatNumberInput(amount)}
            onChange={(e) => setAmount(parseRupiahInput(e.target.value))}
            placeholder="0"
            className="w-full pl-12 pr-4 py-3.5 text-2xl font-extrabold rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_AMOUNTS.map((val) => (
            <button
              key={val}
              type="button"
              onClick={() => setAmount((prev) => prev + val)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 transition"
            >
              +{val / 1000}rb
            </button>
          ))}
          {amount > 0 && (
            <button
              type="button"
              onClick={() => setAmount(0)}
              className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-xs font-semibold text-rose-600 dark:text-rose-400"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Pilihan Saldo */}
      <div className={type === 'transfer' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
            {type === 'transfer' ? 'Dari Saldo (Asal)' : 'Saldo'}
          </label>
          <select
            value={accountId}
            onChange={(e) => setAccountId(Number(e.target.value))}
            className="w-full px-3.5 py-3 text-sm font-semibold rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            {visibleAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({formatRupiah(balanceMap.get(acc.id!) ?? acc.initialBalance)})
              </option>
            ))}
          </select>
        </div>

        {type === 'transfer' && (
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              Ke Saldo (Tujuan)
            </label>
            <select
              value={toAccountId}
              onChange={(e) => setToAccountId(Number(e.target.value))}
              className="w-full px-3.5 py-3 text-sm font-semibold rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              {visibleAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({formatRupiah(balanceMap.get(acc.id!) ?? acc.initialBalance)})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Biaya Admin Transfer (opsional, dicatat sebagai pengeluaran) */}
      {type === 'transfer' && (
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
            Biaya Admin (opsional, dicatat sebagai pengeluaran)
          </label>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
              Rp
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={formatNumberInput(adminFee)}
              onChange={(e) => setAdminFee(parseRupiahInput(e.target.value))}
              placeholder="0"
              className="w-full pl-10 pr-3.5 py-2.5 text-sm font-semibold rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>
      )}

      {/* Kategori (untuk Pemasukan & Pengeluaran) */}
      {(type === 'income' || type === 'expense') && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              Kategori
            </label>
            <button
              type="button"
              onClick={() => {
                setQuickCatName('');
                setQuickCatWorkIncome(true);
                setQuickCatAlloc(true);
                setQuickCatError('');
                setShowQuickCat((v) => !v);
              }}
              className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah kategori
            </button>
          </div>

          {showQuickCat && (
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Kategori {type === 'income' ? 'Pemasukan' : 'Pengeluaran'} Baru
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickCat(false)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                value={quickCatName}
                onChange={(e) => setQuickCatName(e.target.value)}
                placeholder="Nama kategori..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              {type === 'income' && (
                <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quickCatWorkIncome}
                      onChange={(e) => setQuickCatWorkIncome(e.target.checked)}
                      className="rounded accent-teal-600"
                    />
                    <span>Pendapatan kerja?</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quickCatAlloc}
                      onChange={(e) => setQuickCatAlloc(e.target.checked)}
                      className="rounded accent-teal-600"
                    />
                    <span>Ikut alokasi Target?</span>
                  </label>
                </div>
              )}
              {quickCatError && (
                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {quickCatError}
                </p>
              )}
              <button
                type="button"
                onClick={async () => {
                  const trimmed = quickCatName.trim();
                  if (!trimmed) {
                    setQuickCatError('Nama kategori tidak boleh kosong.');
                    return;
                  }
                  const dup = categories.some(
                    (c) =>
                      c.type === type &&
                      c.name.trim().toLowerCase() === trimmed.toLowerCase()
                  );
                  if (dup) {
                    setQuickCatError('Nama kategori sudah ada pada jenis ini.');
                    return;
                  }
                  const maxOrder = categories
                    .filter((c) => c.type === type)
                    .reduce((m, c) => Math.max(m, c.sortOrder ?? 0), 0);
                  const newId = await db.categories.add({
                    name: trimmed,
                    type,
                    icon: 'tag',
                    color: type === 'income' ? '#059669' : '#0284c7',
                    sortOrder: maxOrder + 1,
                    isWorkIncome: type === 'income' ? quickCatWorkIncome : undefined,
                    includeInAllocation: type === 'income' ? quickCatAlloc : undefined,
                    isDefault: false,
                    isHidden: false,
                  });
                  setCategoryId(newId);
                  setShowQuickCat(false);
                }}
                className="w-full py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
              >
                Simpan &amp; Pilih
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {filteredCategories.map((cat) => {
              const selected = categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition flex items-center gap-2 ${
                    selected
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  {cat.name}
                </button>
              );
            })}
          </div>

          {needsDebtPerson && (
            <div className="pt-1">
              <label className="block text-xs font-semibold text-amber-700 dark:text-amber-300 mb-1">
                Nama Orang (wajib untuk {selectedCategoryObj?.name})
              </label>
              <input
                type="text"
                list="debt-people-list"
                value={debtPersonName}
                onChange={(e) => setDebtPersonName(e.target.value)}
                placeholder="Contoh: Andi"
                className="w-full px-3.5 py-2.5 text-sm rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <datalist id="debt-people-list">
                {existingDebtPeople.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
          )}
        </div>
      )}

      {/* Tautkan Pengeluaran ke Item Target (opsional) */}
      {type === 'expense' && targetItems.length > 0 && (
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
            Tautkan ke Item Target (opsional)
          </label>
          <select
            value={targetItemId ?? ''}
            onChange={(e) =>
              setTargetItemId(e.target.value ? Number(e.target.value) : undefined)
            }
            className="w-full px-3.5 py-2.5 text-sm font-medium rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="">Tidak ditautkan</option>
            {targetItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Kaitkan ke Sesi Kerja (khusus Supir jika ada sesi kerja) */}
      {workSessions.length > 0 && (type === 'income' || type === 'expense') && (
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
            Kaitkan ke Sesi Kerja (opsional)
          </label>
          <select
            value={workSessionId ?? ''}
            onChange={(e) =>
              setWorkSessionId(e.target.value ? Number(e.target.value) : undefined)
            }
            className="w-full px-3.5 py-2.5 text-sm font-medium rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="">Tidak dikaitkan</option>
            {workSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.date} ({s.startTime}-{s.endTime})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Catatan & Waktu */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
            Catatan (opsional)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              type === 'adjustment'
                ? 'Alasan koreksi saldo...'
                : 'Keterangan singkat...'
            }
            className="w-full px-3.5 py-2.5 text-sm rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
            Waktu Transaksi
          </label>
          <input
            type="datetime-local"
            value={dateTimeStr}
            onChange={(e) => setDateTimeStr(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
      </div>

      {/* Peringatan Saldo Minus */}
      {negativeBalanceWarning && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <span className="font-bold">Peringatan saldo minus:</span> Saldo{' '}
            <span className="font-semibold">{negativeBalanceWarning.accName}</span>{' '}
            akan menjadi{' '}
            <span className="font-bold">
              {formatRupiah(negativeBalanceWarning.projected)}
            </span>
            .
          </p>
        </div>
      )}

      {error && (
        <p className="text-sm font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      {savedNotice && (
        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          {savedNotice}
        </div>
      )}

      {!isEditing && showSaveTemplate && (
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center gap-2">
          <input
            type="text"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            placeholder="Nama template (misal: Bensin 50rb)..."
            className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={async () => {
              if (!templateName.trim() || amount <= 0) return;
              await db.quickTemplates.add({
                name: templateName.trim(),
                type,
                amount: Math.trunc(amount),
                accountId,
                toAccountId: type === 'transfer' ? toAccountId : undefined,
                categoryId: type === 'income' || type === 'expense' ? categoryId : undefined,
                note: note.trim(),
                sortOrder: quickTemplates.length + 1,
              });
              setTemplateName('');
              setShowSaveTemplate(false);
            }}
            className="px-3 py-2 rounded-xl bg-teal-600 text-white text-xs font-semibold"
          >
            Simpan
          </button>
          <button
            type="button"
            onClick={() => setShowSaveTemplate(false)}
            className="p-1.5 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex gap-2.5">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-sm"
          >
            Batal
          </button>
        )}
        {!isEditing && !showSaveTemplate && (
          <button
            type="button"
            onClick={() => setShowSaveTemplate(true)}
            disabled={amount <= 0}
            title="Simpan isian ini sebagai template Transaksi Cepat"
            className="px-4 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 font-semibold text-xs sm:text-sm shrink-0"
          >
            + Template
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="flex-1 py-3.5 px-5 rounded-2xl bg-teal-600 hover:bg-teal-700 active:scale-[0.99] disabled:opacity-60 text-white font-bold text-base flex items-center justify-center gap-2 transition"
        >
          <Check className="w-5 h-5" />
          {saving
            ? 'Menyimpan...'
            : isEditing
              ? 'Simpan Perubahan'
              : 'Simpan Transaksi'}
        </button>
      </div>
    </form>
  );
}
