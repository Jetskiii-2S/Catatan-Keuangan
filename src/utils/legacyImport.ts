import { findDefaultCategoryMeta, getProfessionById } from '../config/professions';
import { DEFAULT_PRIORITY_GROUPS } from '../db/database';
import type {
  Account,
  AccountType,
  Category,
  Debt,
  PriorityGroup,
  QuickTemplate,
  Transaction,
  WorkSession,
  WorkSessionType,
} from '../types/finance';
import { recalculateAllAllocations } from './allocation';
import type { BackupPayload, BackupSummary } from './backup';
import { BACKUP_SCHEMA_VERSION } from './backup';

interface LegacyLapItem {
  t: 'in' | 'out' | 'mv';
  kat?: string;
  nom?: number;
  adm?: number;
  a?: string;
  b?: string;
  asalT?: string;
  tujT?: string;
  ket2?: string;
  cg?: number | string;
}

interface LegacyDayRecord {
  id?: number;
  tgl: string;
  sesi?: number | string;
  mulai?: string;
  selesai?: string;
  jenis?: string;
  pel?: string;
  tuj?: string[];
  kmA?: string | number;
  kmB?: string | number;
  target?: string;
  note?: string;
  start?: Record<string, number>;
  bal?: Record<string, number>;
  lap?: LegacyLapItem[];
}

interface LegacyTemplate {
  nama?: string;
  t?: 'in' | 'out' | 'mv';
  kat?: string;
  nom?: number;
  ra?: string;
  rb?: string;
  k2?: string;
}

interface LegacyBackupRoot {
  v: number;
  t?: string;
  db: LegacyDayRecord[];
  h0?: string;
  tpl?: LegacyTemplate[];
  cfg?: { l?: number; s?: number; t?: number };
}

export function isLegacyCatatanKerjaBackup(raw: unknown): raw is LegacyBackupRoot {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.v === 'number' &&
    Array.isArray(obj.db) &&
    obj.db.length > 0 &&
    typeof (obj.db[0] as Record<string, unknown>)?.tgl === 'string'
  );
}

function guessAccountType(name: string): AccountType {
  const lower = name.toLowerCase();
  if (lower.includes('cash') || lower.includes('tunai') || lower.includes('dompet tunai')) {
    return 'cash';
  }
  if (
    lower.includes('bni') ||
    lower.includes('mandiri') ||
    lower.includes('seabank') ||
    lower.includes('jago') ||
    lower.includes('bca') ||
    lower.includes('bri')
  ) {
    return 'bank';
  }
  return 'ewallet';
}

function parseRupiahText(raw?: string): number | undefined {
  if (!raw) return undefined;
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return undefined;
  const val = parseInt(digits, 10);
  return val > 0 ? val : undefined;
}

function parseDayTimestamp(tgl: string, indexInDay: number): number {
  const [y, m, d] = tgl.split('-').map(Number);
  if (!y || !m || !d) return Date.now() + indexInDay * 1000;
  // Mulai jam 08:00 pagi + offset detik agar urutan transaksi dalam hari tetap terjaga
  return new Date(y, m - 1, d, 8, 0, 0, 0).getTime() + indexInDay * 1000;
}

function parseInitialDebts(h0?: string): Debt[] {
  if (!h0 || typeof h0 !== 'string') return [];
  const lines = h0
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const debts: Debt[] = [];
  const now = Date.now();
  lines.forEach((line, idx) => {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) return;
    const personName = line.slice(0, colonIdx).trim();
    const amount = parseRupiahText(line.slice(colonIdx + 1));
    if (personName && amount && amount > 0) {
      debts.push({
        id: idx + 1,
        personName,
        initialAmount: amount,
        note: 'Hutang awal (import)',
        createdAt: now,
      });
    }
  });
  return debts;
}

/**
 * Mengonversi backup JSON dari aplikasi lama (catatan-kerja) ke BackupPayload skema v2.
 */
export function convertLegacyCatatanKerjaBackup(raw: LegacyBackupRoot): {
  payload: BackupPayload;
  summary: BackupSummary;
} {
  const now = Date.now();
  const exportedAt = raw.t ? new Date(raw.t).getTime() || now : now;

  // Urutkan sesi dari paling lama ke paling baru
  const days = [...raw.db].sort((a, b) => a.tgl.localeCompare(b.tgl));

  // 1. Kumpulkan semua nama akun dari start/bal/lap
  const accountNames: string[] = [];
  const accountSet = new Set<string>();
  const addAcc = (name?: string) => {
    const trimmed = name?.trim();
    if (!trimmed || accountSet.has(trimmed)) return;
    accountSet.add(trimmed);
    accountNames.push(trimmed);
  };

  for (const day of days) {
    if (day.start) Object.keys(day.start).forEach(addAcc);
    if (day.bal) Object.keys(day.bal).forEach(addAcc);
    for (const item of day.lap ?? []) {
      addAcc(item.a);
      addAcc(item.b);
    }
  }

  // Saldo awal diambil dari hari pertama akun tersebut muncul
  const oldestStart = days[0]?.start ?? {};
  const accounts: Account[] = accountNames.map((name, idx) => ({
    id: idx + 1,
    name,
    type: guessAccountType(name),
    initialBalance: Math.trunc(oldestStart[name] ?? 0),
    isHidden: false,
    sortOrder: idx + 1,
    createdAt: now,
  }));

  const accountIdByName = new Map<string, number>();
  accounts.forEach((a) => accountIdByName.set(a.name, a.id!));

  // 2. Kategori bawaan Driver + kategori tambahan dari riwayat lama
  const driverProf = getProfessionById('driver');
  const categories: Category[] = driverProf.defaultCategories.map((c, idx) => ({
    id: idx + 1,
    name: c.name,
    type: c.type,
    icon: c.icon,
    color: c.color,
    professionTag: c.professionTag,
    sortOrder: idx + 1,
    isWorkIncome: c.isWorkIncome,
    includeInAllocation: c.includeInAllocation,
    systemRole: c.systemRole,
    isDefault: true,
    isHidden: false,
  }));

  const categoryMap = new Map<string, Category>();
  for (const cat of categories) {
    categoryMap.set(`${cat.type}:${cat.name.toLowerCase()}`, cat);
  }

  const ensureCategory = (name: string, type: 'income' | 'expense'): Category => {
    const trimmed = name.trim() || 'Lain-lain';
    const key = `${type}:${trimmed.toLowerCase()}`;
    const existing = categoryMap.get(key);
    if (existing) return existing;

    const meta = findDefaultCategoryMeta(trimmed, type);
    const isDriverWork =
      type === 'income' &&
      (trimmed.toLowerCase().includes('grab') ||
        trimmed.toLowerCase().includes('ojol') ||
        trimmed.toLowerCase().includes('supir'));

    const created: Category = {
      id: categories.length + 1,
      name: trimmed,
      type,
      icon: meta?.icon ?? 'tag',
      color: meta?.color ?? (type === 'income' ? '#059669' : '#64748b'),
      sortOrder: categories.length + 1,
      isWorkIncome:
        type === 'income' ? (meta?.isWorkIncome ?? isDriverWork) : undefined,
      includeInAllocation:
        type === 'income' ? (meta?.includeInAllocation ?? isDriverWork) : undefined,
      systemRole: meta?.systemRole,
      isDefault: false,
      isHidden: false,
    };
    categories.push(created);
    categoryMap.set(key, created);
    return created;
  };

  // 3. Kelompok prioritas (ambil dari cfg jika total 100%, jika tidak pakai default 60/25/15)
  const cfgSum = (raw.cfg?.l ?? 0) + (raw.cfg?.s ?? 0) + (raw.cfg?.t ?? 0);
  const percentages =
    cfgSum === 100
      ? [raw.cfg!.l!, raw.cfg!.s!, raw.cfg!.t!]
      : [60, 25, 15];

  const priorityGroups: PriorityGroup[] = DEFAULT_PRIORITY_GROUPS.map((g, idx) => ({
    id: idx + 1,
    name: g.name,
    percentage: percentages[idx],
    priorityOrder: g.priorityOrder,
    createdAt: now,
  }));

  const snapshot = priorityGroups.map((g) => ({
    groupId: g.id!,
    percentage: g.percentage,
  }));

  // 4. Konversi sesi kerja & transaksi harian
  const workSessions: WorkSession[] = [];
  const transactions: Transaction[] = [];

  for (const day of days) {
    let sessionId: number | undefined;
    const isOff = day.jenis === 'Tidak Bekerja';
    if (!isOff || day.mulai || day.selesai) {
      sessionId = workSessions.length + 1;
      const sType: WorkSessionType = isOff
        ? 'off'
        : day.jenis?.toLowerCase().includes('private')
          ? 'private_driver'
          : 'grabcar';

      workSessions.push({
        id: sessionId,
        date: day.tgl,
        startTime: day.mulai || '00:00',
        endTime: day.selesai || '00:00',
        sessionType: sType,
        kmStart: day.kmA !== undefined && day.kmA !== '' ? Number(day.kmA) : undefined,
        kmEnd: day.kmB !== undefined && day.kmB !== '' ? Number(day.kmB) : undefined,
        targetAmount: parseRupiahText(day.target),
        customerName: day.pel?.trim() || undefined,
        destination: day.tuj?.filter(Boolean).join(', ') || undefined,
        note: day.note?.trim() || '',
        createdAt: parseDayTimestamp(day.tgl, 0),
      });
    }

    const lap = day.lap ?? [];
    lap.forEach((item, idx) => {
      const ts = parseDayTimestamp(day.tgl, idx);
      const nom = Math.trunc(item.nom ?? 0);
      const adm = Math.trunc(item.adm ?? 0);
      const katName = item.kat?.trim() || 'Lain-lain';
      const batchGroupId = item.cg !== undefined ? `legacy-${item.cg}` : undefined;
      const note = item.ket2?.trim() || '';

      if (item.t === 'mv') {
        const fromId = accountIdByName.get(item.a ?? '');
        const toId = accountIdByName.get(item.b ?? '');
        if (!fromId || !toId) return;

        // Di aplikasi lama: pengirim berkurang `nom`, penerima bertambah `nom - adm`
        const netMoved = Math.max(0, nom - adm);
        transactions.push({
          id: transactions.length + 1,
          type: 'transfer',
          amount: netMoved,
          accountId: fromId,
          toAccountId: toId,
          adminFee: adm > 0 ? adm : undefined,
          batchGroupId,
          workSessionId: sessionId,
          note,
          timestamp: ts,
          createdAt: ts,
          updatedAt: ts,
        });
        return;
      }

      if (katName.toLowerCase() === 'koreksi') {
        const accName = item.t === 'in' ? item.b : item.a;
        const accId = accountIdByName.get(accName ?? '');
        if (!accId) return;

        transactions.push({
          id: transactions.length + 1,
          type: 'adjustment',
          amount: item.t === 'in' ? nom : -nom,
          accountId: accId,
          batchGroupId,
          workSessionId: sessionId,
          note: note || 'Koreksi saldo',
          timestamp: ts,
          createdAt: ts,
          updatedAt: ts,
        });
        return;
      }

      if (item.t === 'in') {
        const accId = accountIdByName.get(item.b ?? '');
        if (!accId) return;

        const cat = ensureCategory(katName, 'income');
        // Di aplikasi lama, jika `in` memiliki `adm > 0`, saldo bertambah `nom - adm`
        const netIn = Math.max(0, nom - adm);
        const isDebtNew = cat.systemRole === 'debt_new';

        transactions.push({
          id: transactions.length + 1,
          type: 'income',
          amount: netIn,
          accountId: accId,
          categoryId: cat.id,
          allocationSnapshot: snapshot,
          includeInAllocation: cat.includeInAllocation ?? true,
          isWorkIncome: cat.isWorkIncome ?? true,
          debtPersonName: isDebtNew ? (item.asalT?.trim() || 'Tanpa Nama') : undefined,
          batchGroupId,
          workSessionId: sessionId,
          note,
          timestamp: ts,
          createdAt: ts,
          updatedAt: ts,
        });
        return;
      }

      if (item.t === 'out') {
        const accId = accountIdByName.get(item.a ?? '');
        if (!accId) return;

        const cat = ensureCategory(katName, 'expense');
        const isDebtPay = cat.systemRole === 'debt_pay';

        transactions.push({
          id: transactions.length + 1,
          type: 'expense',
          amount: nom,
          accountId: accId,
          categoryId: cat.id,
          debtPersonName: isDebtPay ? (item.tujT?.trim() || 'Tanpa Nama') : undefined,
          batchGroupId,
          workSessionId: sessionId,
          note: note || (item.tujT ? `Ke: ${item.tujT}` : ''),
          timestamp: ts,
          createdAt: ts,
          updatedAt: ts,
        });
      }
    });
  }

  // 5. Hutang awal & Template cepat
  const debts = parseInitialDebts(raw.h0);

  const quickTemplates: QuickTemplate[] = (raw.tpl ?? [])
    .filter((t) => t.nama && t.t)
    .map((t, idx) => {
      const txType =
        t.t === 'mv' ? 'transfer' : t.t === 'in' ? 'income' : 'expense';
      const accId =
        accountIdByName.get(t.ra ?? '') ??
        accountIdByName.get(t.rb ?? '') ??
        accounts[0]?.id ??
        1;
      const toId = t.t === 'mv' ? accountIdByName.get(t.rb ?? '') : undefined;
      const cat =
        txType === 'income' || txType === 'expense'
          ? ensureCategory(t.kat || 'Lain-lain', txType)
          : undefined;

      return {
        id: idx + 1,
        name: t.nama!,
        type: txType,
        amount: Math.trunc(t.nom ?? 0),
        accountId: accId,
        toAccountId: toId,
        categoryId: cat?.id,
        note: t.k2 ?? '',
        sortOrder: idx + 1,
      };
    });

  // 6. Hitung alokasi virtual untuk semua pemasukan hasil import
  const allocationEntries = recalculateAllAllocations(
    transactions,
    priorityGroups,
    []
  ).map((e, idx) => ({ ...e, id: idx + 1 }));

  const payload: BackupPayload = {
    appName: 'CatatanKeuangan',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    data: {
      appSettings: [
        {
          id: 'default',
          userName: 'Pengguna',
          professionId: 'driver',
          onboardingCompleted: true,
          theme: 'system',
          backupReminderDays: 7,
        },
      ],
      accounts,
      categories,
      transactions,
      priorityGroups,
      targetItems: [],
      allocationEntries,
      trips: [],
      debts,
      quickTemplates,
      workSessions,
      serviceReminders: [],
    },
  };

  return {
    payload,
    summary: {
      exportedAt,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      userName: 'Import Aplikasi Sebelumnya (Driver)',
      accountCount: accounts.length,
      categoryCount: categories.length,
      transactionCount: transactions.length,
      groupCount: priorityGroups.length,
      targetItemCount: 0,
      tripCount: workSessions.length,
    },
  };
}
