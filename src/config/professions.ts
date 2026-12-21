import type { ProfessionCategorySeed, ProfessionConfig } from '../types/finance';

export interface MasterCategoryMeta extends ProfessionCategorySeed {
  professions: ('pekerja' | 'driver' | 'umum')[] | 'all';
}

/**
 * Daftar kategori bawaan beserta profesi, status pendapatan kerja, dan keikutsertaan alokasi.
 */
export const MASTER_DEFAULT_CATEGORIES: MasterCategoryMeta[] = [
  // Pemasukan bawaan
  {
    name: 'Pendapatan GrabCar',
    type: 'income',
    icon: 'car',
    color: '#059669',
    professionTag: 'driver',
    professions: ['driver'],
    isWorkIncome: true,
    includeInAllocation: true,
  },
  {
    name: 'Jasa Private Driver',
    type: 'income',
    icon: 'user-check',
    color: '#10b981',
    professionTag: 'driver',
    professions: ['driver'],
    isWorkIncome: true,
    includeInAllocation: true,
  },
  {
    name: 'Denda Penumpang',
    type: 'income',
    icon: 'alert-circle',
    color: '#0ea5e9',
    professionTag: 'driver',
    professions: ['driver'],
    isWorkIncome: false,
    includeInAllocation: false,
  },
  {
    name: 'Upah/Gaji',
    type: 'income',
    icon: 'wallet',
    color: '#059669',
    professions: ['pekerja', 'umum'],
    isWorkIncome: true,
    includeInAllocation: true,
  },
  {
    name: 'Penggantian Biaya',
    type: 'income',
    icon: 'receipt',
    color: '#0284c7',
    professions: ['driver', 'pekerja'],
    isWorkIncome: false,
    includeInAllocation: false,
  },
  {
    name: 'Kiriman Keluarga',
    type: 'income',
    icon: 'heart',
    color: '#0d9488',
    professions: 'all',
    isWorkIncome: false,
    includeInAllocation: true,
  },
  {
    name: 'Hutang Baru',
    type: 'income',
    icon: 'hand-coins',
    color: '#d97706',
    professions: 'all',
    isWorkIncome: false,
    includeInAllocation: false,
    systemRole: 'debt_new',
  },
  {
    name: 'Lain-lain',
    type: 'income',
    icon: 'plus-circle',
    color: '#64748b',
    professions: 'all',
    isWorkIncome: false,
    includeInAllocation: false,
  },

  // Pengeluaran bawaan
  {
    name: 'Makan',
    type: 'expense',
    icon: 'utensils',
    color: '#ea580c',
    professions: 'all',
  },
  {
    name: 'Jajan',
    type: 'expense',
    icon: 'coffee',
    color: '#f59e0b',
    professions: 'all',
  },
  {
    name: 'Rokok',
    type: 'expense',
    icon: 'flame',
    color: '#78716c',
    professions: 'all',
  },
  {
    name: 'Bensin',
    type: 'expense',
    icon: 'fuel',
    color: '#dc2626',
    professionTag: 'driver',
    professions: ['driver'],
  },
  {
    name: 'Parkir',
    type: 'expense',
    icon: 'parking-circle',
    color: '#7c3aed',
    professionTag: 'driver',
    professions: ['driver'],
  },
  {
    name: 'Tol',
    type: 'expense',
    icon: 'ticket',
    color: '#2563eb',
    professionTag: 'driver',
    professions: ['driver'],
  },
  {
    name: 'Cuci Mobil',
    type: 'expense',
    icon: 'droplets',
    color: '#0891b2',
    professionTag: 'driver',
    professions: ['driver'],
  },
  {
    name: 'Kuota',
    type: 'expense',
    icon: 'wifi',
    color: '#4f46e5',
    professionTag: 'driver',
    professions: ['driver'],
  },
  {
    name: 'Langganan Aplikasi',
    type: 'expense',
    icon: 'smartphone',
    color: '#db2777',
    professionTag: 'driver',
    professions: ['driver'],
  },
  {
    name: 'Bayar Hutang',
    type: 'expense',
    icon: 'hand-coins',
    color: '#b45309',
    professions: 'all',
    systemRole: 'debt_pay',
  },
  {
    name: 'Lain-lain',
    type: 'expense',
    icon: 'more-horizontal',
    color: '#475569',
    professions: 'all',
  },
];

function categoriesForProfession(
  profId: 'pekerja' | 'driver' | 'umum'
): ProfessionCategorySeed[] {
  return MASTER_DEFAULT_CATEGORIES.filter(
    (c) => c.professions === 'all' || c.professions.includes(profId)
  ).map(({ professions: _p, ...seed }) => seed);
}

/**
 * Mencari metadata bawaan berdasarkan nama & jenis kategori (case-insensitive).
 */
export function findDefaultCategoryMeta(
  name: string,
  type: 'income' | 'expense'
): MasterCategoryMeta | undefined {
  const norm = name.trim().toLowerCase();
  return MASTER_DEFAULT_CATEGORIES.find(
    (c) => c.type === type && c.name.toLowerCase() === norm
  );
}

/**
 * Daftar profesi yang didukung.
 * Untuk menambah profesi baru, cukup tambahkan objek konfigurasi baru ke array ini.
 */
export const PROFESSIONS: ProfessionConfig[] = [
  {
    id: 'pekerja',
    label: 'Pekerja',
    shortDesc: 'Buruh, harian lepas, freelancer, atau penghasilan tidak tetap.',
    icon: 'briefcase',
    features: {
      driverMode: false,
    },
    defaultCategories: categoriesForProfession('pekerja'),
  },
  {
    id: 'driver',
    label: 'Driver',
    shortDesc: 'Driver GrabCar atau Private Driver dengan catatan sesi kerja & KM.',
    icon: 'truck',
    features: {
      driverMode: true,
    },
    defaultCategories: categoriesForProfession('driver'),
  },
  {
    id: 'umum',
    label: 'Umum',
    shortDesc: 'Penggunaan pribadi atau keluarga sehari-hari.',
    icon: 'user',
    features: {
      driverMode: false,
    },
    defaultCategories: categoriesForProfession('umum'),
  },
];

export function getProfessionById(id: string): ProfessionConfig {
  return PROFESSIONS.find((p) => p.id === id) ?? PROFESSIONS[PROFESSIONS.length - 1];
}
