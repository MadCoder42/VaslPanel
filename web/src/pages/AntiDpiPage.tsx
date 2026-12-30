import {
  CIPHER_SUITES_PRESETS,
  DIAL_MODE_PRESETS,
  FINAL_MASK_PRESETS,
  FINGERPRINTS,
  PSIPHON_CDN_SETS,
  PSIPHON_REGION_PRESETS,
} from '@shared/constants';
import type {
  AntiDpiFingerprintType,
  NoiseApplyTo,
  NoiseType,
  PanelSettings,
  PsiphonCdnSet,
  PsiphonChainDirection,
  PsiphonMode,
  PsiphonTactics,
} from '@shared/types';
import { normalizeCipherSuites } from '@shared/validators';
import { AlertTriangle, Info } from 'lucide-preact';
import {
  Card,
  NumberInput,
  SelectInput,
  TextInput,
  ToggleSwitch,
} from '../components/FormControls';
import { InfoTooltip } from '../components/InfoTooltip';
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
  `lab-preset-btn ${
    isActive
      ? 'border-brand-500 bg-brand-600/15 text-brand-800 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
      : 'border-lab-300 bg-white text-lab-700 hover:border-brand-400 dark:border-lab-700 dark:bg-lab-950/70 dark:text-lab-300 dark:hover:border-brand-500'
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

  const updatePsiphon = (patch: Partial<PanelSettings['psiphon']>) => {
    onChange({ psiphon: { ...settings.psiphon, ...patch } });
  };

  const togglePsiphonCdnSet = (id: PsiphonCdnSet) => {
    const currentSet = new Set(settings.psiphon.cdnSets);
    if (currentSet.has(id)) {
      currentSet.delete(id);
    } else {
      currentSet.add(id);
    }
    const next = PSIPHON_CDN_SETS.map((item) => item.id).filter((itemId) =>
      currentSet.has(itemId),
    );
    updatePsiphon({ cdnSets: next });
  };

  const isPsiphonDirect = settings.psiphon.mode === 'direct';
  const isPsiphonCdnSniDisabled = isPsiphonDirect || !settings.psiphon.cdnIps.trim();
  const normalizedPsiphonRegion = settings.psiphon.region.trim().toUpperCase();
  const hasAutoRegionPreset = PSIPHON_REGION_PRESETS.some((preset) => preset.code === '');
  const isPresetPsiphonRegion =
    normalizedPsiphonRegion === '' ||
    PSIPHON_REGION_PRESETS.some((preset) => preset.code === normalizedPsiphonRegion);
  const psiphonRegionOptions = [
    ...(hasAutoRegionPreset ? [] : [{ value: '', label: t('dpiPsiphonRegionAuto') }]),
    ...PSIPHON_REGION_PRESETS.map((preset) => ({
      value: preset.code,
      label: preset.code === '' ? t('dpiPsiphonRegionAuto') : preset.label,
    })),
    ...(!isPresetPsiphonRegion
      ? [
          {
            value: '__custom__',
            label: `${t('dpiPsiphonRegionCustomOption')} (${normalizedPsiphonRegion})`,
          },
        ]
      : []),
  ];

  const normalizedCurrentCipherSuites = normalizeCipherSuites(settings.antiDpiTls.cipherSuites);
  const canonicalCurrentFinalMask = toCanonicalJsonString(settings.finalMask.rawJson);

  const jumpLinks = [
    { id: 'dpi-fragment', symbol: 'Fr', label: 'Fragment' },
    { id: 'dpi-dialmode', symbol: 'Sn', label: 'dialMode' },
    { id: 'dpi-noise', symbol: 'No', label: 'Noise' },
    { id: 'dpi-mux', symbol: 'Mo', label: 'Mux' },
    { id: 'dpi-tls', symbol: 'Cs', label: 'Cipher Suites' },
    { id: 'dpi-finalmask', symbol: 'Fm', label: 'finalMask' },
    { id: 'dpi-psiphon', symbol: 'P', label: 'Psiphon' },
  ];

  return (
    <div class="space-y-5">
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-lab-950 dark:text-lab-50 sm:text-2xl">
          {t('dpiTitle')}
        </h1>
        <p class="mt-0.5 text-sm text-lab-500 dark:text-lab-400">{t('dpiDesc')}</p>
      </div>

      {/* Section Jump Bar */}
      <div class="lab-jump-bar" aria-label="Section shortcuts">
        {jumpLinks.map((item) => (
          <a key={item.id} href={`#${item.id}`} class="lab-jump-chip">
            <span class="rounded-[3px] bg-brand-500/15 px-1 font-mono text-[10px] font-bold text-brand-700 dark:text-brand-300">
              {item.symbol}
            </span>
            <span>{item.label}</span>
          </a>
        ))}
      </div>

      {/* Row 1: Fragment (7 cols) + dialMode SNI-Spoof (5 cols) */}
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card
          id="dpi-fragment"
          className="lg:col-span-7"
          title={t('dpiFragmentCard')}
          elementSymbol="Fr"
          elementNumber="87"
        >
          <div class="space-y-4">
            <ToggleSwitch
              checked={settings.fragment.enabled}
              onChange={(enabled) => updateFragment({ enabled })}
              label={t('dpiFragmentEnable')}
              tooltip={t('dpiFragmentDesc')}
            />

            <div class="grid gap-4 sm:grid-cols-2">
              <div class="sm:col-span-2">
                <TextInput
                  label={t('dpiFragmentPackets')}
                  value={settings.fragment.packets}
                  onChange={(packets) => updateFragment({ packets })}
                  placeholder="tlshello"
                  tooltip={t('dpiFragmentPacketsHint')}
                  disabled={!settings.fragment.enabled}
                  mono
                  ltr
                  rightSlot={
                    <div class="flex shrink-0 items-center gap-1" dir="ltr">
                      {PACKET_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={!settings.fragment.enabled}
                          onClick={() => updateFragment({ packets: preset })}
                          class={`whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                            settings.fragment.packets === preset
                              ? 'bg-brand-600 text-white'
                              : 'bg-lab-200/80 text-lab-700 hover:bg-lab-300 dark:bg-lab-800 dark:text-lab-300'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  }
                />
              </div>

              <TextInput
                label={t('dpiFragmentLength')}
                value={settings.fragment.length}
                onChange={(length) => updateFragment({ length })}
                placeholder="100-200"
                tooltip={t('dpiFragmentLengthHint')}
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
                tooltip={t('dpiFragmentIntervalHint')}
                error={errors.fragmentInterval}
                disabled={!settings.fragment.enabled}
                mono
                ltr
              />
            </div>
          </div>
        </Card>

        <Card
          id="dpi-dialmode"
          className="lg:col-span-5"
          title={t('dpiDialModeCard')}
          tooltip={t('dpiDialModeCardDesc')}
          elementSymbol="Sn"
          elementNumber="50"
        >
          <div class="min-w-0 space-y-4">
            <ToggleSwitch
              checked={settings.dialMode.enabled}
              onChange={(enabled) => updateDialMode({ enabled })}
              label={t('dpiDialModeEnable')}
              tooltip={t('dpiDialModeDesc')}
            />

            <div class="min-w-0 space-y-1.5">
              <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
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

            <TextInput
              label={t('dpiDialModeLabel')}
              value={settings.dialMode.mode}
              onChange={(mode) => updateDialMode({ mode })}
              placeholder={t('dpiDialModePlaceholder')}
              tooltip={t('dpiDialModeHint')}
              error={errors.dialMode}
              disabled={!settings.dialMode.enabled}
              mono
              ltr
            />
          </div>
        </Card>
      </div>

      {/* Row 2: Noise (8 cols) + Mux (4 cols) */}
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card
          id="dpi-noise"
          className="lg:col-span-8"
          title={t('dpiNoiseCard')}
          elementSymbol="No"
          elementNumber="102"
        >
          <div class="space-y-4">
            <ToggleSwitch
              checked={settings.noise.enabled}
              onChange={(enabled) => updateNoise({ enabled })}
              label={t('dpiNoiseEnable')}
              tooltip={t('dpiNoiseDesc')}
            />

            <div class="grid gap-4 sm:grid-cols-2">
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

        <Card
          id="dpi-mux"
          className="lg:col-span-4"
          title={t('dpiMuxCard')}
          elementSymbol="Mo"
          elementNumber="42"
        >
          <div class="space-y-4">
            <ToggleSwitch
              checked={settings.mux.enabled}
              onChange={(enabled) => updateMux({ enabled })}
              label={t('dpiMuxEnable')}
              tooltip={t('dpiMuxDesc')}
            />

            <NumberInput
              label={t('dpiMuxConcurrency')}
              value={settings.mux.concurrency}
              onChange={(concurrency) => updateMux({ concurrency })}
              min={1}
              max={128}
              tooltip={t('dpiMuxConcurrencyHint')}
              disabled={!settings.mux.enabled}
            />
          </div>
        </Card>
      </div>

      {/* Row 3: TLS Fingerprint & Cipher Suites (6 cols) + Xray finalMask (6 cols) */}
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card
          id="dpi-tls"
          className="lg:col-span-6"
          title={t('dpiTlsCard')}
          tooltip={t('dpiTlsCardDesc')}
          elementSymbol="Cs"
          elementNumber="55"
        >
          <div class="min-w-0 space-y-4">
            <SelectInput
              label={t('dpiTlsFingerprint')}
              value={settings.antiDpiTls.fingerprint}
              onChange={(fingerprint) =>
                updateAntiDpiTls({ fingerprint: fingerprint as AntiDpiFingerprintType })
              }
              tooltip={t('dpiTlsFingerprintHint')}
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

            <ToggleSwitch
              checked={settings.antiDpiTls.cipherSuitesEnabled}
              onChange={handleCipherSuitesToggle}
              label={t('dpiCipherSuitesEnable')}
              tooltip={t('dpiCipherSuitesDesc')}
            />

            <div class="min-w-0 space-y-1.5">
              <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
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
              <span class="inline-flex items-center gap-1.5">
                <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
                  {t('dpiCipherSuitesLabel')}
                </label>
                <InfoTooltip content={t('dpiCipherSuitesHint')} />
              </span>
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
                    ? 'border-rose-500 focus:border-rose-500 focus:shadow-[inset_0_-2px_0_0_#f43f5e]'
                    : ''
                }`}
              />
              {errors.antiDpiCipherSuites && (
                <p class="text-xs font-medium text-rose-500">{errors.antiDpiCipherSuites}</p>
              )}
            </div>
          </div>
        </Card>

        <Card
          id="dpi-finalmask"
          className="lg:col-span-6"
          title={t('dpiFinalMaskCard')}
          tooltip={t('dpiFinalMaskCardDesc')}
          elementSymbol="Fm"
          elementNumber="100"
          elementTone="hazmat"
        >
          <div class="min-w-0 space-y-4">
            <ToggleSwitch
              checked={settings.finalMask.enabled}
              onChange={(enabled) => updateFinalMask({ enabled })}
              label={t('dpiFinalMaskEnable')}
              tooltip={t('dpiFinalMaskDesc')}
            />

            {settings.finalMask.enabled && settings.fragment.enabled && (
              <div class="flex items-center justify-between gap-3 rounded-md border border-hazmat-500/45 bg-hazmat-50/90 px-3.5 py-2.5 text-hazmat-950 shadow-sm dark:bg-hazmat-950/40 dark:text-hazmat-200">
                <div class="flex items-center gap-2">
                  <AlertTriangle class="h-4 w-4 shrink-0 text-hazmat-500" />
                  <h3 class="text-xs font-bold">{t('dpiFinalMaskOverrideTitle')}</h3>
                </div>
                <InfoTooltip content={t('dpiFinalMaskOverrideBody')} tone="warning" />
              </div>
            )}

            <div class="min-w-0 space-y-1.5">
              <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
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
              <span class="inline-flex items-center gap-1.5">
                <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
                  {t('dpiFinalMaskJsonLabel')}
                </label>
                <InfoTooltip content={t('dpiFinalMaskJsonHint')} />
              </span>
              <textarea
                rows={6}
                dir="ltr"
                value={settings.finalMask.rawJson}
                disabled={!settings.finalMask.enabled}
                placeholder='{"tcp": []}'
                onInput={(e) =>
                  updateFinalMask({ rawJson: (e.currentTarget as HTMLTextAreaElement).value })
                }
                class={`input-field font-mono text-xs leading-relaxed ${
                  errors.finalMaskJson
                    ? 'border-rose-500 focus:border-rose-500 focus:shadow-[inset_0_-2px_0_0_#f43f5e]'
                    : ''
                }`}
              />
              {errors.finalMaskJson && (
                <p class="text-xs font-medium text-rose-500">{errors.finalMaskJson}</p>
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* Row 4: Psiphon Chain (PattNG) */}
      <Card
        id="dpi-psiphon"
        title={t('dpiPsiphonCard')}
        tooltip={t('dpiPsiphonCardDesc')}
        elementSymbol="P"
        elementNumber="15"
        elementTone="crystal"
      >
        <div class="min-w-0 space-y-5">
          <div class="flex items-center justify-between gap-3 rounded-md border border-crystal-500/35 bg-crystal-50/80 px-3.5 py-2.5 text-lab-900 dark:bg-crystal-950/35 dark:text-crystal-100">
            <div class="flex items-center gap-2">
              <Info class="h-4 w-4 shrink-0 text-crystal-600 dark:text-crystal-400" />
              <h3 class="text-xs font-bold sm:text-sm">{t('dpiPsiphonInfoTitle')}</h3>
            </div>
            <InfoTooltip content={t('dpiPsiphonInfoBody')} />
          </div>

          <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <SelectInput
              label={t('dpiPsiphonChainDirection')}
              value={settings.psiphon.chainDirection}
              onChange={(chainDirection) =>
                updatePsiphon({ chainDirection: chainDirection as PsiphonChainDirection })
              }
              tooltip={t('dpiPsiphonChainDirectionHint')}
              error={errors.psiphonChainDirection}
              options={[
                { value: 'worker-to-psiphon', label: t('dpiPsiphonDirWorkerToPsiphon') },
                { value: 'psiphon-to-worker', label: t('dpiPsiphonDirPsiphonToWorker') },
              ]}
            />

            <SelectInput
              label={t('dpiPsiphonMode')}
              value={settings.psiphon.mode}
              onChange={(mode) => updatePsiphon({ mode: mode as PsiphonMode })}
              tooltip={t('dpiPsiphonModeHint')}
              error={errors.psiphonMode}
              options={[
                { value: 'auto', label: t('dpiPsiphonModeAuto') },
                { value: 'cdn', label: t('dpiPsiphonModeCdn') },
                { value: 'direct', label: t('dpiPsiphonModeDirect') },
              ]}
            />

            <SelectInput
              label={t('dpiPsiphonTactics')}
              value={settings.psiphon.tactics}
              onChange={(tactics) => updatePsiphon({ tactics: tactics as PsiphonTactics })}
              tooltip={t('dpiPsiphonTacticsHint')}
              error={errors.psiphonTactics}
              options={[
                { value: 'auto', label: t('dpiPsiphonTacticsAuto') },
                { value: 'off', label: t('dpiPsiphonTacticsOff') },
                { value: 'on', label: t('dpiPsiphonTacticsOn') },
              ]}
            />

            <SelectInput
              label={t('dpiPsiphonRegionPreset')}
              value={isPresetPsiphonRegion ? normalizedPsiphonRegion : '__custom__'}
              onChange={(value) => {
                if (value !== '__custom__') {
                  updatePsiphon({ region: value });
                }
              }}
              tooltip={t('dpiPsiphonRegionPresetHint')}
              options={psiphonRegionOptions}
            />

            <TextInput
              label={t('dpiPsiphonRegionCustomLabel')}
              value={settings.psiphon.region}
              onChange={(region) => updatePsiphon({ region: region.toUpperCase() })}
              placeholder={t('dpiPsiphonRegionPlaceholder')}
              tooltip={t('dpiPsiphonRegionHint')}
              error={errors.psiphonRegion}
              mono
              ltr
            />

            <div class="flex items-end">
              <div class="w-full">
                <ToggleSwitch
                  checked={settings.psiphon.useBundledList}
                  onChange={(useBundledList) => updatePsiphon({ useBundledList })}
                  label={t('dpiPsiphonBundledList')}
                  tooltip={t('dpiPsiphonBundledListDesc')}
                />
              </div>
            </div>
          </div>

          <div class="grid gap-4 border-t border-lab-200/80 pt-4 dark:border-lab-800 lg:grid-cols-12">
            <div class="min-w-0 space-y-2 lg:col-span-4">
              <span class="inline-flex items-center gap-1.5">
                <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
                  {t('dpiPsiphonCdnSets')}
                </label>
                <InfoTooltip content={t('dpiPsiphonCdnSetsHint')} />
              </span>
              <div class="flex flex-wrap gap-1.5" dir="ltr">
                {PSIPHON_CDN_SETS.map((cdnSet) => {
                  const isActive = settings.psiphon.cdnSets.includes(cdnSet.id);
                  return (
                    <button
                      key={cdnSet.id}
                      type="button"
                      disabled={isPsiphonDirect}
                      onClick={() => togglePsiphonCdnSet(cdnSet.id)}
                      class={presetButtonClass(isActive, isPsiphonDirect)}
                    >
                      {cdnSet.label}
                    </button>
                  );
                })}
              </div>
              {errors.psiphonCdnSets && (
                <p class="text-xs font-medium text-rose-500">{errors.psiphonCdnSets}</p>
              )}
            </div>

            <div class="lg:col-span-4">
              <TextInput
                label={t('dpiPsiphonCdnIps')}
                value={settings.psiphon.cdnIps}
                onChange={(cdnIps) => updatePsiphon({ cdnIps })}
                placeholder={t('dpiPsiphonCdnIpsPlaceholder')}
                tooltip={t('dpiPsiphonCdnIpsHint')}
                error={errors.psiphonCdnIps}
                disabled={isPsiphonDirect}
                mono
                ltr
              />
            </div>

            <div class="lg:col-span-4">
              <TextInput
                label={t('dpiPsiphonCdnSni')}
                value={settings.psiphon.cdnSni}
                onChange={(cdnSni) => updatePsiphon({ cdnSni })}
                placeholder={t('dpiPsiphonCdnSniPlaceholder')}
                tooltip={t('dpiPsiphonCdnSniHint')}
                error={errors.psiphonCdnSni}
                disabled={isPsiphonCdnSniDisabled}
                mono
                ltr
              />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
