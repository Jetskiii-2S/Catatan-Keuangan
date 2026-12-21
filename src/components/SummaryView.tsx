import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Check,
  Copy,
  HandCoins,
  Scale,
  Truck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  Account,
  Category,
  Debt,
  Transaction,
  WorkSession,
} from '../types/finance';
import { formatRupiah } from '../utils/currency';
import { computeDebtSummaries } from '../utils/debt';
import {
  computeDriverSummaryMetrics,
  computeSummary,
  formatSummaryAsText,
  getPeriodRange,
  toLocalDateInputValue,
  type SummaryPeriod,
} from '../utils/summary';
import { BalanceOverview } from './BalanceOverview';
import {
  CategoryExpenseChart,
  IncomeExpenseTrendChart,
} from './SummaryCharts';
import { TransactionHistory } from './TransactionHistory';

interface SummaryViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  debts?: Debt[];
  workSessions?: WorkSession[];
  isDriverMode?: boolean;
}

const PERIOD_TABS: { id: SummaryPeriod; label: string }[] = [
  { id: 'daily', label: 'Harian' },
  { id: 'weekly', label: 'Mingguan' },
  { id: 'monthly', label: 'Bulanan' },
  { id: 'custom', label: 'Rentang' },
];

export function SummaryView({
  accounts,
  categories,
  transactions,
  debts = [],
  workSessions = [],
  isDriverMode = false,
}: SummaryViewProps) {
  const [period, setPeriod] = useState<SummaryPeriod>('monthly');
  const [customStart, setCustomStart] = useState<string>(() =>
    toLocalDateInputValue(Date.now() - 6 * 24 * 60 * 60 * 1000)
  );
  const [customEnd, setCustomEnd] = useState<string>(() =>
    toLocalDateInputValue(Date.now())
  );
  const [accountFilter, setAccountFilter] = useState<number | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<number | 'all'>('all');
  const [copied, setCopied] = useState(false);

  const range = useMemo(
    () => getPeriodRange(period, customStart, customEnd),
    [period, customStart, customEnd]
  );

  const summary = useMemo(
    () =>
      computeSummary(
        transactions,
        categories,
        range,
        period,
        accountFilter,
        categoryFilter
      ),
    [transactions, categories, range, period, accountFilter, categoryFilter]
  );

  const visibleAccounts = useMemo(
    () => accounts.filter((a) => !a.isHidden && a.id !== undefined),
    [accounts]
  );

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.isHidden && c.id !== undefined),
    [categories]
  );

  const debtSummary = useMemo(
    () => computeDebtSummaries(debts, transactions, categories),
    [debts, transactions, categories]
  );

  const driverMetrics = useMemo(
    () =>
      isDriverMode
        ? computeDriverSummaryMetrics(
            summary.workIncome,
            summary.fuelExpense,
            workSessions,
            range
          )
        : null,
    [isDriverMode, summary.workIncome, summary.fuelExpense, workSessions, range]
  );

  const handleCopySummary = async () => {
    const text = formatSummaryAsText({
      periodLabel: range.label,
      summary,
      totalRemainingDebt: debtSummary.totalRemaining,
      driverMetrics,
    });
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="space-y-6">
      {/* Saldo tiap rekening/e-wallet dan totalnya */}
      <BalanceOverview accounts={accounts} transactions={transactions} />

      {/* Filter Periode, Saldo, dan Kategori */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-base text-slate-900 dark:text-white">
              Ringkasan Arus Kas
            </h2>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
              <Calendar className="w-3.5 h-3.5" />
              {range.label}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopySummary}
            className="px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 hover:bg-teal-100 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Tersalin!' : 'Salin Teks'}
          </button>
        </div>

        {/* Pilihan Periode */}
        <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
          {PERIOD_TABS.map((tab) => {
            const active = period === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriod(tab.id)}
                className={`py-2 px-2 rounded-xl text-xs sm:text-sm font-semibold transition ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Rentang Tanggal Sendiri */}
        {period === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Dari Tanggal
              </label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Sampai Tanggal
              </label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>
        )}

        {/* Filter Saldo & Kategori */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Filter Saldo
            </label>
            <select
              value={accountFilter}
              onChange={(e) =>
                setAccountFilter(
                  e.target.value === 'all' ? 'all' : Number(e.target.value)
                )
              }
              className="w-full px-3.5 py-2.5 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="all">Semua Saldo</option>
              {visibleAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Filter Kategori
            </label>
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(
                  e.target.value === 'all' ? 'all' : Number(e.target.value)
                )
              }
              className="w-full px-3.5 py-2.5 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="all">Semua Kategori</option>
              {activeCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name} ({cat.type === 'income' ? 'Masuk' : 'Keluar'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Total Pendapatan Kerja, Pengeluaran, Sisa, & Hutang */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <ArrowDownLeft className="w-4 h-4" />
              Pendapatan Kerja
            </div>
            <p className="text-base sm:text-lg font-extrabold text-emerald-800 dark:text-emerald-200 mt-1">
              {formatRupiah(summary.workIncome)}
            </p>
            {summary.nonWorkIncome > 0 && (
              <p className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 mt-0.5">
                +{formatRupiah(summary.nonWorkIncome)} non-kerja
              </p>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
              <ArrowUpRight className="w-4 h-4" />
              Pengeluaran
            </div>
            <p className="text-base sm:text-lg font-extrabold text-rose-800 dark:text-rose-200 mt-1">
              {formatRupiah(summary.totalExpense)}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <Scale className="w-4 h-4" />
              Sisa
            </div>
            <p
              className={`text-base sm:text-lg font-extrabold mt-1 ${
                summary.netDiff >= 0
                  ? 'text-teal-700 dark:text-teal-300'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {summary.netDiff > 0 ? `+${formatRupiah(summary.netDiff)}` : formatRupiah(summary.netDiff)}
            </p>
            {summary.nonWorkIncome > 0 && (
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                Termasuk penggantian
              </p>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <HandCoins className="w-4 h-4" />
              Sisa Hutang
            </div>
            <p className="text-base sm:text-lg font-extrabold text-amber-800 dark:text-amber-200 mt-1">
              {formatRupiah(debtSummary.totalRemaining)}
            </p>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          Transfer, koreksi saldo, hutang baru, dan bayar hutang tidak dihitung sebagai pendapatan kerja/pengeluaran konsumsi; biaya admin transfer dihitung sebagai pengeluaran.
        </p>
      </div>

      {/* Statistik Khusus Supir */}
      {driverMetrics && (
        <div className="bg-amber-50/70 dark:bg-amber-950/30 rounded-3xl border border-amber-200 dark:border-amber-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <Truck className="w-5 h-5 text-amber-600" />
              Statistik Driver
            </h3>
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              {driverMetrics.sessionCount} sesi · {driverMetrics.totalHours.toFixed(1)} jam · {driverMetrics.totalKm} km
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Pendapatan / Jam</p>
              <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                {formatRupiah(driverMetrics.incomePerHour)}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Pendapatan / KM</p>
              <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                {formatRupiah(driverMetrics.incomePerKm)}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Bensin / KM</p>
              <p className="text-sm sm:text-base font-extrabold text-rose-600 dark:text-rose-400 mt-0.5">
                {formatRupiah(driverMetrics.fuelPerKm)}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Target Tercapai</p>
              <p className="text-sm sm:text-base font-extrabold text-teal-700 dark:text-teal-300 mt-0.5">
                {driverMetrics.targetAchievementPercent}%
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Grafik Tren Pemasukan vs Pengeluaran */}
      <IncomeExpenseTrendChart buckets={summary.trendBuckets} />

      {/* Grafik Pengeluaran per Kategori */}
      <CategoryExpenseChart
        items={summary.categoryExpenses}
        totalExpense={summary.totalExpense}
      />

      {/* Riwayat Terfilter (Edit & Hapus) */}
      <TransactionHistory
        accounts={accounts}
        categories={categories}
        transactions={summary.filteredHistory}
        title="Riwayat Periode Terpilih"
      />
    </div>
  );
}
