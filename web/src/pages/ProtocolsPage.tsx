import { FINGERPRINTS, NON_TLS_PORTS, TLS_PORTS } from '@shared/constants';
import { generateRandomToken, generateRandomUuid } from '@shared/defaults';
import type { FingerprintType, PanelSettings } from '@shared/types';
import { Eye, EyeOff, KeyRound, Lock, RefreshCw, Sliders } from 'lucide-preact';
import { useState } from 'preact/hooks';
import {
  Card,
  NumberInput,
  PortSelector,
  SelectInput,
  TextInput,
  ToggleSwitch,
} from '../components/FormControls';
import { useI18n } from '../i18n/context';

interface ProtocolsPageProps {
  settings: PanelSettings;
  errors: Record<string, string>;
  onChange: (patch: Partial<PanelSettings>) => void;
}

const ALPN_OPTIONS = ['h2', 'http/1.1', 'h3'] as const;

export function ProtocolsPage({ settings, errors, onChange }: ProtocolsPageProps) {
  const { t } = useI18n();
  const [showTrojanPass, setShowTrojanPass] = useState(false);

  const toggleAlpn = (proto: string) => {
    const exists = settings.alpn.includes(proto);
    const next = exists
      ? settings.alpn.filter((item) => item !== proto)
      : [...settings.alpn, proto];
    onChange({ alpn: next });
  };

  return (
    <div class="space-y-6">
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
          {t('protoTitle')}
        </h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('protoDesc')}</p>
      </div>

      {/* Protocol Credentials */}
      <Card title={t('protoCoreCard')} icon={<KeyRound class="h-5 w-5" />}>
        <div class="grid gap-4 md:grid-cols-2">
          <ToggleSwitch
            checked={settings.vlessEnabled}
            onChange={(vlessEnabled) => onChange({ vlessEnabled })}
            label={t('protoVlessEnable')}
            description={t('protoVlessDesc')}
          />
          <ToggleSwitch
            checked={settings.trojanEnabled}
            onChange={(trojanEnabled) => onChange({ trojanEnabled })}
            label={t('protoTrojanEnable')}
            description={t('protoTrojanDesc')}
          />
        </div>

        <div class="mt-5 grid gap-5 md:grid-cols-2">
          <TextInput
            label={t('protoUuid')}
            value={settings.uuid}
            onChange={(uuid) => onChange({ uuid })}
            hint={t('protoUuidHint')}
            error={errors.uuid}
            mono
            ltr
            rightSlot={
              <button
                type="button"
                onClick={() => onChange({ uuid: generateRandomUuid() })}
                class="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-500 dark:text-brand-400"
              >
                <RefreshCw class="h-3.5 w-3.5" />
                <span>{t('protoGenerateUuid')}</span>
              </button>
            }
          />

          <TextInput
            label={t('protoTrojanPassword')}
            type={showTrojanPass ? 'text' : 'password'}
            value={settings.trojanPassword}
            onChange={(trojanPassword) => onChange({ trojanPassword })}
            hint={t('protoTrojanPassHint')}
            error={errors.trojanPassword}
            mono
            ltr
            rightSlot={
              <div class="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowTrojanPass((v) => !v)}
                  class="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  {showTrojanPass ? <EyeOff class="h-3.5 w-3.5" /> : <Eye class="h-3.5 w-3.5" />}
                  <span>{showTrojanPass ? t('hide') : t('show')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ trojanPassword: generateRandomToken(20) })}
                  class="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-500 dark:text-brand-400"
                >
                  <RefreshCw class="h-3.5 w-3.5" />
                  <span>{t('protoGeneratePass')}</span>
                </button>
              </div>
            }
          />
        </div>
      </Card>

      {/* WebSocket & Ports */}
      <Card title={t('protoTransportCard')} icon={<Sliders class="h-5 w-5" />}>
        <div class="grid gap-5 md:grid-cols-2">
          <TextInput
            label={t('protoWsPath')}
            value={settings.wsPath}
            onChange={(wsPath) => onChange({ wsPath })}
            hint={t('protoWsPathHint')}
            error={errors.wsPath}
            placeholder="/ws"
            mono
            ltr
          />
          <NumberInput
            label={t('protoEarlyData')}
            value={settings.earlyData}
            onChange={(earlyData) => onChange({ earlyData })}
            min={0}
            max={8192}
            step={256}
            hint={t('protoEarlyDataHint')}
            error={errors.earlyData}
          />
        </div>

        <div class="mt-5 space-y-5">
          <PortSelector
            label={t('protoTlsPorts')}
            ports={TLS_PORTS}
            selected={settings.tlsPorts}
            onChange={(tlsPorts) => onChange({ tlsPorts })}
            hint={t('protoTlsPortsHint')}
            error={errors.tlsPorts}
          />

          <ToggleSwitch
            checked={settings.enableNonTls}
            onChange={(enableNonTls) => onChange({ enableNonTls })}
            label={t('protoEnableNonTls')}
            description={t('protoEnableNonTlsDesc')}
          />

          {settings.enableNonTls && (
            <PortSelector
              label={t('protoNonTlsPorts')}
              ports={NON_TLS_PORTS}
              selected={settings.nonTlsPorts}
              onChange={(nonTlsPorts) => onChange({ nonTlsPorts })}
              error={errors.nonTlsPorts}
            />
          )}
        </div>
      </Card>

      {/* TLS Tuning: uTLS, ALPN, Allow Insecure, ECH */}
      <Card title={t('protoTlsTuningCard')} icon={<Lock class="h-5 w-5" />}>
        <div class="grid gap-5 md:grid-cols-2">
          <SelectInput
            label={t('protoFingerprint')}
            value={settings.fingerprint}
            onChange={(fp) => onChange({ fingerprint: fp as FingerprintType })}
            options={FINGERPRINTS.map((fp) => ({ value: fp, label: fp }))}
            hint={t('protoFingerprintHint')}
            error={errors.fingerprint}
          />

          <div class="space-y-2">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('protoAlpn')}
            </label>
            <div class="flex flex-wrap gap-2">
              {ALPN_OPTIONS.map((alpn) => {
                const checked = settings.alpn.includes(alpn);
                return (
                  <label
                    key={alpn}
                    class={`flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-xs font-semibold transition ${
                      checked
                        ? 'border-brand-500 bg-brand-500/10 text-brand-700 dark:text-brand-300'
                        : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAlpn(alpn)}
                      class="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>{alpn}</span>
                  </label>
                );
              })}
            </div>
            <p class="text-xs text-slate-500 dark:text-slate-400">{t('protoAlpnHint')}</p>
          </div>
        </div>

        <div class="mt-5 grid gap-4 md:grid-cols-2">
          <ToggleSwitch
            checked={settings.randomizeSni}
            onChange={(randomizeSni) => onChange({ randomizeSni })}
            label={t('protoRandomizeSni')}
            description={t('protoRandomizeSniDesc')}
          />

          <ToggleSwitch
            checked={settings.allowInsecure}
            onChange={(allowInsecure) => onChange({ allowInsecure })}
            label={t('protoAllowInsecure')}
            description={t('protoAllowInsecureDesc')}
          />

          <ToggleSwitch
            checked={settings.echEnabled}
            onChange={(echEnabled) => onChange({ echEnabled })}
            label={t('protoEchEnable')}
            description={t('protoEchDesc')}
          />
        </div>

        {settings.echEnabled && (
          <div class="mt-4">
            <TextInput
              label={t('protoEchConfig')}
              value={settings.echConfig}
              onChange={(echConfig) => onChange({ echConfig })}
              placeholder="cloudflare-ech.com"
              hint={t('protoEchConfigHint')}
              mono
              ltr
            />
          </div>
        )}
      </Card>
    </div>
  );
}
