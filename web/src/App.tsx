import { mergeSettings } from '@shared/defaults';
import type {
  PanelSettings,
  PanelStatusResponse,
  SubscriptionUrls,
  WarpConfig,
} from '@shared/types';
import { validateSettings } from '@shared/validators';
import { Loader2, RefreshCw } from 'lucide-preact';
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { ApiError, api } from './api/client';
import { Layout, type NavTab } from './components/Layout';
import { QrModal } from './components/QrModal';
import { ToastProvider, useToast } from './components/Toast';
import { AppPreferencesProvider, useI18n } from './i18n/context';
import { AntiDpiPage } from './pages/AntiDpiPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { NetworkPage } from './pages/NetworkPage';
import { ProtocolsPage } from './pages/ProtocolsPage';
import { RoutingDnsPage } from './pages/RoutingDnsPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { ToolsPage } from './pages/ToolsPage';
import { WarpPage } from './pages/WarpPage';

interface QrState {
  open: boolean;
  title: string;
  url: string;
  showDeepLinks: boolean;
}

function PanelAppShell() {
  const { t } = useI18n();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState('');
  const [status, setStatus] = useState<PanelStatusResponse | null>(null);
  const [savedSettings, setSavedSettings] = useState<PanelSettings | null>(null);
  const [draftSettings, setDraftSettings] = useState<PanelSettings | null>(null);
  const [subs, setSubs] = useState<SubscriptionUrls | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [qrModal, setQrModal] = useState<QrState>({
    open: false,
    title: '',
    url: '',
    showDeepLinks: true,
  });

  const loadProtectedData = useCallback(async () => {
    const [settingsData, subData] = await Promise.all([
      api.getSettings(),
      api.getSubscriptionUrls(),
    ]);
    setSavedSettings(settingsData);
    setDraftSettings(settingsData);
    setSubs(subData);
    setFieldErrors({});
  }, []);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setBootError('');
    try {
      const st = await api.getStatus();
      setStatus(st);
      if (st.authenticated) {
        await loadProtectedData();
      } else {
        setSavedSettings(null);
        setDraftSettings(null);
        setSubs(null);
      }
    } catch (err) {
      setBootError(err instanceof Error ? err.message : t('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [loadProtectedData, t]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const isDirty = useMemo(() => {
    if (!savedSettings || !draftSettings) return false;
    return JSON.stringify(savedSettings) !== JSON.stringify(draftSettings);
  }, [savedSettings, draftSettings]);

  const handlePatchSettings = useCallback((patch: Partial<PanelSettings>) => {
    setDraftSettings((prev) => (prev ? mergeSettings(prev, patch) : prev));
    setFieldErrors({});
  }, []);

  const handleSave = useCallback(async () => {
    if (!draftSettings) return;

    const clientErrors = validateSettings(draftSettings);
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      toast.error(t('validationError'));
      return;
    }

    setSaving(true);
    try {
      const updated = await api.saveSettings(draftSettings);
      setSavedSettings(updated);
      setDraftSettings(updated);
      setFieldErrors({});
      toast.success(t('saved'));

      // Refresh status & computed subscription URLs in case paths or protocols changed
      const [nextStatus, nextSubs] = await Promise.all([
        api.getStatus(),
        api.getSubscriptionUrls(),
      ]);
      setStatus(nextStatus);
      setSubs(nextSubs);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          void bootstrap();
          return;
        }
        if (err.details) {
          setFieldErrors(err.details);
        }
        toast.error(err.message || t('errorGeneric'));
      } else {
        toast.error(t('errorGeneric'));
      }
    } finally {
      setSaving(false);
    }
  }, [draftSettings, bootstrap, toast, t]);

  const handleDiscard = useCallback(() => {
    if (savedSettings) {
      setDraftSettings(savedSettings);
      setFieldErrors({});
    }
  }, [savedSettings]);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
      toast.info(t('authLoggedOut'));
    } catch {
      // ignore error and clear local state anyway
    } finally {
      setSavedSettings(null);
      setDraftSettings(null);
      setSubs(null);
      setStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
    }
  }, [toast, t]);

  const handleWarpGenerated = useCallback((nextWarp: WarpConfig) => {
    setSavedSettings((prev) => (prev ? { ...prev, warp: nextWarp } : prev));
    setDraftSettings((prev) => (prev ? { ...prev, warp: nextWarp } : prev));
    void api.getSubscriptionUrls().then(setSubs).catch(() => undefined);
  }, []);

  const handleSettingsReplaced = useCallback((next: PanelSettings) => {
    setSavedSettings(next);
    setDraftSettings(next);
    setFieldErrors({});
    void Promise.all([api.getStatus(), api.getSubscriptionUrls()])
      .then(([nextStatus, nextSubs]) => {
        setStatus(nextStatus);
        setSubs(nextSubs);
      })
      .catch(() => undefined);
  }, []);

  const openQr = useCallback((title: string, url: string, showDeepLinks = true) => {
    setQrModal({ open: true, title, url, showDeepLinks });
  }, []);

  const closeQr = useCallback(() => {
    setQrModal((prev) => ({ ...prev, open: false }));
  }, []);

  if (loading) {
    return (
      <div class="flex min-h-screen flex-col items-center justify-center gap-3 px-4 animate-lab-enter">
        <Loader2 class="h-9 w-9 animate-spin text-brand-500" />
        <p class="text-sm font-medium text-lab-500 dark:text-lab-400">{t('loading')}</p>
      </div>
    );
  }

  if (bootError || !status) {
    return (
      <div class="flex min-h-screen flex-col items-center justify-center px-4 text-center animate-lab-enter">
        <div class="glass-card max-w-md space-y-4 p-6">
          <h1 class="text-lg font-bold text-lab-950 dark:text-lab-50">{t('appName')}</h1>
          <p class="text-sm text-rose-500">{bootError || t('errorGeneric')}</p>
          <button type="button" onClick={() => void bootstrap()} class="btn-primary">
            <RefreshCw class="h-4 w-4" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  if (!status.authenticated || !draftSettings) {
    return <LoginPage status={status} onAuthenticated={() => void bootstrap()} />;
  }

  return (
    <>
      <Layout
        activeTab={activeTab}
        onTabChange={setActiveTab}
        status={status}
        isDirty={isDirty}
        isSaving={saving}
        onSave={() => void handleSave()}
        onDiscard={handleDiscard}
        onLogout={() => void handleLogout()}
      >
        {activeTab === 'dashboard' && (
          <DashboardPage
            status={status}
            settings={draftSettings}
            subs={subs}
            onOpenQr={(title, url) => openQr(title, url, true)}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'protocols' && (
          <ProtocolsPage
            settings={draftSettings}
            errors={fieldErrors}
            onChange={handlePatchSettings}
          />
        )}

        {activeTab === 'network' && (
          <NetworkPage
            settings={draftSettings}
            errors={fieldErrors}
            onChange={handlePatchSettings}
          />
        )}

        {activeTab === 'antidpi' && (
          <AntiDpiPage
            settings={draftSettings}
            errors={fieldErrors}
            onChange={handlePatchSettings}
          />
        )}

        {activeTab === 'warp' && (
          <WarpPage
            settings={draftSettings}
            onChange={handlePatchSettings}
            onWarpGenerated={handleWarpGenerated}
          />
        )}

        {activeTab === 'routing' && (
          <RoutingDnsPage
            settings={draftSettings}
            errors={fieldErrors}
            subs={subs}
            onChange={handlePatchSettings}
          />
        )}

        {activeTab === 'subscriptions' && (
          <SubscriptionsPage
            settings={draftSettings}
            errors={fieldErrors}
            subs={subs}
            onChange={handlePatchSettings}
            onOpenQr={openQr}
          />
        )}

        {activeTab === 'tools' && (
          <ToolsPage
            settings={draftSettings}
            errors={fieldErrors}
            kvBound={status.kvBound}
            onChange={handlePatchSettings}
            onSettingsReplaced={handleSettingsReplaced}
            onRefreshStatus={() => {
              void api.getStatus().then(setStatus).catch(() => undefined);
            }}
          />
        )}
      </Layout>

      <QrModal
        open={qrModal.open}
        title={qrModal.title}
        url={qrModal.url}
        profileName={draftSettings.profileTitle}
        showDeepLinks={qrModal.showDeepLinks}
        onClose={closeQr}
      />
    </>
  );
}

export function App() {
  return (
    <AppPreferencesProvider>
      <ToastProvider>
        <PanelAppShell />
      </ToastProvider>
    </AppPreferencesProvider>
  );
}
