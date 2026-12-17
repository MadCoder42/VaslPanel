import type { PanelStatusResponse } from '@shared/types';
import { AlertTriangle, Eye, EyeOff, KeyRound, Languages, Lock, Moon, ShieldCheck, Sun } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { ApiError, api } from '../api/client';
import { useToast } from '../components/Toast';
import { useI18n } from '../i18n/context';

interface LoginPageProps {
  status: PanelStatusResponse;
  onAuthenticated: () => void;
}

export function LoginPage({ status, onAuthenticated }: LoginPageProps) {
  const { t, theme, toggleTheme, toggleLocale } = useI18n();
  const toast = useToast();

  const isSetup = !status.isInitialized;
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setErrorMsg('');

    if (password.length < 6) {
      setErrorMsg(t('authPasswordTooShort'));
      return;
    }

    if (isSetup && password !== confirmPassword) {
      setErrorMsg(t('authPasswordMismatch'));
      return;
    }

    setSubmitting(true);
    try {
      if (isSetup) {
        await api.setupPassword(password);
        toast.success(t('authSetupSuccess'));
      } else {
        await api.login(password);
        toast.success(t('authLoginSuccess'));
      }
      onAuthenticated();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : t('errorGeneric');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      {/* Top Floating Language & Theme Toggles */}
      <div class="fixed end-4 top-4 flex items-center gap-2">
        <button type="button" onClick={toggleLocale} class="btn-secondary px-3 py-1.5 text-xs">
          <Languages class="h-4 w-4" />
          <span>{t('switchLang')}</span>
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          class="btn-secondary p-2"
          title={theme === 'dark' ? t('lightMode') : t('darkMode')}
          aria-label={theme === 'dark' ? t('lightMode') : t('darkMode')}
        >
          {theme === 'dark' ? <Sun class="h-4 w-4 text-amber-400" /> : <Moon class="h-4 w-4" />}
        </button>
      </div>

      <div class="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div class="text-center">
          <div class="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-cyan-500 text-white shadow-xl shadow-brand-500/25">
            <svg viewBox="0 0 64 64" class="h-9 w-9" fill="none">
              <path d="M16 18l16 30 16-30h-9l-7 13.5L25 18h-9z" fill="currentColor" />
            </svg>
          </div>
          <h1 class="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {t('appName')}
          </h1>
          <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('appSubtitle')}</p>
        </div>

        {/* Auth Card */}
        <div class="glass-card p-6 sm:p-7">
          <div class="mb-5 flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600 dark:bg-brand-400/15 dark:text-brand-400">
              {isSetup ? <ShieldCheck class="h-5 w-5" /> : <Lock class="h-5 w-5" />}
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-900 dark:text-white">
                {isSetup ? t('setupTitle') : t('loginTitle')}
              </h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">
                {isSetup ? t('setupSubtitle') : t('loginSubtitle')}
              </p>
            </div>
          </div>

          {!status.kvBound && (
            <div class="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-50/90 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <p class="leading-relaxed">{t('statelessAuthNotice')}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} class="space-y-4">
            <div class="space-y-1.5">
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('passwordLabel')}
              </label>
              <div class="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  dir="ltr"
                  required
                  autoFocus
                  value={password}
                  placeholder={t('passwordPlaceholder')}
                  onInput={(e) => setPassword((e.currentTarget as HTMLInputElement).value)}
                  class="input-field pe-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  class="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label={showPass ? t('hide') : t('show')}
                >
                  {showPass ? <EyeOff class="h-4 w-4" /> : <Eye class="h-4 w-4" />}
                </button>
              </div>
            </div>

            {isSetup && (
              <div class="space-y-1.5">
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('confirmPasswordLabel')}
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  dir="ltr"
                  required
                  value={confirmPassword}
                  placeholder={t('confirmPasswordPlaceholder')}
                  onInput={(e) => setConfirmPassword((e.currentTarget as HTMLInputElement).value)}
                  class="input-field"
                />
              </div>
            )}

            {errorMsg && (
              <div class="rounded-xl border border-rose-500/30 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <button type="submit" disabled={submitting} class="btn-primary w-full py-2.5">
              <KeyRound class="h-4 w-4" />
              <span>{submitting ? t('loading') : isSetup ? t('setupButton') : t('loginButton')}</span>
            </button>
          </form>
        </div>

        {/* Footer Info */}
        <div class="flex items-center justify-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span class="font-mono">{status.hostname}</span>
          <span>•</span>
          <span>
            {t('edgeColo')}: <strong class="font-mono">{status.colo || 'CF'}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
