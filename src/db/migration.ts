import { findDefaultCategoryMeta } from '../config/professions';
import type { AppSettings, Category, Transaction, WorkSession } from '../types/finance';

const CATEGORY_RENAME_MAP: Record<string, string> = {
  'pendapatan ojol/taksi online': 'Pendapatan GrabCar',
  'jasa supir pribadi': 'Jasa Private Driver',
};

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
 * Migrasi kategori ke skema v3 (P1):
 * - Ganti nama "Pendapatan Ojol/Taksi Online" -> "Pendapatan GrabCar"
 * - Ganti nama "Jasa Supir Pribadi" -> "Jasa Private Driver"
 * - Ganti professionTag 'supir' -> 'driver'
 */
export function migrateCategoryRecordToV3(
  cat: Category,
  fallbackOrder: number
): Category {
  const base = migrateCategoryRecordV1ToV2(cat, fallbackOrder);
  const lower = base.name.trim().toLowerCase();
  const renamed = CATEGORY_RENAME_MAP[lower] ?? base.name;
  const meta = findDefaultCategoryMeta(renamed, base.type);

  return {
    ...base,
    name: renamed,
    professionTag:
      base.professionTag === 'supir'
        ? 'driver'
        : (base.professionTag ?? meta?.professionTag),
    isWorkIncome:
      base.type === 'income'
        ? (base.isWorkIncome ?? meta?.isWorkIncome ?? true)
        : undefined,
    includeInAllocation:
      base.type === 'income'
        ? (base.includeInAllocation ?? meta?.includeInAllocation ?? true)
        : undefined,
  };
}

/**
 * Transaksi pemasukan lama tanpa includeInAllocation/isWorkIncome dianggap true,
 * sehingga alokasi lama tidak berubah setelah migrasi.
 */
export function migrateTransactionRecordV1ToV2(tx: Transaction): Transaction {
  if (tx.type !== 'income') return tx;
  return {
    ...tx,
    includeInAllocation: tx.includeInAllocation ?? true,
    isWorkIncome: tx.isWorkIncome ?? true,
  };
}

/**
 * Migrasi AppSettings v1/v2 -> v3: professionId 'supir' -> 'driver'.
 */
export function migrateSettingsToV3(settings: AppSettings): AppSettings {
  return {
    ...settings,
    professionId: settings.professionId === 'supir' ? 'driver' : settings.professionId,
  };
}

/**
 * Migrasi WorkSession v2 -> v3: sessionType 'ojol' -> 'grabcar'.
 */
export function migrateWorkSessionToV3(session: WorkSession): WorkSession {
  const rawType = session.sessionType as string;
  return {
    ...session,
    sessionType: rawType === 'ojol' ? 'grabcar' : session.sessionType,
  };
}

/**
 * Memastikan kategori "Denda Penumpang" tersedia untuk profesi Driver jika belum ada.
 */
export function buildMissingDriverCategoriesV3(
  existingCategories: Category[],
  professionId: string
): Category[] {
  if (professionId !== 'driver') return [];
  const hasDenda = existingCategories.some(
    (c) => c.type === 'income' && c.name.trim().toLowerCase() === 'denda penumpang'
  );
  if (hasDenda) return [];

  const maxOrder = existingCategories
    .filter((c) => c.type === 'income')
    .reduce((m, c) => Math.max(m, c.sortOrder ?? 0), 0);

  return [
    {
      name: 'Denda Penumpang',
      type: 'income',
      icon: 'alert-circle',
      color: '#0ea5e9',
      professionTag: 'driver',
      sortOrder: maxOrder + 1,
      isWorkIncome: false,
      includeInAllocation: false,
      isDefault: true,
      isHidden: false,
    },
  ];
}
