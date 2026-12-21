import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Briefcase,
  Check,
  Landmark,
  Plus,
  Smartphone,
  Trash2,
  Truck,
  User,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { PROFESSIONS } from '../config/professions';
import { completeOnboarding, type OnboardingAccountDraft } from '../db/database';
import type { AccountType } from '../types/finance';
import { formatNumberInput, formatRupiah, parseRupiahInput } from '../utils/currency';

const ACCOUNT_TYPE_OPTIONS: { type: AccountType; label: string; placeholder: string; icon: typeof Wallet }[] = [
  { type: 'cash', label: 'Tunai', placeholder: 'Dompet Tunai', icon: Banknote },
  { type: 'bank', label: 'Rekening', placeholder: 'BCA / BRI / Mandiri', icon: Landmark },
  { type: 'ewallet', label: 'E-Wallet', placeholder: 'GoPay / DANA / OVO', icon: Smartphone },
];

function ProfessionIcon({ icon, className }: { icon: string; className?: string }) {
  switch (icon) {
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'truck':
      return <Truck className={className} />;
    default:
      return <User className={className} />;
  }
}

export function OnboardingWizard() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [userName, setUserName] = useState('');
  const [professionId, setProfessionId] = useState('pekerja');
  const [accounts, setAccounts] = useState<OnboardingAccountDraft[]>([
    { name: 'Tunai', type: 'cash', initialBalance: 0 },
  ]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleNextStep1 = () => {
    if (!userName.trim()) {
      setError('Masukkan nama panggilan Anda terlebih dahulu.');
      return;
    }
    setError('');
    setStep(2);
  };

  const handleAddAccount = () => {
    setAccounts((prev) => [
      ...prev,
      { name: '', type: 'bank', initialBalance: 0 },
    ]);
  };

  const handleRemoveAccount = (index: number) => {
    if (accounts.length <= 1) return;
    setAccounts((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateAccount = (
    index: number,
    patch: Partial<OnboardingAccountDraft>
  ) => {
    setAccounts((prev) =>
      prev.map((acc, i) => (i === index ? { ...acc, ...patch } : acc))
    );
  };

  const handleFinish = async () => {
    const validAccounts = accounts.map((acc) => ({
      ...acc,
      name: acc.name.trim(),
    }));

    if (validAccounts.some((acc) => !acc.name)) {
      setError('Semua saldo harus memiliki nama (contoh: Tunai, BRI, GoPay).');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await completeOnboarding({
        userName: userName.trim(),
        professionId,
        accounts: validAccounts,
      });
      localStorage.setItem('ck_guide_pending_new_user', '1');
      localStorage.setItem('ck_guide_offered', '1');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan data onboarding.'
      );
      setSaving(false);
    }
  };

  const totalInitial = accounts.reduce((sum, a) => sum + a.initialBalance, 0);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 sm:p-8">
        {/* Progress bar */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                Catatan Keuangan
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Langkah {step} dari 3
              </p>
            </div>
          </div>
          <div className="flex gap-1.5">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`h-2 w-8 rounded-full transition-colors ${
                  s <= step
                    ? 'bg-teal-600'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step 1: Nama */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                Halo! Siapa nama Anda?
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Semua data disimpan aman secara lokal di perangkat Anda. Tanpa login dan tanpa internet.
              </p>
            </div>

            <div>
              <label
                htmlFor="onboarding-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2"
              >
                Nama Panggilan
              </label>
              <input
                id="onboarding-name"
                type="text"
                autoFocus
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleNextStep1();
                }}
                placeholder="Masukkan Nama"
                className="w-full px-4 py-3.5 text-base rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            {error && (
              <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleNextStep1}
              className="w-full py-3.5 px-5 rounded-2xl bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white font-semibold text-base flex items-center justify-center gap-2 transition"
            >
              Lanjut
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Step 2: Profesi */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                Pilih Profesi Anda
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Menentukan kategori bawaan dan fitur tambahan yang sesuai.
              </p>
            </div>

            <div className="space-y-3">
              {PROFESSIONS.map((prof) => {
                const selected = professionId === prof.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => setProfessionId(prof.id)}
                    className={`w-full text-left p-4 rounded-2xl border-2 transition flex items-start gap-4 ${
                      selected
                        ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <ProfessionIcon icon={prof.icon} className="w-6 h-6" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-base text-slate-900 dark:text-white">
                          {prof.label}
                        </span>
                        {prof.features.driverMode && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                            Mode Driver
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                        {prof.shortDesc}
                      </p>
                      {selected && (
                        <div className="mt-2.5 flex flex-wrap gap-1">
                          {prof.defaultCategories.slice(0, 7).map((cat) => (
                            <span
                              key={`${cat.type}-${cat.name}`}
                              className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 text-slate-600 dark:text-slate-300"
                            >
                              {cat.name}
                            </span>
                          ))}
                          {prof.defaultCategories.length > 7 && (
                            <span className="text-[10px] font-medium px-2 py-0.5 text-teal-700 dark:text-teal-300">
                              +{prof.defaultCategories.length - 7} lainnya
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-5 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex-1 py-3.5 px-5 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-base flex items-center justify-center gap-2 transition"
              >
                Lanjut
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Saldo Awal */}
        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                Atur Saldo Awal
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Tambahkan dompet tunai, rekening bank, atau e-wallet yang Anda gunakan.
              </p>
            </div>

            <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
              {accounts.map((acc, index) => (
                <div
                  key={index}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex gap-1.5 flex-wrap">
                      {ACCOUNT_TYPE_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = acc.type === opt.type;
                        return (
                          <button
                            key={opt.type}
                            type="button"
                            onClick={() =>
                              handleUpdateAccount(index, { type: opt.type })
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                              active
                                ? 'bg-teal-600 text-white'
                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {accounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveAccount(index)}
                        aria-label="Hapus saldo"
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={acc.name}
                      onChange={(e) =>
                        handleUpdateAccount(index, { name: e.target.value })
                      }
                      placeholder={
                        ACCOUNT_TYPE_OPTIONS.find((o) => o.type === acc.type)
                          ?.placeholder ?? 'Nama Saldo'
                      }
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                        Rp
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={formatNumberInput(acc.initialBalance)}
                        onChange={(e) =>
                          handleUpdateAccount(index, {
                            initialBalance: parseRupiahInput(e.target.value),
                          })
                        }
                        placeholder="0"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleAddAccount}
              className="w-full py-2.5 px-4 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-500 hover:text-teal-600 font-semibold text-sm flex items-center justify-center gap-2 transition"
            >
              <Plus className="w-4 h-4" />
              Tambah Saldo Lain (Rekening / E-Wallet)
            </button>

            <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900">
              <span className="text-sm font-medium text-teal-800 dark:text-teal-200">
                Total Saldo Awal
              </span>
              <span className="text-lg font-bold text-teal-700 dark:text-teal-300">
                {formatRupiah(totalInitial)}
              </span>
            </div>

            {error && (
              <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">
                {error}
              </p>
            )}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={saving}
                className="px-5 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali
              </button>
              <button
                type="button"
                onClick={handleFinish}
                disabled={saving}
                className="flex-1 py-3.5 px-5 rounded-2xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold text-base flex items-center justify-center gap-2 transition"
              >
                <Check className="w-5 h-5" />
                {saving ? 'Menyimpan...' : 'Mulai Catat'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
