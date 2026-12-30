import { FINGERPRINTS, NON_TLS_PORTS, TLS_PORTS } from '@shared/constants';
import { generateRandomToken, generateRandomUuid } from '@shared/defaults';
import type { FingerprintType, PanelSettings } from '@shared/types';
import { Eye, EyeOff, RefreshCw } from 'lucide-preact';
import { useState } from 'preact/hooks';
import {
  Card,
  NumberInput,
  PortSelector,
  SelectInput,
  TextInput,
  ToggleSwitch,
} from '../components/FormControls';
import { InfoTooltip } from '../components/InfoTooltip';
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
        <h1 class="text-xl font-extrabold tracking-tight text-lab-950 dark:text-lab-50 sm:text-2xl">
          {t('protoTitle')}
        </h1>
        <p class="mt-1 text-sm text-lab-500 dark:text-lab-400">{t('protoDesc')}</p>
      </div>

      {/* Protocol Credentials */}
      <Card title={t('protoCoreCard')} elementSymbol="Pr" elementNumber="59">
        <div class="grid gap-4 md:grid-cols-2">
          <ToggleSwitch
            checked={settings.vlessEnabled}
            onChange={(vlessEnabled) => onChange({ vlessEnabled })}
            label={t('protoVlessEnable')}
            tooltip={t('protoVlessDesc')}
          />
          <ToggleSwitch
            checked={settings.trojanEnabled}
            onChange={(trojanEnabled) => onChange({ trojanEnabled })}
            label={t('protoTrojanEnable')}
            tooltip={t('protoTrojanDesc')}
          />
        </div>

        <div class="mt-5 grid gap-5 md:grid-cols-2">
          <TextInput
            label={t('protoUuid')}
            value={settings.uuid}
            onChange={(uuid) => onChange({ uuid })}
            tooltip={t('protoUuidHint')}
            error={errors.uuid}
            mono
            ltr
            rightSlot={
              <button
                type="button"
                onClick={() => onChange({ uuid: generateRandomUuid() })}
                class="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 transition-colors hover:text-brand-500 dark:text-brand-400"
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
            tooltip={t('protoTrojanPassHint')}
            error={errors.trojanPassword}
            mono
            ltr
            rightSlot={
              <div class="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowTrojanPass((v) => !v)}
                  class="inline-flex items-center gap-1 text-xs font-medium text-lab-500 transition-colors hover:text-lab-800 dark:text-lab-400 dark:hover:text-lab-200"
                >
                  {showTrojanPass ? <EyeOff class="h-3.5 w-3.5" /> : <Eye class="h-3.5 w-3.5" />}
                  <span>{showTrojanPass ? t('hide') : t('show')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ trojanPassword: generateRandomToken(20) })}
                  class="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 transition-colors hover:text-brand-500 dark:text-brand-400"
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
      <Card title={t('protoTransportCard')} elementSymbol="Se" elementNumber="34">
        <div class="grid gap-5 md:grid-cols-2">
          <TextInput
            label={t('protoWsPath')}
            value={settings.wsPath}
            onChange={(wsPath) => onChange({ wsPath })}
            tooltip={t('protoWsPathHint')}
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
            tooltip={t('protoEarlyDataHint')}
            error={errors.earlyData}
          />
        </div>

        <div class="mt-5 space-y-5">
          <PortSelector
            label={t('protoTlsPorts')}
            ports={TLS_PORTS}
            selected={settings.tlsPorts}
            onChange={(tlsPorts) => onChange({ tlsPorts })}
            tooltip={t('protoTlsPortsHint')}
            error={errors.tlsPorts}
          />

          <ToggleSwitch
            checked={settings.enableNonTls}
            onChange={(enableNonTls) => onChange({ enableNonTls })}
            label={t('protoEnableNonTls')}
            tooltip={t('protoEnableNonTlsDesc')}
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
      <Card title={t('protoTlsTuningCard')} elementSymbol="Ts" elementNumber="117">
        <div class="grid gap-5 md:grid-cols-2">
          <SelectInput
            label={t('protoFingerprint')}
            value={settings.fingerprint}
            onChange={(fp) => onChange({ fingerprint: fp as FingerprintType })}
            options={FINGERPRINTS.map((fp) => ({ value: fp, label: fp }))}
            tooltip={t('protoFingerprintHint')}
            error={errors.fingerprint}
          />

          <div class="space-y-2">
            <span class="inline-flex items-center gap-1.5">
              <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
                {t('protoAlpn')}
              </label>
              <InfoTooltip content={t('protoAlpnHint')} />
            </span>
            <div class="flex flex-wrap gap-2">
              {ALPN_OPTIONS.map((alpn) => {
                const checked = settings.alpn.includes(alpn);
                return (
                  <label
                    key={alpn}
                    class={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                      checked
                        ? 'border-brand-500 bg-brand-600/15 text-brand-800 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                        : 'border-lab-300 bg-white text-lab-600 dark:border-lab-700 dark:bg-lab-950/70 dark:text-lab-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAlpn(alpn)}
                      class="rounded border-lab-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>{alpn}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div class="mt-5 grid gap-4 md:grid-cols-2">
          <ToggleSwitch
            checked={settings.randomizeSni}
            onChange={(randomizeSni) => onChange({ randomizeSni })}
            label={t('protoRandomizeSni')}
            tooltip={t('protoRandomizeSniDesc')}
          />

          <ToggleSwitch
            checked={settings.allowInsecure}
            onChange={(allowInsecure) => onChange({ allowInsecure })}
            label={t('protoAllowInsecure')}
            tooltip={t('protoAllowInsecureDesc')}
            tooltipTone="warning"
          />

          <ToggleSwitch
            checked={settings.echEnabled}
            onChange={(echEnabled) => onChange({ echEnabled })}
            label={t('protoEchEnable')}
            tooltip={t('protoEchDesc')}
          />
        </div>

        {settings.echEnabled && (
          <div class="mt-4">
            <TextInput
              label={t('protoEchConfig')}
              value={settings.echConfig}
              onChange={(echConfig) => onChange({ echConfig })}
              placeholder="cloudflare-ech.com"
              tooltip={t('protoEchConfigHint')}
              mono
              ltr
            />
          </div>
        )}
      </Card>
    </div>
  );
}
