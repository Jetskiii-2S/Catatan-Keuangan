export type AccountType = 'cash' | 'bank' | 'ewallet';

export type TransactionType = 'income' | 'expense' | 'transfer' | 'adjustment';

export type ThemeMode = 'light' | 'dark' | 'system';

export type NavTab = 'input' | 'summary' | 'target' | 'setting';

export type SystemCategoryRole = 'debt_new' | 'debt_pay';

export interface AppSettings {
  id: string; // 'default'
  userName: string;
  professionId: string;
  onboardingCompleted: boolean;
  theme: ThemeMode;
  pinHash?: string;
  pinSalt?: string;
  lastBackupAt?: number;
  backupReminderDays: number;
  lastBalanceCheckAt?: Record<number, number>;
}

export interface Account {
  id?: number;
  name: string;
  type: AccountType;
  initialBalance: number; // integer Rupiah
  isHidden: boolean;
  sortOrder: number;
  createdAt: number;
}

export interface Category {
  id?: number;
  name: string;
  type: 'income' | 'expense';
  icon: string;
  color: string;
  professionTag?: string;
  sortOrder?: number;
  isWorkIncome?: boolean;
  includeInAllocation?: boolean;
  systemRole?: SystemCategoryRole;
  isDefault: boolean;
  isHidden: boolean;
}

export interface AllocationSnapshotItem {
  groupId: number;
  percentage: number;
}

export interface Transaction {
  id?: number;
  type: TransactionType;
  amount: number; // integer Rupiah; adjustment can be negative or positive
  accountId: number;
  toAccountId?: number;
  adminFee?: number; // integer Rupiah
  categoryId?: number;
  targetItemId?: number;
  allocationSnapshot?: AllocationSnapshotItem[];
  includeInAllocation?: boolean;
  isWorkIncome?: boolean;
  batchGroupId?: string;
  debtPersonName?: string;
  workSessionId?: number;
  tripId?: number;
  isTripAllowance?: boolean;
  note: string;
  timestamp: number;
  createdAt: number;
  updatedAt: number;
}

export interface PriorityGroup {
  id?: number;
  name: string;
  percentage: number;
  priorityOrder: number;
  createdAt: number;
}

export interface TargetItem {
  id?: number;
  groupId: number;
  name: string;
  targetAmount: number;
  deadline?: number;
  sortOrder: number;
  createdAt: number;
}

export interface AllocationEntry {
  id?: number;
  transactionId: number;
  targetItemId: number | null; // null = Dana Bebas
  amount: number;
  createdAt: number;
}

export interface Trip {
  id?: number;
  title: string;
  origin?: string;
  destination?: string;
  status: 'active' | 'completed';
  startedAt: number;
  endedAt?: number;
  note: string;
}

export interface Debt {
  id?: number;
  personName: string;
  initialAmount: number;
  note: string;
  createdAt: number;
}

export interface QuickTemplate {
  id?: number;
  name: string;
  type: TransactionType;
  amount: number;
  accountId: number;
  toAccountId?: number;
  categoryId?: number;
  note: string;
  sortOrder: number;
}

export type WorkSessionType = 'grabcar' | 'private_driver' | 'off';

export interface WorkSession {
  id?: number;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  sessionType: WorkSessionType;
  kmStart?: number;
  kmEnd?: number;
  targetAmount?: number;
  customerName?: string;
  destination?: string;
  note: string;
  createdAt: number;
}

export interface ServiceReminder {
  id?: number;
  name: string;
  intervalKm: number;
  lastServiceKm: number;
  createdAt: number;
}

export interface ProfessionCategorySeed {
  name: string;
  type: 'income' | 'expense';
  icon: string;
  color: string;
  professionTag?: string;
  isWorkIncome?: boolean;
  includeInAllocation?: boolean;
  systemRole?: SystemCategoryRole;
}

export interface ProfessionFeatures {
  driverMode: boolean;
}

export interface ProfessionConfig {
  id: string;
  label: string;
  shortDesc: string;
  icon: string;
  features: ProfessionFeatures;
  defaultCategories: ProfessionCategorySeed[];
}
