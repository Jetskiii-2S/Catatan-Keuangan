import type {
  AllocationSnapshotItem,
  Category,
  ServiceReminder,
  Transaction,
  WorkSession,
} from '../types/finance';

/**
 * Menghitung durasi sesi kerja dalam menit. Mendukung jam selesai lewat tengah malam.
 */
export function computeSessionDurationMinutes(
  startTime: string,
  endTime: string
): number {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if (
    !Number.isFinite(sh) ||
    !Number.isFinite(sm) ||
    !Number.isFinite(eh) ||
    !Number.isFinite(em)
  ) {
    return 0;
  }
  const startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (endMin < startMin) {
    endMin += 24 * 60; // lewat tengah malam
  }
  return Math.max(0, endMin - startMin);
}

/**
 * Menghitung total jarak KM dari seluruh sesi kerja yang memiliki KM awal dan akhir.
 */
export function computeTotalSessionKm(sessions: WorkSession[]): number {
  let total = 0;
  for (const s of sessions) {
    if (
      typeof s.kmStart === 'number' &&
      typeof s.kmEnd === 'number' &&
      s.kmEnd >= s.kmStart
    ) {
      total += s.kmEnd - s.kmStart;
    }
  }
  return total;
}

export interface ServiceReminderStatus {
  reminder: ServiceReminder;
  kmSinceService: number;
  kmRemaining: number;
  isDue: boolean;
  progressPercent: number;
}

export function computeServiceReminderStatuses(
  reminders: ServiceReminder[],
  totalSessionKm: number
): ServiceReminderStatus[] {
  return reminders.map((r) => {
    const kmSinceService = Math.max(0, totalSessionKm - r.lastServiceKm);
    const kmRemaining = Math.max(0, r.intervalKm - kmSinceService);
    const isDue = r.intervalKm > 0 && kmSinceService >= r.intervalKm;
    const progressPercent =
      r.intervalKm > 0
        ? Math.min(100, Math.round((kmSinceService / r.intervalKm) * 100))
        : 0;
    return {
      reminder: r,
      kmSinceService,
      kmRemaining,
      isDue,
      progressPercent,
    };
  });
}

export interface CashTripInput {
  totalCustomerPay: number; // T
  driverShare: number;      // B
  bonus: number;
  tip: number;
  cashAccountId: number;
  incomeAccountId: number;
  deductionAccountId: number;
  deductionAccountBalance: number;
  incomeCategory: Category;
  allocationSnapshot?: AllocationSnapshotItem[];
  workSessionId?: number;
  note?: string;
  timestamp?: number;
  batchGroupId: string;
}

export interface CashTripPlan {
  totalIncome: number; // B + bonus + tip
  shortfall: number;   // kekurangan saldo potongan yang ditutup dari saldo pendapatan
  transactions: Omit<Transaction, 'id'>[];
}

/**
 * Menyusun catatan saling terkait untuk Trip Dibayar Tunai:
 * - Cash bertambah T + tip
 * - Saldo pendapatan bertambah B + bonus, lalu dikurangi penutup kekurangan potongan
 * - Saldo potongan berkurang T (kekurangannya ditutup transfer dari saldo pendapatan)
 * - Pendapatan tercatat = B + bonus + tip; perpindahan antar saldo dicatat sebagai transfer
 */
export function buildCashTripPlan(
  input: CashTripInput
): { ok: true; plan: CashTripPlan } | { ok: false; error: string } {
  const T = Math.trunc(input.totalCustomerPay);
  const B = Math.trunc(input.driverShare);
  const bonus = Math.trunc(input.bonus);
  const tip = Math.trunc(input.tip);

  if (T <= 0) {
    return { ok: false, error: 'Total bayar pelanggan (T) harus lebih dari 0.' };
  }
  if (B < 0 || bonus < 0 || tip < 0) {
    return { ok: false, error: 'Nilai bagian driver, bonus, dan tip tidak boleh negatif.' };
  }

  const totalIncome = B + bonus + tip;
  if (totalIncome <= 0) {
    return { ok: false, error: 'Total pendapatan (B + bonus + tip) harus lebih dari 0.' };
  }

  const now = Date.now();
  const timestamp = input.timestamp ?? now;
  const baseNote = input.note?.trim() || 'Trip Tunai';
  const txs: Omit<Transaction, 'id'>[] = [];

  const driverEarned = B + bonus;
  const shortfall = Math.max(0, T - Math.trunc(input.deductionAccountBalance));

  // 1. Pemasukan bagian driver + bonus ke saldo pendapatan
  if (driverEarned > 0) {
    txs.push({
      type: 'income',
      amount: driverEarned,
      accountId: input.incomeAccountId,
      categoryId: input.incomeCategory.id,
      allocationSnapshot: input.allocationSnapshot,
      includeInAllocation: input.incomeCategory.includeInAllocation ?? true,
      isWorkIncome: input.incomeCategory.isWorkIncome ?? true,
      workSessionId: input.workSessionId,
      batchGroupId: input.batchGroupId,
      note: `${baseNote} (bagian driver${bonus > 0 ? ' + bonus' : ''})`,
      timestamp,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 2. Pemasukan tip ke saldo cash (jika tip > 0)
  if (tip > 0) {
    txs.push({
      type: 'income',
      amount: tip,
      accountId: input.cashAccountId,
      categoryId: input.incomeCategory.id,
      allocationSnapshot: input.allocationSnapshot,
      includeInAllocation: input.incomeCategory.includeInAllocation ?? true,
      isWorkIncome: input.incomeCategory.isWorkIncome ?? true,
      workSessionId: input.workSessionId,
      batchGroupId: input.batchGroupId,
      note: `${baseNote} (tip)`,
      timestamp,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 3. Transfer penutup kekurangan saldo potongan dari saldo pendapatan (jika ada kekurangan)
  if (shortfall > 0 && input.incomeAccountId !== input.deductionAccountId) {
    txs.push({
      type: 'transfer',
      amount: shortfall,
      accountId: input.incomeAccountId,
      toAccountId: input.deductionAccountId,
      workSessionId: input.workSessionId,
      batchGroupId: input.batchGroupId,
      note: `${baseNote} (tutup kekurangan potongan)`,
      timestamp,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 4. Perpindahan sebesar T dari saldo potongan ke saldo cash dicatat sebagai transfer
  if (T > 0 && input.deductionAccountId !== input.cashAccountId) {
    txs.push({
      type: 'transfer',
      amount: T,
      accountId: input.deductionAccountId,
      toAccountId: input.cashAccountId,
      workSessionId: input.workSessionId,
      batchGroupId: input.batchGroupId,
      note: `${baseNote} (bayar tunai pelanggan)`,
      timestamp,
      createdAt: now,
      updatedAt: now,
    });
  }

  return {
    ok: true,
    plan: {
      totalIncome,
      shortfall,
      transactions: txs,
    },
  };
}
