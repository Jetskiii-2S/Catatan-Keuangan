# 02. Peta Data per Halaman & Fitur

Berikut rincian setiap data yang tampil di layar, file komponen yang menampilkannya, serta tabel/fungsi sumber datanya.

---

## 1. Gerbang Awal & Navigasi (`App.tsx`, `AppShell.tsx`, `OnboardingWizard.tsx`)

| Yang Ditampilkan | Diambil Dari | Keterangan |
| :--- | :--- | :--- |
| Menentukan Onboarding vs Aplikasi Utama | `appSettings.get('default')` | Jika kosong atau `onboardingCompleted === false`, tampilkan `OnboardingWizard`. |
| Nama Pengguna & Profesi | `appSettings.userName`, `appSettings.professionId` + `PROFESSIONS` (`src/config/professions.ts`) | Menentukan label profesi dan apakah `driverMode` aktif. |
| Tema Terang / Gelap | `appSettings.theme` & `localStorage['ck_theme']` (`useTheme.ts`) | Diterapkan sebagai class `.dark` di `<html>`. |
| Panel **Mode Driver Aktif** | `profession.features.driverMode` | Tampil hanya jika profesi adalah `driver`. |
| Panduan Interaktif (`Langkah X dari Y`) | `INTERACTIVE_GUIDE_STEPS` (`src/config/userGuide.ts`) + `localStorage['ck_user_guide_state']` | Memantau jumlah transaksi `income`, `expense`, dan `targetItems` untuk lanjut otomatis. |

---

## 2. Menu **Input** (`TransactionForm.tsx`, `BalanceOverview.tsx`, `TransactionHistory.tsx`)

### A. Form Input Transaksi
| Yang Ditampilkan | Diambil Dari | Keterangan |
| :--- | :--- | :--- |
| Chip **Transaksi Cepat (Template)** | `quickTemplates` (diurutkan `sortOrder`) | Ketuk untuk mengisi tipe, nominal, saldo, kategori, dan catatan form. |
| Dropdown **Saldo / Dari Saldo / Ke Saldo** | `accounts` (`!isHidden`) + `calculateAllAccountBalances()` | Menampilkan nama saldo dan saldo terkini. |
| Daftar **Kategori** | `categories` (`!isHidden` & sesuai `type`) | Diurutkan `sortOrder`. Kategori dengan `systemRole` (`Hutang Baru` / `Bayar Hutang`) memunculkan input wajib **Nama Orang**. |
| Saran **Nama Orang** (hutang) | `debts` + `transactions` via `computeDebtSummaries()` | Mengisi `<datalist>` agar pengetikan nama tidak duplikat. |
| Dropdown **Tautkan ke Item Target** | `targetItems` | Muncul saat tipe `expense` jika ada item rencana. |
| Dropdown **Kaitkan ke Sesi Kerja** | `workSessions` | Muncul saat `driverMode` aktif dan ada sesi kerja. |
| **Peringatan Saldo Minus** | `calculateAllAccountBalances()` + proyeksi input | Dihitung realtime sebelum simpan. |

### B. Ringkasan Saldo (`BalanceOverview.tsx`)
| Yang Ditampilkan | Diambil Dari | Rumus / Sumber |
| :--- | :--- | :--- |
| **Total Saldo Aktif** | `accounts` (`!isHidden`) + `transactions` | Jumlah `calculateAllAccountBalances()` semua akun aktif. |
| **Daftar Saldo** (Tunai / Rekening / E-Wallet) | `accounts` (`!isHidden`) | `initialBalance + income - expense - transferOut - adminFee + transferIn + adjustment`. |

### C. Riwayat Transaksi (`TransactionHistory.tsx`)
| Yang Ditampilkan | Diambil Dari | Keterangan |
| :--- | :--- | :--- |
| Daftar Catatan | `transactions` (urut `timestamp` terbaru) | Nama kategori diambil dari `categories`, nama saldo dari `accounts`. |
| Info Hapus Berantai | `transactions.batchGroupId` | Jika transaksi punya `batchGroupId`, hapus satu akan menghapus semua transaksi dengan `batchGroupId` yang sama. |

---

## 3. Alat Bantu Umum (`BalanceCheckModal.tsx`, `IncomeFromBalanceModal.tsx`, `DebtModal.tsx`)

| Fitur | Data yang Ditampilkan | Sumber & Perhitungan |
| :--- | :--- | :--- |
| **Cek Selisih Saldo** | Saldo catatan, waktu cek cocok terakhir, selisih, dan transaksi mencurigakan | `calculateAllAccountBalances()`, `appSettings.lastBalanceCheckAt[accountId]`, dan `analyzeAccountDiscrepancy()` (`src/utils/balanceCheck.ts`) untuk menandai nominal sama dengan selisih, setengah selisih, dan tampak dobel. |
| **Hitung Pendapatan dari Saldo** | Saldo catatan tiap akun, hasil pendapatan, daftar transfer penyesuaian | `buildIncomeFromBalancePlan()` (`src/utils/incomeFromBalance.ts`): `total(asli - catatan) - nonPendapatan`. Disimpan ke `transactions` dengan `batchGroupId` yang sama + `syncAllocationsInDb()`. |
| **Catatan Hutang per Orang** | Total sisa hutang, rincian per orang (`Awal`, `Baru`, `Bayar`, `Sisa`) | `computeDebtSummaries()` (`src/utils/debt.ts`): menggabungkan `debts` + `transactions` berkategori `systemRole === 'debt_new'` / `'debt_pay'` (nama dikelompokkan *case-insensitive*). |

---

## 4. Fitur Khusus Driver (`DriverToolsModals.tsx`, `src/utils/driver.ts`)

| Fitur | Data yang Ditampilkan | Sumber & Perhitungan |
| :--- | :--- | :--- |
| **Sesi Kerja Driver** | Daftar sesi (tanggal, jenis, jam mulai–selesai, jarak KM, target, pelanggan/tujuan) | Tabel `workSessions`. Durasi dihitung `computeSessionDurationMinutes()` (mendukung lewat tengah malam). |
| **Pengingat Service (KM)** | Total KM sesi, KM terpakai, sisa KM, status jatuh tempo | `serviceReminders` + `computeTotalSessionKm(workSessions)` via `computeServiceReminderStatuses()`. Tombol **Sudah Diservis** memperbarui `lastServiceKm = totalSessionKm`. |
| **Trip Dibayar Tunai** | Pratinjau Cash bertambah, pendapatan tercatat, tutup kekurangan potongan | `buildCashTripPlan()` membuat transaksi `income` + `transfer` di `transactions` dengan `batchGroupId` yang sama, lalu memanggil `syncAllocationsInDb()`. |

---

## 5. Menu **Summary** (`SummaryView.tsx`, `SummaryCharts.tsx`, `src/utils/summary.ts`)

| Yang Ditampilkan | Diambil Dari | Rumus / Aturan |
| :--- | :--- | :--- |
| **Saldo Aktif** | `BalanceOverview` (`accounts` + `transactions`) | Sama dengan menu Input. |
| **Filter Periode, Saldo, Kategori** | `getPeriodRange()` + `accounts` + `categories` | Periode: Harian, Mingguan (mulai Senin), Bulanan, Rentang tanggal (zona waktu perangkat). |
| **Pendapatan Kerja** (& non-kerja) | `transactions` (`type === 'income'`) + `categories` | Memakai `tx.isWorkIncome`. Kategori sistem `Hutang Baru` dikecualikan. |
| **Pengeluaran** | `transactions` (`type === 'expense'` & `transfer.adminFee`) | Kategori sistem `Bayar Hutang`, pokok `transfer`, dan `adjustment` dikecualikan. Biaya admin transfer masuk ke pengeluaran. |
| **Sisa** | `summary.totalIncome - summary.totalExpense` | Termasuk pemasukan non-kerja seperti `Penggantian Biaya`. |
| **Sisa Hutang** | `computeDebtSummaries(debts, transactions, categories)` | Total sisa seluruh orang. |
| **Statistik Driver** | `summary.workIncome`, `summary.fuelExpense`, `workSessions` | `computeDriverSummaryMetrics()`: Pendapatan/Jam, Pendapatan/KM, Bensin/KM (kategori `Bensin`), dan % Target Tercapai. |
| **Grafik Tren & Kategori** | `summary.trendBuckets` & `summary.categoryExpenses` | Dihitung dari `computeSummary()`. |
| **Tombol Salin Teks** | `formatSummaryAsText()` | Menyusun ringkasan periode terpilih ke clipboard. |
| **Riwayat Periode Terpilih** | `summary.filteredHistory` | Ditampilkan dengan `TransactionHistory` (mendukung edit & hapus). |

---

## 6. Menu **Target** (`TargetView.tsx`, `src/utils/allocation.ts`, `src/db/allocationSync.ts`)

| Yang Ditampilkan | Diambil Dari | Rumus / Aturan |
| :--- | :--- | :--- |
| **Dana Bebas** & Total Dialokasikan | `allocationEntries` (`targetItemId === null`) | Sisa alokasi pemasukan setelah seluruh item rencana pada kelompok prioritas penuh / kosong. |
| **Kelompok Prioritas** & Persentase | `priorityGroups` (urut `priorityOrder`) | Default `Wajib 60%`, `Penting 25%`, `Keinginan 15%` (validasi total wajib `100%`). |
| **Item Rencana** (`Target`, `Terkumpul`, `Terpakai`, `Kekurangan`, `Progres %`) | `targetItems`, `allocationEntries`, `transactions` | - **Terkumpul**: jumlah `allocationEntries` untuk item tersebut.<br>- **Terpakai**: jumlah `transactions` (`type === 'expense'`) dengan `targetItemId` terkait.<br>- **Kekurangan**: `max(0, targetAmount - terkumpul)`. |

---

## 7. Menu **Setting** (`SettingView.tsx`, `src/utils/backup.ts`, `src/utils/legacyImport.ts`)

| Bagian | Data yang Dibaca / Diubah | Sumber |
| :--- | :--- | :--- |
| **Pengingat Backup (> 7 hari)** | `appSettings.lastBackupAt` & `transactions.length` | Muncul jika belum pernah backup (dan ada transaksi) atau selisih > 7 hari. |
| **Profil & Profesi** | `appSettings.userName`, `appSettings.professionId` | Ganti profesi menambahkan kategori bawaan profesi baru yang belum ada ke `categories` tanpa menghapus data lama. |
| **Tema Tampilan** | `appSettings.theme` + `localStorage['ck_theme']` | Pilihan: `Terang`, `Gelap`, `Perangkat`. |
| **Kelola Saldo & Kategori** | `accounts`, `categories`, `transactions` | Saldo/kategori yang sudah dipakai di `transactions` tombol hapusnya dikunci (hanya bisa diarsipkan via `isHidden`). |
| **Backup JSON / Restore JSON / Export CSV** | Seluruh 12 tabel IndexedDB (`schemaVersion: 3`) | Mendukung restore backup `v1`, `v2`, `v3`, dan import format aplikasi lama (`catatan-kerja-*.json` via `legacyImport.ts`). |
| **Penyimpanan Persisten** | `navigator.storage.persisted()` / `.persist()` | Melindungi IndexedDB dari pembersihan otomatis browser. |
| **Panduan Penggunaan** | `GUIDE_TOPICS` (`src/config/userGuide.ts`) | Topik disaring sesuai profesi; tombol ulangi panduan memanggil `InteractiveGuideOverlay`. |
