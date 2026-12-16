import { findDefaultCategoryMeta } from '../config/professions';
import type { Category, Transaction } from '../types/finance';

/**
 * Memberi atribut v2 (sortOrder, isWorkIncome, includeInAllocation, systemRole)
 * pada kategori lama v1 sesuai daftar bawaan tanpa menduplikasi kategori.
 */
export function migrateCategoryRecordV1ToV2(
  cat: Category,
  fallbackOrder: number
): Category {
  const meta = findDefaultCategoryMeta(cat.name, cat.type);
  const next: Category = {
    ...cat,
    sortOrder: cat.sortOrder ?? fallbackOrder,
    systemRole: cat.systemRole ?? meta?.systemRole,
  };

  if (cat.type === 'income') {
    next.isWorkIncome = cat.isWorkIncome ?? meta?.isWorkIncome ?? true;
    next.includeInAllocation =
      cat.includeInAllocation ?? meta?.includeInAllocation ?? true;
  }

  return next;
}

/**
 * Transaksi pemasukan lama tanpa includeInAllocation/isWorkIncome dianggap true,
 * sehingga alokasi lama tidak berubah setelah migrasi v2.
 */
export function migrateTransactionRecordV1ToV2(tx: Transaction): Transaction {
  if (tx.type !== 'income') return tx;
  return {
    ...tx,
    includeInAllocation: tx.includeInAllocation ?? true,
    isWorkIncome: tx.isWorkIncome ?? true,
  };
}
