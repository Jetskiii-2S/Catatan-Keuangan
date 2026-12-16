import { describe, expect, it } from 'vitest';
import type { Account, Category, Debt, Transaction } from '../types/finance';
import { analyzeAccountDiscrepancy } from './balanceCheck';
import { calculateAllAccountBalances } from './balance';
import { computeDebtSummaries } from './debt';
import { buildIncomeFromBalancePlan } from './incomeFromBalance';

describe('Fitur Umum 6B', () => {
  it('Hitung Pendapatan dari Saldo: Tunai catatan 100.000 asli 220.000, e-wallet catatan 50.000 asli 30.000 -> pendapatan 100.000', () => {
    const accounts: Account[] = [
      { id: 1, name: 'Tunai', type: 'cash', initialBalance: 100_000, isHidden: false, sortOrder: 1, createdAt: 1 },
      { id: 2, name: 'E-Wallet', type: 'ewallet', initialBalance: 50_000, isHidden: false, sortOrder: 2, createdAt: 1 },
    ];
    const incomeCat: Category = {
      id: 10,
      name: 'Upah/Gaji',
      type: 'income',
      icon: 'wallet',
      color: '#059669',
      isWorkIncome: true,
      includeInAllocation: true,
      isDefault: true,
      isHidden: false,
    };

    const res = buildIncomeFromBalancePlan({
      entries: [
        { accountId: 1, recordedBalance: 100_000, actualBalance: 220_000 },
        { accountId: 2, recordedBalance: 50_000, actualBalance: 30_000 },
      ],
      nonIncomeInflow: 0,
      incomeCategory: incomeCat,
      batchGroupId: 'batch-1',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.plan.calculatedIncome).toBe(100_000);
    expect(res.plan.transactions).toHaveLength(2);
    expect(res.plan.transactions.every((t) => t.batchGroupId === 'batch-1')).toBe(true);

    const txsWithIds: Transaction[] = res.plan.transactions.map((t, i) => ({
      ...t,
      id: i + 1,
    }));
    const balances = calculateAllAccountBalances(accounts, txsWithIds);
    expect(balances.get(1)).toBe(220_000);
    expect(balances.get(2)).toBe(30_000);
  });

  it('Hitung Pendapatan dari Saldo menolak jika hasil <= 0', () => {
    const incomeCat: Category = {
      id: 10,
      name: 'Upah/Gaji',
      type: 'income',
      icon: 'wallet',
      color: '#059669',
      isDefault: true,
      isHidden: false,
    };

    const res = buildIncomeFromBalancePlan({
      entries: [{ accountId: 1, recordedBalance: 100_000, actualBalance: 80_000 }],
      nonIncomeInflow: 0,
      incomeCategory: incomeCat,
      batchGroupId: 'batch-2',
    });

    expect(res.ok).toBe(false);
  });

  it('Cek Selisih menandai nominal sama dengan selisih, setengah selisih, dan tampak dobel sejak cek cocok terakhir', () => {
    const txs: Transaction[] = [
      { id: 1, type: 'expense', amount: 50_000, accountId: 1, note: 'Lama', timestamp: 500, createdAt: 500, updatedAt: 500 },
      { id: 2, type: 'expense', amount: 40_000, accountId: 1, note: 'Exact', timestamp: 1500, createdAt: 1500, updatedAt: 1500 },
      { id: 3, type: 'expense', amount: 20_000, accountId: 1, note: 'Half & Dup 1', timestamp: 2000, createdAt: 2000, updatedAt: 2000 },
      { id: 4, type: 'expense', amount: 20_000, accountId: 1, note: 'Half & Dup 2', timestamp: 2500, createdAt: 2500, updatedAt: 2500 },
    ];

    const flagged = analyzeAccountDiscrepancy(1, txs, 1000, 40_000);
    // Hanya transaksi timestamp >= 1000
    expect(flagged).toHaveLength(3);

    const exact = flagged.find((f) => f.transaction.id === 2);
    expect(exact?.flags).toContain('exact_diff');

    const halfDup = flagged.find((f) => f.transaction.id === 3);
    expect(halfDup?.flags).toContain('half_diff');
    expect(halfDup?.flags).toContain('duplicate');
  });

  it('Hutang per orang menghitung sisa secara dinamis dan tidak membedakan huruf besar/kecil', () => {
    const debts: Debt[] = [
      { id: 1, personName: 'Andi', initialAmount: 100_000, note: 'Awal', createdAt: 1 },
    ];
    const categories: Category[] = [
      { id: 1, name: 'Hutang Baru', type: 'income', icon: 'hand-coins', color: '#d97706', systemRole: 'debt_new', isDefault: true, isHidden: false },
      { id: 2, name: 'Bayar Hutang', type: 'expense', icon: 'hand-coins', color: '#b45309', systemRole: 'debt_pay', isDefault: true, isHidden: false },
    ];
    const txs: Transaction[] = [
      { id: 10, type: 'income', amount: 50_000, accountId: 1, categoryId: 1, debtPersonName: 'andi', note: '', timestamp: 100, createdAt: 100, updatedAt: 100 },
      { id: 11, type: 'expense', amount: 30_000, accountId: 1, categoryId: 2, debtPersonName: 'ANDI', note: '', timestamp: 200, createdAt: 200, updatedAt: 200 },
    ];

    const res = computeDebtSummaries(debts, txs, categories);
    expect(res.people).toHaveLength(1);
    expect(res.people[0].initialDebt).toBe(100_000);
    expect(res.people[0].newDebt).toBe(50_000);
    expect(res.people[0].paidDebt).toBe(30_000);
    expect(res.people[0].remaining).toBe(120_000);
    expect(res.totalRemaining).toBe(120_000);
  });
});
