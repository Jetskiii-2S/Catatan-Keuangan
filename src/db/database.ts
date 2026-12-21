import Dexie, { type Table } from 'dexie';
import { getProfessionById } from '../config/professions';
import type {
  Account,
  AccountType,
  AllocationEntry,
  AppSettings,
  Category,
  Debt,
  PriorityGroup,
  QuickTemplate,
  ServiceReminder,
  TargetItem,
  Transaction,
  Trip,
  WorkSession,
} from '../types/finance';
import {
  buildMissingDriverCategoriesV3,
  migrateCategoryRecordToV3,
  migrateCategoryRecordV1ToV2,
  migrateSettingsToV3,
  migrateTransactionRecordV1ToV2,
  migrateWorkSessionToV3,
} from './migration';

export class CatatanKeuanganDB extends Dexie {
  appSettings!: Table<AppSettings, string>;
  accounts!: Table<Account, number>;
  categories!: Table<Category, number>;
  transactions!: Table<Transaction, number>;
  priorityGroups!: Table<PriorityGroup, number>;
  targetItems!: Table<TargetItem, number>;
  allocationEntries!: Table<AllocationEntry, number>;
  trips!: Table<Trip, number>;
  debts!: Table<Debt, number>;
  quickTemplates!: Table<QuickTemplate, number>;
  workSessions!: Table<WorkSession, number>;
  serviceReminders!: Table<ServiceReminder, number>;

  constructor() {
    super('CatatanKeuanganDB');

    this.version(1).stores({
      appSettings: 'id',
      accounts: '++id, type, sortOrder, isHidden',
      categories: '++id, type, professionTag, isHidden',
      transactions:
        '++id, type, accountId, toAccountId, categoryId, targetItemId, tripId, timestamp',
      priorityGroups: '++id, priorityOrder',
      targetItems: '++id, groupId, sortOrder',
      allocationEntries: '++id, transactionId, targetItemId',
      trips: '++id, status, startedAt',
    });

    this.version(2)
      .stores({
        appSettings: 'id',
        accounts: '++id, type, sortOrder, isHidden',
        categories: '++id, type, professionTag, sortOrder, systemRole, isHidden',
        transactions:
          '++id, type, accountId, toAccountId, categoryId, targetItemId, tripId, workSessionId, batchGroupId, timestamp',
        priorityGroups: '++id, priorityOrder',
        targetItems: '++id, groupId, sortOrder',
        allocationEntries: '++id, transactionId, targetItemId',
        trips: '++id, status, startedAt',
        debts: '++id, personName, createdAt',
        quickTemplates: '++id, sortOrder',
        workSessions: '++id, date, sessionType, createdAt',
        serviceReminders: '++id, name',
      })
      .upgrade(async (tx) => {
        const categories = await tx.table<Category, number>('categories').toArray();
        for (let i = 0; i < categories.length; i++) {
          const updated = migrateCategoryRecordV1ToV2(categories[i], i + 1);
          if (updated.id !== undefined) {
            await tx.table<Category, number>('categories').put(updated);
          }
        }

        const transactions = await tx
          .table<Transaction, number>('transactions')
          .toArray();
        for (const row of transactions) {
          if (row.type === 'income') {
            const updated = migrateTransactionRecordV1ToV2(row);
            if (updated.id !== undefined) {
              await tx.table<Transaction, number>('transactions').put(updated);
            }
          }
        }
      });

    this.version(3)
      .stores({
        appSettings: 'id',
        accounts: '++id, type, sortOrder, isHidden',
        categories: '++id, type, professionTag, sortOrder, systemRole, isHidden',
        transactions:
          '++id, type, accountId, toAccountId, categoryId, targetItemId, tripId, workSessionId, batchGroupId, timestamp',
        priorityGroups: '++id, priorityOrder',
        targetItems: '++id, groupId, sortOrder',
        allocationEntries: '++id, transactionId, targetItemId',
        trips: '++id, status, startedAt',
        debts: '++id, personName, createdAt',
        quickTemplates: '++id, sortOrder',
        workSessions: '++id, date, sessionType, createdAt',
        serviceReminders: '++id, name',
      })
      .upgrade(async (tx) => {
        const settingsRows = await tx
          .table<AppSettings, string>('appSettings')
          .toArray();
        let activeProf = 'umum';
        for (const s of settingsRows) {
          const updated = migrateSettingsToV3(s);
          if (updated.id === 'default') activeProf = updated.professionId;
          await tx.table<AppSettings, string>('appSettings').put(updated);
        }

        const categories = await tx
          .table<Category, number>('categories')
          .toArray();
        const migratedCats: Category[] = [];
        for (let i = 0; i < categories.length; i++) {
          const updated = migrateCategoryRecordToV3(categories[i], i + 1);
          migratedCats.push(updated);
          if (updated.id !== undefined) {
            await tx.table<Category, number>('categories').put(updated);
          }
        }

        const missingDriverCats = buildMissingDriverCategoriesV3(
          migratedCats,
          activeProf
        );
        if (missingDriverCats.length > 0) {
          await tx
            .table<Category, number>('categories')
            .bulkAdd(missingDriverCats);
        }

        const transactions = await tx
          .table<Transaction, number>('transactions')
          .toArray();
        for (const row of transactions) {
          if (row.type === 'income') {
            const updated = migrateTransactionRecordV1ToV2(row);
            if (updated.id !== undefined) {
              await tx.table<Transaction, number>('transactions').put(updated);
            }
          }
        }

        const sessions = await tx
          .table<WorkSession, number>('workSessions')
          .toArray();
        for (const sess of sessions) {
          const updated = migrateWorkSessionToV3(sess);
          if (updated.id !== undefined) {
            await tx.table<WorkSession, number>('workSessions').put(updated);
          }
        }
      });
  }
}

export const db = new CatatanKeuanganDB();

export interface OnboardingAccountDraft {
  name: string;
  type: AccountType;
  initialBalance: number;
}

export interface OnboardingPayload {
  userName: string;
  professionId: string;
  accounts: OnboardingAccountDraft[];
}

export const DEFAULT_PRIORITY_GROUPS = [
  { name: 'Wajib', percentage: 60, priorityOrder: 1 },
  { name: 'Penting', percentage: 25, priorityOrder: 2 },
  { name: 'Keinginan', percentage: 15, priorityOrder: 3 },
];

/**
 * Menyimpan hasil onboarding secara atomik: pengaturan user, kategori bawaan profesi,
 * kelompok prioritas default (60/25/15), dan saldo awal.
 */
export async function completeOnboarding(payload: OnboardingPayload): Promise<void> {
  const now = Date.now();
  const profession = getProfessionById(payload.professionId);

  await db.transaction(
    'rw',
    [db.appSettings, db.accounts, db.categories, db.priorityGroups],
    async () => {
      const existingSettings = await db.appSettings.get('default');

      await db.appSettings.put({
        id: 'default',
        userName: payload.userName.trim(),
        professionId: profession.id,
        onboardingCompleted: true,
        theme: existingSettings?.theme ?? 'system',
        backupReminderDays: existingSettings?.backupReminderDays ?? 7,
      });

      const existingAccCount = await db.accounts.count();
      if (existingAccCount === 0) {
        const accountRows: Account[] = payload.accounts.map((acc, index) => ({
          name: acc.name.trim(),
          type: acc.type,
          initialBalance: Math.trunc(acc.initialBalance),
          isHidden: false,
          sortOrder: index + 1,
          createdAt: now,
        }));
        await db.accounts.bulkAdd(accountRows);
      }

      const existingCatCount = await db.categories.count();
      if (existingCatCount === 0) {
        const categoryRows: Category[] = profession.defaultCategories.map(
          (cat, index) => ({
            name: cat.name,
            type: cat.type,
            icon: cat.icon,
            color: cat.color,
            professionTag: cat.professionTag,
            sortOrder: index + 1,
            isWorkIncome: cat.isWorkIncome,
            includeInAllocation: cat.includeInAllocation,
            systemRole: cat.systemRole,
            isDefault: true,
            isHidden: false,
          })
        );
        await db.categories.bulkAdd(categoryRows);
      }

      const existingGroupCount = await db.priorityGroups.count();
      if (existingGroupCount === 0) {
        const groupRows: PriorityGroup[] = DEFAULT_PRIORITY_GROUPS.map((grp) => ({
          name: grp.name,
          percentage: grp.percentage,
          priorityOrder: grp.priorityOrder,
          createdAt: now,
        }));
        await db.priorityGroups.bulkAdd(groupRows);
      }
    }
  );
}
