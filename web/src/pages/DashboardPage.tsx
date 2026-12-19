import type { PanelSettings, PanelStatusResponse, SubscriptionUrls } from '@shared/types';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Database,
  Link2,
  QrCode,
  Radio,
  Send,
} from 'lucide-preact';
import { Card } from '../components/FormControls';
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

export function DashboardPage({
  status,
  settings,
  subs,
  onOpenQr,
  onNavigate,
}: DashboardPageProps) {
  const { t } = useI18n();
  const toast = useToast();

  const handleCopy = async (url: string) => {
    const ok = await copyToClipboard(url);
    if (ok) toast.success(t('copied'));
  };

  const quickSubs = subs
    ? [
        {
          id: 'auto',
          title: t('subAutoName'),
          desc: t('subAutoDesc'),
          url: subs.auto,
          badge: 'AUTO',
          accent: 'from-brand-500 to-cyan-500',
        },
        {
          id: 'xray',
          title: t('subXrayName'),
          desc: t('subXrayDesc'),
          url: subs.xray,
          badge: 'XRAY',
          accent: 'from-indigo-500 to-purple-500',
        },
        {
          id: 'singbox',
          title: t('subSingboxName'),
          desc: t('subSingboxDesc'),
          url: subs.singbox,
          badge: 'SING-BOX',
          accent: 'from-emerald-500 to-teal-500',
        },
        {
          id: 'clash',
          title: t('subClashName'),
          desc: t('subClashDesc'),
          url: subs.clash,
          badge: 'CLASH',
          accent: 'from-amber-500 to-orange-500',
        },
        {
          id: 'warp',
          title: t('subWarpSingboxName'),
          desc: t('subWarpSingboxDesc'),
          url: subs.warpSingbox,
          badge: 'WARP',
          accent: 'from-rose-500 to-pink-500',
        },
      ]
    : [];

  const protocolBadges = [
    { label: 'VLESS', active: settings.vlessEnabled },
    { label: 'Trojan', active: settings.trojanEnabled },
    { label: 'WARP', active: settings.warp.enabled },
    { label: 'DoH', active: status.protocols.doh },
  ];

  return (
    <div class="space-y-6">
      {/* Header */}
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
          {t('dashOverviewTitle')}
        </h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('dashOverviewDesc')}</p>
      </div>

      {/* Stateless Warning Banner */}
      {!status.kvBound && (
        <div class="flex items-start gap-3.5 rounded-2xl border border-amber-500/35 bg-amber-50/90 p-4 text-amber-950 shadow-sm dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle class="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div class="space-y-1">
            <h3 class="text-sm font-bold">{t('dashStatelessWarningTitle')}</h3>
            <p class="text-xs leading-relaxed opacity-90">{t('dashStatelessWarningBody')}</p>
          </div>
        </div>
      )}

      {/* Telemetry Summary Cards */}
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Edge Colo */}
        <div class="glass-card min-w-0 p-4 sm:p-5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('dashEdgeLocation')}
            </span>
            <Activity class="h-4 w-4 text-brand-500" />
          </div>
          <div class="mt-2 font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
            {status.colo || 'CF'}
          </div>
          <div class="mt-1 truncate font-mono text-xs text-slate-500 dark:text-slate-400" dir="ltr">
            {status.hostname}
          </div>
        </div>

        {/* KV Status */}
        <div class="glass-card p-5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('dashStorageStatus')}
            </span>
            <Database
              class={`h-4 w-4 ${status.kvBound ? 'text-emerald-500' : 'text-amber-500'}`}
            />
          </div>
          <div class="mt-2 text-lg font-bold text-slate-900 dark:text-white">
            {status.kvBound ? t('dashKvPersistent') : t('dashKvReadOnly')}
          </div>
          <div class="mt-1 flex items-center gap-1.5 text-xs">
            <span
              class={`h-2 w-2 rounded-full ${status.kvBound ? 'bg-emerald-500' : 'bg-amber-500'}`}
            />
            <span class="text-slate-500 dark:text-slate-400">
              {status.kvBound ? 'PANEL_KV' : 'ENV / Defaults'}
            </span>
          </div>
        </div>

        {/* Active Protocols */}
        <div class="glass-card p-5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('dashActiveProtocols')}
            </span>
            <Radio class="h-4 w-4 text-cyan-500" />
          </div>
          <div class="mt-3 flex flex-wrap gap-1.5">
            {protocolBadges.map((p) => (
              <span
                key={p.label}
                class={`badge-pill ${
                  p.active
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-500'
                }`}
              >
                {p.active && <CheckCircle2 class="h-3 w-3" />}
                {p.label}
              </span>
            ))}
          </div>
        </div>

        {/* Telegram Bot */}
        <div class="glass-card p-5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('dashTelegramBot')}
            </span>
            <Send
              class={`h-4 w-4 ${status.telegramEnabled ? 'text-sky-500' : 'text-slate-400'}`}
            />
          </div>
          <div class="mt-2 text-lg font-bold text-slate-900 dark:text-white">
            {status.telegramEnabled ? t('dashTelegramReady') : t('dashTelegramOff')}
          </div>
          <div class="mt-2 flex items-center justify-between gap-2">
            <span class="truncate font-mono text-xs text-slate-500 dark:text-slate-400" dir="ltr">
              /api/telegram/webhook
            </span>
            <button
              type="button"
              onClick={() => onNavigate('tools')}
              class="shrink-0 text-xs font-semibold text-brand-600 transition hover:text-brand-500 dark:text-brand-400"
            >
              {t('dashTelegramConfigure')}
            </button>
          </div>
        </div>
      </div>

      {/* Quick Subscriptions */}
      <Card
        title={t('dashQuickSubsTitle')}
        description={t('dashQuickSubsDesc')}
        icon={<Link2 class="h-5 w-5" />}
        actions={
          <button
            type="button"
            onClick={() => onNavigate('subscriptions')}
            class="btn-secondary text-xs"
          >
            <span>{t('dashViewAllSubs')}</span>
            <ArrowRight class="h-3.5 w-3.5 rtl:rotate-180" />
          </button>
        }
      >
        <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {quickSubs.map((item) => (
            <div
              key={item.id}
              class="flex min-w-0 flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition hover:border-brand-400/60 dark:border-slate-800 dark:bg-slate-950/50 sm:p-4"
            >
              <div class="flex min-w-0 items-start justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span
                      class={`shrink-0 whitespace-nowrap rounded-md bg-gradient-to-r px-2 py-0.5 text-[10px] font-bold text-white ${item.accent}`}
                    >
                      {item.badge}
                    </span>
                    <h3 class="min-w-0 break-words text-sm font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                  </div>
                  <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {item.desc}
                  </p>
                </div>
              </div>

              <div class="flex min-w-0 items-center gap-2">
                <code
                  dir="ltr"
                  class="min-w-0 flex-1 truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                >
                  {item.url}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(item.url)}
                  class="btn-secondary shrink-0 px-2.5 py-1.5 text-xs"
                  title={t('copy')}
                >
                  <Copy class="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenQr(item.title, item.url)}
                  class="btn-primary shrink-0 px-2.5 py-1.5 text-xs"
                  title={t('qrCode')}
                >
                  <QrCode class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
