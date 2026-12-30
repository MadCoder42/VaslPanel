import { generateRandomToken } from '@shared/defaults';
import type { PanelSettings, SubscriptionUrls } from '@shared/types';
import { Copy, Download, ExternalLink, QrCode, RefreshCw } from 'lucide-preact';
import { useState } from 'preact/hooks';
import type { ElementBadgeTone } from '../components/ElementBadge';
import { Card, NumberInput, TextInput } from '../components/FormControls';
import { InfoTooltip } from '../components/InfoTooltip';
import { useToast } from '../components/Toast';
import { useI18n } from '../i18n/context';
import { copyToClipboard } from '../utils/clipboard';

interface SubscriptionsPageProps {
  settings: PanelSettings;
  errors: Record<string, string>;
  subs: SubscriptionUrls | null;
  onChange: (patch: Partial<PanelSettings>) => void;
  onOpenQr: (title: string, url: string, showDeepLinks?: boolean) => void;
}

type SubGroupFilter =
  | 'all'
  | 'universal'
  | 'pattng'
  | 'v2ray'
  | 'singbox'
  | 'clash'
  | 'wireguard'
  | 'service';

interface SubItemDef {
  key: string;
  title: string;
  desc: string;
  url: string;
  badge: string;
  badgeColor: string;
  downloadName?: string;
  deepLinkApp?: { label: string; href: string };
  allowQrDeepLinks?: boolean;
}

interface SubGroupDef {
  id: Exclude<SubGroupFilter, 'all'>;
  shortLabel: string;
  title: string;
  tooltip?: string;
  symbol: string;
  number: string;
  tone?: ElementBadgeTone;
  items: SubItemDef[];
}

export function SubscriptionsPage({
  settings,
  errors,
  subs,
  onChange,
  onOpenQr,
}: SubscriptionsPageProps) {
  const { t } = useI18n();
  const toast = useToast();
  const [activeFilter, setActiveFilter] = useState<SubGroupFilter>('all');

  const handleCopy = async (url: string) => {
    const ok = await copyToClipboard(url);
    if (ok) toast.success(t('copied'));
  };

  const titleEncoded = encodeURIComponent(settings.profileTitle || 'Vasl Panel');
  const hiddifyImportHref = (url: string, fallbackSuffix = '') =>
    url.includes('#')
      ? `hiddify://import/${url}`
      : `hiddify://import/${url}#${titleEncoded}${fallbackSuffix}`;
  const clashImportHref = (url: string, fallbackSuffix = '') => {
    const hashIdx = url.indexOf('#');
    const name = hashIdx !== -1 ? url.slice(hashIdx + 1) : `${titleEncoded}${fallbackSuffix}`;
    return `clash://install-config?url=${encodeURIComponent(url)}&name=${name}`;
  };

  const groups: SubGroupDef[] = subs
    ? [
        {
          id: 'universal',
          shortLabel: 'Universal',
          title: t('subUniversalGroup'),
          tooltip: t('subUniversalGroupDesc'),
          symbol: 'U',
          number: '92',
          tone: 'emerald',
          items: [
            {
              key: 'auto',
              title: t('subAutoName'),
              desc: t('subAutoDesc'),
              url: subs.auto,
              badge: 'AUTO',
              badgeColor: 'bg-brand-600 text-white',
              deepLinkApp: { label: 'Hiddify', href: hiddifyImportHref(subs.auto) },
              allowQrDeepLinks: true,
            },
            {
              key: 'normal',
              title: t('subNormalName'),
              desc: t('subNormalDesc'),
              url: subs.normal,
              badge: 'BASE64',
              badgeColor: 'bg-lab-700 text-white',
              deepLinkApp: {
                label: 'v2rayNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.normal)}`,
              },
              allowQrDeepLinks: true,
            },
          ],
        },
        {
          id: 'pattng',
          shortLabel: 'PattNG',
          title: t('subPattngGroup'),
          tooltip: t('subPattngGroupDesc'),
          symbol: 'Pt',
          number: '78',
          tone: 'emerald',
          items: [
            {
              key: 'pattngXray',
              title: t('subPattngXrayName'),
              desc: t('subPattngXrayDesc'),
              url: subs.pattngXray,
              badge: 'PATTNG XRAY',
              badgeColor: 'bg-brand-700 text-white',
              deepLinkApp: {
                label: 'PattNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.pattngXray)}`,
              },
              allowQrDeepLinks: true,
            },
            {
              key: 'pattngAntiDpi',
              title: t('subPattngAntiDpiName'),
              desc: t('subPattngAntiDpiDesc'),
              url: subs.pattngAntiDpi,
              badge: 'PATTNG ANTI-DPI',
              badgeColor: 'bg-brand-600 text-white',
              deepLinkApp: {
                label: 'PattNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.pattngAntiDpi)}`,
              },
              allowQrDeepLinks: true,
            },
            {
              key: 'pattngSniSpoof',
              title: t('subPattngSniSpoofName'),
              desc: t('subPattngSniSpoofDesc'),
              url: subs.pattngSniSpoof,
              badge: 'PATTNG SNI-SPOOF',
              badgeColor: 'bg-crystal-600 text-white',
              deepLinkApp: {
                label: 'PattNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.pattngSniSpoof)}`,
              },
              allowQrDeepLinks: true,
            },
            {
              key: 'pattngWarp',
              title: t('subPattngWarpName'),
              desc: t('subPattngWarpDesc'),
              url: subs.pattngWarp,
              badge: 'PATTNG WARP',
              badgeColor: 'bg-crystal-700 text-white',
              deepLinkApp: {
                label: 'PattNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.pattngWarp)}`,
              },
              allowQrDeepLinks: true,
            },
            {
              key: 'pattngPsiphonXray',
              title: t('subPattngPsiphonXrayName'),
              desc: t('subPattngPsiphonXrayDesc'),
              url: subs.pattngPsiphonXray,
              badge: 'PSIPHON XRAY',
              badgeColor: 'bg-hazmat-600 text-white',
              deepLinkApp: {
                label: 'PattNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.pattngPsiphonXray)}`,
              },
              allowQrDeepLinks: true,
            },
            {
              key: 'pattngPsiphonAntiDpi',
              title: t('subPattngPsiphonAntiDpiName'),
              desc: t('subPattngPsiphonAntiDpiDesc'),
              url: subs.pattngPsiphonAntiDpi,
              badge: 'PSIPHON ANTI-DPI',
              badgeColor: 'bg-hazmat-700 text-white',
              deepLinkApp: {
                label: 'PattNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.pattngPsiphonAntiDpi)}`,
              },
              allowQrDeepLinks: true,
            },
            {
              key: 'pattngPsiphonSniSpoof',
              title: t('subPattngPsiphonSniSpoofName'),
              desc: t('subPattngPsiphonSniSpoofDesc'),
              url: subs.pattngPsiphonSniSpoof,
              badge: 'PSIPHON SNI-SPOOF',
              badgeColor: 'bg-teal-700 text-white',
              deepLinkApp: {
                label: 'PattNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.pattngPsiphonSniSpoof)}`,
              },
              allowQrDeepLinks: true,
            },
          ],
        },
        {
          id: 'v2ray',
          shortLabel: 'v2rayNG',
          title: t('subV2rayGroup'),
          tooltip: t('subV2rayGroupDesc'),
          symbol: 'Xe',
          number: '54',
          tone: 'emerald',
          items: [
            {
              key: 'xray',
              title: t('subXrayName'),
              desc: t('subXrayDesc'),
              url: subs.xray,
              badge: 'XRAY',
              badgeColor: 'bg-brand-700 text-white',
              deepLinkApp: {
                label: 'v2rayNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.xray)}`,
              },
              allowQrDeepLinks: true,
            },
            {
              key: 'antiDpi',
              title: t('subAntiDpiName'),
              desc: t('subAntiDpiDesc'),
              url: subs.antiDpi,
              badge: 'ANTI-DPI',
              badgeColor: 'bg-brand-600 text-white',
              deepLinkApp: {
                label: 'v2rayNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.antiDpi)}`,
              },
              allowQrDeepLinks: true,
            },
            {
              key: 'sniSpoof',
              title: t('subSniSpoofName'),
              desc: t('subSniSpoofDesc'),
              url: subs.sniSpoof,
              badge: 'SNI-SPOOF',
              badgeColor: 'bg-crystal-600 text-white',
              deepLinkApp: {
                label: 'v2rayNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.sniSpoof)}`,
              },
              allowQrDeepLinks: true,
            },
            {
              key: 'warpXray',
              title: t('subWarpXrayName'),
              desc: t('subWarpXrayDesc'),
              url: subs.warpXray,
              badge: 'WARP XRAY',
              badgeColor: 'bg-crystal-700 text-white',
              deepLinkApp: {
                label: 'v2rayNG',
                href: `v2rayng://install-config?url=${encodeURIComponent(subs.warpXray)}`,
              },
              allowQrDeepLinks: true,
            },
          ],
        },
        {
          id: 'singbox',
          shortLabel: 'Sing-box',
          title: t('subSingboxGroup'),
          tooltip: t('subSingboxGroupDesc'),
          symbol: 'Sg',
          number: '106',
          tone: 'emerald',
          items: [
            {
              key: 'singbox',
              title: t('subSingboxName'),
              desc: t('subSingboxDesc'),
              url: subs.singbox,
              badge: 'SING-BOX',
              badgeColor: 'bg-emerald-700 text-white',
              deepLinkApp: { label: 'Hiddify', href: hiddifyImportHref(subs.singbox) },
              allowQrDeepLinks: true,
            },
            {
              key: 'warpSingbox',
              title: t('subWarpSingboxName'),
              desc: t('subWarpSingboxDesc'),
              url: subs.warpSingbox,
              badge: 'WARP SING-BOX',
              badgeColor: 'bg-crystal-600 text-white',
              deepLinkApp: {
                label: 'Hiddify',
                href: hiddifyImportHref(subs.warpSingbox, '-WARP'),
              },
              allowQrDeepLinks: true,
            },
          ],
        },
        {
          id: 'clash',
          shortLabel: 'Clash',
          title: t('subClashGroup'),
          tooltip: t('subClashGroupDesc'),
          symbol: 'Cl',
          number: '17',
          tone: 'hazmat',
          items: [
            {
              key: 'clash',
              title: t('subClashName'),
              desc: t('subClashDesc'),
              url: subs.clash,
              badge: 'CLASH',
              badgeColor: 'bg-hazmat-600 text-white',
              deepLinkApp: { label: 'Clash', href: clashImportHref(subs.clash) },
              allowQrDeepLinks: true,
            },
            {
              key: 'warpClash',
              title: t('subWarpClashName'),
              desc: t('subWarpClashDesc'),
              url: subs.warpClash,
              badge: 'WARP CLASH',
              badgeColor: 'bg-hazmat-700 text-white',
              deepLinkApp: { label: 'Clash', href: clashImportHref(subs.warpClash, '-WARP') },
              allowQrDeepLinks: true,
            },
          ],
        },
        {
          id: 'wireguard',
          shortLabel: 'WireGuard',
          title: t('subWireguardGroup'),
          tooltip: t('subWireguardGroupDesc'),
          symbol: 'W',
          number: '74',
          tone: 'crystal',
          items: [
            {
              key: 'warpWireguard',
              title: t('subWarpWgName'),
              desc: t('subWarpWgDesc'),
              url: subs.warpWireguard,
              badge: 'WG .CONF',
              badgeColor: 'bg-crystal-600 text-white',
              downloadName: 'vasl-warp.conf',
              allowQrDeepLinks: false,
            },
            {
              key: 'warpAmnezia',
              title: t('subWarpAmneziaName'),
              desc: t('subWarpAmneziaDesc'),
              url: subs.warpAmnezia,
              badge: 'AMNEZIAWG',
              badgeColor: 'bg-crystal-700 text-white',
              downloadName: 'vasl-amneziawg.conf',
              allowQrDeepLinks: false,
            },
          ],
        },
        {
          id: 'service',
          shortLabel: 'DoH',
          title: t('subServiceGroup'),
          symbol: 'Dy',
          number: '66',
          tone: 'crystal',
          items: [
            {
              key: 'doh',
              title: t('subDohName'),
              desc: t('subDohDesc'),
              url: subs.doh,
              badge: 'DoH',
              badgeColor: 'bg-crystal-600 text-white',
              allowQrDeepLinks: false,
            },
          ],
        },
      ]
    : [];

  const visibleGroups =
    activeFilter === 'all' ? groups : groups.filter((group) => group.id === activeFilter);

  const renderRow = (item: SubItemDef) => (
    <div
      key={item.key}
      class="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-lab-50/75 dark:hover:bg-lab-850/45 sm:px-5 lg:flex-row lg:items-center lg:gap-4"
    >
      {/* Left: Tag & Title */}
      <div class="flex min-w-0 items-center gap-2 lg:w-64 lg:shrink-0">
        <span
          class={`shrink-0 whitespace-nowrap rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] font-bold ${item.badgeColor}`}
        >
          {item.badge}
        </span>
        <h3 class="min-w-0 truncate text-[13px] font-bold text-lab-950 dark:text-lab-50">
          {item.title}
        </h3>
        <InfoTooltip content={item.desc} />
      </div>

      {/* Middle: Monospace URI Readout */}
      <code
        dir="ltr"
        class="block min-w-0 flex-1 truncate rounded-md border border-lab-200/90 bg-lab-50/80 px-2.5 py-1.5 text-left font-mono text-xs text-lab-700 dark:border-lab-800 dark:bg-lab-950/80 dark:text-lab-300"
      >
        {item.url}
      </code>

      {/* Right: Crisp Action Controls */}
      <div class="flex shrink-0 flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleCopy(item.url)}
          class="btn-secondary flex-1 whitespace-nowrap px-2.5 py-1.5 text-xs sm:flex-initial"
        >
          <Copy class="h-3.5 w-3.5 shrink-0" />
          <span>{t('copy')}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenQr(item.title, item.url, item.allowQrDeepLinks)}
          class="btn-primary flex-1 whitespace-nowrap px-2.5 py-1.5 text-xs sm:flex-initial"
        >
          <QrCode class="h-3.5 w-3.5 shrink-0" />
          <span>{t('qrCode')}</span>
        </button>

        {item.deepLinkApp && (
          <a
            href={item.deepLinkApp.href}
            class="btn-secondary flex-1 whitespace-nowrap px-2.5 py-1.5 text-xs sm:flex-initial"
          >
            <ExternalLink class="h-3.5 w-3.5 shrink-0" />
            <span>{item.deepLinkApp.label}</span>
          </a>
        )}

        {item.downloadName && (
          <a
            href={item.url}
            download={item.downloadName}
            class="btn-secondary flex-1 whitespace-nowrap px-2.5 py-1.5 text-xs sm:flex-initial"
          >
            <Download class="h-3.5 w-3.5 shrink-0" />
            <span>{t('subDownloadConf')}</span>
          </a>
        )}
      </div>
    </div>
  );

  return (
    <div class="space-y-5">
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-lab-950 dark:text-lab-50 sm:text-2xl">
          {t('subTitle')}
        </h1>
        <p class="mt-0.5 text-sm text-lab-500 dark:text-lab-400">{t('subDesc')}</p>
      </div>

      {/* Profile Metadata & Secret Paths */}
      <Card title={t('subProfileCard')} elementSymbol="Sb" elementNumber="51">
        <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <TextInput
            label={t('subProfileTitle')}
            value={settings.profileTitle}
            onChange={(profileTitle) => onChange({ profileTitle })}
            placeholder="Vasl Panel"
          />
          <NumberInput
            label={t('subUpdateInterval')}
            value={settings.updateIntervalHours}
            onChange={(updateIntervalHours) => onChange({ updateIntervalHours })}
            min={1}
            max={168}
            error={errors.updateIntervalHours}
          />
          <TextInput
            label={t('subSubPath')}
            value={settings.subPath}
            onChange={(subPath) => onChange({ subPath })}
            tooltip={t('subSubPathHint')}
            error={errors.subPath}
            mono
            ltr
          />
          <TextInput
            label={t('subPanelPath')}
            value={settings.panelPath}
            onChange={(panelPath) => onChange({ panelPath })}
            tooltip={`${t('subPanelPathHint')} ${t('subPathChangeWarn')}`}
            tooltipTone="warning"
            error={errors.panelPath}
            mono
            ltr
          />
          <div class="md:col-span-2 lg:col-span-4">
            <TextInput
              label={t('subTokenLabel')}
              value={settings.subToken}
              onChange={(subToken) => onChange({ subToken })}
              tooltip={t('subTokenHint')}
              error={errors.subToken}
              mono
              ltr
              rightSlot={
                <button
                  type="button"
                  onClick={() => onChange({ subToken: generateRandomToken(16) })}
                  class="inline-flex items-center gap-1 rounded-md bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-brand-500"
                >
                  <RefreshCw class="h-3 w-3" />
                  <span>{t('subTokenRegenerate')}</span>
                </button>
              }
            />
          </div>
        </div>
      </Card>

      {/* Precision Category Filter Strip */}
      {groups.length > 0 && (
        <div
          role="tablist"
          aria-label="Subscription categories"
          class="lab-jump-bar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === 'all'}
            onClick={() => setActiveFilter('all')}
            class={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeFilter === 'all'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-lab-600 hover:bg-lab-100 hover:text-lab-950 dark:text-lab-300 dark:hover:bg-lab-850 dark:hover:text-lab-50'
            }`}
          >
            {t('subFilterAll')}
          </button>
          {groups.map((group) => (
            <button
              key={group.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === group.id}
              onClick={() => setActiveFilter(group.id)}
              class={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeFilter === group.id
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-lab-600 hover:bg-lab-100 hover:text-lab-950 dark:text-lab-300 dark:hover:bg-lab-850 dark:hover:text-lab-50'
              }`}
            >
              {group.shortLabel}
            </button>
          ))}
        </div>
      )}

      {/* Flat Hairline-Divided Client Groups (Zero Nested Cards) */}
      <div class="space-y-5">
        {visibleGroups.map((group) => (
          <Card
            key={group.id}
            title={group.title}
            tooltip={group.tooltip}
            elementSymbol={group.symbol}
            elementNumber={group.number}
            elementTone={group.tone}
            noPadding
          >
            <div class="divide-y divide-lab-200/80 dark:divide-lab-800/90">
              {group.items.map(renderRow)}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
