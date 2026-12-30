import type { PanelSettings, PanelStatusResponse, SubscriptionUrls } from '@shared/types';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Database,
  ExternalLink,
  Link2,
  QrCode,
  Send,
  Shield,
} from 'lucide-preact';
import { useState } from 'preact/hooks';
import { ElementBadge, type ElementBadgeTone } from '../components/ElementBadge';
import { Card } from '../components/FormControls';
import { InfoTooltip } from '../components/InfoTooltip';
import type { NavTab } from '../components/Layout';
import { useToast } from '../components/Toast';
import { useI18n } from '../i18n/context';
import { copyToClipboard } from '../utils/clipboard';

interface DashboardPageProps {
  status: PanelStatusResponse;
  settings: PanelSettings;
  subs: SubscriptionUrls | null;
  onOpenQr: (title: string, url: string) => void;
  onNavigate: (tab: NavTab) => void;
}

type QuickSubId = 'auto' | 'xray' | 'singbox' | 'clash' | 'warp';

export function DashboardPage({
  status,
  settings,
  subs,
  onOpenQr,
  onNavigate,
}: DashboardPageProps) {
  const { t } = useI18n();
  const toast = useToast();
  const [selectedSub, setSelectedSub] = useState<QuickSubId>('auto');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, url: string) => {
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopiedId(id);
      toast.success(t('copied'));
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    }
  };

  const titleEncoded = encodeURIComponent(settings.profileTitle || 'Vasl Panel');
  const hiddifyHref = (url: string) =>
    url.includes('#') ? `hiddify://import/${url}` : `hiddify://import/${url}#${titleEncoded}`;
  const clashHref = (url: string) => {
    const hashIdx = url.indexOf('#');
    const name = hashIdx !== -1 ? url.slice(hashIdx + 1) : titleEncoded;
    return `clash://install-config?url=${encodeURIComponent(url)}&name=${name}`;
  };

  const quickSubs = subs
    ? [
        {
          id: 'auto' as const,
          short: 'AUTO',
          title: t('subAutoName'),
          desc: t('subAutoDesc'),
          url: subs.auto,
          accent: 'bg-brand-600 text-white',
          appLabel: 'Hiddify',
          appHref: hiddifyHref(subs.auto),
        },
        {
          id: 'xray' as const,
          short: 'XRAY',
          title: t('subXrayName'),
          desc: t('subXrayDesc'),
          url: subs.xray,
          accent: 'bg-brand-700 text-white',
          appLabel: 'v2rayNG',
          appHref: `v2rayng://install-config?url=${encodeURIComponent(subs.xray)}`,
        },
        {
          id: 'singbox' as const,
          short: 'SING-BOX',
          title: t('subSingboxName'),
          desc: t('subSingboxDesc'),
          url: subs.singbox,
          accent: 'bg-emerald-700 text-white',
          appLabel: 'Hiddify',
          appHref: hiddifyHref(subs.singbox),
        },
        {
          id: 'clash' as const,
          short: 'CLASH',
          title: t('subClashName'),
          desc: t('subClashDesc'),
          url: subs.clash,
          accent: 'bg-hazmat-600 text-white',
          appLabel: 'Clash',
          appHref: clashHref(subs.clash),
        },
        {
          id: 'warp' as const,
          short: 'WARP',
          title: t('subWarpSingboxName'),
          desc: t('subWarpSingboxDesc'),
          url: subs.warpSingbox,
          accent: 'bg-crystal-600 text-white',
          appLabel: 'Hiddify',
          appHref: hiddifyHref(subs.warpSingbox),
        },
      ]
    : [];

  const activeSub = quickSubs.find((item) => item.id === selectedSub) ?? quickSubs[0] ?? null;

  const protocolMatrix: {
    label: string;
    symbol: string;
    number: string;
    active: boolean;
    tone: ElementBadgeTone;
    target: NavTab;
  }[] = [
    {
      label: 'VLESS',
      symbol: 'V',
      number: '23',
      active: settings.vlessEnabled,
      tone: 'emerald',
      target: 'protocols',
    },
    {
      label: 'Trojan',
      symbol: 'Ti',
      number: '22',
      active: settings.trojanEnabled,
      tone: 'emerald',
      target: 'protocols',
    },
    {
      label: 'WARP',
      symbol: 'W',
      number: '74',
      active: settings.warp.enabled,
      tone: 'crystal',
      target: 'warp',
    },
    {
      label: 'DoH',
      symbol: 'Dy',
      number: '66',
      active: status.protocols.doh,
      tone: 'crystal',
      target: 'routing',
    },
  ];

  const activeShields = [
    settings.fragment.enabled ? 'Fragment' : null,
    settings.dialMode.enabled ? 'SNI-Spoof' : null,
    settings.finalMask.enabled ? 'finalMask' : null,
    settings.warp.pro.enabled ? 'AmneziaWG' : null,
  ].filter(Boolean) as string[];

  const cleanEndpointCount = settings.cleanIPs.length + settings.cleanDomains.length;

  return (
    <div class="space-y-5">
      {/* Compact Page Masthead */}
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold tracking-tight text-lab-950 dark:text-lab-50 sm:text-2xl">
            {t('dashOverviewTitle')}
          </h1>
          <p class="mt-0.5 text-sm text-lab-500 dark:text-lab-400">{t('dashOverviewDesc')}</p>
        </div>
        <div class="flex items-center gap-2 font-mono text-xs text-lab-500 dark:text-lab-400" dir="ltr">
          <span class="h-2 w-2 rounded-full bg-brand-500" />
          <span class="truncate max-w-[240px]">{status.hostname}</span>
        </div>
      </div>

      {/* Compact Stateless Warning Strip */}
      {!status.kvBound && (
        <div class="flex items-center justify-between gap-3 rounded-lg border border-hazmat-500/45 bg-hazmat-50/90 px-4 py-2.5 text-hazmat-950 shadow-sm dark:bg-hazmat-950/40 dark:text-hazmat-200">
          <div class="flex items-center gap-2.5">
            <AlertTriangle class="h-4 w-4 shrink-0 text-hazmat-500" />
            <h3 class="text-xs font-bold sm:text-sm">{t('dashStatelessWarningTitle')}</h3>
          </div>
          <InfoTooltip content={t('dashStatelessWarningBody')} tone="warning" />
        </div>
      )}

      {/* Asymmetric 12-Col Bento Command Deck */}
      <div class="lab-stagger grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Primary Telemetry & Protocol Matrix (7 cols) */}
        <Card
          className="lg:col-span-7"
          title={t('dashEdgeLocation')}
          elementSymbol="Os"
          elementNumber="76"
          noPadding
          actions={
            <span
              class={`badge-pill border font-mono text-[11px] ${
                status.kvBound
                  ? 'border-brand-500/30 bg-brand-500/10 text-brand-700 dark:text-brand-300'
                  : 'border-hazmat-500/35 bg-hazmat-500/15 text-hazmat-800 dark:text-hazmat-300'
              }`}
            >
              <Database class="h-3 w-3" />
              <span>{status.kvBound ? t('dashKvPersistent') : t('dashKvReadOnly')}</span>
            </span>
          }
        >
          {/* Edge Node Readout Strip */}
          <div class="grid grid-cols-1 divide-y divide-lab-200/80 dark:divide-lab-800/90 sm:grid-cols-12 sm:divide-x sm:divide-y-0 sm:rtl:divide-x-reverse">
            <div class="flex items-center justify-between gap-4 p-4 sm:col-span-5 sm:p-5">
              <div>
                <div class="text-[11px] font-semibold text-lab-500 dark:text-lab-400">
                  {t('edgeColo')}
                </div>
                <div class="mt-1 font-mono text-3xl font-black tracking-tight tabular-nums text-brand-700 dark:text-brand-400">
                  {status.colo || 'CF'}
                </div>
              </div>
              <div class="flex h-11 w-11 items-center justify-center rounded-md border border-brand-500/25 bg-brand-500/10 text-brand-600 dark:text-brand-400">
                <Activity class="h-5 w-5" />
              </div>
            </div>

            <div class="flex flex-col justify-center gap-1.5 p-4 sm:col-span-7 sm:p-5">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="text-lab-500 dark:text-lab-400">{t('dashHostLabel')}</span>
                <code
                  dir="ltr"
                  class="truncate font-mono font-semibold text-lab-900 dark:text-lab-100"
                >
                  {status.hostname}
                </code>
              </div>
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="text-lab-500 dark:text-lab-400">{t('dashStorageStatus')}</span>
                <span class="inline-flex items-center gap-1.5 font-mono font-semibold text-lab-800 dark:text-lab-200">
                  <span
                    class={`h-2 w-2 rounded-full ${
                      status.kvBound ? 'bg-brand-500' : 'bg-hazmat-500'
                    }`}
                  />
                  {status.kvBound ? 'PANEL_KV' : 'ENV / Defaults'}
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Periodic Protocol Matrix */}
          <div class="border-t border-lab-200/85 bg-lab-50/50 p-4 dark:border-lab-800/90 dark:bg-lab-950/40 sm:p-5">
            <div class="mb-3 flex items-center justify-between">
              <span class="text-xs font-bold text-lab-600 dark:text-lab-300">
                {t('dashActiveProtocols')}
              </span>
              <span class="font-mono text-[11px] tabular-nums text-lab-500 dark:text-lab-400">
                {protocolMatrix.filter((p) => p.active).length} / {protocolMatrix.length}
              </span>
            </div>

            <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {protocolMatrix.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onNavigate(p.target)}
                  class={`group flex flex-col items-start gap-2.5 rounded-md border border-t-2 p-3 text-start transition-[border-color,background-color,transform] duration-150 hover:-translate-y-0.5 active:translate-y-0 ${
                    p.active
                      ? p.tone === 'crystal'
                        ? 'border-lab-200 border-t-crystal-500 bg-white dark:border-lab-800 dark:border-t-crystal-400 dark:bg-lab-900/90'
                        : 'border-lab-200 border-t-brand-500 bg-white dark:border-lab-800 dark:border-t-brand-400 dark:bg-lab-900/90'
                      : 'border-lab-200/75 border-t-lab-300 bg-lab-100/50 opacity-70 dark:border-lab-800/80 dark:border-t-lab-700 dark:bg-lab-950/40'
                  }`}
                >
                  <div class="flex w-full items-center justify-between">
                    <ElementBadge
                      symbol={p.symbol}
                      number={p.number}
                      tone={p.active ? p.tone : 'neutral'}
                      size="sm"
                      active={p.active}
                    />
                    <span
                      class={`h-2 w-2 rounded-full ${
                        p.active
                          ? p.tone === 'crystal'
                            ? 'bg-crystal-400'
                            : 'bg-brand-400'
                          : 'bg-lab-300 dark:bg-lab-700'
                      }`}
                    />
                  </div>
                  <div class="w-full">
                    <div class="text-xs font-extrabold text-lab-950 dark:text-lab-50">
                      {p.label}
                    </div>
                    <div class="text-[11px] text-lab-500 dark:text-lab-400">
                      {p.active ? t('active') : t('inactive')}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </Card>

        {/* Runtime Diagnostics & Telegram Panel (5 cols) */}
        <Card
          className="lg:col-span-5"
          title={t('dashDiagnosticsTitle')}
          elementSymbol="Te"
          elementNumber="52"
          elementTone="crystal"
          noPadding
        >
          <div class="divide-y divide-lab-200/80 dark:divide-lab-800/90">
            {/* Outbound Strategy Row */}
            <div class="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
              <span class="text-xs font-semibold text-lab-500 dark:text-lab-400">
                {t('dashOutboundLabel')}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('network')}
                class="badge-pill border border-brand-500/30 bg-brand-500/10 font-mono text-xs font-bold uppercase text-brand-700 transition-colors hover:bg-brand-500/20 dark:text-brand-300"
              >
                {settings.outboundMode}
              </button>
            </div>

            {/* Clean Endpoints Row */}
            <div class="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
              <span class="text-xs font-semibold text-lab-500 dark:text-lab-400">
                {t('dashCleanIpsLabel')}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('network')}
                class="font-mono text-xs font-bold tabular-nums text-lab-900 transition-colors hover:text-brand-600 dark:text-lab-100 dark:hover:text-brand-400"
              >
                {cleanEndpointCount} {t('itemsCount')}
              </button>
            </div>

            {/* Active Shields Row */}
            <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-lab-500 dark:text-lab-400">
                <Shield class="h-3.5 w-3.5 text-brand-500" />
                <span>{t('dashShieldsLabel')}</span>
              </span>
              <div class="flex flex-wrap justify-end gap-1.5">
                {activeShields.length > 0 ? (
                  activeShields.map((shield) => (
                    <span
                      key={shield}
                      class="rounded-[4px] border border-lab-200 bg-lab-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-lab-800 dark:border-lab-700 dark:bg-lab-850 dark:text-lab-200"
                    >
                      {shield}
                    </span>
                  ))
                ) : (
                  <span class="text-xs text-lab-400">{t('dashShieldNone')}</span>
                )}
              </div>
            </div>

            {/* Telegram Bot Control Row */}
            <div class="bg-lab-50/60 px-4 py-4 dark:bg-lab-950/45 sm:px-5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <Send
                    class={`h-4 w-4 ${
                      status.telegramEnabled ? 'text-crystal-500' : 'text-lab-400'
                    }`}
                  />
                  <div>
                    <div class="text-xs font-bold text-lab-950 dark:text-lab-50">
                      {t('dashTelegramBot')}
                    </div>
                    <div class="text-[11px] font-semibold text-lab-500 dark:text-lab-400">
                      {status.telegramEnabled ? t('dashTelegramReady') : t('dashTelegramOff')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('tools')}
                  class="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  {t('dashTelegramConfigure')}
                </button>
              </div>
              <code
                dir="ltr"
                class="mt-2.5 block truncate rounded border border-lab-200/80 bg-white px-2.5 py-1 font-mono text-[11px] text-lab-600 dark:border-lab-800 dark:bg-lab-900 dark:text-lab-400"
              >
                /api/telegram/webhook
              </code>
            </div>
          </div>
        </Card>
      </div>

      {/* Tabbed Quick-Connect Workbench */}
      {activeSub && (
        <Card
          title={t('dashQuickSubsTitle')}
          description={t('dashQuickSubsDesc')}
          elementSymbol="Sb"
          elementNumber="51"
          noPadding
          actions={
            <button
              type="button"
              onClick={() => onNavigate('subscriptions')}
              class="btn-secondary text-xs"
            >
              <Link2 class="h-3.5 w-3.5" />
              <span>{t('dashViewAllSubs')}</span>
              <ArrowRight class="h-3.5 w-3.5 rtl:rotate-180" />
            </button>
          }
        >
          {/* Connected Client Format Selector Strip */}
          <div
            role="tablist"
            aria-label="Quick subscription formats"
            class="flex items-center overflow-x-auto border-b border-lab-200/85 bg-lab-50/60 px-2 dark:border-lab-800/90 dark:bg-lab-950/50 sm:px-4"
          >
            {quickSubs.map((item) => {
              const isSelected = item.id === activeSub.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedSub(item.id)}
                  class={`relative shrink-0 border-b-2 px-3.5 py-2.5 font-mono text-xs font-bold transition-colors ${
                    isSelected
                      ? 'border-brand-500 text-brand-700 dark:border-brand-400 dark:text-brand-300'
                      : 'border-transparent text-lab-500 hover:text-lab-900 dark:text-lab-400 dark:hover:text-lab-100'
                  }`}
                >
                  {item.short}
                </button>
              );
            })}
          </div>

          {/* Active Subscription Readout Console */}
          <div key={activeSub.id} class="space-y-4 p-4 animate-lab-enter sm:p-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  class={`rounded-[4px] px-2 py-0.5 font-mono text-[10px] font-bold ${activeSub.accent}`}
                >
                  {activeSub.short}
                </span>
                <h3 class="text-sm font-extrabold text-lab-950 dark:text-lab-50">
                  {activeSub.title}
                </h3>
                <InfoTooltip content={activeSub.desc} />
              </div>

              <a
                href={activeSub.appHref}
                class="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 transition-colors hover:text-brand-500 dark:text-brand-400"
              >
                <span>
                  {t('subImportApp')} ({activeSub.appLabel})
                </span>
                <ExternalLink class="h-3.5 w-3.5" />
              </a>
            </div>

            <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <code
                dir="ltr"
                class="min-w-0 flex-1 truncate rounded-md border border-lab-300/90 bg-lab-50 px-3 py-2.5 text-left font-mono text-xs text-lab-800 shadow-[inset_0_1px_2px_rgba(0,0,0,0.05)] dark:border-lab-700 dark:bg-lab-950 dark:text-lab-200"
              >
                {activeSub.url}
              </code>
              <div class="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(activeSub.id, activeSub.url)}
                  class="btn-secondary flex-1 px-3.5 py-2 text-xs sm:flex-initial"
                  title={t('copy')}
                >
                  {copiedId === activeSub.id ? (
                    <Check class="h-3.5 w-3.5 text-brand-500" />
                  ) : (
                    <Copy class="h-3.5 w-3.5" />
                  )}
                  <span>{t('copy')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenQr(activeSub.title, activeSub.url)}
                  class="btn-primary flex-1 px-3.5 py-2 text-xs sm:flex-initial"
                  title={t('qrCode')}
                >
                  <QrCode class="h-3.5 w-3.5" />
                  <span>{t('qrCode')}</span>
                </button>
              </div>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
