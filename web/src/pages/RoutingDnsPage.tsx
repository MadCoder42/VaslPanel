import { ANTI_SANCTION_DNS_PRESETS, DEFAULT_SANCTIONED_DOMAINS } from '@shared/constants';
import type { AntiSanctionMode, PanelSettings, SubscriptionUrls } from '@shared/types';
import { Copy } from 'lucide-preact';
import {
  Card,
  SelectInput,
  TagListInput,
  TextInput,
  ToggleSwitch,
} from '../components/FormControls';
import { useToast } from '../components/Toast';
import { useI18n } from '../i18n/context';
import { copyToClipboard } from '../utils/clipboard';

interface RoutingDnsPageProps {
  settings: PanelSettings;
  errors: Record<string, string>;
  subs: SubscriptionUrls | null;
  onChange: (patch: Partial<PanelSettings>) => void;
}

export function RoutingDnsPage({ settings, errors, subs, onChange }: RoutingDnsPageProps) {
  const { t } = useI18n();
  const toast = useToast();

  const updateRouting = (patch: Partial<PanelSettings['routing']>) => {
    onChange({ routing: { ...settings.routing, ...patch } });
  };

  const updateDns = (patch: Partial<PanelSettings['dns']>) => {
    onChange({ dns: { ...settings.dns, ...patch } });
  };

  const updateAntiSanction = (patch: Partial<PanelSettings['antiSanction']>) => {
    onChange({ antiSanction: { ...settings.antiSanction, ...patch } });
  };

  const dohUrl = subs?.doh || `${window.location.origin}/dns-query`;

  const handleCopyDoh = async () => {
    const ok = await copyToClipboard(dohUrl);
    if (ok) toast.success(t('copied'));
  };

  return (
    <div class="space-y-6">
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-lab-950 dark:text-lab-50 sm:text-2xl">
          {t('routeTitle')}
        </h1>
        <p class="mt-1 text-sm text-lab-500 dark:text-lab-400">{t('routeDesc')}</p>
      </div>

      {/* Bypass & Block Presets */}
      <div class="grid gap-6 lg:grid-cols-2">
        <Card title={t('routeBypassCard')} elementSymbol="Ba" elementNumber="56">
          <div class="space-y-3">
            <ToggleSwitch
              checked={settings.routing.bypassLan}
              onChange={(bypassLan) => updateRouting({ bypassLan })}
              label={t('routeBypassLan')}
            />
            <ToggleSwitch
              checked={settings.routing.bypassIran}
              onChange={(bypassIran) => updateRouting({ bypassIran })}
              label={t('routeBypassIran')}
            />
            <ToggleSwitch
              checked={settings.routing.bypassChina}
              onChange={(bypassChina) => updateRouting({ bypassChina })}
              label={t('routeBypassChina')}
            />
            <ToggleSwitch
              checked={settings.routing.bypassRussia}
              onChange={(bypassRussia) => updateRouting({ bypassRussia })}
              label={t('routeBypassRussia')}
            />
          </div>
        </Card>

        <Card title={t('routeBlockCard')} elementSymbol="Br" elementNumber="35" elementTone="hazmat">
          <div class="space-y-3">
            <ToggleSwitch
              checked={settings.routing.blockAds}
              onChange={(blockAds) => updateRouting({ blockAds })}
              label={t('routeBlockAds')}
            />
            <ToggleSwitch
              checked={settings.routing.blockMalware}
              onChange={(blockMalware) => updateRouting({ blockMalware })}
              label={t('routeBlockMalware')}
            />
            <ToggleSwitch
              checked={settings.routing.blockPhishing}
              onChange={(blockPhishing) => updateRouting({ blockPhishing })}
              label={t('routeBlockPhishing')}
            />
            <ToggleSwitch
              checked={settings.routing.blockPorn}
              onChange={(blockPorn) => updateRouting({ blockPorn })}
              label={t('routeBlockPorn')}
            />
            <ToggleSwitch
              checked={settings.routing.blockQuic}
              onChange={(blockQuic) => updateRouting({ blockQuic })}
              label={t('routeBlockQuic')}
            />
          </div>
        </Card>
      </div>

      {/* Anti-Sanction */}
      <Card
        title={t('routeAntiSanctionCard')}
        tooltip={t('routeAntiSanctionCardDesc')}
        elementSymbol="As"
        elementNumber="33"
      >
        <div class="min-w-0 space-y-5">
          <ToggleSwitch
            checked={settings.antiSanction.enabled}
            onChange={(enabled) => updateAntiSanction({ enabled })}
            label={t('routeAntiSanctionEnable')}
            tooltip={t('routeAntiSanctionEnableDesc')}
          />

          {settings.antiSanction.enabled && (
            <div class="min-w-0 space-y-5">
              <SelectInput
                label={t('routeAntiSanctionMode')}
                value={settings.antiSanction.mode}
                onChange={(mode) => updateAntiSanction({ mode: mode as AntiSanctionMode })}
                options={[
                  { value: 'direct-dns', label: t('routeAntiSanctionModeDirectDns') },
                  { value: 'proxy', label: t('routeAntiSanctionModeProxy') },
                ]}
                tooltip={t('routeAntiSanctionModeHint')}
              />

              {settings.antiSanction.mode === 'direct-dns' && (
                <div class="min-w-0 space-y-4">
                  <div class="min-w-0 space-y-2">
                    <label class="block text-xs font-semibold text-lab-700 dark:text-lab-200">
                      {t('routeAntiSanctionPresets')}
                    </label>
                    <div class="flex flex-wrap gap-2">
                      {ANTI_SANCTION_DNS_PRESETS.map((preset) => {
                        const isActive = settings.antiSanction.dns.trim() === preset.dns;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => updateAntiSanction({ dns: preset.dns })}
                            class={`lab-preset-btn ${
                              isActive
                                ? 'border-brand-500 bg-brand-600 text-white shadow-sm shadow-brand-700/25'
                                : 'border-lab-300 bg-white text-lab-700 hover:border-brand-400 dark:border-lab-700 dark:bg-lab-900 dark:text-lab-300 dark:hover:border-brand-500'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <TextInput
                    label={t('routeAntiSanctionDns')}
                    value={settings.antiSanction.dns}
                    onChange={(dns) => updateAntiSanction({ dns })}
                    placeholder="https://free.shecan.ir/dns-query"
                    tooltip={t('routeAntiSanctionDnsHint')}
                    error={errors.antiSanctionDns}
                    mono
                    ltr
                  />
                </div>
              )}

              <ToggleSwitch
                checked={settings.antiSanction.useBuiltInDomains}
                onChange={(useBuiltInDomains) => updateAntiSanction({ useBuiltInDomains })}
                label={`${t('routeAntiSanctionBuiltIn')} (${DEFAULT_SANCTIONED_DOMAINS.length} ${t('routeAntiSanctionDomainsBadge')})`}
                tooltip={t('routeAntiSanctionBuiltInDesc')}
              />

              <TagListInput
                label={t('routeAntiSanctionCustomDomains')}
                values={settings.antiSanction.customDomains}
                onChange={(customDomains) => updateAntiSanction({ customDomains })}
                placeholder="docker.io&#10;gitlab.com&#10;nvidia.com"
                tooltip={t('routeAntiSanctionCustomDomainsHint')}
                error={errors.antiSanctionDomains}
                rows={3}
              />
            </div>
          )}
        </div>
      </Card>

      {/* Custom Routing Rules */}
      <Card title={t('routeCustomCard')} elementSymbol="Cr" elementNumber="24">
        <div class="grid gap-5 md:grid-cols-2">
          <TagListInput
            label={t('routeCustomBypassDomains')}
            values={settings.routing.customBypassDomains}
            onChange={(customBypassDomains) => updateRouting({ customBypassDomains })}
            placeholder="example.ir&#10;bank.local"
            rows={3}
          />
          <TagListInput
            label={t('routeCustomBypassIps')}
            values={settings.routing.customBypassIPs}
            onChange={(customBypassIPs) => updateRouting({ customBypassIPs })}
            placeholder="192.168.1.0/24"
            rows={3}
          />
          <TagListInput
            label={t('routeCustomBlockDomains')}
            values={settings.routing.customBlockDomains}
            onChange={(customBlockDomains) => updateRouting({ customBlockDomains })}
            placeholder="ads.example.com"
            rows={3}
          />
          <TagListInput
            label={t('routeCustomBlockIps')}
            values={settings.routing.customBlockIPs}
            onChange={(customBlockIPs) => updateRouting({ customBlockIPs })}
            placeholder="203.0.113.0/24"
            rows={3}
          />
          <TagListInput
            label={t('routeCustomProxyDomains')}
            values={settings.routing.customProxyDomains}
            onChange={(customProxyDomains) => updateRouting({ customProxyDomains })}
            placeholder="openai.com&#10;github.com"
            rows={3}
          />
          <TagListInput
            label={t('routeCustomProxyIps')}
            values={settings.routing.customProxyIPs}
            onChange={(customProxyIPs) => updateRouting({ customProxyIPs })}
            placeholder="1.1.1.1/32"
            rows={3}
          />
        </div>
      </Card>

      {/* DNS & DoH */}
      <Card title={t('routeDnsCard')} elementSymbol="Dy" elementNumber="66" elementTone="crystal">
        <div class="grid gap-5 md:grid-cols-2">
          <TextInput
            label={t('routeRemoteDns')}
            value={settings.dns.remoteDns}
            onChange={(remoteDns) => updateDns({ remoteDns })}
            placeholder="https://8.8.8.8/dns-query"
            mono
            ltr
          />
          <TextInput
            label={t('routeLocalDns')}
            value={settings.dns.localDns}
            onChange={(localDns) => updateDns({ localDns })}
            placeholder="8.8.8.8"
            mono
            ltr
          />
          <TextInput
            label={t('routeDohUpstream')}
            value={settings.dns.dohUpstream}
            onChange={(dohUpstream) => updateDns({ dohUpstream })}
            placeholder="https://cloudflare-dns.com/dns-query"
            mono
            ltr
          />
          <div class="flex items-end">
            <div class="w-full">
              <ToggleSwitch
                checked={settings.dns.fakeDns}
                onChange={(fakeDns) => updateDns({ fakeDns })}
                label={t('routeFakeDns')}
                tooltip={t('routeFakeDnsDesc')}
              />
            </div>
          </div>
        </div>

        {/* Copyable Private DoH URL */}
        <div class="mt-5 rounded-md border border-crystal-500/35 bg-crystal-500/[0.06] p-3.5">
          <label class="block text-xs font-semibold text-crystal-700 dark:text-crystal-300">
            {t('routeDohEndpointLabel')}
          </label>
          <div class="mt-2 flex items-center gap-2">
            <code
              dir="ltr"
              class="flex-1 truncate rounded-md border border-lab-200 bg-white px-3 py-2 font-mono text-xs text-lab-800 dark:border-lab-800 dark:bg-lab-950 dark:text-lab-200"
            >
              {dohUrl}
            </code>
            <button
              type="button"
              onClick={handleCopyDoh}
              class="btn-primary shrink-0 px-3 py-2 text-xs"
            >
              <Copy class="h-3.5 w-3.5" />
              <span>{t('copy')}</span>
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
