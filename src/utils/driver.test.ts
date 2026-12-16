import { describe, expect, it } from 'vitest';
import type { Account, Category, ServiceReminder, Transaction, WorkSession } from '../types/finance';
import { calculateAllAccountBalances } from './balance';
import {
  buildCashTripPlan,
  computeServiceReminderStatuses,
  computeSessionDurationMinutes,
  computeTotalSessionKm,
} from './driver';

describe('Fitur Khusus Supir 6C', () => {
  it('Trip Tunai: potongan 5.000, T 28.500, B 20.000, bonus 1.000, tip 3.500 -> cash +32.000, potongan 0, pendapatan -2.500, total pendapatan 24.500', () => {
    const accounts: Account[] = [
      { id: 1, name: 'Cash', type: 'cash', initialBalance: 0, isHidden: false, sortOrder: 1, createdAt: 1 },
      { id: 2, name: 'Saldo Pendapatan', type: 'ewallet', initialBalance: 0, isHidden: false, sortOrder: 2, createdAt: 1 },
      { id: 3, name: 'Saldo Potongan', type: 'ewallet', initialBalance: 5_000, isHidden: false, sortOrder: 3, createdAt: 1 },
    ];
    const incomeCat: Category = {
      id: 10,
      name: 'Pendapatan Ojol/Taksi Online',
      type: 'income',
      icon: 'car',
      color: '#059669',
      isWorkIncome: true,
      includeInAllocation: true,
      isDefault: true,
      isHidden: false,
    };

    const res = buildCashTripPlan({
      totalCustomerPay: 28_500,
      driverShare: 20_000,
      bonus: 1_000,
      tip: 3_500,
      cashAccountId: 1,
      incomeAccountId: 2,
      deductionAccountId: 3,
      deductionAccountBalance: 5_000,
      incomeCategory: incomeCat,
      batchGroupId: 'trip-1',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.plan.totalIncome).toBe(24_500);
    expect(res.plan.shortfall).toBe(23_500);
    expect(res.plan.transactions.every((t) => t.batchGroupId === 'trip-1')).toBe(true);
    expect(res.plan.transactions.some((t) => t.type === 'expense')).toBe(false);

    const txsWithIds: Transaction[] = res.plan.transactions.map((t, i) => ({
      ...t,
      id: i + 1,
    }));

    const balances = calculateAllAccountBalances(accounts, txsWithIds);
    expect(balances.get(1)).toBe(32_000);  // Cash +32.000
    expect(balances.get(3)).toBe(0);       // Potongan jadi 0
    expect(balances.get(2)).toBe(-2_500);  // Saldo pendapatan -2.500

    const recordedIncome = txsWithIds
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    expect(recordedIncome).toBe(24_500);
  });

  it('menghitung durasi sesi kerja termasuk yang lewat tengah malam', () => {
    expect(computeSessionDurationMinutes('08:00', '16:30')).toBe(510);
    expect(computeSessionDurationMinutes('22:00', '02:00')).toBe(240);
  });

  it('menghitung KM pengingat service dari sesi kerja dan reset saat sudah diservis', () => {
    const sessions: WorkSession[] = [
      { id: 1, date: '2026-12-16', startTime: '08:00', endTime: '17:00', sessionType: 'ojol', kmStart: 1000, kmEnd: 1150, note: '', createdAt: 1 },
    ];
    const totalKm = computeTotalSessionKm(sessions); // 150 km
    expect(totalKm).toBe(150);

    // Dibuat dengan sudah berjalan 500 km sebelum sesi terakhir (lastServiceKm = 150 - 500 = -350)
    const reminders: ServiceReminder[] = [
      { id: 1, name: 'Ganti Oli', intervalKm: 2000, lastServiceKm: totalKm - 500, createdAt: 1 },
    ];
    const statuses = computeServiceReminderStatuses(reminders, totalKm);
    expect(statuses[0].kmSinceService).toBe(500);
    expect(statuses[0].kmRemaining).toBe(1500);
    expect(statuses[0].isDue).toBe(false);
  });
});
