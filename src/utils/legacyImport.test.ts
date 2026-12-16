import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { CatatanKeuanganDB } from '../db/database';
import { restoreBackupPayload } from './backup';
import { calculateAllAccountBalances } from './balance';
import { computeDebtSummaries } from './debt';
import {
  convertLegacyCatatanKerjaBackup,
  isLegacyCatatanKerjaBackup,
} from './legacyImport';

describe('Import Backup Aplikasi Sebelumnya (catatan-kerja)', () => {
  it('mengonversi saldo awal, transfer dengan admin, hutang, dan sesi kerja dengan saldo akhir akurat', async () => {
    const sampleLegacy = {
      v: 2,
      t: '2026-12-16T16:34:42.473Z',
      db: [
        {
          id: 2,
          tgl: '2026-12-15',
          jenis: 'Tidak Bekerja',
          start: { 'BNI (Primary)': 300000, 'Seabank (Laptop)': 0 },
          bal: { 'BNI (Primary)': 197500, 'Seabank (Laptop)': 100000 },
          lap: [
            {
              t: 'mv' as const,
              nom: 102500,
              adm: 2500,
              a: 'BNI (Primary)',
              b: 'Seabank (Laptop)',
              ket2: 'Top up',
            },
          ],
        },
        {
          id: 1,
          tgl: '2026-12-14',
          sesi: 1,
          mulai: '23:00',
          selesai: '05:00',
          jenis: 'GrabCar',
          kmA: '0',
          kmB: '150',
          target: 'Rp 500.000',
          start: { 'BNI (Primary)': 100000, 'Seabank (Laptop)': 0 },
          bal: { 'BNI (Primary)': 300000, 'Seabank (Laptop)': 0 },
          lap: [
            {
              t: 'in' as const,
              kat: 'Pendapatan GrabCar',
              nom: 200000,
              adm: 0,
              b: 'BNI (Primary)',
              ket2: 'Gacor',
            },
            {
              t: 'in' as const,
              kat: 'Hutang Baru',
              nom: 50000,
              adm: 0,
              b: 'BNI (Primary)',
              asalT: 'Mia',
            },
            {
              t: 'out' as const,
              kat: 'Bayar Hutang',
              nom: 50000,
              adm: 0,
              a: 'BNI (Primary)',
              tujT: 'Mia',
            },
          ],
        },
      ],
      h0: 'Jeje: Rp 100.000\nMia: Rp 1.150.000',
      tpl: [
        {
          nama: 'Bensin Motor',
          t: 'out' as const,
          kat: 'Bensin',
          nom: 40000,
          ra: 'BNI (Primary)',
          k2: 'Pertalite',
        },
      ],
      cfg: { l: 80, s: 10, t: 10 },
    };

    expect(isLegacyCatatanKerjaBackup(sampleLegacy)).toBe(true);
    const { payload, summary } = convertLegacyCatatanKerjaBackup(sampleLegacy);

    expect(summary.accountCount).toBe(2);
    expect(summary.transactionCount).toBe(4);
    expect(payload.data.workSessions).toHaveLength(1);
    expect(payload.data.debts).toHaveLength(2);
    expect(payload.data.quickTemplates).toHaveLength(1);

    const testDb = new CatatanKeuanganDB();
    await restoreBackupPayload(payload, testDb);

    const accounts = await testDb.accounts.toArray();
    const txs = await testDb.transactions.toArray();
    const debts = await testDb.debts.toArray();
    const cats = await testDb.categories.toArray();

    const balances = calculateAllAccountBalances(accounts, txs);
    const bni = accounts.find((a) => a.name === 'BNI (Primary)')!;
    const seabank = accounts.find((a) => a.name === 'Seabank (Laptop)')!;

    expect(balances.get(bni.id!)).toBe(197500);
    expect(balances.get(seabank.id!)).toBe(100000);

    const debtSummary = computeDebtSummaries(debts, txs, cats);
    const mia = debtSummary.people.find((p) => p.displayName === 'Mia');
    expect(mia?.remaining).toBe(1_150_000);

    await testDb.delete();
  });
});
