import type { Account, Transaction } from '../types/finance';

/**
 * Menghitung saldo aktual satu rekening/e-wallet/tunai dari saldo awal + riwayat transaksi.
 */
export function calculateAccountBalance(account: Account, transactions: Transaction[]): number {
  if (account.id === undefined) return account.initialBalance;

  let balance = account.initialBalance;

  for (const tx of transactions) {
    if (tx.type === 'income' && tx.accountId === account.id) {
      balance += tx.amount;
    } else if (tx.type === 'expense' && tx.accountId === account.id) {
      balance -= tx.amount;
    } else if (tx.type === 'transfer') {
      if (tx.accountId === account.id) {
        balance -= tx.amount + (tx.adminFee ?? 0);
      }
      if (tx.toAccountId === account.id) {
        balance += tx.amount;
      }
    } else if (tx.type === 'adjustment' && tx.accountId === account.id) {
      balance += tx.amount;
    }
  }

  return balance;
}

/**
 * Menghitung map saldo untuk semua akun sekaligus dalam satu iterasi transaksi.
 */
export function calculateAllAccountBalances(
  accounts: Account[],
  transactions: Transaction[]
): Map<number, number> {
  const balances = new Map<number, number>();
  for (const acc of accounts) {
    if (acc.id !== undefined) {
      balances.set(acc.id, acc.initialBalance);
    }
  }

  for (const tx of transactions) {
    if (tx.type === 'income') {
      const prev = balances.get(tx.accountId);
      if (prev !== undefined) balances.set(tx.accountId, prev + tx.amount);
    } else if (tx.type === 'expense') {
      const prev = balances.get(tx.accountId);
      if (prev !== undefined) balances.set(tx.accountId, prev - tx.amount);
    } else if (tx.type === 'transfer') {
      const fromPrev = balances.get(tx.accountId);
      if (fromPrev !== undefined) {
        balances.set(tx.accountId, fromPrev - tx.amount - (tx.adminFee ?? 0));
      }
      if (tx.toAccountId !== undefined) {
        const toPrev = balances.get(tx.toAccountId);
        if (toPrev !== undefined) {
          balances.set(tx.toAccountId, toPrev + tx.amount);
        }
      }
    } else if (tx.type === 'adjustment') {
      const prev = balances.get(tx.accountId);
      if (prev !== undefined) balances.set(tx.accountId, prev + tx.amount);
    }
  }

  return balances;
}
