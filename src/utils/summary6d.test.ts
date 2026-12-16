import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { CatatanKeuanganDB, DEFAULT_PRIORITY_GROUPS } from '../db/database';
import type { Category, Transaction, WorkSession } from '../types/finance';
import {
  BACKUP_SCHEMA_VERSION,
  clearAllAppData,
  exportBackupPayload,
  restoreBackupPayload,
  validateBackupPayload,
} from './backup';
import {
  computeDriverSummaryMetrics,
  computeSummary,
  formatSummaryAsText,
  getPeriodRange,
  toLocalDateInputValue,
} from './summary';

describe('Summary 6D & Backup v2 Lengkap', () => {
  it('memisahkan pendapatan kerja, penggantian biaya, mengecualikan hutang, dan menghitung metrik Supir', () => {
    const now = Date.now();
    const todayStr = toLocalDateInputValue(now);
    const range = getPeriodRange('daily', todayStr, todayStr, now);

    const categories: Category[] = [
      { id: 1, name: 'Pendapatan Ojol/Taksi Online', type: 'income', icon: 'car', color: '#059669', isWorkIncome: true, includeInAllocation: true, isDefault: true, isHidden: false },
      { id: 2, name: 'Penggantian Biaya', type: 'income', icon: 'receipt', color: '#0284c7', isWorkIncome: false, includeInAllocation: false, isDefault: true, isHidden: false },
      { id: 3, name: 'Hutang Baru', type: 'income', icon: 'hand-coins', color: '#d97706', isWorkIncome: false, includeInAllocation: false, systemRole: 'debt_new', isDefault: true, isHidden: false },
      { id: 4, name: 'Bensin', type: 'expense', icon: 'fuel', color: '#dc2626', isDefault: true, isHidden: false },
      { id: 5, name: 'Bayar Hutang', type: 'expense', icon: 'hand-coins', color: '#b45309', systemRole: 'debt_pay', isDefault: true, isHidden: false },
    ];

    const txs: Transaction[] = [
      { id: 1, type: 'income', amount: 200_000, accountId: 1, categoryId: 1, isWorkIncome: true, includeInAllocation: true, note: '', timestamp: now, createdAt: now, updatedAt: now },
      { id: 2, type: 'income', amount: 50_000, accountId: 1, categoryId: 2, isWorkIncome: false, includeInAllocation: false, note: 'Reimburse tol', timestamp: now, createdAt: now, updatedAt: now },
      { id: 3, type: 'income', amount: 100_000, accountId: 1, categoryId: 3, isWorkIncome: false, includeInAllocation: false, debtPersonName: 'Budi', note: '', timestamp: now, createdAt: now, updatedAt: now },
      { id: 4, type: 'expense', amount: 40_000, accountId: 1, categoryId: 4, note: 'Pertalite', timestamp: now, createdAt: now, updatedAt: now },
      { id: 5, type: 'expense', amount: 30_000, accountId: 1, categoryId: 5, debtPersonName: 'Budi', note: '', timestamp: now, createdAt: now, updatedAt: now },
    ];

    const summary = computeSummary(txs, categories, range, 'daily', 'all', 'all');
    expect(summary.workIncome).toBe(200_000);
    expect(summary.nonWorkIncome).toBe(50_000);
    expect(summary.totalExpense).toBe(40_000); // Bayar Hutang tidak masuk pengeluaran konsumsi
    expect(summary.fuelExpense).toBe(40_000);
    expect(summary.netDiff).toBe(210_000); // (200k + 50k) - 40k

    const sessions: WorkSession[] = [
      {
        id: 1,
        date: todayStr,
        startTime: '08:00',
        endTime: '18:00', // 10 jam
        sessionType: 'ojol',
        kmStart: 1000,
        kmEnd: 1100, // 100 km
        targetAmount: 250_000,
        note: '',
        createdAt: now,
      },
    ];

    const driverMetrics = computeDriverSummaryMetrics(
      summary.workIncome,
      summary.fuelExpense,
      sessions,
      range
    );

    expect(driverMetrics.incomePerHour).toBe(20_000); // 200k / 10 jam
    expect(driverMetrics.incomePerKm).toBe(2_000);    // 200k / 100 km
    expect(driverMetrics.fuelPerKm).toBe(400);        // 40k / 100 km
    expect(driverMetrics.targetAchievementPercent).toBe(80); // 200k / 250k = 80%

    const text = formatSummaryAsText({
      periodLabel: range.label,
      summary,
      totalRemainingDebt: 70_000,
      driverMetrics,
    });
    expect(text).toContain('Pendapatan Kerja: Rp200.000');
    expect(text).toContain('Pendapatan/Jam: Rp20.000');
    expect(text).toContain('Bensin/KM: Rp400');
  });

  it('Backup v2 -> Hapus Semua Data -> Restore memulihkan seluruh tabel baru secara persis', async () => {
    const testDb = new CatatanKeuanganDB();
    const now = Date.now();

    await testDb.appSettings.put({
      id: 'default',
      userName: 'Sari',
      professionId: 'supir',
      onboardingCompleted: true,
      theme: 'light',
      backupReminderDays: 7,
      lastBalanceCheckAt: { 1: now },
    });

    await testDb.accounts.add({
      name: 'Tunai',
      type: 'cash',
      initialBalance: 100_000,
      isHidden: false,
      sortOrder: 1,
      createdAt: now,
    });

    for (const g of DEFAULT_PRIORITY_GROUPS) {
      await testDb.priorityGroups.add({ ...g, createdAt: now });
    }

    await testDb.debts.add({
      personName: 'Andi',
      initialAmount: 75_000,
      note: 'Pinjaman awal',
      createdAt: now,
    });

    await testDb.quickTemplates.add({
      name: 'Bensin 50rb',
      type: 'expense',
      amount: 50_000,
      accountId: 1,
      note: 'Pertalite',
      sortOrder: 1,
    });

    await testDb.workSessions.add({
      date: '2026-12-16',
      startTime: '08:00',
      endTime: '17:00',
      sessionType: 'ojol',
      kmStart: 1000,
      kmEnd: 1120,
      targetAmount: 300_000,
      note: 'Shift penuh',
      createdAt: now,
    });

    await testDb.serviceReminders.add({
      name: 'Ganti Oli',
      intervalKm: 2000,
      lastServiceKm: 0,
      createdAt: now,
    });

    const backup = await exportBackupPayload(testDb);
    expect(backup.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(backup.data.debts).toHaveLength(1);
    expect(backup.data.quickTemplates).toHaveLength(1);
    expect(backup.data.workSessions).toHaveLength(1);
    expect(backup.data.serviceReminders).toHaveLength(1);

    await clearAllAppData(testDb);
    expect(await testDb.debts.count()).toBe(0);
    expect(await testDb.quickTemplates.count()).toBe(0);
    expect(await testDb.workSessions.count()).toBe(0);
    expect(await testDb.serviceReminders.count()).toBe(0);

    const validation = validateBackupPayload(JSON.parse(JSON.stringify(backup)));
    expect(validation.valid).toBe(true);
    if (!validation.valid) return;

    await restoreBackupPayload(validation.payload, testDb);

    expect(await testDb.debts.toArray()).toHaveLength(1);
    expect((await testDb.debts.toArray())[0].personName).toBe('Andi');
    expect((await testDb.quickTemplates.toArray())[0].name).toBe('Bensin 50rb');
    expect((await testDb.workSessions.toArray())[0].kmEnd).toBe(1120);
    expect((await testDb.serviceReminders.toArray())[0].name).toBe('Ganti Oli');

    await testDb.delete();
  });
});
