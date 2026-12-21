import {
  BarChart3,
  Calculator,
  Car,
  Clock,
  HandCoins,
  Moon,
  PlusCircle,
  Scale,
  Settings,
  Sun,
  Target,
  Truck,
  Wallet,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getProfessionById } from '../config/professions';
import { getGuideStepsForProfession } from '../config/userGuide';
import type {
  Account,
  AllocationEntry,
  AppSettings,
  Category,
  Debt,
  NavTab,
  PriorityGroup,
  QuickTemplate,
  ServiceReminder,
  TargetItem,
  ThemeMode,
  Transaction,
  WorkSession,
} from '../types/finance';
import { computeDebtSummaries } from '../utils/debt';
import { BalanceCheckModal } from './BalanceCheckModal';
import { BalanceOverview } from './BalanceOverview';
import { DebtModal } from './DebtModal';
import {
  CashTripModal,
  ServiceReminderModal,
  WorkSessionModal,
} from './DriverToolsModals';
import { IncomeFromBalanceModal } from './IncomeFromBalanceModal';
import {
  InteractiveGuideOverlay,
  type GuideBaseline,
  type PersistedGuideState,
} from './InteractiveGuideOverlay';
import { SettingView } from './SettingView';
import { SummaryView } from './SummaryView';
import { TargetView } from './TargetView';
import { TransactionForm } from './TransactionForm';
import { TransactionHistory } from './TransactionHistory';

interface AppShellProps {
  settings: AppSettings;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  priorityGroups: PriorityGroup[];
  targetItems: TargetItem[];
  allocationEntries: AllocationEntry[];
  debts: Debt[];
  quickTemplates: QuickTemplate[];
  workSessions: WorkSession[];
  serviceReminders: ServiceReminder[];
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSetTheme: (mode: ThemeMode) => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof PlusCircle }[] = [
  { id: 'input', label: 'Input', icon: PlusCircle },
  { id: 'summary', label: 'Summary', icon: BarChart3 },
  { id: 'target', label: 'Target', icon: Target },
  { id: 'setting', label: 'Setting', icon: Settings },
];

export function AppShell({
  settings,
  accounts,
  categories,
  transactions,
  priorityGroups,
  targetItems,
  allocationEntries,
  debts,
  quickTemplates,
  workSessions,
  serviceReminders,
  theme,
  onToggleTheme,
  onSetTheme,
}: AppShellProps) {
  const [activeTab, setActiveTab] = useState<NavTab>('input');
  const [showBalanceCheck, setShowBalanceCheck] = useState(false);
  const [showIncomeFromBalance, setShowIncomeFromBalance] = useState(false);
  const [showDebtModal, setShowDebtModal] = useState(false);
  const [showWorkSession, setShowWorkSession] = useState(false);
  const [showServiceReminder, setShowServiceReminder] = useState(false);
  const [showCashTrip, setShowCashTrip] = useState(false);

  const guideSteps = useMemo(
    () => getGuideStepsForProfession(settings.professionId),
    [settings.professionId]
  );

  const incomeCount = useMemo(
    () => transactions.filter((t) => t.type === 'income').length,
    [transactions]
  );
  const expenseCount = useMemo(
    () => transactions.filter((t) => t.type === 'expense').length,
    [transactions]
  );
  const targetCount = targetItems.length;

  const [guideState, setGuideState] = useState<PersistedGuideState>(() => {
    try {
      const saved = localStorage.getItem('ck_user_guide_state');
      if (saved) {
        const parsed = JSON.parse(saved) as PersistedGuideState;
        if (parsed && typeof parsed.stepIndex === 'number') {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return {
      active: false,
      stepIndex: 0,
      baseline: { incomeCount: 0, expenseCount: 0, targetCount: 0 },
    };
  });

  const [showExistingUserOffer, setShowExistingUserOffer] = useState<boolean>(false);

  useEffect(() => {
    const isPendingNewUser = localStorage.getItem('ck_guide_pending_new_user') === '1';
    const alreadyOffered = localStorage.getItem('ck_guide_offered') === '1';

    if (isPendingNewUser) {
      localStorage.removeItem('ck_guide_pending_new_user');
      localStorage.setItem('ck_guide_offered', '1');
      setGuideState({
        active: true,
        stepIndex: 0,
        baseline: { incomeCount, expenseCount, targetCount },
      });
    } else if (!alreadyOffered && !guideState.active) {
      setShowExistingUserOffer(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    localStorage.setItem('ck_user_guide_state', JSON.stringify(guideState));
  }, [guideState]);

  const startGuide = (stepId?: string) => {
    const idx = stepId
      ? Math.max(
          0,
          guideSteps.findIndex((s) => s.id === stepId)
        )
      : 0;
    const step = guideSteps[idx];
    if (step) setActiveTab(step.tab);
    setShowExistingUserOffer(false);
    localStorage.setItem('ck_guide_offered', '1');
    setGuideState({
      active: true,
      stepIndex: idx,
      baseline: { incomeCount, expenseCount, targetCount },
    });
  };
  const profession = getProfessionById(settings.professionId);
  const isDark = document.documentElement.classList.contains('dark');

  const debtPeopleNames = useMemo(
    () =>
      computeDebtSummaries(debts, transactions, categories).people.map(
        (p) => p.displayName
      ),
    [debts, transactions, categories]
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-base text-slate-900 dark:text-white leading-tight">
              Catatan Keuangan
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {settings.userName} · {profession.label}
            </p>
          </div>
        </div>

        <nav className="space-y-1.5 flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-guide={`nav-${item.id}`}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold transition ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onToggleTheme}
          className="mt-4 w-full flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          {isDark ? 'Mode Terang' : 'Mode Gelap'}
        </button>
      </aside>

      {/* Main Content */}
      <div className="flex-1 md:pl-64 pb-24 md:pb-8">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between md:hidden">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                Halo, {settings.userName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Profesi: {profession.label}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Ganti tema"
            className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </header>

        <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-6">
          {showExistingUserOffer && !guideState.active && (
            <div className="p-4 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-teal-900 dark:text-teal-100">
                <p className="font-bold">Panduan Penggunaan Tersedia</p>
                <p className="text-xs text-teal-700 dark:text-teal-300">
                  Ingin mencoba panduan singkat interaktif? Data lama Anda tetap aman.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    localStorage.setItem('ck_guide_offered', '1');
                    setShowExistingUserOffer(false);
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-teal-700 dark:text-teal-300"
                >
                  Nanti Saja
                </button>
                <button
                  type="button"
                  onClick={() => startGuide()}
                  className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                >
                  Mulai Panduan
                </button>
              </div>
            </div>
          )}

          {profession.features.driverMode && (
            <div
              data-guide="driver-tools"
              className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <Truck className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 font-semibold">
                  Mode Driver Aktif
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setShowWorkSession(true)}
                  className="py-2 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="truncate">Sesi Kerja</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowServiceReminder(true)}
                  className="py-2 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5"
                >
                  <Wrench className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  <span className="truncate">Service KM</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCashTrip(true)}
                  className="py-2 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5"
                >
                  <Car className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate">Trip Tunai</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'input' && (
            <div className="space-y-6">
              {/* Alat Bantu Cepat 6B */}
              <div data-guide="general-tools" className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setShowBalanceCheck(true)}
                  className="py-2.5 px-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition"
                >
                  <Scale className="w-4 h-4 text-teal-600 shrink-0" />
                  <span className="truncate">Cek Selisih</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowIncomeFromBalance(true)}
                  className="py-2.5 px-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition"
                >
                  <Calculator className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">Hitung Hasil</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDebtModal(true)}
                  className="py-2.5 px-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-500 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition"
                >
                  <HandCoins className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="truncate">Hutang</span>
                </button>
              </div>

              <div data-guide="tx-form">
                <TransactionForm
                  accounts={accounts}
                  categories={categories}
                  transactions={transactions}
                  priorityGroups={priorityGroups}
                  targetItems={targetItems}
                  quickTemplates={quickTemplates}
                  existingDebtPeople={debtPeopleNames}
                  workSessions={profession.features.driverMode ? workSessions : []}
                />
              </div>
              <div data-guide="balance-section">
                <BalanceOverview accounts={accounts} transactions={transactions} />
              </div>
              <TransactionHistory
                accounts={accounts}
                categories={categories}
                transactions={transactions}
                targetItems={targetItems}
              />
            </div>
          )}

          {activeTab === 'summary' && (
            <SummaryView
              accounts={accounts}
              categories={categories}
              transactions={transactions}
              debts={debts}
              workSessions={workSessions}
              isDriverMode={profession.features.driverMode}
            />
          )}

          {activeTab === 'target' && (
            <TargetView
              priorityGroups={priorityGroups}
              targetItems={targetItems}
              allocationEntries={allocationEntries}
              transactions={transactions}
            />
          )}

          {activeTab === 'setting' && (
            <SettingView
              settings={settings}
              accounts={accounts}
              categories={categories}
              transactions={transactions}
              targetItems={targetItems}
              theme={theme}
              onSetTheme={onSetTheme}
              onStartGuide={startGuide}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 px-2 py-2 grid grid-cols-4 gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-guide={`nav-${item.id}`}
              onClick={() => setActiveTab(item.id)}
              className={`py-2 px-1 rounded-2xl flex flex-col items-center justify-center gap-1 transition ${
                active
                  ? 'text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/50'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-semibold">{item.label}</span>
            </button>
          );
        })}
      </nav>
      {/* Modals Fitur Umum 6B */}
      {showBalanceCheck && (
        <BalanceCheckModal
          settings={settings}
          accounts={accounts}
          categories={categories}
          transactions={transactions}
          onClose={() => setShowBalanceCheck(false)}
        />
      )}
      {showIncomeFromBalance && (
        <IncomeFromBalanceModal
          accounts={accounts}
          categories={categories}
          transactions={transactions}
          priorityGroups={priorityGroups}
          onClose={() => setShowIncomeFromBalance(false)}
        />
      )}
      {showDebtModal && (
        <DebtModal
          debts={debts}
          transactions={transactions}
          categories={categories}
          onClose={() => setShowDebtModal(false)}
        />
      )}
      {showWorkSession && (
        <WorkSessionModal
          sessions={workSessions}
          onClose={() => setShowWorkSession(false)}
        />
      )}
      {showServiceReminder && (
        <ServiceReminderModal
          reminders={serviceReminders}
          sessions={workSessions}
          onClose={() => setShowServiceReminder(false)}
        />
      )}
      {showCashTrip && (
        <CashTripModal
          accounts={accounts}
          categories={categories}
          transactions={transactions}
          priorityGroups={priorityGroups}
          sessions={workSessions}
          onClose={() => setShowCashTrip(false)}
        />
      )}

      {/* Panduan Interaktif Non-Blocking */}
      <InteractiveGuideOverlay
        steps={guideSteps}
        state={guideState}
        activeTab={activeTab}
        incomeCount={incomeCount}
        expenseCount={expenseCount}
        targetCount={targetCount}
        onStepChange={(nextIndex: number, newBaseline?: GuideBaseline) =>
          setGuideState((prev) => ({
            ...prev,
            stepIndex: nextIndex,
            baseline: newBaseline ?? prev.baseline,
          }))
        }
        onTabChange={setActiveTab}
        onClose={() =>
          setGuideState((prev) => ({ ...prev, active: false, stepIndex: 0 }))
        }
      />
    </div>
  );
}
