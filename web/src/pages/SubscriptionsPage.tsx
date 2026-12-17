import type { PanelSettings, SubscriptionUrls } from '@shared/types';
import {
  Copy,
  Download,
  ExternalLink,
  Globe,
  Link2,
  QrCode,
  Settings2,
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

  const coreItems: SubItemDef[] = subs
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
            href: `hiddify://import/${subs.auto}#${titleEncoded}`,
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
          key: 'fragment',
          title: t('subFragmentName'),
          desc: t('subFragmentDesc'),
          url: subs.fragment,
          badge: 'FRAGMENT',
          badgeColor: 'bg-purple-600 text-white',
          deepLinkApp: {
            label: 'v2rayNG',
            href: `v2rayng://install-config?url=${encodeURIComponent(subs.fragment)}`,
          },
          allowQrDeepLinks: true,
        },
        {
          key: 'singbox',
          title: t('subSingboxName'),
          desc: t('subSingboxDesc'),
          url: subs.singbox,
          badge: 'SING-BOX',
          badgeColor: 'bg-emerald-600 text-white',
          deepLinkApp: {
            label: 'Hiddify',
            href: `hiddify://import/${subs.singbox}#${titleEncoded}`,
          },
          allowQrDeepLinks: true,
        },
        {
          key: 'clash',
          title: t('subClashName'),
          desc: t('subClashDesc'),
          url: subs.clash,
          badge: 'CLASH',
          badgeColor: 'bg-amber-600 text-white',
          deepLinkApp: {
            label: 'Clash',
            href: `clash://install-config?url=${encodeURIComponent(subs.clash)}&name=${titleEncoded}`,
          },
          allowQrDeepLinks: true,
        },
      ]
    : [];

  const warpItems: SubItemDef[] = subs
    ? [
        {
          key: 'warpXray',
          title: t('subWarpXrayName'),
          desc: t('subWarpXrayDesc'),
          url: subs.warpXray,
          badge: 'WARP XRAY',
          badgeColor: 'bg-indigo-600 text-white',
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
            href: `hiddify://import/${subs.warpSingbox}#${titleEncoded}-WARP`,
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
            href: `clash://install-config?url=${encodeURIComponent(subs.warpClash)}&name=${titleEncoded}-WARP`,
          },
          allowQrDeepLinks: true,
        },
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
      class="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/75 p-4 transition hover:border-brand-400/60 dark:border-slate-800 dark:bg-slate-950/50"
    >
      <div>
        <div class="flex items-center gap-2">
          <span class={`rounded-md px-2 py-0.5 text-[10px] font-bold ${item.badgeColor}`}>
            {item.badge}
          </span>
          <h3 class="text-sm font-bold text-slate-900 dark:text-white">{item.title}</h3>
        </div>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
      </div>

      <code
        dir="ltr"
        class="block truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
      >
        {item.url}
      </code>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleCopy(item.url)}
          class="btn-secondary px-3 py-1.5 text-xs"
        >
          <Copy class="h-3.5 w-3.5" />
          <span>{t('copy')}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenQr(item.title, item.url, item.allowQrDeepLinks)}
          class="btn-primary px-3 py-1.5 text-xs"
        >
          <QrCode class="h-3.5 w-3.5" />
          <span>{t('qrCode')}</span>
        </button>

        {item.deepLinkApp && (
          <a href={item.deepLinkApp.href} class="btn-secondary px-3 py-1.5 text-xs">
            <ExternalLink class="h-3.5 w-3.5" />
            <span>{item.deepLinkApp.label}</span>
          </a>
        )}

        {item.downloadName && (
          <a
            href={item.url}
            download={item.downloadName}
            class="btn-secondary px-3 py-1.5 text-xs"
          >
            <Download class="h-3.5 w-3.5" />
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
        </div>
      </Card>

      {/* Core Proxy Subscriptions */}
      <Card title={t('subCoreGroup')} icon={<Link2 class="h-5 w-5" />}>
        <div class="grid gap-4 md:grid-cols-2">{coreItems.map(renderItem)}</div>
      </Card>

      {/* WARP Subscriptions */}
      <Card title={t('subWarpGroup')} icon={<Sparkles class="h-5 w-5" />}>
        <div class="grid gap-4 md:grid-cols-2">{warpItems.map(renderItem)}</div>
      </Card>

      {/* Private Services */}
      <Card title={t('subServiceGroup')} icon={<Globe class="h-5 w-5" />}>
        <div class="grid gap-4 md:grid-cols-2">{serviceItems.map(renderItem)}</div>
      </Card>
    </div>
  );
}
