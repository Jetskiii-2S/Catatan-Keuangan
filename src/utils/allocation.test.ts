import { describe, expect, it } from 'vitest';
import type {
  AllocationEntry,
  PriorityGroup,
  TargetItem,
  Transaction,
} from '../types/finance';
import {
  buildAllocationSnapshot,
  computeTargetSummary,
  recalculateAllAllocations,
} from './allocation';

const DEFAULT_GROUPS: PriorityGroup[] = [
  { id: 1, name: 'Wajib', percentage: 60, priorityOrder: 1, createdAt: 1 },
  { id: 2, name: 'Penting', percentage: 25, priorityOrder: 2, createdAt: 1 },
  { id: 3, name: 'Keinginan', percentage: 15, priorityOrder: 3, createdAt: 1 },
];

function makeLargeItems(): TargetItem[] {
  return [
    { id: 101, groupId: 1, name: 'Kebutuhan Pokok', targetAmount: 10_000_000, sortOrder: 1, createdAt: 1 },
    { id: 201, groupId: 2, name: 'Dana Darurat', targetAmount: 10_000_000, sortOrder: 1, createdAt: 1 },
    { id: 301, groupId: 3, name: 'Hiburan', targetAmount: 10_000_000, sortOrder: 1, createdAt: 1 },
  ];
}

function makeIncome(
  id: number,
  amount: number,
  timestamp = id * 1000,
  snapshot?: { groupId: number; percentage: number }[]
): Transaction {
  return {
    id,
    type: 'income',
    amount,
    accountId: 1,
    categoryId: 1,
    allocationSnapshot: snapshot,
    note: '',
    timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function toAllocationEntries(
  raw: Omit<AllocationEntry, 'id'>[]
): AllocationEntry[] {
  return raw.map((e, i) => ({ ...e, id: i + 1 }));
}

describe('Logika Alokasi Target & Budgeting Prioritas', () => {
  it('mengalokasikan Rp200.000 menjadi 120.000 / 50.000 / 30.000', () => {
    const items = makeLargeItems();
    const txs = [makeIncome(1, 200_000)];

    const entries = recalculateAllAllocations(txs, DEFAULT_GROUPS, items);
    const summary = computeTargetSummary(
      DEFAULT_GROUPS,
      items,
      toAllocationEntries(entries),
      txs
    );

    expect(summary.groups[0].totalCollected).toBe(120_000);
    expect(summary.groups[1].totalCollected).toBe(50_000);
    expect(summary.groups[2].totalCollected).toBe(30_000);
    expect(summary.freeFund).toBe(0);
  });

  it('memasukkan sisa pembulatan ke prioritas tertinggi: Rp100.001 menjadi 60.001 / 25.000 / 15.000', () => {
    const items = makeLargeItems();
    const txs = [makeIncome(1, 100_001)];

    const entries = recalculateAllAllocations(txs, DEFAULT_GROUPS, items);
    const summary = computeTargetSummary(
      DEFAULT_GROUPS,
      items,
      toAllocationEntries(entries),
      txs
    );

    expect(summary.groups[0].totalCollected).toBe(60_001);
    expect(summary.groups[1].totalCollected).toBe(25_000);
    expect(summary.groups[2].totalCollected).toBe(15_000);
    expect(summary.freeFund).toBe(0);
  });

  it('mengalirkan kelebihan kelompok penuh ke prioritas berikutnya: kekurangan Wajib 100.000, pemasukan 200.000 menjadi 100.000 / 70.000 / 30.000', () => {
    const items: TargetItem[] = [
      { id: 101, groupId: 1, name: 'Bayar Listrik', targetAmount: 100_000, sortOrder: 1, createdAt: 1 },
      { id: 201, groupId: 2, name: 'Tabungan', targetAmount: 10_000_000, sortOrder: 1, createdAt: 1 },
      { id: 301, groupId: 3, name: 'Jajan', targetAmount: 10_000_000, sortOrder: 1, createdAt: 1 },
    ];
    const txs = [makeIncome(1, 200_000)];

    const entries = recalculateAllAllocations(txs, DEFAULT_GROUPS, items);
    const summary = computeTargetSummary(
      DEFAULT_GROUPS,
      items,
      toAllocationEntries(entries),
      txs
    );

    expect(summary.groups[0].totalCollected).toBe(100_000);
    expect(summary.groups[1].totalCollected).toBe(70_000);
    expect(summary.groups[2].totalCollected).toBe(30_000);
    expect(summary.freeFund).toBe(0);
  });

  it('menghitung ulang alokasi secara berurutan waktu saat pemasukan diedit atau dihapus', () => {
    const items: TargetItem[] = [
      { id: 101, groupId: 1, name: 'Wajib 1', targetAmount: 100_000, sortOrder: 1, createdAt: 1 },
      { id: 201, groupId: 2, name: 'Penting 1', targetAmount: 200_000, sortOrder: 1, createdAt: 1 },
      { id: 301, groupId: 3, name: 'Keinginan 1', targetAmount: 200_000, sortOrder: 1, createdAt: 1 },
    ];

    // Kondisi awal: tx1 = 100.000 (60k/25k/15k), tx2 = 100.000 (sisa Wajib tinggal 40k -> 40k/45k/15k)
    const tx1 = makeIncome(1, 100_000, 1000);
    const tx2 = makeIncome(2, 100_000, 2000);

    const initialSummary = computeTargetSummary(
      DEFAULT_GROUPS,
      items,
      toAllocationEntries(recalculateAllAllocations([tx1, tx2], DEFAULT_GROUPS, items)),
      [tx1, tx2]
    );
    expect(initialSummary.groups[0].totalCollected).toBe(100_000);
    expect(initialSummary.groups[1].totalCollected).toBe(70_000); // 25k + 45k
    expect(initialSummary.groups[2].totalCollected).toBe(30_000); // 15k + 15k

    // Edit tx1 menjadi 50.000: tx1 -> 30k/12.5k/7.5k; tx2 (100k) -> Wajib dapat 60k (total 90k), Penting 25k (total 37.5k), Keinginan 15k (total 22.5k)
    const editedTx1 = makeIncome(1, 50_000, 1000);
    const afterEditSummary = computeTargetSummary(
      DEFAULT_GROUPS,
      items,
      toAllocationEntries(recalculateAllAllocations([editedTx1, tx2], DEFAULT_GROUPS, items)),
      [editedTx1, tx2]
    );
    expect(afterEditSummary.groups[0].totalCollected).toBe(90_000);
    expect(afterEditSummary.groups[1].totalCollected).toBe(37_500);
    expect(afterEditSummary.groups[2].totalCollected).toBe(22_500);

    // Hapus tx1: hanya tersisa tx2 (100.000) -> 60k / 25k / 15k
    const afterDeleteSummary = computeTargetSummary(
      DEFAULT_GROUPS,
      items,
      toAllocationEntries(recalculateAllAllocations([tx2], DEFAULT_GROUPS, items)),
      [tx2]
    );
    expect(afterDeleteSummary.groups[0].totalCollected).toBe(60_000);
    expect(afterDeleteSummary.groups[1].totalCollected).toBe(25_000);
    expect(afterDeleteSummary.groups[2].totalCollected).toBe(15_000);
  });

  it('memasukkan sisa terakhir ke Dana Bebas jika semua item penuh atau kelompok tanpa item', () => {
    const items: TargetItem[] = [
      { id: 101, groupId: 1, name: 'Wajib Kecil', targetAmount: 50_000, sortOrder: 1, createdAt: 1 },
      // Kelompok 2 & 3 kosong (tanpa item)
    ];
    const txs = [makeIncome(1, 200_000)];
    const entries = recalculateAllAllocations(txs, DEFAULT_GROUPS, items);
    const summary = computeTargetSummary(
      DEFAULT_GROUPS,
      items,
      toAllocationEntries(entries),
      txs
    );

    expect(summary.groups[0].totalCollected).toBe(50_000);
    expect(summary.freeFund).toBe(150_000);
  });

  it('pengeluaran tertaut menambah terpakai tanpa mengurangi terkumpul', () => {
    const items: TargetItem[] = [
      { id: 101, groupId: 1, name: 'Kontrakan', targetAmount: 500_000, sortOrder: 1, createdAt: 1 },
    ];
    const incomeTx = makeIncome(1, 500_000, 1000);
    const expenseTx: Transaction = {
      id: 2,
      type: 'expense',
      amount: 120_000,
      accountId: 1,
      categoryId: 2,
      targetItemId: 101,
      note: 'Cicil kontrakan',
      timestamp: 2000,
      createdAt: 2000,
      updatedAt: 2000,
    };

    const entries = recalculateAllAllocations([incomeTx, expenseTx], DEFAULT_GROUPS, items);
    const summary = computeTargetSummary(
      DEFAULT_GROUPS,
      items,
      toAllocationEntries(entries),
      [incomeTx, expenseTx]
    );

    const itemStat = summary.groups[0].items[0];
    expect(itemStat.collected).toBe(300_000); // 60% dari 500rb
    expect(itemStat.spent).toBe(120_000);
    expect(itemStat.shortfall).toBe(200_000); // 500rb - 300rb (tidak berkurang karena terpakai)
    expect(itemStat.available).toBe(180_000); // 300rb - 120rb
  });

  it('perubahan persentase hanya berlaku untuk pemasukan berikutnya via snapshot', () => {
    const items = makeLargeItems();
    const oldSnapshot = buildAllocationSnapshot(DEFAULT_GROUPS); // 60/25/15
    const txOld = makeIncome(1, 100_000, 1000, oldSnapshot);

    const updatedGroups: PriorityGroup[] = [
      { id: 1, name: 'Wajib', percentage: 50, priorityOrder: 1, createdAt: 1 },
      { id: 2, name: 'Penting', percentage: 30, priorityOrder: 2, createdAt: 1 },
      { id: 3, name: 'Keinginan', percentage: 20, priorityOrder: 3, createdAt: 1 },
    ];
    const newSnapshot = buildAllocationSnapshot(updatedGroups); // 50/30/20
    const txNew = makeIncome(2, 100_000, 2000, newSnapshot);

    const entries = recalculateAllAllocations([txOld, txNew], updatedGroups, items);
    const summary = computeTargetSummary(
      updatedGroups,
      items,
      toAllocationEntries(entries),
      [txOld, txNew]
    );

    expect(summary.groups[0].totalCollected).toBe(60_000 + 50_000);
    expect(summary.groups[1].totalCollected).toBe(25_000 + 30_000);
    expect(summary.groups[2].totalCollected).toBe(15_000 + 20_000);
  });

  it('tidak mengalokasikan transfer, koreksi saldo, dan uang jalan', () => {
    const items = makeLargeItems();
    const txs: Transaction[] = [
      {
        id: 1,
        type: 'transfer',
        amount: 500_000,
        accountId: 1,
        toAccountId: 2,
        note: '',
        timestamp: 1000,
        createdAt: 1000,
        updatedAt: 1000,
      },
      {
        id: 2,
        type: 'adjustment',
        amount: 300_000,
        accountId: 1,
        note: '',
        timestamp: 2000,
        createdAt: 2000,
        updatedAt: 2000,
      },
      {
        id: 3,
        type: 'income',
        amount: 400_000,
        accountId: 1,
        isTripAllowance: true,
        note: 'Uang jalan',
        timestamp: 3000,
        createdAt: 3000,
        updatedAt: 3000,
      },
    ];

    const entries = recalculateAllAllocations(txs, DEFAULT_GROUPS, items);
    expect(entries).toHaveLength(0);
  });
});
