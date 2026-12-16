import type {
  AllocationSnapshotItem,
  Category,
  Transaction,
} from '../types/finance';

export interface AccountBalanceInput {
  accountId: number;
  recordedBalance: number;
  actualBalance: number;
}

export interface IncomeFromBalancePlan {
  calculatedIncome: number;
  transactions: Omit<Transaction, 'id'>[];
}

/**
 * Menghitung pendapatan dari selisih saldo asli vs catatan, lalu menyusun
 * transaksi pemasukan dan transfer penyesuaian agar seluruh saldo cocok.
 */
export function buildIncomeFromBalancePlan(params: {
  entries: AccountBalanceInput[];
  nonIncomeInflow: number;
  incomeCategory: Category;
  allocationSnapshot?: AllocationSnapshotItem[];
  note?: string;
  timestamp?: number;
  batchGroupId: string;
}): { ok: true; plan: IncomeFromBalancePlan } | { ok: false; error: string } {
  const {
    entries,
    nonIncomeInflow,
    incomeCategory,
    allocationSnapshot,
    note = 'Hitung pendapatan dari saldo',
    timestamp = Date.now(),
    batchGroupId,
  } = params;

  if (entries.length === 0) {
    return { ok: false, error: 'Pilih minimal satu saldo.' };
  }

  const diffs = new Map<number, number>();
  let totalDiff = 0;

  for (const e of entries) {
    const d = Math.trunc(e.actualBalance) - Math.trunc(e.recordedBalance);
    diffs.set(e.accountId, d);
    totalDiff += d;
  }

  const calculatedIncome = totalDiff - Math.trunc(nonIncomeInflow);
  if (calculatedIncome <= 0) {
    return {
      ok: false,
      error: `Hasil pendapatan (${calculatedIncome}) harus lebih dari 0. Data tidak disimpan.`,
    };
  }

  // Pilih akun utama dengan selisih positif terbesar untuk menerima pemasukan
  let primaryAccountId = entries[0].accountId;
  let bestDiff = -Infinity;
  for (const e of entries) {
    const d = diffs.get(e.accountId) ?? 0;
    if (d > bestDiff) {
      bestDiff = d;
      primaryAccountId = e.accountId;
    }
  }

  const txs: Omit<Transaction, 'id'>[] = [];
  const now = Date.now();

  // 1. Catat pemasukan sebesar calculatedIncome ke akun utama
  txs.push({
    type: 'income',
    amount: calculatedIncome,
    accountId: primaryAccountId,
    categoryId: incomeCategory.id,
    allocationSnapshot,
    includeInAllocation: incomeCategory.includeInAllocation ?? true,
    isWorkIncome: incomeCategory.isWorkIncome ?? true,
    batchGroupId,
    note,
    timestamp,
    createdAt: now,
    updatedAt: now,
  });

  // Hitung sisa selisih tiap akun setelah pemasukan dicatat di primaryAccountId
  const remaining = new Map<number, number>();
  for (const e of entries) {
    const base = diffs.get(e.accountId) ?? 0;
    remaining.set(
      e.accountId,
      e.accountId === primaryAccountId ? base - calculatedIncome : base
    );
  }

  // 2. Buat transfer penyesuaian dari akun yang kelebihan catatan (remaining < 0)
  //    ke akun yang kekurangan catatan (remaining > 0)
  const senders = Array.from(remaining.entries())
    .filter(([, val]) => val < 0)
    .map(([id, val]) => ({ id, excess: -val }));

  const receivers = Array.from(remaining.entries())
    .filter(([, val]) => val > 0)
    .map(([id, val]) => ({ id, need: val }));

  let sIdx = 0;
  let rIdx = 0;
  while (sIdx < senders.length && rIdx < receivers.length) {
    const sender = senders[sIdx];
    const receiver = receivers[rIdx];
    const move = Math.min(sender.excess, receiver.need);

    if (move > 0) {
      txs.push({
        type: 'transfer',
        amount: move,
        accountId: sender.id,
        toAccountId: receiver.id,
        batchGroupId,
        note: `${note} (penyesuaian saldo)`,
        timestamp,
        createdAt: now,
        updatedAt: now,
      });
      sender.excess -= move;
      receiver.need -= move;
    }

    if (sender.excess === 0) sIdx++;
    if (receiver.need === 0) rIdx++;
  }

  return {
    ok: true,
    plan: {
      calculatedIncome,
      transactions: txs,
    },
  };
}
