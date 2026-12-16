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
});
