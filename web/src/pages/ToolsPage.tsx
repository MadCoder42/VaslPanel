import type {
  CamouflageMode,
  CamouflageTemplate,
  PanelSettings,
  ProxyCheckResult,
} from '@shared/types';
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  Download,
  EyeOff,
  KeyRound,
  RotateCcw,
  Upload,
  XCircle,
} from 'lucide-preact';
import { useState } from 'preact/hooks';
import { ApiError, api } from '../api/client';
import { Card, SelectInput, TextInput, parseTagList } from '../components/FormControls';
import { useToast } from '../components/Toast';
import { useI18n } from '../i18n/context';
import { downloadTextFile } from '../utils/clipboard';

interface ToolsPageProps {
  settings: PanelSettings;
  errors: Record<string, string>;
  onChange: (patch: Partial<PanelSettings>) => void;
  onSettingsReplaced: (next: PanelSettings) => void;
}

export function ToolsPage({
  settings,
  errors,
  onChange,
  onSettingsReplaced,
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
