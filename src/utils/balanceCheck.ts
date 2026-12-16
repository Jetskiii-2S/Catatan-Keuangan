import type { Transaction } from '../types/finance';

export type DiscrepancyFlag = 'exact_diff' | 'half_diff' | 'duplicate';

export interface FlaggedTransaction {
  transaction: Transaction;
  effectiveDelta: number;
  flags: DiscrepancyFlag[];
}

/**
 * Mengambil transaksi pada akun tertentu sejak waktu cek terakhir yang cocok,
 * lalu menandai transaksi yang nominalnya sama dengan selisih, setengah selisih, atau tampak dobel.
 */
export function analyzeAccountDiscrepancy(
  accountId: number,
  transactions: Transaction[],
  lastMatchedCheckAt: number,
  discrepancy: number
): FlaggedTransaction[] {
  const absDiff = Math.abs(discrepancy);

  const relevant = transactions
    .filter((tx) => {
      if (tx.timestamp < lastMatchedCheckAt) return false;
      return (
        tx.accountId === accountId ||
        (tx.type === 'transfer' && tx.toAccountId === accountId)
      );
    })
    .sort((a, b) => b.timestamp - a.timestamp);

  // Hitung frekuensi pasangan (type + nominal absolut) untuk mendeteksi transaksi tampak dobel
  const pairCount = new Map<string, number>();
  for (const tx of relevant) {
    const key = `${tx.type}:${Math.abs(tx.amount)}`;
    pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
  }

  return relevant.map((tx) => {
    let effectiveDelta = 0;
    if (tx.type === 'income' && tx.accountId === accountId) {
      effectiveDelta = tx.amount;
    } else if (tx.type === 'expense' && tx.accountId === accountId) {
      effectiveDelta = -tx.amount;
    } else if (tx.type === 'transfer') {
      if (tx.accountId === accountId) {
        effectiveDelta -= tx.amount + (tx.adminFee ?? 0);
      }
      if (tx.toAccountId === accountId) {
        effectiveDelta += tx.amount;
      }
    } else if (tx.type === 'adjustment' && tx.accountId === accountId) {
      effectiveDelta = tx.amount;
    }

    const absAmt = Math.abs(effectiveDelta);
    const flags: DiscrepancyFlag[] = [];

    if (absDiff > 0) {
      if (absAmt === absDiff) {
        flags.push('exact_diff');
      } else if (absDiff % 2 === 0 && absAmt === absDiff / 2) {
        flags.push('half_diff');
      }
    }

    const key = `${tx.type}:${Math.abs(tx.amount)}`;
    if ((pairCount.get(key) ?? 0) >= 2 && Math.abs(tx.amount) > 0) {
      flags.push('duplicate');
    }

    return {
      transaction: tx,
      effectiveDelta,
      flags,
    };
  });
}
