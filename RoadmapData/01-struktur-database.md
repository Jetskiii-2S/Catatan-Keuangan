# 01. Struktur Database Lokal (`CatatanKeuanganDB` v3)

Database didefinisikan di `src/db/database.ts` dan tipe TypeScript-nya di `src/types/finance.ts`.

---

## A. Tabel di IndexedDB (`CatatanKeuanganDB`)

### 1. `appSettings` (1 record utama `id: 'default'`)
Menyimpan profil pengguna dan pengaturan global aplikasi.
- `id`: `string` (`'default'`)
- `userName`: `string` (nama panggilan)
- `professionId`: `string` (`'pekerja' | 'driver' | 'umum'`)
- `onboardingCompleted`: `boolean`
- `theme`: `'light' | 'dark' | 'system'`
- `lastBackupAt?`: `number` (epoch ms backup JSON terakhir)
- `backupReminderDays`: `number` (default `7`)
- `lastBalanceCheckAt?`: `Record<number, number>` (`accountId -> epoch ms` cek selisih cocok terakhir)

### 2. `accounts`
Daftar dompet/rekening/e-wallet milik pengguna.
- `id?`: `number` (auto-increment)
- `name`: `string` (contoh: `Tunai`, `BNI`, `GoPay`)
- `type`: `'cash' | 'bank' | 'ewallet'`
- `initialBalance`: `number` (saldo awal dalam Rupiah bulat)
- `isHidden`: `boolean` (arsip/sembunyikan dari form Input & ringkasan aktif)
- `sortOrder`: `number`
- `createdAt`: `number`

### 3. `categories`
Kategori pemasukan dan pengeluaran (bawaan profesi + buatan user).
- `id?`: `number` (auto-increment)
- `name`: `string`
- `type`: `'income' | 'expense'`
- `icon`: `string`
- `color`: `string` (hex color)
- `professionTag?`: `string` (misal `'driver'`)
- `sortOrder?`: `number`
- `isWorkIncome?`: `boolean` (khusus pemasukan: apakah dihitung sebagai pendapatan kerja di Summary)
- `includeInAllocation?`: `boolean` (khusus pemasukan: apakah otomatis dialokasikan ke Target)
- `systemRole?`: `'debt_new' | 'debt_pay'` (penanda kategori sistem `Hutang Baru` & `Bayar Hutang`)
- `isDefault`: `boolean`
- `isHidden`: `boolean`

### 4. `transactions`
Seluruh catatan arus kas, transfer, dan koreksi saldo.
- `id?`: `number` (auto-increment)
- `type`: `'income' | 'expense' | 'transfer' | 'adjustment'`
- `amount`: `number` (Rupiah bulat; pada `adjustment` bisa positif atau negatif)
- `accountId`: `number` (relasi ke `accounts.id`: saldo utama / saldo asal transfer)
- `toAccountId?`: `number` (relasi ke `accounts.id`: khusus `transfer` sebagai saldo tujuan)
- `adminFee?`: `number` (khusus `transfer`: biaya admin, dihitung sebagai pengeluaran)
- `categoryId?`: `number` (relasi ke `categories.id`, untuk `income` & `expense`)
- `targetItemId?`: `number` (relasi ke `targetItems.id`, opsional pada `expense`)
- `allocationSnapshot?`: `{ groupId: number; percentage: number }[]` (snapshot persentase saat pemasukan dicatat)
- `includeInAllocation?`: `boolean` (snapshot saat transaksi dibuat)
- `isWorkIncome?`: `boolean` (snapshot saat transaksi dibuat)
- `batchGroupId?`: `string` (pengelompok transaksi otomatis agar hapus satu = hapus semua)
- `debtPersonName?`: `string` (wajib saat kategori `systemRole` adalah `debt_new` / `debt_pay`)
- `workSessionId?`: `number` (relasi ke `workSessions.id`, khusus Driver)
- `tripId?`: `number` (disiapkan untuk relasi trip)
- `isTripAllowance?`: `boolean` (penanda dana titipan agar tidak masuk alokasi)
- `note`: `string`
- `timestamp`: `number` (epoch ms waktu transaksi)
- `createdAt`: `number`
- `updatedAt`: `number`

### 5. `priorityGroups`
Kelompok prioritas budgeting di menu Target (bawaan: Wajib 60%, Penting 25%, Keinginan 15%).
- `id?`: `number`
- `name`: `string`
- `percentage`: `number` (total semua kelompok = 100)
- `priorityOrder`: `number`
- `createdAt`: `number`

### 6. `targetItems`
Item rencana/tabungan di dalam kelompok prioritas.
- `id?`: `number`
- `groupId`: `number` (relasi ke `priorityGroups.id`)
- `name`: `string`
- `targetAmount`: `number`
- `deadline?`: `number` (opsional, epoch ms)
- `sortOrder`: `number`
- `createdAt`: `number`

### 7. `allocationEntries`
Hasil pembagian virtual setiap pemasukan ke item rencana atau Dana Bebas.
- `id?`: `number`
- `transactionId`: `number` (relasi ke `transactions.id`)
- `targetItemId`: `number | null` (`null` = masuk ke **Dana Bebas**)
- `amount`: `number`
- `createdAt`: `number`

### 8. `debts`
Catatan hutang awal per orang (sebelum memakai aplikasi).
- `id?`: `number`
- `personName`: `string`
- `initialAmount`: `number`
- `note`: `string`
- `createdAt`: `number`

### 9. `quickTemplates`
Template transaksi cepat 1-ketuk di menu Input.
- `id?`: `number`
- `name`: `string`
- `type`: `TransactionType`
- `amount`: `number`
- `accountId`: `number`
- `toAccountId?`: `number`
- `categoryId?`: `number`
- `note`: `string`
- `sortOrder`: `number`

### 10. `workSessions` (Mode Driver)
Catatan sesi kerja Driver.
- `id?`: `number`
- `date`: `string` (`YYYY-MM-DD`)
- `startTime`: `string` (`HH:mm`)
- `endTime`: `string` (`HH:mm`, mendukung lewat tengah malam)
- `sessionType`: `'grabcar' | 'private_driver' | 'off'`
- `kmStart?`: `number`
- `kmEnd?`: `number`
- `targetAmount?`: `number`
- `customerName?`: `string` (khusus `private_driver`)
- `destination?`: `string` (khusus `private_driver`)
- `note`: `string`
- `createdAt`: `number`

### 11. `serviceReminders` (Mode Driver)
Pengingat servis kendaraan berdasarkan total jarak KM dari `workSessions`.
- `id?`: `number`
- `name`: `string`
- `intervalKm`: `number`
- `lastServiceKm`: `number` (patokan KM saat terakhir diservis)
- `createdAt`: `number`

### 12. `trips`
Tabel cadangan struktur perjalanan (`id`, `title`, `origin`, `destination`, `status`, `startedAt`, `endedAt`, `note`) yang ikut tercakup dalam backup/restore.

---

## B. Kunci di `localStorage`

- `ck_theme`: `'light' | 'dark' | 'system'` (cache tema agar langsung diterapkan saat load).
- `ck_user_guide_state`: JSON `{ active, stepIndex, baseline }` (menyimpan langkah terakhir panduan interaktif).
- `ck_guide_pending_new_user`: `'1'` (penanda baru selesai onboarding agar panduan otomatis berjalan).
- `ck_guide_offered`: `'1'` (penanda pengguna lama sudah ditawari panduan).

---

## C. Relasi Antar Tabel

```mermaid
erDiagram
    accounts ||--o{ transactions : "accountId / toAccountId"
    categories ||--o{ transactions : "categoryId"
    priorityGroups ||--o{ targetItems : "groupId"
    targetItems ||--o{ allocationEntries : "targetItemId (null = Dana Bebas)"
    transactions ||--o{ allocationEntries : "transactionId"
    targetItems ||--o{ transactions : "targetItemId (pengeluaran tertaut)"
    workSessions ||--o{ transactions : "workSessionId"
```
