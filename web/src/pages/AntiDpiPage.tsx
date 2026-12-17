import type { NoiseApplyTo, NoiseType, PanelSettings } from '@shared/types';
import { Layers, RadioTower, Shield } from 'lucide-preact';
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
    </div>
  );
}
