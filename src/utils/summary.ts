import type { Category, Transaction, WorkSession } from '../types/finance';
import { formatRupiah } from './currency';
import { computeSessionDurationMinutes } from './driver';

export type SummaryPeriod = 'daily' | 'weekly' | 'monthly' | 'custom';

export interface DateRange {
  start: number; // inclusive epoch ms
  end: number;   // inclusive epoch ms
  label: string;
}

export interface CategoryBreakdownItem {
  key: string;
  name: string;
  color: string;
  amount: number;
  percentage: number;
}

export interface TrendBucket {
  label: string;
  income: number;
  expense: number;
}

export interface SummaryResult {
  totalIncome: number;
  workIncome: number;
  nonWorkIncome: number;
  totalExpense: number;
  fuelExpense: number;
  netDiff: number;
  categoryExpenses: CategoryBreakdownItem[];
  trendBuckets: TrendBucket[];
  filteredHistory: Transaction[];
}

export interface DriverSummaryMetrics {
  sessionCount: number;
  totalHours: number;
  totalKm: number;
  totalTarget: number;
  incomePerHour: number;
  incomePerKm: number;
  fuelPerKm: number;
  targetAchievementPercent: number;
}

export function toLocalDateInputValue(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseLocalDateStart(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return new Date().setHours(0, 0, 0, 0);
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

function parseLocalDateEnd(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return new Date().setHours(23, 59, 59, 999);
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

/**
 * Menghitung rentang waktu sesuai zona waktu perangkat.
 * Mingguan selalu dimulai hari Senin.
 */
export function getPeriodRange(
  period: SummaryPeriod,
  customStartStr: string,
  customEndStr: string,
  now = Date.now()
): DateRange {
  const ref = new Date(now);
  const fmt = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  if (period === 'daily') {
    const start = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 0, 0, 0, 0).getTime();
    const end = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 23, 59, 59, 999).getTime();
    return { start, end, label: `Hari ini (${fmt.format(start)})` };
  }

  if (period === 'weekly') {
    // getDay(): 0 = Minggu, 1 = Senin, ..., 6 = Sabtu
    const day = ref.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(
      ref.getFullYear(),
      ref.getMonth(),
      ref.getDate() + diffToMonday,
      0,
      0,
      0,
      0
    );
    const sunday = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + 6,
      23,
      59,
      59,
      999
    );
    return {
      start: monday.getTime(),
      end: sunday.getTime(),
      label: `Minggu ini (${fmt.format(monday)} - ${fmt.format(sunday)})`,
    };
  }

  if (period === 'monthly') {
    const start = new Date(ref.getFullYear(), ref.getMonth(), 1, 0, 0, 0, 0).getTime();
    const end = new Date(ref.getFullYear(), ref.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
    const monthLabel = new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric',
    }).format(start);
    return { start, end, label: monthLabel };
  }

  const start = parseLocalDateStart(customStartStr);
  const end = Math.max(start, parseLocalDateEnd(customEndStr));
  return {
    start,
    end,
    label: `${fmt.format(start)} - ${fmt.format(end)}`,
  };
}

function formatDayShort(ts: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(ts));
}

/**
 * Menghitung ringkasan pemasukan, pengeluaran, grafik kategori, dan tren.
 * Transfer dan koreksi saldo tidak dihitung sebagai pemasukan/pengeluaran;
 * biaya admin transfer dihitung sebagai pengeluaran.
 */
export function computeSummary(
  transactions: Transaction[],
  categories: Category[],
  range: DateRange,
  period: SummaryPeriod,
  accountFilter: number | 'all',
  categoryFilter: number | 'all'
): SummaryResult {
  const categoryMap = new Map<number, Category>();
  let adminFeeCategory: Category | undefined;
  for (const cat of categories) {
    if (cat.id !== undefined) {
      categoryMap.set(cat.id, cat);
    }
    if (cat.type === 'expense' && cat.name.toLowerCase() === 'biaya admin') {
      adminFeeCategory = cat;
    }
  }

  const inRange = transactions.filter(
    (tx) => tx.timestamp >= range.start && tx.timestamp <= range.end
  );

  // Filter riwayat transaksi (termasuk transfer/koreksi jika filter kategori == 'all')
  const filteredHistory = inRange.filter((tx) => {
    if (accountFilter !== 'all') {
      const matchesAccount =
        tx.accountId === accountFilter ||
        (tx.type === 'transfer' && tx.toAccountId === accountFilter);
      if (!matchesAccount) return false;
    }

    if (categoryFilter !== 'all') {
      if (tx.type === 'income' || tx.type === 'expense') {
        return tx.categoryId === categoryFilter;
      }
      if (
        tx.type === 'transfer' &&
        (tx.adminFee ?? 0) > 0 &&
        adminFeeCategory?.id === categoryFilter
      ) {
        return true;
      }
      return false;
    }

    return true;
  });

  let totalIncome = 0;
  let workIncome = 0;
  let nonWorkIncome = 0;
  let totalExpense = 0;
  let fuelExpense = 0;
  const expenseByCat = new Map<string, { name: string; color: string; amount: number }>();

  // Siapkan bucket tren
  const buckets: { start: number; end: number; label: string; income: number; expense: number }[] = [];

  if (period === 'daily') {
    // 4 blok waktu dalam sehari (00-06, 06-12, 12-18, 18-24) agar rapi di layar HP
    const dayStart = new Date(range.start);
    const labels = ['00-06', '06-12', '12-18', '18-24'];
    for (let i = 0; i < 4; i++) {
      const s = new Date(
        dayStart.getFullYear(),
        dayStart.getMonth(),
        dayStart.getDate(),
        i * 6,
        0,
        0,
        0
      ).getTime();
      const e = new Date(
        dayStart.getFullYear(),
        dayStart.getMonth(),
        dayStart.getDate(),
        i * 6 + 5,
        59,
        59,
        999
      ).getTime();
      buckets.push({ start: s, end: e, label: labels[i], income: 0, expense: 0 });
    }
  } else if (period === 'weekly') {
    const dayNames = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    const mon = new Date(range.start);
    for (let i = 0; i < 7; i++) {
      const s = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i, 0, 0, 0, 0).getTime();
      const e = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i, 23, 59, 59, 999).getTime();
      buckets.push({ start: s, end: e, label: dayNames[i], income: 0, expense: 0 });
    }
  } else if (period === 'monthly') {
    // Kelompokkan per minggu dalam bulan (M1..M5)
    const monthStart = new Date(range.start);
    const daysInMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
    let day = 1;
    let weekIdx = 1;
    while (day <= daysInMonth) {
      const endDay = Math.min(day + 6, daysInMonth);
      const s = new Date(monthStart.getFullYear(), monthStart.getMonth(), day, 0, 0, 0, 0).getTime();
      const e = new Date(monthStart.getFullYear(), monthStart.getMonth(), endDay, 23, 59, 59, 999).getTime();
      buckets.push({
        start: s,
        end: e,
        label: `${day}-${endDay}`,
        income: 0,
        expense: 0,
      });
      day = endDay + 1;
      weekIdx++;
    }
    void weekIdx;
  } else {
    // Custom range: maksimal 7 bucket merata
    const totalMs = Math.max(1, range.end - range.start + 1);
    const totalDays = Math.ceil(totalMs / (24 * 60 * 60 * 1000));
    const bucketCount = Math.min(Math.max(totalDays, 1), 7);
    const stepMs = totalMs / bucketCount;
    for (let i = 0; i < bucketCount; i++) {
      const s = Math.floor(range.start + i * stepMs);
      const e = i === bucketCount - 1 ? range.end : Math.floor(range.start + (i + 1) * stepMs - 1);
      buckets.push({
        start: s,
        end: e,
        label: formatDayShort(s),
        income: 0,
        expense: 0,
      });
    }
  }

  const addToBucket = (ts: number, kind: 'income' | 'expense', value: number) => {
    for (const b of buckets) {
      if (ts >= b.start && ts <= b.end) {
        b[kind] += value;
        break;
      }
    }
  };

  for (const tx of inRange) {
    if (tx.type === 'income') {
      if (accountFilter !== 'all' && tx.accountId !== accountFilter) continue;
      if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) continue;

      const cat = tx.categoryId !== undefined ? categoryMap.get(tx.categoryId) : undefined;
      // Hutang Baru bukan pendapatan
      if (cat?.systemRole === 'debt_new') continue;

      const isWork =
        tx.isWorkIncome !== undefined
          ? tx.isWorkIncome
          : (cat?.isWorkIncome ?? true);

      if (isWork) {
        workIncome += tx.amount;
      } else {
        nonWorkIncome += tx.amount;
      }
      totalIncome += tx.amount;
      addToBucket(tx.timestamp, 'income', tx.amount);
    } else if (tx.type === 'expense') {
      if (accountFilter !== 'all' && tx.accountId !== accountFilter) continue;
      if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) continue;

      const cat = tx.categoryId !== undefined ? categoryMap.get(tx.categoryId) : undefined;
      // Bayar Hutang bukan pengeluaran konsumsi
      if (cat?.systemRole === 'debt_pay') continue;

      totalExpense += tx.amount;
      addToBucket(tx.timestamp, 'expense', tx.amount);

      if (cat && cat.name.trim().toLowerCase() === 'bensin') {
        fuelExpense += tx.amount;
      }

      const key = cat?.id !== undefined ? `cat-${cat.id}` : 'cat-other';
      const existing = expenseByCat.get(key);
      if (existing) {
        existing.amount += tx.amount;
      } else {
        expenseByCat.set(key, {
          name: cat?.name ?? 'Pengeluaran Lainnya',
          color: cat?.color ?? '#64748b',
          amount: tx.amount,
        });
      }
    } else if (tx.type === 'transfer' && (tx.adminFee ?? 0) > 0) {
      // Biaya admin transfer dihitung sebagai pengeluaran pada akun asal
      if (accountFilter !== 'all' && tx.accountId !== accountFilter) continue;
      if (
        categoryFilter !== 'all' &&
        adminFeeCategory?.id !== categoryFilter
      ) {
        continue;
      }

      const fee = tx.adminFee ?? 0;
      totalExpense += fee;
      addToBucket(tx.timestamp, 'expense', fee);

      const key = adminFeeCategory?.id !== undefined ? `cat-${adminFeeCategory.id}` : 'cat-admin-fee';
      const existing = expenseByCat.get(key);
      if (existing) {
        existing.amount += fee;
      } else {
        expenseByCat.set(key, {
          name: adminFeeCategory?.name ?? 'Biaya Admin',
          color: adminFeeCategory?.color ?? '#64748b',
          amount: fee,
        });
      }
    }
    // tx.type === 'adjustment' dan nominal pokok transfer tidak dihitung sebagai pemasukan/pengeluaran
  }

  const categoryExpenses: CategoryBreakdownItem[] = Array.from(expenseByCat.entries())
    .map(([key, item]) => ({
      key,
      name: item.name,
      color: item.color,
      amount: item.amount,
      percentage: totalExpense > 0 ? Math.round((item.amount / totalExpense) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    totalIncome,
    workIncome,
    nonWorkIncome,
    totalExpense,
    fuelExpense,
    netDiff: totalIncome - totalExpense,
    categoryExpenses,
    trendBuckets: buckets.map((b) => ({
      label: b.label,
      income: b.income,
      expense: b.expense,
    })),
    filteredHistory,
  };
}

/**
 * Menghitung metrik khusus Supir pada periode tertentu:
 * pendapatan/jam, pendapatan/KM, bensin/KM, dan pencapaian target sesi.
 */
export function computeDriverSummaryMetrics(
  workIncome: number,
  fuelExpense: number,
  workSessions: WorkSession[],
  range: DateRange
): DriverSummaryMetrics {
  const startDateStr = toLocalDateInputValue(range.start);
  const endDateStr = toLocalDateInputValue(range.end);

  const inRangeSessions = workSessions.filter(
    (s) => s.date >= startDateStr && s.date <= endDateStr && s.sessionType !== 'off'
  );

  let totalMinutes = 0;
  let totalKm = 0;
  let totalTarget = 0;

  for (const s of inRangeSessions) {
    totalMinutes += computeSessionDurationMinutes(s.startTime, s.endTime);
    if (
      typeof s.kmStart === 'number' &&
      typeof s.kmEnd === 'number' &&
      s.kmEnd >= s.kmStart
    ) {
      totalKm += s.kmEnd - s.kmStart;
    }
    if (typeof s.targetAmount === 'number' && s.targetAmount > 0) {
      totalTarget += s.targetAmount;
    }
  }

  const totalHours = totalMinutes / 60;
  const incomePerHour = totalHours > 0 ? Math.round(workIncome / totalHours) : 0;
  const incomePerKm = totalKm > 0 ? Math.round(workIncome / totalKm) : 0;
  const fuelPerKm = totalKm > 0 ? Math.round(fuelExpense / totalKm) : 0;
  const targetAchievementPercent =
    totalTarget > 0 ? Math.round((workIncome / totalTarget) * 100) : 0;

  return {
    sessionCount: inRangeSessions.length,
    totalHours,
    totalKm,
    totalTarget,
    incomePerHour,
    incomePerKm,
    fuelPerKm,
    targetAchievementPercent,
  };
}

/**
 * Menyusun teks ringkasan keuangan untuk disalin ke clipboard.
 */
export function formatSummaryAsText(params: {
  periodLabel: string;
  summary: SummaryResult;
  totalRemainingDebt: number;
  driverMetrics?: DriverSummaryMetrics | null;
}): string {
  const { periodLabel, summary, totalRemainingDebt, driverMetrics } = params;
  const lines = [
    `Ringkasan Keuangan (${periodLabel})`,
    `Pendapatan Kerja: ${formatRupiah(summary.workIncome)}`,
  ];

  if (summary.nonWorkIncome > 0) {
    lines.push(`Pemasukan Non-Kerja / Penggantian: ${formatRupiah(summary.nonWorkIncome)}`);
  }

  lines.push(
    `Pengeluaran: ${formatRupiah(summary.totalExpense)}`,
    `Sisa: ${formatRupiah(summary.netDiff)}`,
    `Total Sisa Hutang: ${formatRupiah(totalRemainingDebt)}`
  );

  if (driverMetrics) {
    lines.push(
      '',
      'Statistik Driver:',
      `- Pendapatan/Jam: ${formatRupiah(driverMetrics.incomePerHour)}`,
      `- Pendapatan/KM: ${formatRupiah(driverMetrics.incomePerKm)}`,
      `- Bensin/KM: ${formatRupiah(driverMetrics.fuelPerKm)}`,
      `- Target Tercapai: ${driverMetrics.targetAchievementPercent}% (${formatRupiah(summary.workIncome)} / ${formatRupiah(driverMetrics.totalTarget)})`
    );
  }

  return lines.join('\n');
}
