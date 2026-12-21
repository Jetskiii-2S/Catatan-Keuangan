import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type {
  Account,
  Category,
  PriorityGroup,
  TargetItem,
  Transaction,
} from '../types/finance';
import {
  computeTargetSummary,
  recalculateAllAllocations,
} from '../utils/allocation';
import {
  restoreBackupPayload,
  validateBackupPayload,
} from '../utils/backup';
import { calculateAllAccountBalances } from '../utils/balance';
import { CatatanKeuanganDB, DEFAULT_PRIORITY_GROUPS } from './database';

describe('Migrasi v1 -> v2 & Aturan Kategori 6A', () => {
  it('menghasilkan saldo dan alokasi yang sama persis setelah migrasi backup v1 ke v2 tanpa duplikasi kategori', async () => {
    const now = Date.now();
    const accounts: Account[] = [
      {
        id: 1,
        name: 'Tunai',
        type: 'cash',
        initialBalance: 100_000,
        isHidden: false,
        sortOrder: 1,
        createdAt: now,
      },
    ];
    const oldCategories: Category[] = [
      {
        id: 10,
        name: 'Upah/Gaji',
        type: 'income',
        icon: 'wallet',
        color: '#059669',
        isDefault: true,
        isHidden: false,
      },
      {
        id: 11,
        name: 'Lain-lain',
        type: 'income',
        icon: 'plus-circle',
        color: '#64748b',
        isDefault: true,
        isHidden: false,
      },
      {
        id: 12,
        name: 'Bayar Hutang',
        type: 'expense',
        icon: 'hand-coins',
        color: '#b45309',
        isDefault: true,
        isHidden: false,
      },
    ];
    const groups: PriorityGroup[] = DEFAULT_PRIORITY_GROUPS.map((g, idx) => ({
      ...g,
      id: idx + 1,
      createdAt: now,
    }));
    const items: TargetItem[] = [
      {
        id: 1,
        groupId: 1,
        name: 'Kebutuhan',
        targetAmount: 500_000,
        sortOrder: 1,
        createdAt: now,
      },
    ];
    const oldTxs: Transaction[] = [
      {
        id: 1,
        type: 'income',
        amount: 200_000,
        accountId: 1,
        categoryId: 11, // Lain-lain di v1 tidak punya includeInAllocation
        note: 'Pemasukan v1',
        timestamp: now - 1000,
        createdAt: now - 1000,
        updatedAt: now - 1000,
      },
    ];

    const entriesBefore = recalculateAllAllocations(oldTxs, groups, items).map(
      (e, i) => ({ ...e, id: i + 1 })
    );
    const balancesBefore = calculateAllAccountBalances(accounts, oldTxs);
    const summaryBefore = computeTargetSummary(
      groups,
      items,
      entriesBefore,
      oldTxs
    );

    const v1BackupRaw = {
      appName: 'CatatanKeuangan',
      schemaVersion: 1,
      exportedAt: now,
      data: {
        appSettings: [
          {
            id: 'default',
            userName: 'Budi',
            professionId: 'pekerja',
            onboardingCompleted: true,
            theme: 'light',
            backupReminderDays: 7,
          },
        ],
        accounts,
        categories: oldCategories,
        transactions: oldTxs,
        priorityGroups: groups,
        targetItems: items,
        allocationEntries: entriesBefore,
        trips: [],
      },
    };

    const validation = validateBackupPayload(v1BackupRaw);
    expect(validation.valid).toBe(true);
    if (!validation.valid) return;

    const testDb = new CatatanKeuanganDB();
    await restoreBackupPayload(validation.payload, testDb);

    const migratedAccounts = await testDb.accounts.toArray();
    const migratedCats = await testDb.categories.toArray();
    const migratedTxs = await testDb.transactions.toArray();
    const migratedGroups = await testDb.priorityGroups.toArray();
    const migratedItems = await testDb.targetItems.toArray();

    // Kategori tidak diduplikasi dan atribut v2 terisi
    expect(migratedCats).toHaveLength(3);
    const lainCat = migratedCats.find((c) => c.id === 11);
    const bayarHutangCat = migratedCats.find((c) => c.id === 12);
    expect(lainCat?.includeInAllocation).toBe(false);
    expect(bayarHutangCat?.systemRole).toBe('debt_pay');

    // Transaksi lama dianggap includeInAllocation: true sehingga alokasi lama tetap sama
    expect(migratedTxs[0].includeInAllocation).toBe(true);
    expect(migratedTxs[0].isWorkIncome).toBe(true);

    const balancesAfter = calculateAllAccountBalances(migratedAccounts, migratedTxs);
    const entriesAfter = recalculateAllAllocations(
      migratedTxs,
      migratedGroups,
      migratedItems
    ).map((e, i) => ({ ...e, id: i + 1 }));
    const summaryAfter = computeTargetSummary(
      migratedGroups,
      migratedItems,
      entriesAfter,
      migratedTxs
    );

    expect(balancesAfter.get(1)).toBe(balancesBefore.get(1));
    expect(summaryAfter.totalAllocated).toBe(summaryBefore.totalAllocated);
    expect(summaryAfter.groups[0].totalCollected).toBe(
      summaryBefore.groups[0].totalCollected
    );

    // Transaksi baru dengan includeInAllocation: false tidak ikut alokasi Target
    const newNonAllocTx: Transaction = {
      id: 2,
      type: 'income',
      amount: 100_000,
      accountId: 1,
      categoryId: 11,
      includeInAllocation: false,
      isWorkIncome: false,
      note: 'Penggantian biaya',
      timestamp: now,
      createdAt: now,
      updatedAt: now,
    };
    const entriesWithNew = recalculateAllAllocations(
      [...migratedTxs, newNonAllocTx],
      migratedGroups,
      migratedItems
    );
    const totalAllocWithNew = entriesWithNew.reduce((s, e) => s + e.amount, 0);
    expect(totalAllocWithNew).toBe(summaryBefore.totalAllocated);

    await testDb.delete();
  });

  it('P1: migrasi v2 -> v3 (Supir->Driver, Ojol->GrabCar, Denda Penumpang) menjaga saldo & alokasi identik tanpa duplikasi', async () => {
    const now = Date.now();
    const accounts: Account[] = [
      { id: 1, name: 'Cash', type: 'cash', initialBalance: 50_000, isHidden: false, sortOrder: 1, createdAt: now },
    ];
    const v2Categories: Category[] = [
      { id: 1, name: 'Pendapatan Ojol/Taksi Online', type: 'income', icon: 'car', color: '#059669', isWorkIncome: true, includeInAllocation: true, isDefault: true, isHidden: false },
      { id: 2, name: 'Jasa Supir Pribadi', type: 'income', icon: 'user-check', color: '#10b981', isWorkIncome: true, includeInAllocation: true, isDefault: true, isHidden: false },
      { id: 3, name: 'Bensin', type: 'expense', icon: 'fuel', color: '#dc2626', professionTag: 'supir', isDefault: true, isHidden: false },
    ];
    const groups: PriorityGroup[] = DEFAULT_PRIORITY_GROUPS.map((g, idx) => ({
      ...g,
      id: idx + 1,
      createdAt: now,
    }));
    const items: TargetItem[] = [
      { id: 1, groupId: 1, name: 'Kebutuhan', targetAmount: 500_000, sortOrder: 1, createdAt: now },
    ];
    const txs: Transaction[] = [
      { id: 1, type: 'income', amount: 150_000, accountId: 1, categoryId: 1, isWorkIncome: true, includeInAllocation: true, note: 'Ritase', timestamp: now - 2000, createdAt: now - 2000, updatedAt: now - 2000 },
      { id: 2, type: 'expense', amount: 30_000, accountId: 1, categoryId: 3, note: 'Pertalite', timestamp: now - 1000, createdAt: now - 1000, updatedAt: now - 1000 },
    ];

    const entriesBefore = recalculateAllAllocations(txs, groups, items).map(
      (e, i) => ({ ...e, id: i + 1 })
    );
    const balancesBefore = calculateAllAccountBalances(accounts, txs);
    const summaryBefore = computeTargetSummary(groups, items, entriesBefore, txs);

    const v2BackupRaw = {
      appName: 'CatatanKeuangan',
      schemaVersion: 2,
      exportedAt: now,
      data: {
        appSettings: [
          {
            id: 'default',
            userName: 'Budi',
            professionId: 'supir',
            onboardingCompleted: true,
            theme: 'light',
            backupReminderDays: 7,
          },
        ],
        accounts,
        categories: v2Categories,
        transactions: txs,
        priorityGroups: groups,
        targetItems: items,
        allocationEntries: entriesBefore,
        trips: [],
        debts: [],
        quickTemplates: [],
        workSessions: [
          { id: 1, date: '2026-12-16', startTime: '08:00', endTime: '17:00', sessionType: 'ojol', note: '', createdAt: now },
        ],
        serviceReminders: [],
      },
    };

    const validation = validateBackupPayload(v2BackupRaw);
    expect(validation.valid).toBe(true);
    if (!validation.valid) return;

    const testDb = new CatatanKeuanganDB();
    await restoreBackupPayload(validation.payload, testDb);

    const settingsAfter = await testDb.appSettings.get('default');
    const catsAfter = await testDb.categories.toArray();
    const sessionsAfter = await testDb.workSessions.toArray();
    const accountsAfter = await testDb.accounts.toArray();
    const txsAfter = await testDb.transactions.toArray();
    const groupsAfter = await testDb.priorityGroups.toArray();
    const itemsAfter = await testDb.targetItems.toArray();

    expect(settingsAfter?.professionId).toBe('driver');
    expect(sessionsAfter[0]?.sessionType).toBe('grabcar');

    // Kategori lama diganti namanya tanpa duplikasi + Denda Penumpang ditambahkan
    expect(catsAfter.find((c) => c.id === 1)?.name).toBe('Pendapatan GrabCar');
    expect(catsAfter.find((c) => c.id === 2)?.name).toBe('Jasa Private Driver');
    expect(catsAfter.find((c) => c.id === 3)?.professionTag).toBe('driver');
    const dendaCat = catsAfter.find((c) => c.name === 'Denda Penumpang');
    expect(dendaCat).toBeDefined();
    expect(dendaCat?.isWorkIncome).toBe(false);
    expect(dendaCat?.includeInAllocation).toBe(false);
    expect(catsAfter).toHaveLength(4);

    // Saldo & alokasi Target identik
    const balancesAfter = calculateAllAccountBalances(accountsAfter, txsAfter);
    const entriesAfter = recalculateAllAllocations(txsAfter, groupsAfter, itemsAfter).map(
      (e, i) => ({ ...e, id: i + 1 })
    );
    const summaryAfter = computeTargetSummary(groupsAfter, itemsAfter, entriesAfter, txsAfter);

    expect(balancesAfter.get(1)).toBe(balancesBefore.get(1));
    expect(summaryAfter.totalAllocated).toBe(summaryBefore.totalAllocated);
    expect(summaryAfter.groups[0].totalCollected).toBe(summaryBefore.groups[0].totalCollected);

    await testDb.delete();
  });
});
