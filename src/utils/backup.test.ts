import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { CatatanKeuanganDB, DEFAULT_PRIORITY_GROUPS } from '../db/database';
import {
  buildAllocationSnapshot,
  computeTargetSummary,
  recalculateAllAllocations,
} from './allocation';
import {
  BACKUP_SCHEMA_VERSION,
  clearAllAppData,
  exportBackupPayload,
  restoreBackupPayload,
  validateBackupPayload,
} from './backup';
import { calculateAllAccountBalances } from './balance';

describe('Backup, Hapus Data, dan Restore Round-Trip', () => {
  it('menghasilkan saldo dan alokasi yang sama persis setelah backup -> hapus -> restore', async () => {
    const testDb = new CatatanKeuanganDB();
    const now = Date.now();

    await testDb.appSettings.put({
      id: 'default',
      userName: 'Budi',
      professionId: 'pekerja',
      onboardingCompleted: true,
      theme: 'dark',
      backupReminderDays: 7,
    });

    const cashId = await testDb.accounts.add({
      name: 'Tunai',
      type: 'cash',
      initialBalance: 500_000,
      isHidden: false,
      sortOrder: 1,
      createdAt: now,
    });
    const bankId = await testDb.accounts.add({
      name: 'BRI',
      type: 'bank',
      initialBalance: 1_000_000,
      isHidden: false,
      sortOrder: 2,
      createdAt: now,
    });

    const incCatId = await testDb.categories.add({
      name: 'Upah Harian',
      type: 'income',
      icon: 'wallet',
      color: '#059669',
      isDefault: true,
      isHidden: false,
    });
    const expCatId = await testDb.categories.add({
      name: 'Makan',
      type: 'expense',
      icon: 'utensils',
      color: '#ea580c',
      isDefault: true,
      isHidden: false,
    });

    const groupIds: number[] = [];
    for (const g of DEFAULT_PRIORITY_GROUPS) {
      const id = await testDb.priorityGroups.add({ ...g, createdAt: now });
      groupIds.push(id);
    }

    const item1Id = await testDb.targetItems.add({
      groupId: groupIds[0],
      name: 'Kontrakan',
      targetAmount: 100_000,
      sortOrder: 1,
      createdAt: now,
    });
    await testDb.targetItems.add({
      groupId: groupIds[1],
      name: 'Dana Darurat',
      targetAmount: 500_000,
      sortOrder: 1,
      createdAt: now,
    });

    const groups = await testDb.priorityGroups.toArray();
    const snapshot = buildAllocationSnapshot(groups);

    await testDb.transactions.bulkAdd([
      {
        type: 'income',
        amount: 200_000,
        accountId: bankId,
        categoryId: incCatId,
        allocationSnapshot: snapshot,
        note: 'Gaji',
        timestamp: now - 3000,
        createdAt: now - 3000,
        updatedAt: now - 3000,
      },
      {
        type: 'expense',
        amount: 40_000,
        accountId: cashId,
        categoryId: expCatId,
        targetItemId: item1Id,
        note: 'Bayar',
        timestamp: now - 2000,
        createdAt: now - 2000,
        updatedAt: now - 2000,
      },
      {
        type: 'transfer',
        amount: 100_000,
        adminFee: 2_500,
        accountId: bankId,
        toAccountId: cashId,
        note: 'Tarik tunai',
        timestamp: now - 1000,
        createdAt: now - 1000,
        updatedAt: now - 1000,
      },
    ]);

    const allTxsBefore = await testDb.transactions.toArray();
    const allItemsBefore = await testDb.targetItems.toArray();
    const entriesBefore = recalculateAllAllocations(allTxsBefore, groups, allItemsBefore);
    await testDb.allocationEntries.bulkAdd(entriesBefore);

    const accountsBefore = await testDb.accounts.toArray();
    const balancesBefore = calculateAllAccountBalances(accountsBefore, allTxsBefore);
    const allocEntriesBefore = await testDb.allocationEntries.toArray();
    const targetSummaryBefore = computeTargetSummary(
      groups,
      allItemsBefore,
      allocEntriesBefore,
      allTxsBefore
    );

    // 1. Export backup
    const backup = await exportBackupPayload(testDb);
    expect(backup.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);

    // 2. Hapus semua data
    await clearAllAppData(testDb);
    expect(await testDb.accounts.count()).toBe(0);
    expect(await testDb.transactions.count()).toBe(0);
    expect(await testDb.allocationEntries.count()).toBe(0);

    // 3. Validasi & Restore
    const validation = validateBackupPayload(JSON.parse(JSON.stringify(backup)));
    expect(validation.valid).toBe(true);
    if (!validation.valid) return;

    await restoreBackupPayload(validation.payload, testDb);

    // 4. Pastikan saldo & alokasi sama persis
    const accountsAfter = await testDb.accounts.toArray();
    const txsAfter = await testDb.transactions.toArray();
    const groupsAfter = await testDb.priorityGroups.toArray();
    const itemsAfter = await testDb.targetItems.toArray();
    const allocEntriesAfter = await testDb.allocationEntries.toArray();

    const balancesAfter = calculateAllAccountBalances(accountsAfter, txsAfter);
    const targetSummaryAfter = computeTargetSummary(
      groupsAfter,
      itemsAfter,
      allocEntriesAfter,
      txsAfter
    );

    expect(balancesAfter.get(cashId)).toBe(balancesBefore.get(cashId));
    expect(balancesAfter.get(bankId)).toBe(balancesBefore.get(bankId));
    expect(targetSummaryAfter.freeFund).toBe(targetSummaryBefore.freeFund);
    expect(targetSummaryAfter.totalAllocated).toBe(targetSummaryBefore.totalAllocated);
    expect(targetSummaryAfter.groups[0].totalCollected).toBe(
      targetSummaryBefore.groups[0].totalCollected
    );
    expect(targetSummaryAfter.groups[1].totalCollected).toBe(
      targetSummaryBefore.groups[1].totalCollected
    );

    await testDb.delete();
  });

  it('menolak file backup tidak valid dan tidak mengubah data lama', () => {
    const wrongVersion = validateBackupPayload({ schemaVersion: 99, data: {} });
    expect(wrongVersion.valid).toBe(false);

    const corruptTx = validateBackupPayload({
      schemaVersion: 1,
      data: {
        appSettings: [],
        accounts: [],
        categories: [],
        transactions: [{ type: 'invalid', amount: 'abc' }],
        priorityGroups: [],
        targetItems: [],
        allocationEntries: [],
        trips: [],
      },
    });
    expect(corruptTx.valid).toBe(false);
  });
});
