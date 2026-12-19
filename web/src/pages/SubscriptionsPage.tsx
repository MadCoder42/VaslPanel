import { generateRandomToken } from '@shared/defaults';
import type { PanelSettings, SubscriptionUrls } from '@shared/types';
import {
  Copy,
  Download,
  ExternalLink,
  Globe,
  Layers,
  Link2,
  Lock,
  QrCode,
  RefreshCw,
  Settings2,
  Shield,
  Smartphone,
  Sparkles,
} from 'lucide-preact';
import { Card, NumberInput, TextInput } from '../components/FormControls';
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

export function SubscriptionsPage({
  settings,
  errors,
  subs,
  onChange,
  onOpenQr,
}: SubscriptionsPageProps) {
  const { t } = useI18n();
  const toast = useToast();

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

  const universalItems: SubItemDef[] = subs
    ? [
        {
          key: 'auto',
          title: t('subAutoName'),
          desc: t('subAutoDesc'),
          url: subs.auto,
          badge: 'AUTO',
          badgeColor: 'bg-brand-600 text-white',
          deepLinkApp: {
            label: 'Hiddify',
            href: hiddifyImportHref(subs.auto),
          },
          allowQrDeepLinks: true,
        },
        {
          key: 'normal',
          title: t('subNormalName'),
          desc: t('subNormalDesc'),
          url: subs.normal,
          badge: 'BASE64',
          badgeColor: 'bg-slate-700 text-white',
          deepLinkApp: {
            label: 'v2rayNG',
            href: `v2rayng://install-config?url=${encodeURIComponent(subs.normal)}`,
          },
          allowQrDeepLinks: true,
        },
      ]
    : [];

  const pattngItems: SubItemDef[] = subs
    ? [
        {
          key: 'pattngXray',
          title: t('subPattngXrayName'),
          desc: t('subPattngXrayDesc'),
          url: subs.pattngXray,
          badge: 'PATTNG XRAY',
          badgeColor: 'bg-indigo-600 text-white',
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
          badgeColor: 'bg-purple-600 text-white',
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
          badgeColor: 'bg-sky-600 text-white',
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
          badgeColor: 'bg-rose-600 text-white',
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
          badgeColor: 'bg-teal-600 text-white',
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
          badgeColor: 'bg-violet-600 text-white',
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
          badgeColor: 'bg-cyan-600 text-white',
          deepLinkApp: {
            label: 'PattNG',
            href: `v2rayng://install-config?url=${encodeURIComponent(subs.pattngPsiphonSniSpoof)}`,
          },
          allowQrDeepLinks: true,
        },
      ]
    : [];

  const v2rayItems: SubItemDef[] = subs
    ? [
        {
          key: 'xray',
          title: t('subXrayName'),
          desc: t('subXrayDesc'),
          url: subs.xray,
          badge: 'XRAY',
          badgeColor: 'bg-indigo-600 text-white',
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
          badgeColor: 'bg-purple-600 text-white',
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
          badgeColor: 'bg-sky-600 text-white',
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
          badgeColor: 'bg-indigo-600 text-white',
          deepLinkApp: {
            label: 'v2rayNG',
            href: `v2rayng://install-config?url=${encodeURIComponent(subs.warpXray)}`,
          },
          allowQrDeepLinks: true,
        },
      ]
    : [];

  const singboxItems: SubItemDef[] = subs
    ? [
        {
          key: 'singbox',
          title: t('subSingboxName'),
          desc: t('subSingboxDesc'),
          url: subs.singbox,
          badge: 'SING-BOX',
          badgeColor: 'bg-emerald-600 text-white',
          deepLinkApp: {
            label: 'Hiddify',
            href: hiddifyImportHref(subs.singbox),
          },
          allowQrDeepLinks: true,
        },
        {
          key: 'warpSingbox',
          title: t('subWarpSingboxName'),
          desc: t('subWarpSingboxDesc'),
          url: subs.warpSingbox,
          badge: 'WARP SING-BOX',
          badgeColor: 'bg-emerald-600 text-white',
          deepLinkApp: {
            label: 'Hiddify',
            href: hiddifyImportHref(subs.warpSingbox, '-WARP'),
          },
          allowQrDeepLinks: true,
        },
      ]
    : [];

  const clashItems: SubItemDef[] = subs
    ? [
        {
          key: 'clash',
          title: t('subClashName'),
          desc: t('subClashDesc'),
          url: subs.clash,
          badge: 'CLASH',
          badgeColor: 'bg-amber-600 text-white',
          deepLinkApp: {
            label: 'Clash',
            href: clashImportHref(subs.clash),
          },
          allowQrDeepLinks: true,
        },
        {
          key: 'warpClash',
          title: t('subWarpClashName'),
          desc: t('subWarpClashDesc'),
          url: subs.warpClash,
          badge: 'WARP CLASH',
          badgeColor: 'bg-amber-600 text-white',
          deepLinkApp: {
            label: 'Clash',
            href: clashImportHref(subs.warpClash, '-WARP'),
          },
          allowQrDeepLinks: true,
        },
      ]
    : [];

  const wireguardItems: SubItemDef[] = subs
    ? [
        {
          key: 'warpWireguard',
          title: t('subWarpWgName'),
          desc: t('subWarpWgDesc'),
          url: subs.warpWireguard,
          badge: 'WG .CONF',
          badgeColor: 'bg-rose-600 text-white',
          downloadName: 'vasl-warp.conf',
          allowQrDeepLinks: false,
        },
        {
          key: 'warpAmnezia',
          title: t('subWarpAmneziaName'),
          desc: t('subWarpAmneziaDesc'),
          url: subs.warpAmnezia,
          badge: 'AMNEZIAWG',
          badgeColor: 'bg-fuchsia-600 text-white',
          downloadName: 'vasl-amneziawg.conf',
          allowQrDeepLinks: false,
        },
      ]
    : [];

  const serviceItems: SubItemDef[] = subs
    ? [
        {
          key: 'doh',
          title: t('subDohName'),
          desc: t('subDohDesc'),
          url: subs.doh,
          badge: 'DoH',
          badgeColor: 'bg-cyan-600 text-white',
          allowQrDeepLinks: false,
        },
      ]
    : [];

  const renderItem = (item: SubItemDef) => (
    <div
      key={item.key}
      class="flex min-w-0 flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/75 p-3.5 transition hover:border-brand-400/60 dark:border-slate-800 dark:bg-slate-950/50 sm:p-4"
    >
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <span
            class={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-bold ${item.badgeColor}`}
          >
            {item.badge}
          </span>
          <h3 class="min-w-0 break-words text-sm font-bold text-slate-900 dark:text-white">
            {item.title}
          </h3>
        </div>
        <p class="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {item.desc}
        </p>
      </div>

      <code
        dir="ltr"
        class="block w-full max-w-full truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
      >
        {item.url}
      </code>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleCopy(item.url)}
          class="btn-secondary flex-1 whitespace-nowrap px-3 py-1.5 text-xs sm:flex-initial"
        >
          <Copy class="h-3.5 w-3.5 shrink-0" />
          <span>{t('copy')}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenQr(item.title, item.url, item.allowQrDeepLinks)}
          class="btn-primary flex-1 whitespace-nowrap px-3 py-1.5 text-xs sm:flex-initial"
        >
          <QrCode class="h-3.5 w-3.5 shrink-0" />
          <span>{t('qrCode')}</span>
        </button>

        {item.deepLinkApp && (
          <a
            href={item.deepLinkApp.href}
            class="btn-secondary flex-1 whitespace-nowrap px-3 py-1.5 text-xs sm:flex-initial"
          >
            <ExternalLink class="h-3.5 w-3.5 shrink-0" />
            <span>{item.deepLinkApp.label}</span>
          </a>
        )}

        {item.downloadName && (
          <a
            href={item.url}
            download={item.downloadName}
            class="btn-secondary flex-1 whitespace-nowrap px-3 py-1.5 text-xs sm:flex-initial"
          >
            <Download class="h-3.5 w-3.5 shrink-0" />
            <span>{t('subDownloadConf')}</span>
          </a>
        )}
      </div>
    </div>
  );

  return (
    <div class="space-y-6">
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
          {t('subTitle')}
        </h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('subDesc')}</p>
      </div>

      {/* Profile Metadata & Secret Paths */}
      <Card title={t('subProfileCard')} icon={<Settings2 class="h-5 w-5" />}>
        <div class="grid gap-5 md:grid-cols-2">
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
            hint={t('subSubPathHint')}
            error={errors.subPath}
            mono
            ltr
          />
          <TextInput
            label={t('subPanelPath')}
            value={settings.panelPath}
            onChange={(panelPath) => onChange({ panelPath })}
            hint={`${t('subPanelPathHint')} ${t('subPathChangeWarn')}`}
            error={errors.panelPath}
            mono
            ltr
          />
          <div class="md:col-span-2">
            <TextInput
              label={t('subTokenLabel')}
              value={settings.subToken}
              onChange={(subToken) => onChange({ subToken })}
              hint={t('subTokenHint')}
              error={errors.subToken}
              mono
              ltr
              rightSlot={
                <button
                  type="button"
                  onClick={() => onChange({ subToken: generateRandomToken(16) })}
                  class="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-brand-500"
                >
                  <RefreshCw class="h-3 w-3" />
                  <span>{t('subTokenRegenerate')}</span>
                </button>
              }
            />
          </div>
        </div>
      </Card>

      {/* 1. Universal / Shared Clients */}
      <Card
        title={t('subUniversalGroup')}
        description={t('subUniversalGroupDesc')}
        icon={<Link2 class="h-5 w-5" />}
      >
        <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 sm:gap-4">
          {universalItems.map(renderItem)}
        </div>
      </Card>

      {/* 2. PattNG / PattN */}
      <Card
        title={t('subPattngGroup')}
        description={t('subPattngGroupDesc')}
        icon={<Shield class="h-5 w-5" />}
      >
        <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 sm:gap-4">
          {pattngItems.map(renderItem)}
        </div>
      </Card>

      {/* 3. v2rayNG / v2rayN / Streisand */}
      <Card
        title={t('subV2rayGroup')}
        description={t('subV2rayGroupDesc')}
        icon={<Smartphone class="h-5 w-5" />}
      >
        <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 sm:gap-4">
          {v2rayItems.map(renderItem)}
        </div>
      </Card>

      {/* 4. Hiddify / Sing-box / Nekobox */}
      <Card
        title={t('subSingboxGroup')}
        description={t('subSingboxGroupDesc')}
        icon={<Layers class="h-5 w-5" />}
      >
        <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 sm:gap-4">
          {singboxItems.map(renderItem)}
        </div>
      </Card>

      {/* 5. Clash Meta / Mihomo / FlClash */}
      <Card
        title={t('subClashGroup')}
        description={t('subClashGroupDesc')}
        icon={<Sparkles class="h-5 w-5" />}
      >
        <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 sm:gap-4">
          {clashItems.map(renderItem)}
        </div>
      </Card>

      {/* 6. WireGuard / AmneziaWG */}
      <Card
        title={t('subWireguardGroup')}
        description={t('subWireguardGroupDesc')}
        icon={<Lock class="h-5 w-5" />}
      >
        <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 sm:gap-4">
          {wireguardItems.map(renderItem)}
        </div>
      </Card>

      {/* 7. Private Services */}
      <Card title={t('subServiceGroup')} icon={<Globe class="h-5 w-5" />}>
        <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2 sm:gap-4">
          {serviceItems.map(renderItem)}
        </div>
      </Card>
    </div>
  );
}
