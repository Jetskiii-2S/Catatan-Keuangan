import type { Category, Debt, Transaction } from '../types/finance';

export interface PersonDebtSummary {
  normalizedKey: string;
  displayName: string;
  initialDebt: number;
  newDebt: number;
  paidDebt: number;
  remaining: number;
}

/**
 * Menghitung rekap hutang per orang (tidak membedakan huruf besar/kecil).
 * Sisa = hutang awal + hutang baru - pembayaran.
 */
export function computeDebtSummaries(
  debts: Debt[],
  transactions: Transaction[],
  categories: Category[]
): { people: PersonDebtSummary[]; totalRemaining: number } {
  const roleByCatId = new Map<number, 'debt_new' | 'debt_pay'>();
  for (const cat of categories) {
    if (cat.id !== undefined && cat.systemRole) {
      roleByCatId.set(cat.id, cat.systemRole);
    }
  }

  const map = new Map<string, PersonDebtSummary>();

  const getOrCreate = (rawName: string): PersonDebtSummary => {
    const trimmed = rawName.trim() || 'Tanpa Nama';
    const key = trimmed.toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      entry = {
        normalizedKey: key,
        displayName: trimmed,
        initialDebt: 0,
        newDebt: 0,
        paidDebt: 0,
        remaining: 0,
      };
      map.set(key, entry);
    }
    return entry;
  };

  for (const d of debts) {
    const entry = getOrCreate(d.personName);
    entry.initialDebt += Math.trunc(d.initialAmount);
  }

  for (const tx of transactions) {
    if (tx.categoryId === undefined) continue;
    const role = roleByCatId.get(tx.categoryId);
    if (!role) continue;

    const entry = getOrCreate(tx.debtPersonName ?? 'Tanpa Nama');
    if (role === 'debt_new' && tx.type === 'income') {
      entry.newDebt += Math.trunc(tx.amount);
    } else if (role === 'debt_pay' && tx.type === 'expense') {
      entry.paidDebt += Math.trunc(tx.amount);
    }
  }

  const people = Array.from(map.values())
    .map((p) => ({
      ...p,
      remaining: p.initialDebt + p.newDebt - p.paidDebt,
    }))
    .sort((a, b) => b.remaining - a.remaining);

  const totalRemaining = people.reduce((sum, p) => sum + p.remaining, 0);

  return { people, totalRemaining };
}
