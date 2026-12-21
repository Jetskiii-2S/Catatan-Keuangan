import { db, type CatatanKeuanganDB } from '../db/database';
import {
  buildMissingDriverCategoriesV3,
  migrateCategoryRecordToV3,
  migrateSettingsToV3,
  migrateTransactionRecordV1ToV2,
  migrateWorkSessionToV3,
} from '../db/migration';
import type {
  Account,
  AllocationEntry,
  AppSettings,
  Category,
  Debt,
  PriorityGroup,
  QuickTemplate,
  ServiceReminder,
  TargetItem,
  Transaction,
  Trip,
  WorkSession,
} from '../types/finance';
import { formatTransactionTime } from './datetime';

export const BACKUP_SCHEMA_VERSION = 3;

export interface BackupDataTables {
  appSettings: AppSettings[];
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  priorityGroups: PriorityGroup[];
  targetItems: TargetItem[];
  allocationEntries: AllocationEntry[];
  trips: Trip[];
  debts?: Debt[];
  quickTemplates?: QuickTemplate[];
  workSessions?: WorkSession[];
  serviceReminders?: ServiceReminder[];
}

export interface BackupPayload {
  appName: 'CatatanKeuangan';
  schemaVersion: number;
  exportedAt: number;
  data: BackupDataTables;
}

export interface BackupSummary {
  exportedAt: number;
  schemaVersion: number;
  userName: string;
  accountCount: number;
  categoryCount: number;
  transactionCount: number;
  groupCount: number;
  targetItemCount: number;
  tripCount: number;
}

export type BackupValidationResult =
  | { valid: true; payload: BackupPayload; summary: BackupSummary }
  | { valid: false; error: string };

const REQUIRED_TABLES: (keyof BackupDataTables)[] = [
  'appSettings',
  'accounts',
  'categories',
  'transactions',
  'priorityGroups',
  'targetItems',
  'allocationEntries',
  'trips',
];

/**
 * Mengekspor seluruh tabel database ke objek JSON dengan nomor versi skema.
 */
export async function exportBackupPayload(
  database: CatatanKeuanganDB = db
): Promise<BackupPayload> {
  const now = Date.now();

  const existing = await database.appSettings.get('default');
  if (existing) {
    await database.appSettings.update('default', { lastBackupAt: now });
  }

  const [
    appSettings,
    accounts,
    categories,
    transactions,
    priorityGroups,
    targetItems,
    allocationEntries,
    trips,
    debts,
    quickTemplates,
    workSessions,
    serviceReminders,
  ] = await Promise.all([
    database.appSettings.toArray(),
    database.accounts.toArray(),
    database.categories.toArray(),
    database.transactions.toArray(),
    database.priorityGroups.toArray(),
    database.targetItems.toArray(),
    database.allocationEntries.toArray(),
    database.trips.toArray(),
    database.debts.toArray(),
    database.quickTemplates.toArray(),
    database.workSessions.toArray(),
    database.serviceReminders.toArray(),
  ]);

  return {
    appName: 'CatatanKeuangan',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now,
    data: {
      appSettings,
      accounts,
      categories,
      transactions,
      priorityGroups,
      targetItems,
      allocationEntries,
      trips,
      debts,
      quickTemplates,
      workSessions,
      serviceReminders,
    },
  };
}

/**
 * Memvalidasi struktur file backup JSON sebelum restore.
 */
export function validateBackupPayload(raw: unknown): BackupValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Format file backup tidak valid (bukan objek JSON).' };
  }

  const obj = raw as Record<string, unknown>;
  const version = obj.schemaVersion;
  if (version !== 1 && version !== 2 && version !== BACKUP_SCHEMA_VERSION) {
    return {
      valid: false,
      error: `Versi skema backup tidak didukung (${String(version ?? 'tidak ada')}). Hanya mendukung versi 1, 2, atau ${BACKUP_SCHEMA_VERSION}.`,
    };
  }

  if (!obj.data || typeof obj.data !== 'object') {
    return { valid: false, error: 'Objek "data" tidak ditemukan pada file backup.' };
  }

  const data = obj.data as Record<string, unknown>;
  for (const table of REQUIRED_TABLES) {
    if (!Array.isArray(data[table])) {
      return {
        valid: false,
        error: `Tabel "${table}" hilang atau bukan array pada file backup.`,
      };
    }
  }

  const typedData = data as unknown as BackupDataTables;

  // Validasi akun
  for (const acc of typedData.accounts) {
    if (
      !acc ||
      typeof acc.name !== 'string' ||
      typeof acc.initialBalance !== 'number' ||
      !Number.isFinite(acc.initialBalance)
    ) {
      return { valid: false, error: 'Data akun/saldo pada file backup rusak atau tidak lengkap.' };
    }
  }

  // Validasi transaksi
  for (const tx of typedData.transactions) {
    if (
      !tx ||
      !['income', 'expense', 'transfer', 'adjustment'].includes(tx.type) ||
      typeof tx.amount !== 'number' ||
      !Number.isFinite(tx.amount) ||
      typeof tx.accountId !== 'number' ||
      typeof tx.timestamp !== 'number'
    ) {
      return { valid: false, error: 'Data transaksi pada file backup rusak atau tidak lengkap.' };
    }
  }

  const defaultSetting =
    typedData.appSettings.find((s) => s.id === 'default') ?? typedData.appSettings[0];

  const exportedAt =
    typeof obj.exportedAt === 'number' && Number.isFinite(obj.exportedAt)
      ? obj.exportedAt
      : Date.now();

  const payload: BackupPayload = {
    appName: 'CatatanKeuangan',
    schemaVersion: Number(version),
    exportedAt,
    data: typedData,
  };

  return {
    valid: true,
    payload,
    summary: {
      exportedAt,
      schemaVersion: Number(version),
      userName: defaultSetting?.userName ?? '-',
      accountCount: typedData.accounts.length,
      categoryCount: typedData.categories.length,
      transactionCount: typedData.transactions.length,
      groupCount: typedData.priorityGroups.length,
      targetItemCount: typedData.targetItems.length,
      tripCount: typedData.trips.length,
    },
  };
}

/**
 * Menimpa seluruh database secara atomik dari payload yang sudah tervalidasi.
 * Jika terjadi error di tengah jalan, seluruh transaksi Dexie dibatalkan sehingga data lama aman.
 */
export async function restoreBackupPayload(
  payload: BackupPayload,
  database: CatatanKeuanganDB = db
): Promise<void> {
  const { data } = payload;
  const needsUpgradeToV3 = payload.schemaVersion < BACKUP_SCHEMA_VERSION;

  const migratedSettings = needsUpgradeToV3
    ? data.appSettings.map((s) => migrateSettingsToV3(s))
    : data.appSettings;

  const activeProf =
    migratedSettings.find((s) => s.id === 'default')?.professionId ??
    migratedSettings[0]?.professionId ??
    'umum';

  const baseCategories = needsUpgradeToV3
    ? data.categories.map((c, idx) => migrateCategoryRecordToV3(c, idx + 1))
    : data.categories;

  const extraDriverCats = needsUpgradeToV3
    ? buildMissingDriverCategoriesV3(baseCategories, activeProf)
    : [];

  const migratedCategories = [...baseCategories, ...extraDriverCats];

  const migratedTransactions = needsUpgradeToV3
    ? data.transactions.map((t) => migrateTransactionRecordV1ToV2(t))
    : data.transactions;

  const migratedSessions =
    needsUpgradeToV3 && data.workSessions
      ? data.workSessions.map((s) => migrateWorkSessionToV3(s))
      : data.workSessions;

  await database.transaction(
    'rw',
    [
      database.appSettings,
      database.accounts,
      database.categories,
      database.transactions,
      database.priorityGroups,
      database.targetItems,
      database.allocationEntries,
      database.trips,
      database.debts,
      database.quickTemplates,
      database.workSessions,
      database.serviceReminders,
    ],
    async () => {
      await Promise.all([
        database.appSettings.clear(),
        database.accounts.clear(),
        database.categories.clear(),
        database.transactions.clear(),
        database.priorityGroups.clear(),
        database.targetItems.clear(),
        database.allocationEntries.clear(),
        database.trips.clear(),
        database.debts.clear(),
        database.quickTemplates.clear(),
        database.workSessions.clear(),
        database.serviceReminders.clear(),
      ]);

      if (migratedSettings.length > 0) await database.appSettings.bulkPut(migratedSettings);
      if (data.accounts.length > 0) await database.accounts.bulkPut(data.accounts);
      if (migratedCategories.length > 0) await database.categories.bulkPut(migratedCategories);
      if (migratedTransactions.length > 0) await database.transactions.bulkPut(migratedTransactions);
      if (data.priorityGroups.length > 0) await database.priorityGroups.bulkPut(data.priorityGroups);
      if (data.targetItems.length > 0) await database.targetItems.bulkPut(data.targetItems);
      if (data.allocationEntries.length > 0) await database.allocationEntries.bulkPut(data.allocationEntries);
      if (data.trips.length > 0) await database.trips.bulkPut(data.trips);
      if (data.debts && data.debts.length > 0) await database.debts.bulkPut(data.debts);
      if (data.quickTemplates && data.quickTemplates.length > 0) await database.quickTemplates.bulkPut(data.quickTemplates);
      if (migratedSessions && migratedSessions.length > 0) await database.workSessions.bulkPut(migratedSessions);
      if (data.serviceReminders && data.serviceReminders.length > 0) await database.serviceReminders.bulkPut(data.serviceReminders);
    }
  );
}

/**
 * Menghapus seluruh data lokal di IndexedDB.
 */
export async function clearAllAppData(
  database: CatatanKeuanganDB = db
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.appSettings,
      database.accounts,
      database.categories,
      database.transactions,
      database.priorityGroups,
      database.targetItems,
      database.allocationEntries,
      database.trips,
      database.debts,
      database.quickTemplates,
      database.workSessions,
      database.serviceReminders,
    ],
    async () => {
      await Promise.all([
        database.appSettings.clear(),
        database.accounts.clear(),
        database.categories.clear(),
        database.transactions.clear(),
        database.priorityGroups.clear(),
        database.targetItems.clear(),
        database.allocationEntries.clear(),
        database.trips.clear(),
        database.debts.clear(),
        database.quickTemplates.clear(),
        database.workSessions.clear(),
        database.serviceReminders.clear(),
      ]);
    }
  );
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Mengekspor daftar transaksi ke format CSV (dengan BOM UTF-8 agar terbaca rapi di Excel).
 */
export function exportTransactionsToCsv(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[],
  targetItems: TargetItem[]
): string {
  const accMap = new Map<number, string>();
  for (const a of accounts) {
    if (a.id !== undefined) accMap.set(a.id, a.name);
  }
  const catMap = new Map<number, string>();
  for (const c of categories) {
    if (c.id !== undefined) catMap.set(c.id, c.name);
  }
  const itemMap = new Map<number, string>();
  for (const t of targetItems) {
    if (t.id !== undefined) itemMap.set(t.id, t.name);
  }

  const header = [
    'Waktu',
    'Tipe',
    'Nominal (Rp)',
    'Biaya Admin (Rp)',
    'Saldo Asal',
    'Saldo Tujuan',
    'Kategori',
    'Item Target',
    'Catatan',
  ];

  const sorted = [...transactions].sort((a, b) => b.timestamp - a.timestamp);
  const rows = sorted.map((tx) => [
    formatTransactionTime(tx.timestamp),
    tx.type,
    tx.amount,
    tx.adminFee ?? 0,
    accMap.get(tx.accountId) ?? '',
    tx.toAccountId !== undefined ? (accMap.get(tx.toAccountId) ?? '') : '',
    tx.categoryId !== undefined ? (catMap.get(tx.categoryId) ?? '') : '',
    tx.targetItemId !== undefined ? (itemMap.get(tx.targetItemId) ?? '') : '',
    tx.note,
  ]);

  const lines = [header, ...rows].map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(',')
  );

  return '\uFEFF' + lines.join('\r\n');
}
