import type {
  CamouflageMode,
  CamouflageTemplate,
  PanelSettings,
  ProxyCheckResult,
  TelegramPublicConfig,
  TelegramWebhookInfo,
} from '@shared/types';
import { parseTelegramChatIds } from '@shared/validators';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  EyeOff,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  Webhook,
  XCircle,
} from 'lucide-preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { ApiError, api } from '../api/client';
import {
  Card,
  SelectInput,
  TextInput,
  ToggleSwitch,
  parseTagList,
} from '../components/FormControls';
import { useToast } from '../components/Toast';
import { useI18n } from '../i18n/context';
import { copyToClipboard, downloadTextFile } from '../utils/clipboard';

interface ToolsPageProps {
  settings: PanelSettings;
  errors: Record<string, string>;
  kvBound?: boolean;
  onChange: (patch: Partial<PanelSettings>) => void;
  onSettingsReplaced: (next: PanelSettings) => void;
  onRefreshStatus?: () => void;
}

export function ToolsPage({
  settings,
  errors,
  kvBound = true,
  onChange,
  onSettingsReplaced,
  onRefreshStatus,
}: ToolsPageProps) {
  const { t } = useI18n();
  const toast = useToast();

  // ProxyIP Checker state
  const [checkerInput, setCheckerInput] = useState(settings.proxyIPs.join('\n'));
  const [checking, setChecking] = useState(false);
  const [results, setResults] = useState<ProxyCheckResult[]>([]);

  // Backup / Restore state
  const [exporting, setExporting] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importing, setImporting] = useState(false);

  // Password Change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  // Factory Reset confirmation
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Telegram Bot & Webhook state (isolated from PanelSettings / backups)
  const [tgConfig, setTgConfig] = useState<TelegramPublicConfig | null>(null);
  const [tgEnabled, setTgEnabled] = useState(false);
  const [tgBotTokenInput, setTgBotTokenInput] = useState('');
  const [tgChatIdsInput, setTgChatIdsInput] = useState('');
  const [tgDropPending, setTgDropPending] = useState(false);
  const [tgErrors, setTgErrors] = useState<Record<string, string>>({});
  const [tgSaving, setTgSaving] = useState(false);
  const [tgActionBusy, setTgActionBusy] = useState<string | null>(null);
  const [tgWebhookInfo, setTgWebhookInfo] = useState<TelegramWebhookInfo | null>(null);

  const loadTelegramConfig = useCallback(async () => {
    try {
      const cfg = await api.getTelegramConfig();
      if (cfg && typeof cfg === 'object' && 'webhookUrl' in cfg) {
        setTgConfig(cfg);
        setTgEnabled(cfg.enabled);
        setTgChatIdsInput(cfg.allowedChatIds.join('\n'));
      }
    } catch {
      // Non-fatal: keep default empty form if endpoint unavailable
    }
  }, []);

  useEffect(() => {
    void loadTelegramConfig();
  }, [loadTelegramConfig]);

  const handleSaveTelegram = async () => {
    setTgSaving(true);
    setTgErrors({});
    try {
      const updated = await api.saveTelegramConfig({
        enabled: tgEnabled,
        ...(tgBotTokenInput.trim() ? { botToken: tgBotTokenInput.trim() } : {}),
        allowedChatIds: parseTelegramChatIds(tgChatIdsInput),
      });
      setTgConfig(updated);
      setTgEnabled(updated.enabled);
      setTgChatIdsInput(updated.allowedChatIds.join('\n'));
      setTgBotTokenInput('');
      toast.success(t('toolsTgSaved'));
      onRefreshStatus?.();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.details) setTgErrors(err.details);
        toast.error(err.message || t('errorGeneric'));
      } else {
        toast.error(t('errorGeneric'));
      }
    } finally {
      setTgSaving(false);
    }
  };

  const handleClearTelegramToken = async () => {
    setTgSaving(true);
    setTgErrors({});
    try {
      const updated = await api.saveTelegramConfig({
        enabled: tgEnabled,
        clearBotToken: true,
        allowedChatIds: parseTelegramChatIds(tgChatIdsInput),
      });
      setTgConfig(updated);
      setTgBotTokenInput('');
      toast.success(t('toolsTgTokenCleared'));
      onRefreshStatus?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setTgSaving(false);
    }
  };

  const handleRegisterWebhook = async () => {
    setTgActionBusy('register');
    try {
      await api.registerTelegramWebhook(tgDropPending);
      toast.success(t('toolsTgWebhookRegistered'));
      await loadTelegramConfig();
      onRefreshStatus?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setTgActionBusy(null);
    }
  };

  const handleCheckWebhookInfo = async () => {
    setTgActionBusy('info');
    try {
      const info = await api.getTelegramWebhookInfo();
      setTgWebhookInfo(info);
      toast.success(t('toolsTgWebhookChecked'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setTgActionBusy(null);
    }
  };

  const handleRotateWebhookSecret = async () => {
    setTgActionBusy('rotate');
    try {
      const res = await api.rotateTelegramWebhookSecret();
      setTgConfig(res.config);
      toast.success(t('toolsTgSecretRotated'));
      onRefreshStatus?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setTgActionBusy(null);
    }
  };

  const handleDeleteWebhook = async () => {
    setTgActionBusy('delete');
    try {
      await api.deleteTelegramWebhook(tgDropPending);
      setTgWebhookInfo(null);
      toast.success(t('toolsTgWebhookDeleted'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setTgActionBusy(null);
    }
  };

  const handleSendTelegramTest = async () => {
    setTgActionBusy('test');
    try {
      await api.sendTelegramTestMessage();
      toast.success(t('toolsTgTestSent'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setTgActionBusy(null);
    }
  };

  const handleCopyWebhookUrl = async () => {
    const url = tgConfig?.webhookUrl || `${window.location.origin}/api/telegram/webhook`;
    const ok = await copyToClipboard(url);
    if (ok) toast.success(t('copied'));
  };

  const updateCamo = (patch: Partial<PanelSettings['camouflage']>) => {
    onChange({ camouflage: { ...settings.camouflage, ...patch } });
  };

  const handleCheckProxyIps = async () => {
    const targets = parseTagList(checkerInput);
    if (targets.length === 0) return;
    setChecking(true);
    try {
      const data = await api.checkProxyIps(targets);
      setResults(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setChecking(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const json = await api.exportSettings();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadTextFile(`vasl-panel-backup-${dateStr}.json`, json, 'application/json');
      toast.success(t('toolsExportSuccess'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setExporting(false);
    }
  };

  const handleFileUpload = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    input.value = '';
  };

  const handleImport = async () => {
    if (!importJson.trim()) return;
    let parsed: Partial<PanelSettings>;
    try {
      parsed = JSON.parse(importJson) as Partial<PanelSettings>;
    } catch {
      toast.error(t('toolsImportInvalidJson'));
      return;
    }

    setImporting(true);
    try {
      const next = await api.importSettings(parsed);
      onSettingsReplaced(next);
      setImportJson('');
      toast.success(t('toolsImportSuccess'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setImporting(false);
    }
  };

  const handleChangePassword = async (e: Event) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error(t('authPasswordTooShort'));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error(t('authPasswordMismatch'));
      return;
    }

    setChangingPass(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      toast.success(t('toolsPasswordChanged'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setChangingPass(false);
    }
  };

  const handleFactoryReset = async () => {
    setResetting(true);
    try {
      const next = await api.resetSettings();
      onSettingsReplaced(next);
      setConfirmingReset(false);
      toast.success(t('toolsResetSuccess'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setResetting(false);
    }
  };

  return (
    <div class="space-y-6">
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
          {t('toolsTitle')}
        </h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('toolsDesc')}</p>
      </div>

      {/* Live ProxyIP Connectivity Checker */}
      <Card
        title={t('toolsCheckerCard')}
        description={t('toolsCheckerDesc')}
        icon={<Activity class="h-5 w-5" />}
        actions={
          settings.proxyIPs.length > 0 ? (
            <button
              type="button"
              onClick={() => setCheckerInput(settings.proxyIPs.join('\n'))}
              class="btn-secondary text-xs"
            >
              {t('toolsCheckerUsePool')}
            </button>
          ) : undefined
        }
      >
        <div class="space-y-4">
          <textarea
            rows={4}
            dir="ltr"
            value={checkerInput}
            placeholder={t('toolsCheckerPlaceholder')}
            onInput={(e) => setCheckerInput((e.currentTarget as HTMLTextAreaElement).value)}
            class="input-field font-mono text-xs"
          />

          <div class="flex items-center gap-3">
            <button
              type="button"
              disabled={checking || parseTagList(checkerInput).length === 0}
              onClick={handleCheckProxyIps}
              class="btn-primary text-xs"
            >
              <Activity class={`h-4 w-4 ${checking ? 'animate-pulse' : ''}`} />
              <span>{checking ? t('toolsCheckerChecking') : t('toolsCheckerRun')}</span>
            </button>
          </div>

          {results.length > 0 && (
            <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table class="w-full text-start text-xs">
                <thead class="bg-slate-100/80 text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
                  <tr>
                    <th class="px-4 py-2.5 text-start font-semibold">{t('toolsCheckerTarget')}</th>
                    <th class="px-4 py-2.5 text-start font-semibold">{t('toolsCheckerStatus')}</th>
                    <th class="px-4 py-2.5 text-start font-semibold">{t('toolsCheckerLatency')}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 dark:divide-slate-800">
                  {results.map((r) => (
                    <tr key={r.target} class="bg-white/60 dark:bg-slate-950/40">
                      <td class="px-4 py-2.5 font-mono text-slate-800 dark:text-slate-200" dir="ltr">
                        {r.target}
                      </td>
                      <td class="px-4 py-2.5">
                        {r.ok ? (
                          <span class="badge-pill bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 class="h-3.5 w-3.5" />
                            {t('toolsCheckerOnline')}
                          </span>
                        ) : (
                          <span class="badge-pill bg-rose-500/15 text-rose-700 dark:text-rose-300">
                            <XCircle class="h-3.5 w-3.5" />
                            {r.error || t('toolsCheckerOffline')}
                          </span>
                        )}
                      </td>
                      <td class="px-4 py-2.5 font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {r.latencyMs} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      {/* Telegram Bot & Secured Webhook */}
      <Card
        title={t('toolsTgCard')}
        description={t('toolsTgDesc')}
        icon={<Send class="h-5 w-5" />}
        actions={
          <div class="flex flex-wrap items-center gap-1.5">
            {tgConfig && (
              <span class="rounded-md bg-slate-200/80 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {tgConfig.source === 'kv'
                  ? 'KV'
                  : tgConfig.source === 'env'
                    ? 'ENV'
                    : t('toolsTgSourceNone')}
              </span>
            )}
            <span
              class={`badge-pill text-[11px] ${
                tgConfig?.ready
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : tgConfig?.enabled
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <ShieldCheck class="h-3.5 w-3.5" />
              {tgConfig?.ready
                ? t('toolsTgStatusReady')
                : tgConfig?.enabled
                  ? t('toolsTgStatusIncomplete')
                  : t('toolsTgStatusDisabled')}
            </span>
          </div>
        }
      >
        <div class="space-y-5">
          {!kvBound && (
            <div class="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-50/90 p-3.5 text-amber-950 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <p class="text-xs leading-relaxed">{t('toolsTgStatelessWarn')}</p>
            </div>
          )}

          <div class="flex items-start gap-3 rounded-2xl border border-sky-500/30 bg-sky-50/75 p-3.5 text-sky-950 dark:bg-sky-950/35 dark:text-sky-200">
            <ShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
            <p class="text-xs leading-relaxed">{t('toolsTgSecurityNote')}</p>
          </div>

          <ToggleSwitch
            checked={tgEnabled}
            onChange={setTgEnabled}
            label={t('toolsTgEnable')}
            description={t('toolsTgEnableDesc')}
            disabled={!kvBound}
          />

          <div class="grid gap-5 md:grid-cols-2">
            <div class="space-y-2">
              <TextInput
                label={t('toolsTgBotToken')}
                type="password"
                value={tgBotTokenInput}
                onChange={setTgBotTokenInput}
                placeholder={
                  tgConfig?.hasBotToken ? tgConfig.maskedBotToken : '123456789:AAH...'
                }
                hint={
                  tgConfig?.hasBotToken
                    ? `${t('toolsTgBotTokenStoredHint')} (${tgConfig.maskedBotToken})`
                    : t('toolsTgBotTokenHint')
                }
                error={tgErrors.telegramBotToken}
                disabled={!kvBound}
                mono
                ltr
              />
              {kvBound && tgConfig?.source === 'kv' && tgConfig.hasBotToken && (
                <button
                  type="button"
                  disabled={tgSaving}
                  onClick={() => void handleClearTelegramToken()}
                  class="text-xs font-semibold text-rose-600 transition hover:text-rose-500 dark:text-rose-400"
                >
                  {t('toolsTgClearTokenBtn')}
                </button>
              )}
            </div>

            <div class="space-y-1.5">
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('toolsTgAllowedChatIds')}
              </label>
              <textarea
                rows={3}
                dir="ltr"
                value={tgChatIdsInput}
                disabled={!kvBound}
                placeholder="123456789&#10;-1001234567890"
                onInput={(e) => setTgChatIdsInput((e.currentTarget as HTMLTextAreaElement).value)}
                class={`input-field font-mono text-xs ${
                  tgErrors.telegramAllowedChatIds
                    ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                    : ''
                }`}
              />
              {tgErrors.telegramAllowedChatIds ? (
                <p class="text-xs font-medium text-rose-500">{tgErrors.telegramAllowedChatIds}</p>
              ) : (
                <p class="text-xs text-slate-500 dark:text-slate-400">
                  {t('toolsTgAllowedChatIdsHint')}
                </p>
              )}
            </div>
          </div>

          {/* Webhook URL & Secret Status */}
          <div class="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/75 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('toolsTgWebhookUrlLabel')}
              </span>
              <span
                class={`badge-pill text-[11px] ${
                  tgConfig?.hasWebhookSecret
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {tgConfig?.hasWebhookSecret
                  ? t('toolsTgSecretActive')
                  : t('toolsTgSecretMissing')}
              </span>
            </div>
            <div class="flex min-w-0 items-center gap-2">
              <code
                dir="ltr"
                class="min-w-0 flex-1 truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                {tgConfig?.webhookUrl || `${window.location.origin}/api/telegram/webhook`}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyWebhookUrl()}
                class="btn-secondary shrink-0 px-2.5 py-1.5 text-xs"
              >
                <Copy class="h-3.5 w-3.5" />
                <span>{t('copy')}</span>
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={!kvBound || tgSaving}
              onClick={() => void handleSaveTelegram()}
              class="btn-primary text-xs"
            >
              <ShieldCheck class="h-4 w-4" />
              <span>{tgSaving ? t('saving') : t('toolsTgSaveBtn')}</span>
            </button>

            <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={tgDropPending}
                onChange={(e) => setTgDropPending((e.currentTarget as HTMLInputElement).checked)}
                class="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 dark:border-slate-700"
              />
              <span>{t('toolsTgDropPending')}</span>
            </label>
          </div>

          {/* Webhook Lifecycle Actions */}
          <div class="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled={tgActionBusy !== null || !tgConfig?.hasBotToken}
              onClick={() => void handleRegisterWebhook()}
              class="btn-primary text-xs"
            >
              <Webhook class="h-3.5 w-3.5" />
              <span>
                {tgActionBusy === 'register' ? t('loading') : t('toolsTgSetWebhookBtn')}
              </span>
            </button>

            <button
              type="button"
              disabled={tgActionBusy !== null || !tgConfig?.hasBotToken}
              onClick={() => void handleCheckWebhookInfo()}
              class="btn-secondary text-xs"
            >
              <RefreshCw class={`h-3.5 w-3.5 ${tgActionBusy === 'info' ? 'animate-spin' : ''}`} />
              <span>{t('toolsTgCheckStatusBtn')}</span>
            </button>

            <button
              type="button"
              disabled={tgActionBusy !== null || !kvBound || !tgConfig?.hasBotToken}
              onClick={() => void handleRotateWebhookSecret()}
              class="btn-secondary text-xs"
            >
              <KeyRound class="h-3.5 w-3.5" />
              <span>
                {tgActionBusy === 'rotate' ? t('loading') : t('toolsTgRotateSecretBtn')}
              </span>
            </button>

            <button
              type="button"
              disabled={
                tgActionBusy !== null ||
                !tgConfig?.hasBotToken ||
                (tgConfig?.allowedChatIds.length ?? 0) === 0
              }
              onClick={() => void handleSendTelegramTest()}
              class="btn-secondary text-xs"
            >
              <Send class="h-3.5 w-3.5" />
              <span>{tgActionBusy === 'test' ? t('loading') : t('toolsTgSendTestBtn')}</span>
            </button>

            <button
              type="button"
              disabled={tgActionBusy !== null || !tgConfig?.hasBotToken}
              onClick={() => void handleDeleteWebhook()}
              class="btn-danger text-xs"
            >
              <Trash2 class="h-3.5 w-3.5" />
              <span>
                {tgActionBusy === 'delete' ? t('loading') : t('toolsTgDeleteWebhookBtn')}
              </span>
            </button>
          </div>

          {tgWebhookInfo && (
            <div class="space-y-2 rounded-xl border border-slate-200 bg-white/75 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/70">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-bold text-slate-800 dark:text-slate-200">
                  {t('toolsTgWebhookInfoTitle')}
                </span>
                <span
                  class={`badge-pill text-[11px] ${
                    tgWebhookInfo.matchesCurrentHost
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {tgWebhookInfo.matchesCurrentHost
                    ? t('toolsTgHostMatched')
                    : t('toolsTgHostMismatch')}
                </span>
              </div>
              <div class="grid gap-2 sm:grid-cols-2">
                <div>
                  <span class="text-slate-500 dark:text-slate-400">
                    {t('toolsTgRegisteredUrl')}:{' '}
                  </span>
                  <code class="break-all font-mono text-slate-800 dark:text-slate-200" dir="ltr">
                    {tgWebhookInfo.url || t('toolsTgNotRegistered')}
                  </code>
                </div>
                <div>
                  <span class="text-slate-500 dark:text-slate-400">
                    {t('toolsTgPendingUpdates')}:{' '}
                  </span>
                  <span class="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {tgWebhookInfo.pendingUpdateCount}
                  </span>
                </div>
              </div>
              {tgWebhookInfo.lastErrorMessage && (
                <div class="rounded-lg border border-rose-500/30 bg-rose-50/80 p-2 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                  <span class="font-semibold">{t('toolsTgLastError')}: </span>
                  <span class="font-mono" dir="ltr">
                    {tgWebhookInfo.lastErrorMessage}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Camouflage Settings */}
      <Card title={t('toolsCamoCard')} icon={<EyeOff class="h-5 w-5" />}>
        <div class="grid gap-5 md:grid-cols-2">
          <SelectInput
            label={t('toolsCamoMode')}
            value={settings.camouflage.mode}
            onChange={(mode) => updateCamo({ mode: mode as CamouflageMode })}
            options={[
              { value: 'template', label: t('toolsCamoTemplate') },
              { value: 'reverse-proxy', label: t('toolsCamoReverseProxy') },
            ]}
          />

          {settings.camouflage.mode === 'template' ? (
            <SelectInput
              label={t('toolsCamoTemplateName')}
              value={settings.camouflage.templateName}
              onChange={(templateName) =>
                updateCamo({ templateName: templateName as CamouflageTemplate })
              }
              options={[
                { value: 'blog', label: t('toolsCamoBlog') },
                { value: 'maintenance', label: t('toolsCamoMaintenance') },
                { value: 'nginx', label: t('toolsCamoNginx') },
              ]}
            />
          ) : (
            <TextInput
              label={t('toolsCamoFallbackUrl')}
              type="url"
              value={settings.camouflage.fallbackUrl}
              onChange={(fallbackUrl) => updateCamo({ fallbackUrl })}
              placeholder="https://example.com"
              hint={t('toolsCamoFallbackHint')}
              error={errors.fallbackUrl}
              mono
              ltr
            />
          )}
        </div>
      </Card>

      {/* Backup & Restore */}
      <Card
        title={t('toolsBackupCard')}
        icon={<Download class="h-5 w-5" />}
        actions={
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            class="btn-primary text-xs"
          >
            <Download class="h-3.5 w-3.5" />
            <span>{t('toolsExportBtn')}</span>
          </button>
        }
      >
        <div class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('toolsImportLabel')}
            </label>
            <label class="btn-secondary cursor-pointer text-xs">
              <Upload class="h-3.5 w-3.5" />
              <span>{t('toolsImportFileBtn')}</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileUpload}
                class="hidden"
              />
            </label>
          </div>

          <textarea
            rows={4}
            dir="ltr"
            value={importJson}
            placeholder={t('toolsImportPastePlaceholder')}
            onInput={(e) => setImportJson((e.currentTarget as HTMLTextAreaElement).value)}
            class="input-field font-mono text-xs"
          />

          <button
            type="button"
            disabled={importing || !importJson.trim()}
            onClick={handleImport}
            class="btn-secondary text-xs"
          >
            <Upload class="h-3.5 w-3.5" />
            <span>{importing ? t('loading') : t('toolsImportApplyBtn')}</span>
          </button>
        </div>
      </Card>

      {/* Change Admin Password */}
      <Card title={t('toolsPasswordCard')} icon={<KeyRound class="h-5 w-5" />}>
        <form onSubmit={handleChangePassword} class="space-y-4">
          <div class="grid gap-4 md:grid-cols-3">
            <TextInput
              label={t('toolsCurrentPassword')}
              type="password"
              value={currentPassword}
              onChange={setCurrentPassword}
              ltr
            />
            <TextInput
              label={t('toolsNewPassword')}
              type="password"
              value={newPassword}
              onChange={setNewPassword}
              ltr
            />
            <TextInput
              label={t('toolsConfirmNewPassword')}
              type="password"
              value={confirmNewPassword}
              onChange={setConfirmNewPassword}
              ltr
            />
          </div>
          <button
            type="submit"
            disabled={changingPass || !currentPassword || !newPassword}
            class="btn-primary text-xs"
          >
            <KeyRound class="h-3.5 w-3.5" />
            <span>{changingPass ? t('saving') : t('toolsChangePasswordBtn')}</span>
          </button>
        </form>
      </Card>

      {/* Danger Zone: Factory Reset */}
      <Card
        title={t('toolsDangerCard')}
        icon={<AlertOctagon class="h-5 w-5 text-rose-500" />}
        className="border-rose-500/30 dark:border-rose-500/30"
      >
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">{t('toolsResetTitle')}</h3>
            <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t('toolsResetDesc')}</p>
          </div>

          {!confirmingReset ? (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              class="btn-danger text-xs"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              <span>{t('toolsResetBtn')}</span>
            </button>
          ) : (
            <div class="flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-50/90 p-3 dark:bg-rose-950/40">
              <span class="text-xs font-semibold text-rose-700 dark:text-rose-300">
                {t('toolsResetConfirmPrompt')}
              </span>
              <button
                type="button"
                disabled={resetting}
                onClick={handleFactoryReset}
                class="btn-danger px-3 py-1.5 text-xs"
              >
                {resetting ? t('loading') : t('confirm')}
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmingReset(false)}
                class="btn-secondary px-3 py-1.5 text-xs"
              >
                {t('cancel')}
              </button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
