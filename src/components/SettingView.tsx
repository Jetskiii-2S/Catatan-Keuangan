import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  HardDrive,
  Monitor,
  Moon,
  Pencil,
  Plus,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getProfessionById, PROFESSIONS } from '../config/professions';
import { getGuideTopicsForProfession } from '../config/userGuide';
import { db } from '../db/database';
import type {
  Account,
  AccountType,
  AppSettings,
  Category,
  TargetItem,
  ThemeMode,
  Transaction,
} from '../types/finance';
import {
  clearAllAppData,
  exportBackupPayload,
  exportTransactionsToCsv,
  restoreBackupPayload,
  validateBackupPayload,
  type BackupPayload,
  type BackupSummary,
} from '../utils/backup';
import {
  convertLegacyCatatanKerjaBackup,
  isLegacyCatatanKerjaBackup,
} from '../utils/legacyImport';
import { formatNumberInput, formatRupiah, parseRupiahInput } from '../utils/currency';
import { formatTransactionTime } from '../utils/datetime';

interface SettingViewProps {
  settings: AppSettings;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  targetItems: TargetItem[];
  theme: ThemeMode;
  onSetTheme: (mode: ThemeMode) => void;
  onStartGuide?: (stepId?: string) => void;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const COLOR_PRESETS = [
  '#059669',
  '#0d9488',
  '#0284c7',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#dc2626',
  '#ea580c',
  '#ca8a04',
  '#475569',
];

function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function SettingView({
  settings,
  accounts,
  categories,
  transactions,
  targetItems,
  theme,
  onSetTheme,
  onStartGuide,
}: SettingViewProps) {
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>(null);
  const guideTopics = useMemo(
    () => getGuideTopicsForProfession(settings.professionId),
    [settings.professionId]
  );
  // Profil (null berarti mengikuti nilai settings terkini)
  const [draftUserName, setDraftUserName] = useState<string | null>(null);
  const [draftProfessionId, setDraftProfessionId] = useState<string | null>(null);
  const userName = draftUserName ?? settings.userName;
  const professionId = draftProfessionId ?? settings.professionId;
  const setUserName = (val: string) => setDraftUserName(val);
  const setProfessionId = (val: string) => setDraftProfessionId(val);
  const [profileNotice, setProfileNotice] = useState('');
  const [mountedAt] = useState(() => Date.now());

  // Kelola Saldo
  const [editingAccountId, setEditingAccountId] = useState<number | null>(null);
  const [editAccountName, setEditAccountName] = useState('');
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<AccountType>('bank');
  const [newAccBalance, setNewAccBalance] = useState(0);

  // Kelola Kategori
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatWorkIncome, setEditCatWorkIncome] = useState(true);
  const [editCatAlloc, setEditCatAlloc] = useState(true);
  const [catError, setCatError] = useState('');
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'income' | 'expense'>('expense');
  const [newCatColor, setNewCatColor] = useState('#0d9488');
  const [newCatWorkIncome, setNewCatWorkIncome] = useState(true);
  const [newCatAlloc, setNewCatAlloc] = useState(true);

  // Backup / Restore / Storage / Reset
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [restoreCandidate, setRestoreCandidate] = useState<{
    payload: BackupPayload;
    summary: BackupSummary;
  } | null>(null);
  const [dataError, setDataError] = useState('');
  const [dataNotice, setDataNotice] = useState('');
  const [restoring, setRestoring] = useState(false);

  const [persistedStorage, setPersistedStorage] = useState<boolean | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  // PWA install prompt
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (navigator.storage?.persisted) {
      navigator.storage
        .persisted()
        .then((res) => setPersistedStorage(res))
        .catch(() => setPersistedStorage(null));
    }
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Hitung pemakaian akun & kategori di transaksi
  const usedAccountIds = useMemo(() => {
    const set = new Set<number>();
    for (const tx of transactions) {
      set.add(tx.accountId);
      if (tx.toAccountId !== undefined) set.add(tx.toAccountId);
    }
    return set;
  }, [transactions]);

  const usedCategoryIds = useMemo(() => {
    const set = new Set<number>();
    for (const tx of transactions) {
      if (tx.categoryId !== undefined) set.add(tx.categoryId);
    }
    return set;
  }, [transactions]);

  const needsBackupReminder = useMemo(() => {
    if (!settings.lastBackupAt) {
      return transactions.length > 0;
    }
    return mountedAt - settings.lastBackupAt > SEVEN_DAYS_MS;
  }, [mountedAt, settings.lastBackupAt, transactions.length]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim()) return;

    const profChanged = professionId !== settings.professionId;
    await db.transaction('rw', [db.appSettings, db.categories], async () => {
      await db.appSettings.update('default', {
        userName: userName.trim(),
        professionId,
      });

      // Jika ganti profesi, tambahkan kategori bawaan profesi baru yang belum ada (tanpa menghapus data lama)
      if (profChanged) {
        const newProf = getProfessionById(professionId);
        const existingCats = await db.categories.toArray();
        const existingKeys = new Set(
          existingCats.map((c) => `${c.type}:${c.name.trim().toLowerCase()}`)
        );
        const missing = newProf.defaultCategories.filter(
          (c) => !existingKeys.has(`${c.type}:${c.name.trim().toLowerCase()}`)
        );
        if (missing.length > 0) {
          const baseOrder = existingCats.reduce(
            (m, c) => Math.max(m, c.sortOrder ?? 0),
            0
          );
          await db.categories.bulkAdd(
            missing.map((c, idx) => ({
              ...c,
              sortOrder: baseOrder + idx + 1,
              isDefault: true,
              isHidden: false,
            }))
          );
        }
      }
    });

    setDraftUserName(null);
    setDraftProfessionId(null);
    setProfileNotice('Profil & profesi tersimpan. Data lama tetap aman.');
    setTimeout(() => setProfileNotice(''), 3000);
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccName.trim()) return;
    await db.accounts.add({
      name: newAccName.trim(),
      type: newAccType,
      initialBalance: Math.trunc(newAccBalance),
      isHidden: false,
      sortOrder: accounts.length + 1,
      createdAt: Date.now(),
    });
    setNewAccName('');
    setNewAccBalance(0);
    setShowAddAccount(false);
  };

  const handleSaveAccountName = async (id: number) => {
    if (!editAccountName.trim()) return;
    await db.accounts.update(id, { name: editAccountName.trim() });
    setEditingAccountId(null);
  };

  const handleToggleAccountHidden = async (acc: Account) => {
    if (acc.id === undefined) return;
    await db.accounts.update(acc.id, { isHidden: !acc.isHidden });
  };

  const handleDeleteAccount = async (acc: Account) => {
    if (acc.id === undefined || usedAccountIds.has(acc.id)) return;
    await db.accounts.delete(acc.id);
  };

  const sortedCategories = useMemo(() => {
    return [...categories].sort((a, b) => {
      if (a.type !== b.type) return a.type === 'income' ? -1 : 1;
      return (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || (a.id ?? 0) - (b.id ?? 0);
    });
  }, [categories]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatError('');
    const trimmed = newCatName.trim();
    if (!trimmed) {
      setCatError('Nama kategori tidak boleh kosong.');
      return;
    }
    const dup = categories.some(
      (c) =>
        c.type === newCatType &&
        c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (dup) {
      setCatError('Nama kategori sudah ada pada jenis yang sama.');
      return;
    }
    const maxOrder = categories
      .filter((c) => c.type === newCatType)
      .reduce((m, c) => Math.max(m, c.sortOrder ?? 0), 0);

    await db.categories.add({
      name: trimmed,
      type: newCatType,
      icon: 'tag',
      color: newCatColor,
      sortOrder: maxOrder + 1,
      isWorkIncome: newCatType === 'income' ? newCatWorkIncome : undefined,
      includeInAllocation: newCatType === 'income' ? newCatAlloc : undefined,
      isDefault: false,
      isHidden: false,
    });
    setNewCatName('');
    setNewCatWorkIncome(true);
    setNewCatAlloc(true);
    setShowAddCategory(false);
  };

  const handleSaveCategoryEdit = async (cat: Category) => {
    if (cat.id === undefined) return;
    setCatError('');
    const trimmed = editCatName.trim();
    if (!trimmed) {
      setCatError('Nama kategori tidak boleh kosong.');
      return;
    }
    const dup = categories.some(
      (c) =>
        c.id !== cat.id &&
        c.type === cat.type &&
        c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (dup) {
      setCatError('Nama kategori sudah ada pada jenis yang sama.');
      return;
    }
    await db.categories.update(cat.id, {
      name: trimmed,
      ...(cat.type === 'income'
        ? {
            isWorkIncome: editCatWorkIncome,
            includeInAllocation: editCatAlloc,
          }
        : {}),
    });
    setEditingCatId(null);
  };

  const handleMoveCategory = async (cat: Category, dir: -1 | 1) => {
    const sameType = sortedCategories.filter((c) => c.type === cat.type);
    const idx = sameType.findIndex((c) => c.id === cat.id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sameType.length) return;
    const copy = [...sameType];
    [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
    await db.transaction('rw', db.categories, async () => {
      for (let i = 0; i < copy.length; i++) {
        if (copy[i].id !== undefined) {
          await db.categories.update(copy[i].id!, { sortOrder: i + 1 });
        }
      }
    });
  };

  const handleToggleCatHidden = async (cat: Category) => {
    if (cat.id === undefined) return;
    await db.categories.update(cat.id, { isHidden: !cat.isHidden });
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (cat.id === undefined || usedCategoryIds.has(cat.id)) return;
    await db.categories.delete(cat.id);
  };

  const handleDownloadBackup = async () => {
    setDataError('');
    const payload = await exportBackupPayload();
    const dateStr = new Date(payload.exportedAt).toISOString().slice(0, 10);
    downloadTextFile(
      JSON.stringify(payload, null, 2),
      `catatan-keuangan-backup-${dateStr}.json`,
      'application/json'
    );
    setDataNotice('Backup JSON berhasil diunduh.');
    setTimeout(() => setDataNotice(''), 3000);
  };

  const handleSelectRestoreFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setDataError('');
    setDataNotice('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);

      if (isLegacyCatatanKerjaBackup(parsed)) {
        const converted = convertLegacyCatatanKerjaBackup(parsed);
        setRestoreCandidate({
          payload: converted.payload,
          summary: converted.summary,
        });
        return;
      }

      const validation = validateBackupPayload(parsed);
      if (validation.valid === false) {
        setDataError(validation.error);
        return;
      }
      setRestoreCandidate({
        payload: validation.payload,
        summary: validation.summary,
      });
    } catch {
      setDataError('File gagal dibaca atau bukan JSON yang valid. Data lama tidak diubah.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreCandidate) return;
    setRestoring(true);
    setDataError('');
    try {
      await restoreBackupPayload(restoreCandidate.payload);
      setRestoreCandidate(null);
      setDataNotice('Data berhasil dipulihkan dari file backup.');
      setTimeout(() => setDataNotice(''), 3500);
    } catch (err) {
      setDataError(
        err instanceof Error
          ? `Restore gagal (${err.message}). Data lama tetap aman.`
          : 'Restore gagal. Data lama tetap aman.'
      );
      setRestoreCandidate(null);
    } finally {
      setRestoring(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportTransactionsToCsv(
      transactions,
      accounts,
      categories,
      targetItems
    );
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      csv,
      `catatan-keuangan-transaksi-${dateStr}.csv`,
      'text/csv;charset=utf-8'
    );
    setDataNotice('File CSV transaksi berhasil diunduh.');
    setTimeout(() => setDataNotice(''), 3000);
  };

  const handleRequestPersist = async () => {
    if (!navigator.storage?.persist) {
      setDataError('Browser ini tidak mendukung API penyimpanan persisten.');
      return;
    }
    const granted = await navigator.storage.persist();
    setPersistedStorage(granted);
    if (granted) {
      setDataNotice('Penyimpanan persisten aktif. Data lebih aman dari pembersihan otomatis browser.');
    } else {
      setDataError('Browser belum mengizinkan penyimpanan persisten saat ini (coba pasang aplikasi ke layar utama).');
    }
  };

  const handleConfirmResetAll = async () => {
    if (resetConfirmText.trim().toUpperCase() !== 'HAPUS') return;
    setResetting(true);
    try {
      await clearAllAppData();
      setShowResetModal(false);
      setResetConfirmText('');
    } finally {
      setResetting(false);
    }
  };

  const handleTriggerInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <div className="space-y-6">
      {/* Pengingat Backup > 7 hari */}
      {needsBackupReminder && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              <p className="font-bold">Pengingat Backup Data</p>
              <p className="mt-0.5">
                {settings.lastBackupAt
                  ? `Terakhir backup: ${formatTransactionTime(settings.lastBackupAt)} (lebih dari 7 hari lalu).`
                  : 'Anda belum pernah membuat backup JSON. Simpan cadangan secara berkala agar data aman.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
          >
            Backup
          </button>
        </div>
      )}

      {/* 1. Profil & Profesi */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
      >
        <h2 className="font-bold text-base text-slate-900 dark:text-white">
          Profil &amp; Profesi
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Nama Panggilan
            </label>
            <input
              type="text"
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Profesi
            </label>
            <select
              value={professionId}
              onChange={(e) => setProfessionId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {PROFESSIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {profileNotice && (
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <Check className="w-4 h-4" />
            {profileNotice}
          </p>
        )}
        <button
          type="submit"
          className="px-5 py-2.5 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition"
        >
          Simpan Profil
        </button>
      </form>

      {/* 2. Tema Tampilan */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">
          Tema Tampilan
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'light' as ThemeMode, label: 'Terang', icon: Sun },
            { id: 'dark' as ThemeMode, label: 'Gelap', icon: Moon },
            { id: 'system' as ThemeMode, label: 'Perangkat', icon: Monitor },
          ].map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSetTheme(opt.id)}
                className={`py-3 px-3 rounded-2xl text-xs sm:text-sm font-semibold flex flex-col sm:flex-row items-center justify-center gap-1.5 border transition ${
                  active
                    ? 'border-teal-600 bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="w-4 h-4" />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Kelola Saldo */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-base text-slate-900 dark:text-white">
            Kelola Saldo
          </h2>
          <button
            type="button"
            onClick={() => setShowAddAccount((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Tambah Saldo
          </button>
        </div>

        {showAddAccount && (
          <form
            onSubmit={handleAddAccount}
            className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={newAccType}
                onChange={(e) => setNewAccType(e.target.value as AccountType)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              >
                <option value="cash">Tunai</option>
                <option value="bank">Rekening</option>
                <option value="ewallet">E-Wallet</option>
              </select>
              <input
                type="text"
                value={newAccName}
                onChange={(e) => setNewAccName(e.target.value)}
                placeholder="Nama saldo"
                className="px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberInput(newAccBalance)}
                onChange={(e) => setNewAccBalance(parseRupiahInput(e.target.value))}
                placeholder="Saldo awal (Rp)"
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddAccount(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-500"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-semibold"
              >
                Simpan
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          {accounts.map((acc) => {
            const hasTx = acc.id !== undefined && usedAccountIds.has(acc.id);
            const isEditing = editingAccountId === acc.id;
            return (
              <div
                key={acc.id}
                className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                  acc.isHidden
                    ? 'bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 opacity-70'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editAccountName}
                        onChange={(e) => setEditAccountName(e.target.value)}
                        className="px-2.5 py-1 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => acc.id !== undefined && handleSaveAccountName(acc.id)}
                        className="p-1.5 rounded-lg bg-teal-600 text-white"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingAccountId(null)}
                        className="p-1.5 rounded-lg text-slate-400"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {acc.name}{' '}
                        {acc.isHidden && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                            Diarsipkan
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Saldo awal: {formatRupiah(acc.initialBalance)}
                        {hasTx ? ' · Dipakai transaksi' : ''}
                      </p>
                    </>
                  )}
                </div>

                {!isEditing && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAccountId(acc.id ?? null);
                        setEditAccountName(acc.name);
                      }}
                      title="Ubah nama"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleAccountHidden(acc)}
                      title={acc.isHidden ? 'Tampilkan' : 'Sembunyikan / Arsipkan'}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600"
                    >
                      {acc.isHidden ? (
                        <Eye className="w-4 h-4" />
                      ) : (
                        <EyeOff className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAccount(acc)}
                      disabled={hasTx}
                      title={
                        hasTx
                          ? 'Saldo punya transaksi tidak boleh dihapus, arsipkan saja'
                          : 'Hapus saldo'
                      }
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-25 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Kelola Kategori */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-base text-slate-900 dark:text-white">
            Kelola Kategori
          </h2>
          <button
            type="button"
            onClick={() => setShowAddCategory((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Tambah Kategori
          </button>
        </div>

        {showAddCategory && (
          <form
            onSubmit={handleAddCategory}
            className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={newCatType}
                onChange={(e) =>
                  setNewCatType(e.target.value as 'income' | 'expense')
                }
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              >
                <option value="expense">Pengeluaran</option>
                <option value="income">Pemasukan</option>
              </select>
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nama kategori"
                className="px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewCatColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${
                    newCatColor === c
                      ? 'border-slate-900 dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            {newCatType === 'income' && (
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 pt-1">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newCatWorkIncome}
                    onChange={(e) => setNewCatWorkIncome(e.target.checked)}
                    className="mt-0.5 rounded accent-teal-600"
                  />
                  <span>
                    <strong>Pendapatan kerja?</strong> — Dihitung sebagai penghasilan kerja di Summary.
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newCatAlloc}
                    onChange={(e) => setNewCatAlloc(e.target.checked)}
                    className="mt-0.5 rounded accent-teal-600"
                  />
                  <span>
                    <strong>Ikut alokasi Target?</strong> — Otomatis dibagi ke kelompok prioritas.
                  </span>
                </label>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddCategory(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-500"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-semibold"
              >
                Simpan
              </button>
            </div>
          </form>
        )}

        {catError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {catError}
          </p>
        )}

        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
          {sortedCategories.map((cat) => {
            const hasTx = cat.id !== undefined && usedCategoryIds.has(cat.id);
            const isEditing = editingCatId === cat.id;
            const sameTypeList = sortedCategories.filter((c) => c.type === cat.type);
            const posInType = sameTypeList.findIndex((c) => c.id === cat.id);
            return (
              <div
                key={cat.id}
                className={`p-3 rounded-2xl border flex items-start justify-between gap-2 ${
                  cat.isHidden
                    ? 'bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 opacity-70'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span
                    className="w-3 h-3 rounded-full shrink-0 mt-1.5"
                    style={{ backgroundColor: cat.color }}
                  />
                  {isEditing ? (
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editCatName}
                          onChange={(e) => setEditCatName(e.target.value)}
                          className="flex-1 min-w-0 px-2.5 py-1 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCategoryEdit(cat)}
                          className="p-1.5 rounded-lg bg-teal-600 text-white"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(null);
                            setCatError('');
                          }}
                          className="p-1.5 rounded-lg text-slate-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {cat.type === 'income' && (
                        <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editCatWorkIncome}
                              onChange={(e) => setEditCatWorkIncome(e.target.checked)}
                              className="rounded accent-teal-600"
                            />
                            <span>Pendapatan kerja?</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editCatAlloc}
                              onChange={(e) => setEditCatAlloc(e.target.checked)}
                              className="rounded accent-teal-600"
                            />
                            <span>Ikut alokasi Target? (berlaku untuk transaksi berikutnya)</span>
                          </label>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">{cat.name}</span>
                        {cat.systemRole && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                            Sistem
                          </span>
                        )}
                        {cat.isHidden && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                            Diarsipkan
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {cat.type === 'income'
                          ? `Pemasukan · ${cat.isWorkIncome !== false ? 'Kerja' : 'Non-kerja'} · ${cat.includeInAllocation !== false ? 'Ikut alokasi' : 'Tanpa alokasi'}`
                          : 'Pengeluaran'}
                        {hasTx ? ' · Dipakai transaksi' : ''}
                      </p>
                    </div>
                  )}
                </div>

                {!isEditing && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveCategory(cat, -1)}
                      disabled={posInType <= 0}
                      title="Naikkan urutan"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 disabled:opacity-25"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveCategory(cat, 1)}
                      disabled={posInType >= sameTypeList.length - 1}
                      title="Turunkan urutan"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 disabled:opacity-25"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCatError('');
                        setEditingCatId(cat.id ?? null);
                        setEditCatName(cat.name);
                        setEditCatWorkIncome(cat.isWorkIncome !== false);
                        setEditCatAlloc(cat.includeInAllocation !== false);
                      }}
                      title="Ubah nama & pengaturan"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleCatHidden(cat)}
                      title={cat.isHidden ? 'Tampilkan' : 'Sembunyikan / Arsipkan'}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600"
                    >
                      {cat.isHidden ? (
                        <Eye className="w-4 h-4" />
                      ) : (
                        <Archive className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat)}
                      disabled={hasTx}
                      title={
                        hasTx
                          ? 'Kategori dipakai transaksi, arsipkan saja'
                          : 'Hapus kategori'
                      }
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-25 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Backup, Restore, Export CSV, Penyimpanan Persisten, Hapus Data */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h2 className="font-bold text-base text-slate-900 dark:text-white">
            Data &amp; Cadangan
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {settings.lastBackupAt
              ? `Backup terakhir: ${formatTransactionTime(settings.lastBackupAt)}`
              : 'Belum ada riwayat backup.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="py-3 px-4 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <Download className="w-4 h-4" />
            Backup JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="py-3 px-4 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <Upload className="w-4 h-4" />
            Restore JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleSelectRestoreFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleExportCsv}
            className="py-3 px-4 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export CSV
          </button>
        </div>

        {/* Penyimpanan Persisten */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {persistedStorage ? (
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <HardDrive className="w-5 h-5 text-slate-500 shrink-0" />
            )}
            <div className="text-xs">
              <p className="font-bold text-slate-800 dark:text-slate-200">
                Penyimpanan Persisten:{' '}
                {persistedStorage === true
                  ? 'Aktif (Dilindungi)'
                  : persistedStorage === false
                    ? 'Belum Aktif'
                    : 'Tidak Diketahui'}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                Mencegah browser menghapus data IndexedDB otomatis saat memori penuh.
              </p>
            </div>
          </div>
          {persistedStorage !== true && (
            <button
              type="button"
              onClick={handleRequestPersist}
              className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold"
            >
              Minta Izin
            </button>
          )}
        </div>

        {dataError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {dataError}
          </p>
        )}
        {dataNotice && (
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <Check className="w-4 h-4" />
            {dataNotice}
          </p>
        )}

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setResetConfirmText('');
              setShowResetModal(true);
            }}
            className="w-full py-3 px-4 rounded-2xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <Trash2 className="w-4 h-4" />
            Hapus Semua Data
          </button>
        </div>
      </div>

      {/* 6. Panduan Penggunaan */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-teal-600" />
            Panduan Penggunaan
          </h2>
          {onStartGuide && (
            <button
              type="button"
              onClick={() => onStartGuide()}
              className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
            >
              Mulai Panduan Interaktif
            </button>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Pilih topik untuk dibaca kapan saja atau ulangi panduan interaktif (tidak mengubah data lama).
        </p>

        <div className="space-y-2">
          {guideTopics.map((topic) => {
            const isOpen = expandedTopicId === topic.id;
            return (
              <div
                key={topic.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedTopicId((prev) =>
                      prev === topic.id ? null : topic.id
                    )
                  }
                  className="w-full p-3.5 text-left flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {topic.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {topic.summary}
                    </p>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                    <ol className="list-decimal list-inside space-y-1 text-xs text-slate-700 dark:text-slate-300">
                      {topic.steps.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ol>
                    {topic.relatedGuideStepId && onStartGuide && (
                      <button
                        type="button"
                        onClick={() => onStartGuide(topic.relatedGuideStepId)}
                        className="px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-xs font-semibold"
                      >
                        Ulangi Panduan Interaktif Topik Ini
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 7. Panduan Pasang ke Layar Utama (PWA) */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-teal-600" />
            Pasang ke Layar Utama (Offline PWA)
          </h2>
          {installPrompt && (
            <button
              type="button"
              onClick={handleTriggerInstall}
              className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
            >
              Pasang Aplikasi
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white">
              Android (Google Chrome)
            </p>
            <ol className="list-decimal list-inside space-y-1">
              <li>Ketuk ikon menu titik tiga (⋮) di kanan atas.</li>
              <li>Pilih <strong>Tambahkan ke layar utama</strong> atau <strong>Install app</strong>.</li>
              <li>Ketuk <strong>Pasang</strong> untuk menggunakan offline.</li>
            </ol>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white">
              iPhone / iPad (Safari)
            </p>
            <ol className="list-decimal list-inside space-y-1">
              <li>Ketuk ikon <strong>Bagikan (Share)</strong> di bilah Safari.</li>
              <li>Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong>.</li>
              <li>Ketuk <strong>Tambah</strong> di pojok kanan atas.</li>
            </ol>
          </div>
        </div>
      </div>

      {/* Modal Konfirmasi Restore JSON */}
      {restoreCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 space-y-4 border border-slate-200 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Konfirmasi Restore Backup
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Data saat ini akan diganti dengan isi file backup berikut:
            </p>
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 text-xs space-y-1 text-slate-700 dark:text-slate-200">
              <p>Nama Profil: <strong>{restoreCandidate.summary.userName}</strong></p>
              <p>Waktu Backup: <strong>{formatTransactionTime(restoreCandidate.summary.exportedAt)}</strong></p>
              <p>Versi Skema: <strong>v{restoreCandidate.summary.schemaVersion}</strong></p>
              <p>
                Isi: <strong>{restoreCandidate.summary.accountCount}</strong> saldo,{' '}
                <strong>{restoreCandidate.summary.categoryCount}</strong> kategori,{' '}
                <strong>{restoreCandidate.summary.transactionCount}</strong> transaksi,{' '}
                <strong>{restoreCandidate.summary.targetItemCount}</strong> item target
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setRestoreCandidate(null)}
                disabled={restoring}
                className="flex-1 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                disabled={restoring}
                className="flex-1 py-2.5 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
              >
                {restoring ? 'Memulihkan...' : 'Timpa & Restore'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Hapus Semua Data (Konfirmasi 2 Langkah) */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 space-y-4 border border-slate-200 dark:border-slate-800">
            <h3 className="text-lg font-bold text-rose-600 dark:text-rose-400">
              Hapus Semua Data Permanen?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Langkah 1: Seluruh saldo, transaksi, target, dan pengaturan akan dihapus permanen. Pastikan Anda sudah mengunduh <strong>Backup JSON</strong> jika masih membutuhkannya.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                Langkah 2: Ketik <strong>HAPUS</strong> untuk melanjutkan
              </label>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="Ketik HAPUS"
                className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-rose-300 dark:border-rose-800 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                disabled={resetting}
                className="flex-1 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmResetAll}
                disabled={
                  resetting || resetConfirmText.trim().toUpperCase() !== 'HAPUS'
                }
                className="flex-1 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-sm font-semibold"
              >
                {resetting ? 'Menghapus...' : 'Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
