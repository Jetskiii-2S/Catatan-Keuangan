# Roadmap Data — Aplikasi Catatan Keuangan (v2)

Dokumen ini menjelaskan **alur data aplikasi secara menyeluruh**: data apa saja yang disimpan di perangkat pengguna, bagaimana data tersebut dihitung, dan dari tabel/kolom mana setiap angka atau daftar di layar diambil.

> Seluruh data disimpan secara lokal di browser pengguna (**IndexedDB** `CatatanKeuanganDB` versi 3 via Dexie.js dan **localStorage**). Tidak ada backend atau server cloud.

---

## Daftar Dokumen

1. **[01-struktur-database.md](./01-struktur-database.md)** — Daftar lengkap 12 tabel IndexedDB, kunci `localStorage`, tipe kolom, dan relasi antar tabel.
2. **[02-peta-data-per-halaman.md](./02-peta-data-per-halaman.md)** — Peta tampilan per menu (`Onboarding`, `Input`, `Summary`, `Target`, `Setting`, `Alat Bantu`, dan `Mode Driver`): setiap elemen UI beserta sumber tabel, file komponen, dan rumus perhitungannya.

---

## Diagram Aliran Data Utama

```mermaid
flowchart LR
    subgraph Storage["Penyimpanan Lokal (Browser)"]
        DB_SET["appSettings"]
        DB_ACC["accounts"]
        DB_CAT["categories"]
        DB_TX["transactions"]
        DB_GRP["priorityGroups & targetItems"]
        DB_ALLOC["allocationEntries"]
        DB_DEBT["debts"]
        DB_TPL["quickTemplates"]
        DB_SES["workSessions & serviceReminders"]
        LS["localStorage (tema & progres panduan)"]
    end

    subgraph Engine["Fungsi Perhitungan (src/utils & src/db)"]
        BAL["calculateAllAccountBalances()"]
        SUM["computeSummary() & computeDriverSummaryMetrics()"]
        ALLOC["recalculateAllAllocations() & computeTargetSummary()"]
        DEBT["computeDebtSummaries()"]
        DRV["computeServiceReminderStatuses()"]
    end

    subgraph UI["Tampilan Menu (src/components)"]
        UI_IN["Menu Input + Riwayat"]
        UI_SUM["Menu Summary"]
        UI_TGT["Menu Target"]
        UI_SET["Menu Setting"]
        UI_DRV["Alat Bantu & Mode Driver"]
    end

    DB_ACC --> BAL
    DB_TX --> BAL
    BAL --> UI_IN
    BAL --> UI_SUM

    DB_TX --> SUM
    DB_CAT --> SUM
    DB_SES --> SUM
    SUM --> UI_SUM

    DB_TX --> ALLOC
    DB_GRP --> ALLOC
    DB_ALLOC --> ALLOC
    ALLOC --> UI_TGT

    DB_DEBT --> DEBT
    DB_TX --> DEBT
    DB_CAT --> DEBT
    DEBT --> UI_SUM
    DEBT --> UI_DRV

    DB_SES --> DRV
    DRV --> UI_DRV

    DB_SET --> UI_SET
    DB_TPL --> UI_IN
    LS --> UI_SET
```

---

## Prinsip Utama Pengolahan Data

1. **Nominal Uang**: Semua nominal disimpan sebagai **bilangan bulat Rupiah** (`number`), ditampilkan dengan `formatRupiah()` (contoh: `Rp1.000.000`).
2. **Saldo Rekening Tidak Disimpan Tetap**: Saldo setiap dompet/rekening/e-wallet selalu dihitung dinamis dari `accounts.initialBalance + akumulasi transactions` agar edit/hapus transaksi selalu konsisten.
3. **Alokasi Target Bersifat Virtual**: `allocationEntries` hanya membagi pemasukan yang memiliki `includeInAllocation !== false` dan `!isTripAllowance`. Saldo rekening tidak berubah karena alokasi.
4. **Sisa Hutang Dihitung Dinamis**: `sisa = hutang awal (debts) + hutang baru (transactions) - bayar hutang (transactions)`, dikelompokkan berdasarkan `personName` tanpa membedakan huruf besar/kecil.
5. **Penghapusan Berantai (`batchGroupId`)**: Transaksi otomatis yang saling terkait (dari *Hitung Pendapatan dari Saldo* atau *Trip Tunai Driver*) memiliki `batchGroupId` yang sama; menghapus satu akan menghapus semua transaksi dalam grup tersebut.
