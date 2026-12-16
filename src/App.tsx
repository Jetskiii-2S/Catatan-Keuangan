import { useLiveQuery } from 'dexie-react-hooks';
import { AppShell } from './components/AppShell';
import { OnboardingWizard } from './components/OnboardingWizard';
import { PwaUpdateBanner } from './components/PwaUpdateBanner';
import { db } from './db/database';
import { useTheme } from './hooks/useTheme';

export function App() {
  const settings = useLiveQuery(() => db.appSettings.get('default'), []);
  const accounts = useLiveQuery(() => db.accounts.orderBy('sortOrder').toArray(), []);
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const transactions = useLiveQuery(() => db.transactions.toArray(), []);
  const priorityGroups = useLiveQuery(() => db.priorityGroups.orderBy('priorityOrder').toArray(), []);
  const targetItems = useLiveQuery(() => db.targetItems.orderBy('sortOrder').toArray(), []);
  const allocationEntries = useLiveQuery(() => db.allocationEntries.toArray(), []);
  const debts = useLiveQuery(() => db.debts.toArray(), []);
  const quickTemplates = useLiveQuery(() => db.quickTemplates.orderBy('sortOrder').toArray(), []);
  const workSessions = useLiveQuery(() => db.workSessions.orderBy('createdAt').reverse().toArray(), []);
  const serviceReminders = useLiveQuery(() => db.serviceReminders.toArray(), []);

  const { theme, toggleTheme, setThemeMode } = useTheme(settings?.theme);

  const isLoading =
    accounts === undefined ||
    categories === undefined ||
    transactions === undefined ||
    priorityGroups === undefined ||
    targetItems === undefined ||
    allocationEntries === undefined ||
    debts === undefined ||
    quickTemplates === undefined ||
    workSessions === undefined ||
    serviceReminders === undefined;

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Memuat data lokal...
          </p>
        </div>
      </div>
    );
  }

  if (!settings || !settings.onboardingCompleted) {
    return (
      <>
        <OnboardingWizard />
        <PwaUpdateBanner />
      </>
    );
  }

  return (
    <>
      <AppShell
        settings={settings}
        accounts={accounts}
        categories={categories}
        transactions={transactions}
        priorityGroups={priorityGroups}
        targetItems={targetItems}
        allocationEntries={allocationEntries}
        debts={debts}
        quickTemplates={quickTemplates}
        workSessions={workSessions}
        serviceReminders={serviceReminders}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSetTheme={setThemeMode}
      />
      <PwaUpdateBanner />
    </>
  );
}

export default App;
