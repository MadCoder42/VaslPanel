import type { OutboundMode, PanelSettings } from '@shared/types';
import { CheckCircle2, Network, XCircle } from 'lucide-preact';
import { Card, SelectInput, TagListInput, TextInput } from '../components/FormControls';
import { useI18n } from '../i18n/context';

interface NetworkPageProps {
  settings: PanelSettings;
  errors: Record<string, string>;
  onChange: (patch: Partial<PanelSettings>) => void;
}

function detectChainProtocol(uri: string): { valid: boolean; protocol: string | null } {
  const trimmed = uri.trim();
  if (!trimmed) return { valid: true, protocol: null };
  const match = trimmed.match(/^(vless|trojan|ss|socks5|socks|https|http):\/\//i);
  if (!match) return { valid: false, protocol: null };
  const raw = match[1].toLowerCase();
  const labelMap: Record<string, string> = {
    vless: 'VLESS',
    trojan: 'Trojan',
    ss: 'Shadowsocks',
    socks: 'SOCKS5',
    socks5: 'SOCKS5',
    http: 'HTTP',
    https: 'HTTPS',
  };
  return { valid: true, protocol: labelMap[raw] || raw.toUpperCase() };
}

export function NetworkPage({ settings, errors, onChange }: NetworkPageProps) {
  const { t } = useI18n();
  const chainStatus = detectChainProtocol(settings.chainProxyUri);

  const outboundOptions: { value: OutboundMode; label: string }[] = [
    { value: 'direct', label: t('netModeDirect') },
    { value: 'proxyip', label: t('netModeProxyIp') },
    { value: 'nat64', label: t('netModeNat64') },
    { value: 'socks5', label: t('netModeSocks5') },
    { value: 'http', label: t('netModeHttp') },
  ];

  return (
    <div class="space-y-6">
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-lab-950 dark:text-lab-50 sm:text-2xl">
          {t('netTitle')}
        </h1>
        <p class="mt-1 text-sm text-lab-500 dark:text-lab-400">{t('netDesc')}</p>
      </div>

      {/* Clean IPs & Domains */}
      <Card title={t('netCleanCard')} elementSymbol="Cf" elementNumber="98">
        <div class="grid gap-5 md:grid-cols-2">
          <TagListInput
            label={t('netCleanIps')}
            values={settings.cleanIPs}
            onChange={(cleanIPs) => onChange({ cleanIPs })}
            placeholder={t('netCleanIpsPlaceholder')}
            tooltip={t('netCleanIpsHint')}
            error={errors.cleanIPs}
            rows={5}
          />
          <TagListInput
            label={t('netCleanDomains')}
            values={settings.cleanDomains}
            onChange={(cleanDomains) => onChange({ cleanDomains })}
            placeholder={t('netCleanDomainsPlaceholder')}
            tooltip={t('netCleanDomainsHint')}
            error={errors.cleanDomains}
            rows={5}
          />
        </div>
      </Card>

      {/* Worker-Side Outbound Mode (7 cols) + Client-Side Chain Proxy (5 cols) */}
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card
          className="lg:col-span-7"
          title={t('netOutboundCard')}
          elementSymbol="Ne"
          elementNumber="10"
        >
          <div class="space-y-5">
            <SelectInput
              label={t('netOutboundMode')}
              value={settings.outboundMode}
              onChange={(mode) => onChange({ outboundMode: mode as OutboundMode })}
              options={outboundOptions}
            />

            {settings.outboundMode === 'proxyip' && (
              <TagListInput
                label={t('netProxyIps')}
                values={settings.proxyIPs}
                onChange={(proxyIPs) => onChange({ proxyIPs })}
                placeholder={t('netProxyIpsPlaceholder')}
                tooltip={t('netProxyIpsHint')}
                error={errors.proxyIPs}
                rows={4}
              />
            )}

            {settings.outboundMode === 'nat64' && (
              <TextInput
                label={t('netNat64Prefix')}
                value={settings.nat64Prefix}
                onChange={(nat64Prefix) => onChange({ nat64Prefix })}
                placeholder="2602:fc59:b0:64::"
                tooltip={t('netNat64Hint')}
                error={errors.nat64Prefix}
                mono
                ltr
              />
            )}

            {settings.outboundMode === 'socks5' && (
              <TextInput
                label={t('netSocks5Proxy')}
                value={settings.socks5Proxy}
                onChange={(socks5Proxy) => onChange({ socks5Proxy })}
                placeholder="user:pass@1.2.3.4:1080"
                tooltip={t('netSocks5Hint')}
                mono
                ltr
              />
            )}

            {settings.outboundMode === 'http' && (
              <TextInput
                label={t('netHttpProxy')}
                value={settings.httpProxy}
                onChange={(httpProxy) => onChange({ httpProxy })}
                placeholder="user:pass@1.2.3.4:8080"
                tooltip={t('netHttpHint')}
                mono
                ltr
              />
            )}
          </div>
        </Card>

        {/* Client-Side Chain Proxy */}
        <Card
          className="lg:col-span-5"
          title={t('netChainCard')}
          tooltip={t('netChainDesc')}
          elementSymbol="C"
          elementNumber="6"
          elementTone="crystal"
        >
          <div class="space-y-3">
            <TextInput
              label={t('netChainUri')}
              value={settings.chainProxyUri}
              onChange={(chainProxyUri) => onChange({ chainProxyUri })}
              placeholder="vless://uuid@host:443?security=reality&sni=...#ExitNode"
              tooltip={t('netChainHint')}
              error={errors.chainProxyUri}
              mono
              ltr
            />

            <div class="flex items-center gap-2 pt-1 text-xs">
              {!settings.chainProxyUri.trim() ? (
                <span class="badge-pill bg-lab-200/80 text-lab-600 dark:bg-lab-800 dark:text-lab-400">
                  <Network class="h-3.5 w-3.5" />
                  {t('netChainEmpty')}
                </span>
              ) : chainStatus.valid && chainStatus.protocol ? (
                <span class="badge-pill bg-brand-500/15 text-brand-700 dark:text-brand-300">
                  <CheckCircle2 class="h-3.5 w-3.5" />
                  <span>{t('netChainDetected')}:</span>
                  <strong class="font-mono">{chainStatus.protocol}</strong>
                </span>
              ) : (
                <span class="badge-pill bg-rose-500/15 text-rose-700 dark:text-rose-300">
                  <XCircle class="h-3.5 w-3.5" />
                  <span>{t('netChainInvalid')}</span>
                </span>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
