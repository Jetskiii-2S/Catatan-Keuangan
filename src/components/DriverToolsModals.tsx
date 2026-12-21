import {
  AlertTriangle,
  Car,
  Check,
  Clock,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { syncAllocationsInDb } from '../db/allocationSync';
import { db } from '../db/database';
import type {
  Account,
  Category,
  PriorityGroup,
  ServiceReminder,
  Transaction,
  WorkSession,
  WorkSessionType,
} from '../types/finance';
import { buildAllocationSnapshot } from '../utils/allocation';
import { calculateAllAccountBalances } from '../utils/balance';
import {
  formatNumberInput,
  formatRupiah,
  parseRupiahInput,
} from '../utils/currency';
import {
  buildCashTripPlan,
  computeServiceReminderStatuses,
  computeSessionDurationMinutes,
  computeTotalSessionKm,
} from '../utils/driver';
import { toLocalDateInputValue } from '../utils/summary';

/* -------------------------------------------------------------------------- */
/*                              1. SESI KERJA                                 */
/* -------------------------------------------------------------------------- */

interface WorkSessionModalProps {
  sessions: WorkSession[];
  onClose: () => void;
}

export function WorkSessionModal({ sessions, onClose }: WorkSessionModalProps) {
  const [date, setDate] = useState(() => toLocalDateInputValue(Date.now()));
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('17:00');
  const [sessionType, setSessionType] = useState<WorkSessionType>('grabcar');
  const [kmStart, setKmStart] = useState<string>('');
  const [kmEnd, setKmEnd] = useState<string>('');
  const [targetAmount, setTargetAmount] = useState<number>(0);
  const [customerName, setCustomerName] = useState('');
  const [destination, setDestination] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const durationMins = computeSessionDurationMinutes(startTime, endTime);
  const durHours = Math.floor(durationMins / 60);
  const durRemMins = durationMins % 60;

  const sortedSessions = useMemo(
    () =>
      [...sessions].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
      ),
    [sessions]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const ks = kmStart.trim() ? Number(kmStart) : undefined;
    const ke = kmEnd.trim() ? Number(kmEnd) : undefined;
    if (ks !== undefined && ke !== undefined && ke < ks) {
      setError('KM akhir tidak boleh lebih kecil dari KM awal.');
      return;
    }

    await db.workSessions.add({
      date,
      startTime,
      endTime,
      sessionType,
      kmStart: ks,
      kmEnd: ke,
      targetAmount: targetAmount > 0 ? Math.trunc(targetAmount) : undefined,
      customerName:
        sessionType === 'private_driver' ? customerName.trim() : undefined,
      destination:
        sessionType === 'private_driver' ? destination.trim() : undefined,
      note: note.trim(),
      createdAt: Date.now(),
    });

    setKmStart('');
    setKmEnd('');
    setTargetAmount(0);
    setCustomerName('');
    setDestination('');
    setNote('');
  };

  const sessionLabel = (t: WorkSessionType) => {
    if (t === 'grabcar') return 'GrabCar';
    if (t === 'private_driver') return 'Private Driver';
    return 'Tidak Bekerja';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-600" />
            Sesi Kerja Driver
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSave}
          className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3"
        >
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['grabcar', 'GrabCar'],
                ['private_driver', 'Private Driver'],
                ['off', 'Tidak Bekerja'],
              ] as [WorkSessionType, string][]
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                onClick={() => setSessionType(t)}
                className={`py-2 px-2 rounded-xl text-xs font-semibold border transition ${
                  sessionType === t
                    ? 'border-amber-600 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Tanggal
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Mulai
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Selesai
              </label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Durasi: <strong>{durHours} jam {durRemMins} menit</strong> (mendukung lewat tengah malam)
          </p>

          {sessionType === 'private_driver' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Nama pelanggan..."
                className="px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Tujuan..."
                className="px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
          )}

          {sessionType !== 'off' && (
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={0}
                value={kmStart}
                onChange={(e) => setKmStart(e.target.value)}
                placeholder="KM Awal"
                className="px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <input
                type="number"
                min={0}
                value={kmEnd}
                onChange={(e) => setKmEnd(e.target.value)}
                placeholder="KM Akhir"
                className="px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberInput(targetAmount)}
                onChange={(e) => setTargetAmount(parseRupiahInput(e.target.value))}
                placeholder="Target Rp"
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
          )}

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Catatan sesi (opsional)..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          />

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
          >
            Simpan Sesi Kerja
          </button>
        </form>

        <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
          {sortedSessions.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-3">
              Belum ada sesi kerja tercatat.
            </p>
          ) : (
            sortedSessions.map((s) => {
              const dist =
                s.kmStart !== undefined && s.kmEnd !== undefined
                  ? Math.max(0, s.kmEnd - s.kmStart)
                  : null;
              return (
                <div
                  key={s.id}
                  className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white">
                      {s.date} · {sessionLabel(s.sessionType)}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {s.startTime} - {s.endTime}
                      {dist !== null ? ` · ${dist} km` : ''}
                      {s.targetAmount ? ` · Target ${formatRupiah(s.targetAmount)}` : ''}
                    </p>
                    {s.customerName && (
                      <p className="text-slate-600 dark:text-slate-300">
                        Pelanggan: {s.customerName}
                        {s.destination ? ` → ${s.destination}` : ''}
                      </p>
                    )}
                    {s.note && <p className="text-slate-400">{s.note}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => s.id !== undefined && db.workSessions.delete(s.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                            2. PENGINGAT SERVICE                            */
/* -------------------------------------------------------------------------- */

interface ServiceReminderModalProps {
  reminders: ServiceReminder[];
  sessions: WorkSession[];
  onClose: () => void;
}

export function ServiceReminderModal({
  reminders,
  sessions,
  onClose,
}: ServiceReminderModalProps) {
  const totalSessionKm = useMemo(() => computeTotalSessionKm(sessions), [sessions]);
  const statuses = useMemo(
    () => computeServiceReminderStatuses(reminders, totalSessionKm),
    [reminders, totalSessionKm]
  );

  const [name, setName] = useState('');
  const [intervalKm, setIntervalKm] = useState('2000');
  const [walkedKm, setWalkedKm] = useState('0');
  const [error, setError] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const interval = Number(intervalKm);
    const walked = Number(walkedKm) || 0;
    if (!name.trim()) {
      setError('Nama service wajib diisi.');
      return;
    }
    if (!Number.isFinite(interval) || interval <= 0) {
      setError('Interval KM harus lebih dari 0.');
      return;
    }

    await db.serviceReminders.add({
      name: name.trim(),
      intervalKm: Math.trunc(interval),
      lastServiceKm: totalSessionKm - Math.max(0, Math.trunc(walked)),
      createdAt: Date.now(),
    });
    setName('');
    setIntervalKm('2000');
    setWalkedKm('0');
  };

  const handleMarkServiced = async (r: ServiceReminder) => {
    if (r.id === undefined) return;
    await db.serviceReminders.update(r.id, { lastServiceKm: totalSessionKm });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Wrench className="w-5 h-5 text-teal-600" />
            Pengingat Service (KM)
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Total jarak dari sesi kerja tercatat: <strong>{totalSessionKm} km</strong>.
        </p>

        <form
          onSubmit={handleAdd}
          className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5"
        >
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nama service (misal: Ganti Oli Mesin)"
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Interval (KM)
              </label>
              <input
                type="number"
                min={1}
                value={intervalKm}
                onChange={(e) => setIntervalKm(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Sudah berjalan (KM)
              </label>
              <input
                type="number"
                min={0}
                value={walkedKm}
                onChange={(e) => setWalkedKm(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
          </div>
          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
          >
            Tambah Pengingat
          </button>
        </form>

        <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
          {statuses.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-3">
              Belum ada pengingat service.
            </p>
          ) : (
            statuses.map((st) => (
              <div
                key={st.reminder.id}
                className={`p-3.5 rounded-2xl border space-y-2 ${
                  st.isDue
                    ? 'border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {st.reminder.name}
                      {st.isDue && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          Waktunya Service!
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Terpakai {st.kmSinceService} km / {st.reminder.intervalKm} km (sisa {st.kmRemaining} km)
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMarkServiced(st.reminder)}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                    >
                      Sudah Diservis
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        st.reminder.id !== undefined &&
                        db.serviceReminders.delete(st.reminder.id)
                      }
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      st.isDue ? 'bg-rose-500' : 'bg-teal-600'
                    }`}
                    style={{ width: `${st.progressPercent}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                               3. TRIP TUNAI                                */
/* -------------------------------------------------------------------------- */

interface CashTripModalProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  priorityGroups: PriorityGroup[];
  sessions: WorkSession[];
  onClose: () => void;
}

export function CashTripModal({
  accounts,
  categories,
  transactions,
  priorityGroups,
  sessions,
  onClose,
}: CashTripModalProps) {
  const visibleAccounts = useMemo(
    () => accounts.filter((a) => !a.isHidden && a.id !== undefined),
    [accounts]
  );

  const incomeCategories = useMemo(
    () =>
      categories
        .filter((c) => !c.isHidden && c.type === 'income' && !c.systemRole)
        .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999)),
    [categories]
  );

  const balanceMap = useMemo(
    () => calculateAllAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  const defaultCash =
    visibleAccounts.find((a) => a.type === 'cash')?.id ??
    visibleAccounts[0]?.id ??
    0;
  const defaultOther =
    visibleAccounts.find((a) => a.id !== defaultCash)?.id ?? defaultCash;

  const [totalPay, setTotalPay] = useState(0);
  const [driverShare, setDriverShare] = useState(0);
  const [bonus, setBonus] = useState(0);
  const [tip, setTip] = useState(0);
  const [cashAccountId, setCashAccountId] = useState(defaultCash);
  const [incomeAccountId, setIncomeAccountId] = useState(defaultOther);
  const [deductionAccountId, setDeductionAccountId] = useState(defaultOther);
  const [categoryId, setCategoryId] = useState(incomeCategories[0]?.id ?? 0);
  const [workSessionId, setWorkSessionId] = useState<number | undefined>(
    sessions[0]?.id
  );
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const deductionBalance = balanceMap.get(deductionAccountId) ?? 0;
  const shortfall = Math.max(0, totalPay - deductionBalance);
  const netIncome = driverShare + bonus + tip;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const selectedCat = incomeCategories.find((c) => c.id === categoryId);
    if (!selectedCat) {
      setError('Pilih kategori pendapatan.');
      return;
    }

    const batchGroupId = `trip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const snapshot =
      priorityGroups.length > 0
        ? buildAllocationSnapshot(priorityGroups)
        : undefined;

    const res = buildCashTripPlan({
      totalCustomerPay: totalPay,
      driverShare,
      bonus,
      tip,
      cashAccountId,
      incomeAccountId,
      deductionAccountId,
      deductionAccountBalance: deductionBalance,
      incomeCategory: selectedCat,
      allocationSnapshot: snapshot,
      workSessionId,
      note,
      batchGroupId,
    });

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setSaving(true);
    try {
      await db.transactions.bulkAdd(res.plan.transactions);
      await syncAllocationsInDb();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <form
        onSubmit={handleSave}
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Car className="w-5 h-5 text-emerald-600" />
            Trip Dibayar Tunai
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {[
            ['Total Bayar Pelanggan (T)', totalPay, setTotalPay],
            ['Bagian Driver (B)', driverShare, setDriverShare],
            ['Bonus', bonus, setBonus],
            ['Tip', tip, setTip],
          ].map(([label, val, setter]) => (
            <div key={label as string}>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {label as string}
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatNumberInput(val as number)}
                  onChange={(e) =>
                    (setter as (v: number) => void)(parseRupiahInput(e.target.value))
                  }
                  placeholder="0"
                  className="w-full pl-8 pr-2.5 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Saldo Cash
            </label>
            <select
              value={cashAccountId}
              onChange={(e) => setCashAccountId(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {visibleAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Saldo Pendapatan
            </label>
            <select
              value={incomeAccountId}
              onChange={(e) => setIncomeAccountId(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {visibleAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Saldo Potongan
            </label>
            <select
              value={deductionAccountId}
              onChange={(e) => setDeductionAccountId(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {visibleAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatRupiah(balanceMap.get(a.id!) ?? 0)})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(Number(e.target.value))}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            {incomeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {sessions.length > 0 && (
            <select
              value={workSessionId ?? ''}
              onChange={(e) =>
                setWorkSessionId(e.target.value ? Number(e.target.value) : undefined)
              }
              className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="">Tanpa sesi kerja</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.date} ({s.startTime}-{s.endTime})
                </option>
              ))}
            </select>
          )}
        </div>

        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Catatan trip (opsional)..."
          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
        />

        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs space-y-1 text-emerald-900 dark:text-emerald-200">
          <p>
            Cash bertambah: <strong>+{formatRupiah(totalPay + tip)}</strong> · Pendapatan tercatat:{' '}
            <strong>{formatRupiah(netIncome)}</strong>
          </p>
          <p className="text-[11px]">
            Tutup kekurangan potongan: <strong>{formatRupiah(shortfall)}</strong> (transfer dari saldo pendapatan)
          </p>
        </div>

        {error && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Check className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Trip Tunai'}
        </button>
      </form>
    </div>
  );
}
