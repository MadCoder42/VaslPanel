import { createContext } from 'preact';
import type { ComponentChildren } from 'preact';
import { useCallback, useContext, useEffect, useState } from 'preact/hooks';
import { en, type TranslationKey } from './en';
import { fa } from './fa';

export type Locale = 'en' | 'fa';
export type Theme = 'dark' | 'light';

interface AppPreferencesContextValue {
  locale: Locale;
  dir: 'ltr' | 'rtl';
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  t: (key: TranslationKey) => string;
}

const LANG_STORAGE_KEY = 'vasl_lang';
const THEME_STORAGE_KEY = 'vasl_theme';

function getInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'fa') return saved;
  } catch {
    // ignore storage access errors
  }
  return 'en';
}

function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage access errors
  }
  return 'dark';
}

const AppPreferencesContext = createContext<AppPreferencesContextValue | null>(null);

export function AppPreferencesProvider({ children }: { children: ComponentChildren }) {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);
  const [theme, setThemeState] = useState<Theme>(getInitialTheme);

  const dir: 'ltr' | 'rtl' = locale === 'fa' ? 'rtl' : 'ltr';

  useEffect(() => {
    const html = document.documentElement;
    html.lang = locale;
    html.dir = dir;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, locale);
    } catch {
      // ignore
    }
  }, [locale, dir]);

  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const setLocale = useCallback((next: Locale) => setLocaleState(next), []);
  const toggleLocale = useCallback(
    () => setLocaleState((prev) => (prev === 'en' ? 'fa' : 'en')),
    [],
  );

  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const toggleTheme = useCallback(
    () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')),
    [],
  );

  const t = useCallback(
    (key: TranslationKey): string => {
      const dict = locale === 'fa' ? fa : en;
      return dict[key] ?? en[key];
    },
    [locale],
  );

  return (
    <AppPreferencesContext.Provider
      value={{ locale, dir, setLocale, toggleLocale, theme, setTheme, toggleTheme, t }}
    >
      {children}
    </AppPreferencesContext.Provider>
  );
}

export function useI18n(): AppPreferencesContextValue {
  const ctx = useContext(AppPreferencesContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside AppPreferencesProvider');
  }
  return ctx;
}
