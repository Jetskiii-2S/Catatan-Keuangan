import type { NavTab } from '../types/finance';

export type GuideActionType =
  | 'info'
  | 'add_income'
  | 'add_expense'
  | 'visit_summary'
  | 'create_target'
  | 'visit_setting';

export interface GuideStepConfig {
  id: string;
  title: string;
  description: string;
  targetSelector: string;
  tab: NavTab;
  actionType: GuideActionType;
  actionHint?: string;
  professions: ('pekerja' | 'driver' | 'umum')[] | 'all';
}

export interface GuideTopicConfig {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  relatedGuideStepId?: string;
  professions: ('pekerja' | 'driver' | 'umum')[] | 'all';
}

/**
 * Seluruh isi panduan interaktif pertama kali disimpan di file ini agar mudah diubah.
 */
export const INTERACTIVE_GUIDE_STEPS: GuideStepConfig[] = [
  {
    id: 'check-balance',
    title: 'Lihat & Atur Saldo Anda',
    description:
      'Di sini Anda bisa melihat total uang saat ini. Anda juga bisa menambah dompet, rekening bank, atau e-wallet baru.',
    targetSelector: '[data-guide="balance-section"]',
    tab: 'input',
    actionType: 'info',
    professions: 'all',
  },
  {
    id: 'add-income',
    title: 'Catat Pemasukan Pertama',
    description:
      'Ketuk tombol Pemasukan, isi nominal yang Anda terima, pilih saldo dan kategorinya, lalu tekan Simpan Transaksi.',
    targetSelector: '[data-guide="tx-form"]',
    tab: 'input',
    actionType: 'add_income',
    actionHint: 'Coba simpan 1 pemasukan untuk lanjut otomatis.',
    professions: 'all',
  },
  {
    id: 'add-expense',
    title: 'Catat Pengeluaran & Kategori',
    description:
      'Sekarang pilih Pengeluaran, isi nominal, lalu pilih kategori (atau tekan + Tambah kategori jika belum ada), lalu simpan.',
    targetSelector: '[data-guide="tx-form"]',
    tab: 'input',
    actionType: 'add_expense',
    actionHint: 'Coba simpan 1 pengeluaran untuk lanjut otomatis.',
    professions: 'all',
  },
  {
    id: 'transfer-info',
    title: 'Pindah Uang (Transfer)',
    description:
      'Jika Anda menarik tunai dari ATM atau memindahkan uang antar saldo, gunakan menu Transfer. Jika ada biaya admin, isi di kolom Biaya Admin.',
    targetSelector: '[data-guide="tx-form"]',
    tab: 'input',
    actionType: 'info',
    professions: ['pekerja', 'umum'],
  },
  {
    id: 'driver-session',
    title: 'Catat Sesi Kerja Driver',
    description:
      'Ketuk tombol Sesi Kerja untuk mencatat jam kerja, KM awal/akhir, dan target pendapatan sesi Anda.',
    targetSelector: '[data-guide="driver-tools"]',
    tab: 'input',
    actionType: 'info',
    professions: ['driver'],
  },
  {
    id: 'driver-cash-trip',
    title: 'Trip Tunai & Service KM',
    description:
      'Gunakan Trip Tunai saat pelanggan membayar tunai agar saldo cash, pendapatan, dan potongan otomatis rapi. Cek Service KM agar tidak telat ganti oli.',
    targetSelector: '[data-guide="driver-tools"]',
    tab: 'input',
    actionType: 'info',
    professions: ['driver'],
  },
  {
    id: 'driver-income-balance',
    title: 'Hitung Pendapatan dari Saldo',
    description:
      'Jika lupa mencatat satu per satu, ketuk Hitung Hasil, lalu masukkan sisa uang asli di dompet dan e-wallet untuk menghitung pendapatan hari ini.',
    targetSelector: '[data-guide="general-tools"]',
    tab: 'input',
    actionType: 'info',
    professions: ['driver'],
  },
  {
    id: 'view-summary',
    title: 'Lihat Ringkasan Keuangan',
    description:
      'Ketuk menu Summary untuk melihat total pemasukan, pengeluaran, grafik kategori, dan sisa uang Anda.',
    targetSelector: '[data-guide="nav-summary"]',
    tab: 'input',
    actionType: 'visit_summary',
    actionHint: 'Ketuk menu Summary untuk melanjutkan.',
    professions: 'all',
  },
  {
    id: 'create-target',
    title: 'Buat Rencana di Target',
    description:
      'Buka menu Target dan tambahkan 1 item rencana (misalnya Dana Darurat atau Tabungan). Setiap pemasukan baru otomatis dibagi ke rencana Anda.',
    targetSelector: '[data-guide="nav-target"]',
    tab: 'target',
    actionType: 'create_target',
    actionHint: 'Tambahkan 1 item rencana di Target untuk menyelesaikan.',
    professions: 'all',
  },
];

/**
 * Daftar topik Panduan Penggunaan di menu Setting (sesuai profesi).
 */
export const GUIDE_TOPICS: GuideTopicConfig[] = [
  {
    id: 'topic-basic',
    title: 'Catat Pemasukan, Pengeluaran & Transfer',
    summary: 'Cara cepat mencatat uang masuk, uang keluar, dan pindah saldo.',
    steps: [
      'Buka menu Input, pilih Pemasukan atau Pengeluaran.',
      'Ketik nominal (atau ketuk tombol cepat +10rb, +50rb), pilih saldo dan kategori.',
      'Jika kategori belum ada, ketuk + Tambah kategori tanpa perlu mengetik ulang nominal.',
      'Untuk tarik tunai atau pindah antar dompet/rekening, pilih Transfer dan isi Biaya Admin bila ada.',
    ],
    relatedGuideStepId: 'add-income',
    professions: 'all',
  },
  {
    id: 'topic-target',
    title: 'Mengatur Target & Tabungan Otomatis',
    summary: 'Membagi pemasukan ke kelompok Wajib, Penting, dan Keinginan.',
    steps: [
      'Buka menu Target dan tambahkan item rencana di tiap kelompok sesuai urutan prioritas.',
      'Setiap pemasukan baru otomatis dibagi ke kelompok prioritas (tidak mengubah saldo rekening).',
      'Jika kelompok di atas sudah penuh, kelebihannya mengalir ke kelompok di bawahnya lalu ke Dana Bebas.',
      'Saat membayar pengeluaran untuk rencana tertentu, tautkan ke item Target agar angka Terpakai ikut tercatat.',
    ],
    relatedGuideStepId: 'create-target',
    professions: 'all',
  },
  {
    id: 'topic-balance-check',
    title: 'Cek Selisih Saldo',
    summary: 'Mencocokkan catatan aplikasi dengan uang asli di tangan.',
    steps: [
      'Di menu Input, ketuk tombol Cek Selisih.',
      'Pilih saldo lalu masukkan jumlah uang asli saat ini.',
      'Jika ada selisih, aplikasi menandai transaksi yang nominalnya sama dengan selisih, setengah selisih, atau tampak dobel.',
      'Anda bisa memperbaiki transaksi di Riwayat atau langsung menekan Buat Koreksi Saldo.',
    ],
    professions: 'all',
  },
  {
    id: 'topic-income-balance',
    title: 'Hitung Pendapatan dari Saldo',
    summary: 'Menghitung pendapatan harian langsung dari sisa saldo akhir.',
    steps: [
      'Di menu Input, ketuk tombol Hitung Hasil.',
      'Isi saldo asli untuk setiap dompet/rekening dan uang masuk non-pendapatan bila ada.',
      'Aplikasi menghitung pendapatan otomatis sekaligus membuat transfer penyesuaian agar semua saldo cocok.',
    ],
    relatedGuideStepId: 'driver-income-balance',
    professions: 'all',
  },
  {
    id: 'topic-debt',
    title: 'Catatan Hutang per Orang',
    summary: 'Memantau hutang awal, hutang baru, pembayaran, dan sisa per orang.',
    steps: [
      'Ketuk tombol Hutang di menu Input untuk melihat sisa hutang per orang atau menambah hutang awal.',
      'Saat berhutang baru atau membayar hutang, catat di Input dengan kategori Hutang Baru atau Bayar Hutang dan isi nama orangnya.',
      'Hutang baru dan pembayaran hutang tidak dihitung sebagai pendapatan kerja atau pengeluaran harian.',
    ],
    professions: 'all',
  },
  {
    id: 'topic-templates',
    title: 'Transaksi Cepat (Template)',
    summary: 'Menyimpan catatan rutin agar cukup 1 ketuk saja.',
    steps: [
      'Isi form transaksi seperti biasa (misal Bensin 50.000), lalu ketuk + Template sebelum menyimpan.',
      'Beri nama singkat, lalu simpan. Tombol template akan muncul di bagian atas form Input.',
    ],
    professions: 'all',
  },
  {
    id: 'topic-driver-session',
    title: 'Sesi Kerja & Pengingat Service (Driver)',
    summary: 'Mencatat jam kerja, KM tempuh, dan pengingat ganti oli/service.',
    steps: [
      'Ketuk Sesi Kerja di kotak Mode Driver untuk mengisi tanggal, jam mulai/selesai (boleh lewat tengah malam), KM, dan target pendapatan sesi.',
      'Anda bisa menautkan transaksi pemasukan/pengeluaran ke sesi kerja tersebut.',
      'Buka Service KM untuk mencatat interval ganti oli/service. Jika sudah servis, tekan Sudah Diservis.',
    ],
    relatedGuideStepId: 'driver-session',
    professions: ['driver'],
  },
  {
    id: 'topic-driver-cash-trip',
    title: 'Trip Dibayar Tunai (Driver)',
    summary: 'Mencatat orderan tunai yang memotong saldo aplikasi.',
    steps: [
      'Ketuk Trip Tunai di kotak Mode Driver.',
      'Masukkan total bayar pelanggan (T), bagian driver (B), bonus, dan tip.',
      'Pilih saldo cash, saldo pendapatan, dan saldo potongan. Kekurangan saldo potongan otomatis ditutup dari saldo pendapatan.',
    ],
    relatedGuideStepId: 'driver-cash-trip',
    professions: ['driver'],
  },
  {
    id: 'topic-backup',
    title: 'Backup, Restore & Penggunaan Offline',
    summary: 'Menjaga data tetap aman di HP Anda tanpa internet.',
    steps: [
      'Buka menu Setting → Data & Cadangan, lalu ketuk Backup JSON secara berkala (disarankan tiap 7 hari).',
      'Untuk memindahkan data ke HP baru, pilih Restore JSON lalu pilih file backup Anda.',
      'Aplikasi ini bisa dipasang ke layar utama HP dan berjalan penuh tanpa koneksi internet.',
    ],
    professions: 'all',
  },
];

export function getGuideStepsForProfession(
  professionId: string
): GuideStepConfig[] {
  const normalized = professionId === 'supir' ? 'driver' : professionId;
  return INTERACTIVE_GUIDE_STEPS.filter(
    (s) =>
      s.professions === 'all' ||
      s.professions.includes(normalized as 'pekerja' | 'driver' | 'umum')
  );
}

export function getGuideTopicsForProfession(
  professionId: string
): GuideTopicConfig[] {
  const normalized = professionId === 'supir' ? 'driver' : professionId;
  return GUIDE_TOPICS.filter(
    (t) =>
      t.professions === 'all' ||
      t.professions.includes(normalized as 'pekerja' | 'driver' | 'umum')
  );
}
