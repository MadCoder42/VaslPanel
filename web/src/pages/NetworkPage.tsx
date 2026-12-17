import type { OutboundMode, PanelSettings } from '@shared/types';
import { CheckCircle2, Globe2, Link, Network, Server, XCircle } from 'lucide-preact';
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
        <h1 class="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
          {t('netTitle')}
        </h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('netDesc')}</p>
      </div>

      {/* Clean IPs & Domains */}
      <Card title={t('netCleanCard')} icon={<Globe2 class="h-5 w-5" />}>
        <div class="grid gap-5 md:grid-cols-2">
          <TagListInput
            label={t('netCleanIps')}
            values={settings.cleanIPs}
            onChange={(cleanIPs) => onChange({ cleanIPs })}
            placeholder={t('netCleanIpsPlaceholder')}
            hint={t('netCleanIpsHint')}
            error={errors.cleanIPs}
            rows={5}
          />
          <TagListInput
            label={t('netCleanDomains')}
            values={settings.cleanDomains}
            onChange={(cleanDomains) => onChange({ cleanDomains })}
            placeholder={t('netCleanDomainsPlaceholder')}
            hint={t('netCleanDomainsHint')}
            error={errors.cleanDomains}
            rows={5}
          />
        </div>
      </Card>

      {/* Worker-Side Outbound Mode */}
      <Card title={t('netOutboundCard')} icon={<Server class="h-5 w-5" />}>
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
              hint={t('netProxyIpsHint')}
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
              hint={t('netNat64Hint')}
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
              hint={t('netSocks5Hint')}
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
              hint={t('netHttpHint')}
              mono
              ltr
            />
          )}
        </div>
      </Card>

      {/* Client-Side Chain Proxy */}
      <Card
        title={t('netChainCard')}
        description={t('netChainDesc')}
        icon={<Link class="h-5 w-5" />}
      >
        <div class="space-y-3">
          <TextInput
            label={t('netChainUri')}
            value={settings.chainProxyUri}
            onChange={(chainProxyUri) => onChange({ chainProxyUri })}
            placeholder="vless://uuid@host:443?security=reality&sni=...#ExitNode"
            hint={t('netChainHint')}
            error={errors.chainProxyUri}
            mono
            ltr
          />

          <div class="flex items-center gap-2 pt-1 text-xs">
            {!settings.chainProxyUri.trim() ? (
              <span class="badge-pill bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                <Network class="h-3.5 w-3.5" />
                {t('netChainEmpty')}
              </span>
            ) : chainStatus.valid && chainStatus.protocol ? (
              <span class="badge-pill bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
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
  );
}
