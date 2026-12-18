import {
  CIPHER_SUITES_PRESETS,
  DIAL_MODE_PRESETS,
  FINAL_MASK_PRESETS,
  FINGERPRINTS,
} from '@shared/constants';
import type {
  AntiDpiFingerprintType,
  NoiseApplyTo,
  NoiseType,
  PanelSettings,
} from '@shared/types';
import { normalizeCipherSuites } from '@shared/validators';
import {
  AlertTriangle,
  Braces,
  Fingerprint,
  Layers,
  RadioTower,
  Shield,
  Waypoints,
} from 'lucide-preact';
import {
  Card,
  NumberInput,
  SelectInput,
  TextInput,
  ToggleSwitch,
} from '../components/FormControls';
import { useI18n } from '../i18n/context';

interface AntiDpiPageProps {
  settings: PanelSettings;
  errors: Record<string, string>;
  onChange: (patch: Partial<PanelSettings>) => void;
}

const PACKET_PRESETS = ['tlshello', '1-1', '1-3'] as const;

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = canonicalizeJson((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

function toCanonicalJsonString(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.stringify(canonicalizeJson(JSON.parse(trimmed)));
  } catch {
    return null;
  }
}

const NORMALIZED_CIPHER_PRESETS = CIPHER_SUITES_PRESETS.map((preset) => ({
  ...preset,
  normalized: normalizeCipherSuites(preset.value),
}));

const CANONICAL_FINAL_MASK_PRESETS = FINAL_MASK_PRESETS.map((preset) => ({
  ...preset,
  canonical: toCanonicalJsonString(preset.value),
}));

const presetButtonClass = (isActive: boolean, disabled: boolean) =>
  `rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold transition-all ${
    isActive
      ? 'border-brand-500 bg-brand-600 text-white shadow-sm shadow-brand-600/25'
      : 'border-slate-300 bg-white text-slate-700 hover:border-brand-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-brand-500'
  } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`;

export function AntiDpiPage({ settings, errors, onChange }: AntiDpiPageProps) {
  const { t } = useI18n();

  const updateFragment = (patch: Partial<PanelSettings['fragment']>) => {
    onChange({ fragment: { ...settings.fragment, ...patch } });
  };

  const updateNoise = (patch: Partial<PanelSettings['noise']>) => {
    onChange({ noise: { ...settings.noise, ...patch } });
  };

  const updateMux = (patch: Partial<PanelSettings['mux']>) => {
    onChange({ mux: { ...settings.mux, ...patch } });
  };

  const updateAntiDpiTls = (patch: Partial<PanelSettings['antiDpiTls']>) => {
    onChange({ antiDpiTls: { ...settings.antiDpiTls, ...patch } });
  };

  const handleCipherSuitesToggle = (cipherSuitesEnabled: boolean) => {
    onChange({
      antiDpiTls: {
        ...settings.antiDpiTls,
        cipherSuitesEnabled,
        ...(cipherSuitesEnabled && settings.antiDpiTls.fingerprint !== 'unsafe'
          ? { fingerprint: 'unsafe' }
          : {}),
      },
    });
  };

  const updateFinalMask = (patch: Partial<PanelSettings['finalMask']>) => {
    onChange({ finalMask: { ...settings.finalMask, ...patch } });
  };

  const updateDialMode = (patch: Partial<PanelSettings['dialMode']>) => {
    onChange({ dialMode: { ...settings.dialMode, ...patch } });
  };

  const normalizedCurrentCipherSuites = normalizeCipherSuites(settings.antiDpiTls.cipherSuites);
  const canonicalCurrentFinalMask = toCanonicalJsonString(settings.finalMask.rawJson);

  return (
    <div class="space-y-6">
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
          {t('dpiTitle')}
        </h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('dpiDesc')}</p>
      </div>

      {/* Fragment */}
      <Card title={t('dpiFragmentCard')} icon={<Shield class="h-5 w-5" />}>
        <div class="space-y-5">
          <ToggleSwitch
            checked={settings.fragment.enabled}
            onChange={(enabled) => updateFragment({ enabled })}
            label={t('dpiFragmentEnable')}
            description={t('dpiFragmentDesc')}
          />

          <div class="grid gap-5 md:grid-cols-3">
            <TextInput
              label={t('dpiFragmentPackets')}
              value={settings.fragment.packets}
              onChange={(packets) => updateFragment({ packets })}
              placeholder="tlshello"
              hint={t('dpiFragmentPacketsHint')}
              disabled={!settings.fragment.enabled}
              mono
              ltr
              rightSlot={
                <div class="flex items-center gap-1">
                  {PACKET_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!settings.fragment.enabled}
                      onClick={() => updateFragment({ packets: preset })}
                      class={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                        settings.fragment.packets === preset
                          ? 'bg-brand-600 text-white'
                          : 'bg-slate-200/80 text-slate-600 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              }
            />

            <TextInput
              label={t('dpiFragmentLength')}
              value={settings.fragment.length}
              onChange={(length) => updateFragment({ length })}
              placeholder="100-200"
              hint={t('dpiFragmentLengthHint')}
              error={errors.fragmentLength}
              disabled={!settings.fragment.enabled}
              mono
              ltr
            />

            <TextInput
              label={t('dpiFragmentInterval')}
              value={settings.fragment.interval}
              onChange={(interval) => updateFragment({ interval })}
              placeholder="10-20"
              hint={t('dpiFragmentIntervalHint')}
              error={errors.fragmentInterval}
              disabled={!settings.fragment.enabled}
              mono
              ltr
            />
          </div>
        </div>
      </Card>

      {/* Sockopt dialMode (SNI-Spoof) */}
      <Card
        title={t('dpiDialModeCard')}
        description={t('dpiDialModeCardDesc')}
        icon={<Waypoints class="h-5 w-5" />}
      >
        <div class="min-w-0 space-y-5">
          <ToggleSwitch
            checked={settings.dialMode.enabled}
            onChange={(enabled) => updateDialMode({ enabled })}
            label={t('dpiDialModeEnable')}
            description={t('dpiDialModeDesc')}
          />

          <div class="min-w-0 space-y-2">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('dpiDialModePresets')}
            </label>
            <div class="flex flex-wrap gap-1.5" dir="ltr">
              {DIAL_MODE_PRESETS.map((preset) => {
                const isActive = settings.dialMode.mode === preset.value;
                const disabled = !settings.dialMode.enabled;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateDialMode({ mode: preset.value })}
                    class={presetButtonClass(isActive, disabled)}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div class="max-w-md">
            <TextInput
              label={t('dpiDialModeLabel')}
              value={settings.dialMode.mode}
              onChange={(mode) => updateDialMode({ mode })}
              placeholder={t('dpiDialModePlaceholder')}
              hint={t('dpiDialModeHint')}
              error={errors.dialMode}
              disabled={!settings.dialMode.enabled}
              mono
              ltr
            />
          </div>
        </div>
      </Card>

      {/* Noise */}
      <Card title={t('dpiNoiseCard')} icon={<RadioTower class="h-5 w-5" />}>
        <div class="space-y-5">
          <ToggleSwitch
            checked={settings.noise.enabled}
            onChange={(enabled) => updateNoise({ enabled })}
            label={t('dpiNoiseEnable')}
            description={t('dpiNoiseDesc')}
          />

          <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <SelectInput
              label={t('dpiNoiseType')}
              value={settings.noise.type}
              onChange={(type) => updateNoise({ type: type as NoiseType })}
              disabled={!settings.noise.enabled}
              options={[
                { value: 'rand', label: 'rand (Random Bytes)' },
                { value: 'base64', label: 'base64' },
                { value: 'str', label: 'str (ASCII String)' },
              ]}
            />

            <TextInput
              label={t('dpiNoisePacket')}
              value={settings.noise.packet}
              onChange={(packet) => updateNoise({ packet })}
              placeholder="10-20"
              disabled={!settings.noise.enabled}
              mono
              ltr
            />

            <TextInput
              label={t('dpiNoiseDelay')}
              value={settings.noise.delay}
              onChange={(delay) => updateNoise({ delay })}
              placeholder="10-16"
              disabled={!settings.noise.enabled}
              mono
              ltr
            />

            <SelectInput
              label={t('dpiNoiseApplyTo')}
              value={settings.noise.applyTo}
              onChange={(applyTo) => updateNoise({ applyTo: applyTo as NoiseApplyTo })}
              disabled={!settings.noise.enabled}
              options={[
                { value: 'ip', label: 'ip (IPv4 + IPv6)' },
                { value: 'ipv4', label: 'ipv4' },
                { value: 'ipv6', label: 'ipv6' },
              ]}
            />
          </div>
        </div>
      </Card>

      {/* Mux */}
      <Card title={t('dpiMuxCard')} icon={<Layers class="h-5 w-5" />}>
        <div class="space-y-5">
          <ToggleSwitch
            checked={settings.mux.enabled}
            onChange={(enabled) => updateMux({ enabled })}
            label={t('dpiMuxEnable')}
            description={t('dpiMuxDesc')}
          />

          <div class="max-w-xs">
            <NumberInput
              label={t('dpiMuxConcurrency')}
              value={settings.mux.concurrency}
              onChange={(concurrency) => updateMux({ concurrency })}
              min={1}
              max={128}
              hint={t('dpiMuxConcurrencyHint')}
              disabled={!settings.mux.enabled}
            />
          </div>
        </div>
      </Card>

      {/* TLS Fingerprint & Cipher Suites (Anti-DPI) */}
      <Card
        title={t('dpiTlsCard')}
        description={t('dpiTlsCardDesc')}
        icon={<Fingerprint class="h-5 w-5" />}
      >
        <div class="min-w-0 space-y-5">
          <div class="max-w-md">
            <SelectInput
              label={t('dpiTlsFingerprint')}
              value={settings.antiDpiTls.fingerprint}
              onChange={(fingerprint) =>
                updateAntiDpiTls({ fingerprint: fingerprint as AntiDpiFingerprintType })
              }
              hint={t('dpiTlsFingerprintHint')}
              error={errors.antiDpiFingerprint}
              options={[
                {
                  value: '',
                  label: `${t('dpiTlsFingerprintInherit')} (${settings.fingerprint})`,
                },
                {
                  value: 'unsafe',
                  label: t('dpiTlsFingerprintUnsafe'),
                },
                ...FINGERPRINTS.map((fp) => ({ value: fp, label: fp })),
              ]}
            />
          </div>

          <ToggleSwitch
            checked={settings.antiDpiTls.cipherSuitesEnabled}
            onChange={handleCipherSuitesToggle}
            label={t('dpiCipherSuitesEnable')}
            description={t('dpiCipherSuitesDesc')}
          />

          <div class="min-w-0 space-y-2">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('dpiCipherSuitesPresets')}
            </label>
            <div class="flex flex-wrap gap-1.5" dir="ltr">
              {NORMALIZED_CIPHER_PRESETS.map((preset) => {
                const isActive =
                  normalizedCurrentCipherSuites.length > 0 &&
                  normalizedCurrentCipherSuites === preset.normalized;
                const disabled = !settings.antiDpiTls.cipherSuitesEnabled;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateAntiDpiTls({ cipherSuites: preset.value })}
                    class={presetButtonClass(isActive, disabled)}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('dpiCipherSuitesLabel')}
            </label>
            <textarea
              rows={4}
              dir="ltr"
              value={settings.antiDpiTls.cipherSuites}
              disabled={!settings.antiDpiTls.cipherSuitesEnabled}
              placeholder={t('dpiCipherSuitesPlaceholder')}
              onInput={(e) =>
                updateAntiDpiTls({ cipherSuites: (e.currentTarget as HTMLTextAreaElement).value })
              }
              class={`input-field break-all font-mono text-xs leading-relaxed ${
                errors.antiDpiCipherSuites
                  ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                  : ''
              }`}
            />
            {errors.antiDpiCipherSuites && (
              <p class="text-xs font-medium text-rose-500">{errors.antiDpiCipherSuites}</p>
            )}
            {!errors.antiDpiCipherSuites && (
              <p class="text-xs text-slate-500 dark:text-slate-400">{t('dpiCipherSuitesHint')}</p>
            )}
          </div>
        </div>
      </Card>

      {/* Xray finalMask */}
      <Card
        title={t('dpiFinalMaskCard')}
        description={t('dpiFinalMaskCardDesc')}
        icon={<Braces class="h-5 w-5" />}
      >
        <div class="min-w-0 space-y-5">
          <ToggleSwitch
            checked={settings.finalMask.enabled}
            onChange={(enabled) => updateFinalMask({ enabled })}
            label={t('dpiFinalMaskEnable')}
            description={t('dpiFinalMaskDesc')}
          />

          {settings.finalMask.enabled && settings.fragment.enabled && (
            <div class="flex items-start gap-3.5 rounded-2xl border border-amber-500/35 bg-amber-50/90 p-4 text-amber-950 shadow-sm dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle class="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              <div class="space-y-1">
                <h3 class="text-sm font-bold">{t('dpiFinalMaskOverrideTitle')}</h3>
                <p class="text-xs leading-relaxed opacity-90">{t('dpiFinalMaskOverrideBody')}</p>
              </div>
            </div>
          )}

          <div class="min-w-0 space-y-2">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('dpiFinalMaskPresets')}
            </label>
            <div class="flex flex-wrap gap-1.5" dir="ltr">
              {CANONICAL_FINAL_MASK_PRESETS.map((preset) => {
                const isActive =
                  canonicalCurrentFinalMask !== null &&
                  preset.canonical !== null &&
                  canonicalCurrentFinalMask === preset.canonical;
                const disabled = !settings.finalMask.enabled;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateFinalMask({ rawJson: preset.value })}
                    class={presetButtonClass(isActive, disabled)}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('dpiFinalMaskJsonLabel')}
            </label>
            <textarea
              rows={7}
              dir="ltr"
              value={settings.finalMask.rawJson}
              disabled={!settings.finalMask.enabled}
              placeholder='{"tcp": []}'
              onInput={(e) =>
                updateFinalMask({ rawJson: (e.currentTarget as HTMLTextAreaElement).value })
              }
              class={`input-field font-mono text-xs leading-relaxed ${
                errors.finalMaskJson
                  ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                  : ''
              }`}
            />
            {errors.finalMaskJson && (
              <p class="text-xs font-medium text-rose-500">{errors.finalMaskJson}</p>
            )}
            {!errors.finalMaskJson && (
              <p class="text-xs text-slate-500 dark:text-slate-400">{t('dpiFinalMaskJsonHint')}</p>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
