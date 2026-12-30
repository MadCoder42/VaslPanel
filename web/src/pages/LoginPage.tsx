import type { PanelStatusResponse } from '@shared/types';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-preact';
import { useState } from 'preact/hooks';
import { ApiError, api } from '../api/client';
import { ElementBadge } from '../components/ElementBadge';
import { InfoTooltip } from '../components/InfoTooltip';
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
          {theme === 'dark' ? (
            <Sun class="h-4 w-4 text-hazmat-400" />
          ) : (
            <Moon class="h-4 w-4 text-lab-700" />
          )}
        </button>
      </div>

      <div class="w-full max-w-md space-y-5 animate-lab-enter">
        {/* Periodic Table Brand Header */}
        <div class="text-center">
          <div class="mb-4 flex items-center justify-center gap-2">
            <ElementBadge symbol="V" number="23" tone="emerald" size="lg" active />
          </div>
          <h1 class="text-2xl font-extrabold tracking-tight text-lab-950 dark:text-lab-50">
            {t('appName')}
          </h1>
          <p class="mt-1 text-xs text-lab-500 dark:text-lab-400">{t('appSubtitle')}</p>
        </div>

        {/* Auth Console Panel */}
        <div class="glass-card overflow-hidden">
          <div class="flex items-center gap-3 border-b border-lab-200/85 bg-lab-50/75 px-5 py-3.5 dark:border-lab-800 dark:bg-lab-950/60">
            <div class="flex h-9 w-9 items-center justify-center rounded-md border border-brand-500/25 bg-brand-500/10 text-brand-700 dark:text-brand-300">
              {isSetup ? <ShieldCheck class="h-4 w-4" /> : <Lock class="h-4 w-4" />}
            </div>
            <div>
              <h2 class="text-sm font-extrabold text-lab-950 dark:text-lab-50">
                {isSetup ? t('setupTitle') : t('loginTitle')}
              </h2>
              <p class="text-xs text-lab-500 dark:text-lab-400">
                {isSetup ? t('setupSubtitle') : t('loginSubtitle')}
              </p>
            </div>
          </div>

          <div class="p-5 sm:p-6">
            {!status.kvBound && (
              <div class="mb-4 flex items-center justify-between gap-2 rounded-md border border-hazmat-500/35 bg-hazmat-50/90 px-3 py-2 text-xs font-medium text-hazmat-900 dark:bg-hazmat-950/40 dark:text-hazmat-200">
                <span class="flex items-center gap-2">
                  <AlertTriangle class="h-4 w-4 shrink-0 text-hazmat-500" />
                  <span>{t('statelessAuthShort')}</span>
                </span>
                <InfoTooltip content={t('statelessAuthNotice')} tone="warning" />
              </div>
            )}

            <form onSubmit={handleSubmit} class="space-y-4">
              <div class="space-y-1.5">
                <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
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
                    class="absolute end-3 top-1/2 -translate-y-1/2 text-lab-400 transition-colors hover:text-lab-700 dark:hover:text-lab-200"
                    aria-label={showPass ? t('hide') : t('show')}
                  >
                    {showPass ? <EyeOff class="h-4 w-4" /> : <Eye class="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {isSetup && (
                <div class="space-y-1.5">
                  <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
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
                <div class="rounded-md border border-rose-500/35 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              <button type="submit" disabled={submitting} class="btn-primary w-full py-2.5">
                <KeyRound class="h-4 w-4" />
                <span>
                  {submitting ? t('loading') : isSetup ? t('setupButton') : t('loginButton')}
                </span>
              </button>
            </form>
          </div>
        </div>

        {/* Footer Info */}
        <div class="flex items-center justify-center gap-3 text-xs text-lab-500 dark:text-lab-400">
          <span class="font-mono">{status.hostname}</span>
          <span>•</span>
          <span>
            {t('edgeColo')}: <strong class="font-mono tabular-nums">{status.colo || 'CF'}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
