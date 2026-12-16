import { useEffect, useState } from 'react';
import { db } from '../db/database';
import type { ThemeMode } from '../types/finance';

const THEME_STORAGE_KEY = 'ck_theme';

function applyThemeToDom(mode: ThemeMode) {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);
}

export function useTheme(dbTheme?: ThemeMode) {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemeMode | null;
    return saved ?? 'system';
  });

  useEffect(() => {
    if (dbTheme) {
      setTheme(dbTheme);
      localStorage.setItem(THEME_STORAGE_KEY, dbTheme);
    }
  }, [dbTheme]);

  useEffect(() => {
    applyThemeToDom(theme);

    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => applyThemeToDom('system');
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, [theme]);

  const setThemeMode = async (next: ThemeMode) => {
    setTheme(next);
    localStorage.setItem(THEME_STORAGE_KEY, next);
    const existing = await db.appSettings.get('default');
    if (existing) {
      await db.appSettings.update('default', { theme: next });
    }
  };

  const toggleTheme = async () => {
    const isCurrentlyDark = document.documentElement.classList.contains('dark');
    const next: ThemeMode = isCurrentlyDark ? 'light' : 'dark';
    await setThemeMode(next);
  };

  return { theme, toggleTheme, setThemeMode };
}
