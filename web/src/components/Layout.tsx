import type { PanelStatusResponse } from '@shared/types';
import {
  Activity,
  Database,
  Globe,
  Languages,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Sparkles,
  Sun,
  Wrench,
  X,
} from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useI18n } from '../i18n/context';
import type { TranslationKey } from '../i18n/en';
import { ElementBadge } from './ElementBadge';

export type NavTab =
  | 'dashboard'
  | 'protocols'
  | 'network'
  | 'antidpi'
  | 'warp'
  | 'routing'
  | 'subscriptions'
  | 'tools';

interface LayoutProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  status: PanelStatusResponse;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onLogout: () => void;
  children: ComponentChildren;
}

interface NavItemDef {
  id: NavTab;
  labelKey: TranslationKey;
  mobileLabelKey?: TranslationKey;
  symbol: string;
  number: string;
  icon: typeof LayoutDashboard;
  tone?: 'emerald' | 'crystal';
}

interface NavGroupDef {
  id: string;
  labelKey: TranslationKey;
  items: NavItemDef[];
}

const SIDEBAR_STORAGE_KEY = 'vasl_sidebar_collapsed';

function getInitialCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const NAV_GROUPS: NavGroupDef[] = [
  {
    id: 'overview',
    labelKey: 'navGroupOverview',
    items: [
      { id: 'dashboard', labelKey: 'navDashboard', symbol: 'Os', number: '76', icon: LayoutDashboard },
      {
        id: 'subscriptions',
        labelKey: 'navSubscriptions',
        mobileLabelKey: 'navSubscriptionsShort',
        symbol: 'Sb',
        number: '51',
        icon: Link2,
      },
    ],
  },
  {
    id: 'core',
    labelKey: 'navGroupCore',
    items: [
      { id: 'protocols', labelKey: 'navProtocols', symbol: 'Pr', number: '59', icon: Sliders },
      { id: 'network', labelKey: 'navNetwork', symbol: 'Ne', number: '10', icon: Network },
      { id: 'warp', labelKey: 'navWarp', symbol: 'W', number: '74', icon: Sparkles, tone: 'crystal' },
    ],
  },
  {
    id: 'shield',
    labelKey: 'navGroupShield',
    items: [
      { id: 'antidpi', labelKey: 'navAntiDpi', symbol: 'At', number: '85', icon: Shield },
      { id: 'routing', labelKey: 'navRoutingDns', symbol: 'Ru', number: '44', icon: Globe },
      { id: 'tools', labelKey: 'navTools', symbol: 'Tl', number: '81', icon: Wrench },
    ],
  },
];

const MOBILE_QUICK_TABS: NavItemDef[] = [
  NAV_GROUPS[0].items[0], // dashboard
  NAV_GROUPS[0].items[1], // subscriptions
  NAV_GROUPS[1].items[0], // protocols
  NAV_GROUPS[2].items[0], // antidpi
];

export function Layout({
  activeTab,
  onTabChange,
  status,
  isDirty,
  isSaving,
  onSave,
  onDiscard,
  onLogout,
  children,
}: LayoutProps) {
  const { t, theme, toggleTheme, toggleLocale } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(getInitialCollapsed);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage access errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleSelect = (tab: NavTab) => {
    onTabChange(tab);
    setMobileOpen(false);
  };

  const isDrawerOnlyTab =
    activeTab === 'network' ||
    activeTab === 'warp' ||
    activeTab === 'routing' ||
    activeTab === 'tools';

  const renderSidebarBody = (isCollapsed: boolean, isMobileDrawer: boolean) => (
    <div class="flex h-full flex-col">
      {/* Brand Header */}
      <div
        class={`flex items-center border-b border-lab-200/80 py-4 dark:border-lab-800/90 ${
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <div class="flex min-w-0 items-center gap-3">
          <ElementBadge symbol="V" number="23" tone="emerald" size="md" active />
          {!isCollapsed && (
            <div class="min-w-0">
              <div class="truncate text-sm font-extrabold tracking-tight text-lab-950 dark:text-lab-50">
                {t('appName')}
              </div>
              <div class="font-mono text-[11px] tabular-nums text-lab-500 dark:text-lab-400">
                v{status.version}
              </div>
            </div>
          )}
        </div>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            class="rounded-lg p-1.5 text-lab-500 transition-colors hover:bg-lab-100 dark:text-lab-400 dark:hover:bg-lab-800"
            aria-label={t('close')}
          >
            <X class="h-5 w-5" />
          </button>
        ) : (
          !isCollapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              title={t('sidebarCollapse')}
              aria-label={t('sidebarCollapse')}
              class="hidden rounded-lg p-1.5 text-lab-500 transition-colors hover:bg-lab-100 hover:text-lab-900 dark:text-lab-400 dark:hover:bg-lab-800 dark:hover:text-lab-100 lg:inline-flex"
            >
              <PanelLeftClose class="h-4 w-4 rtl:rotate-180" />
            </button>
          )
        )}
      </div>

      {/* Expand Trigger When Collapsed */}
      {!isMobileDrawer && isCollapsed && (
        <div class="flex justify-center border-b border-lab-200/70 py-2 dark:border-lab-800/80">
          <button
            type="button"
            onClick={toggleCollapsed}
            title={t('sidebarExpand')}
            aria-label={t('sidebarExpand')}
            class="rounded-lg p-1.5 text-lab-500 transition-colors hover:bg-lab-100 hover:text-brand-600 dark:text-lab-400 dark:hover:bg-lab-800 dark:hover:text-brand-400"
          >
            <PanelLeftOpen class="h-4 w-4 rtl:rotate-180" />
          </button>
        </div>
      )}

      {/* Categorized Navigation */}
      <nav
        aria-label="Primary navigation"
        class={`flex-1 space-y-5 overflow-y-auto py-4 ${isCollapsed ? 'px-2' : 'px-3'}`}
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.id} class="space-y-1">
            {!isCollapsed ? (
              <div class="px-2.5 pb-1 text-[11px] font-bold text-lab-400 dark:text-lab-500">
                {t(group.labelKey)}
              </div>
            ) : (
              <div class="mx-auto mb-1.5 h-px w-8 bg-lab-200 dark:bg-lab-800" />
            )}

            {group.items.map((item) => {
              const active = activeTab === item.id;
              const label = t(item.labelKey);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  title={isCollapsed ? label : undefined}
                  aria-label={label}
                  aria-current={active ? 'page' : undefined}
                  class={`group flex w-full items-center rounded-md text-sm font-semibold transition-[background-color,color,transform,box-shadow] duration-150 active:scale-[0.98] ${
                    isCollapsed ? 'justify-center p-1.5' : 'gap-2.5 px-2.5 py-1.5'
                  } ${
                    active
                      ? 'border-s-2 border-brand-500 bg-brand-500/12 text-brand-800 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200'
                      : 'border-s-2 border-transparent text-lab-600 hover:bg-lab-100/90 hover:text-lab-950 dark:text-lab-400 dark:hover:bg-lab-850 dark:hover:text-lab-100'
                  }`}
                >
                  <ElementBadge
                    symbol={item.symbol}
                    number={item.number}
                    tone={item.tone ?? 'emerald'}
                    size="sm"
                    active={active}
                    className="group-hover:scale-[1.04]"
                  />
                  {!isCollapsed && <span class="truncate">{label}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Sidebar Footer */}
      <div class="border-t border-lab-200/80 p-3 dark:border-lab-800/90">
        <button
          type="button"
          onClick={onLogout}
          title={isCollapsed ? t('logout') : undefined}
          aria-label={t('logout')}
          class={`flex w-full items-center justify-center gap-2 rounded-md border border-lab-200 bg-white/80 py-2 text-xs font-semibold text-rose-600 transition-colors hover:border-rose-500/30 hover:bg-rose-50 dark:border-lab-800 dark:bg-lab-950/70 dark:text-rose-400 dark:hover:bg-rose-950/40 ${
            isCollapsed ? 'px-2' : 'px-3'
          }`}
        >
          <LogOut class="h-4 w-4 shrink-0" />
          {!isCollapsed && <span>{t('logout')}</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div class="flex min-h-screen overflow-x-clip">
      {/* Desktop Categorized & Collapsible Sidebar */}
      <aside
        class={`sticky top-0 hidden h-screen shrink-0 border-e border-lab-200/80 bg-white/85 backdrop-blur-md transition-[width] duration-200 dark:border-lab-800/90 dark:bg-lab-900/90 lg:block ${
          collapsed ? 'w-[78px]' : 'w-64'
        }`}
      >
        {renderSidebarBody(collapsed, false)}
      </aside>

      {/* Mobile Full Slide-in Drawer */}
      {mobileOpen && (
        <div
          class="fixed inset-0 z-50 bg-lab-950/70 backdrop-blur-sm animate-backdrop-in lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside class="h-full w-72 max-w-[84vw] border-e border-lab-200 bg-white shadow-2xl animate-drawer-in dark:border-lab-800 dark:bg-lab-900">
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div class="flex min-w-0 flex-1 flex-col">
        {/* Compact Single-Line Top Header */}
        <header class="sticky top-0 z-30 border-b border-lab-200/80 bg-white/85 px-3.5 py-2.5 backdrop-blur-md dark:border-lab-800/90 dark:bg-lab-950/85 sm:px-6">
          <div class="mx-auto flex max-w-6xl items-center justify-between gap-2.5">
            <div class="flex min-w-0 items-center gap-2">
              {/* Mobile Brand Mark */}
              <div class="flex items-center gap-2 lg:hidden">
                <ElementBadge symbol="V" number="23" tone="emerald" size="sm" active />
              </div>

              {/* Edge Colo Pill */}
              <span class="badge-pill border border-brand-500/20 bg-brand-500/10 text-brand-700 dark:text-brand-300">
                <Activity class="h-3.5 w-3.5" />
                <span class="hidden sm:inline">{t('edgeColo')}:</span>
                <strong class="font-mono tabular-nums">{status.colo || 'CF'}</strong>
              </span>

              {/* KV Status Pill */}
              <span
                class={`badge-pill hidden sm:inline-flex ${
                  status.kvBound
                    ? 'border border-brand-500/20 bg-brand-500/10 text-brand-700 dark:text-brand-300'
                    : 'border border-hazmat-500/30 bg-hazmat-500/15 text-hazmat-800 dark:text-hazmat-300'
                }`}
              >
                <Database class="h-3.5 w-3.5" />
                <span>{status.kvBound ? t('kvBound') : t('kvStateless')}</span>
              </span>
            </div>

            {/* Right Controls */}
            <div class="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={toggleLocale}
                class="btn-secondary px-2.5 py-1.5 text-xs"
                title={t('switchLang')}
              >
                <Languages class="h-4 w-4" />
                <span>{t('switchLang')}</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                class="btn-secondary p-2"
                title={theme === 'dark' ? t('lightMode') : t('darkMode')}
                aria-label={theme === 'dark' ? t('lightMode') : t('darkMode')}
              >
                {theme === 'dark' ? (
                  <Sun class="h-4 w-4 text-hazmat-400" />
                ) : (
                  <Moon class="h-4 w-4 text-lab-700" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Page Content with Smooth Transition */}
        <main class="mx-auto w-full min-w-0 max-w-6xl flex-1 px-3 py-5 pb-36 sm:px-6 sm:py-6 lg:pb-24">
          <div key={activeTab} class="animate-lab-enter">
            {children}
          </div>
        </main>

        {/* Sticky Dirty Save Bar (Positioned cleanly above Mobile Bottom Bar) */}
        {isDirty && (
          <div
            class={`pointer-events-none fixed inset-x-3 bottom-20 z-40 transition-[padding] duration-200 lg:bottom-5 lg:inset-x-6 ${
              collapsed ? 'lg:ps-[78px]' : 'lg:ps-64'
            }`}
          >
            <div class="pointer-events-auto mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-lg border border-hazmat-400/50 bg-lab-950/95 px-4 py-2.5 text-lab-50 shadow-hazmat-glow backdrop-blur-md animate-savebar-in">
              <div class="flex items-center gap-2.5 text-sm font-semibold">
                <span class="h-2.5 w-2.5 animate-pulse rounded-sm bg-hazmat-400" />
                <span>{t('unsavedChanges')}</span>
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onDiscard}
                  disabled={isSaving}
                  class="inline-flex items-center gap-1.5 rounded-md border border-lab-700 bg-lab-850 px-3 py-1.5 text-xs font-semibold text-lab-200 transition-colors hover:bg-lab-800 disabled:opacity-50"
                >
                  <RotateCcw class="h-3.5 w-3.5" />
                  <span>{t('discard')}</span>
                </button>
                <button
                  type="button"
                  onClick={onSave}
                  disabled={isSaving}
                  class="btn-primary px-3.5 py-1.5 text-xs"
                >
                  <Save class="h-3.5 w-3.5" />
                  <span>{isSaving ? t('saving') : t('save')}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Quick Single-Thumb Bottom Tab Bar */}
        <nav
          aria-label="Mobile quick navigation"
          role="tablist"
          class="fixed inset-x-0 bottom-0 z-30 border-t border-lab-200/90 bg-white/95 px-1.5 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur-md dark:border-lab-800 dark:bg-lab-950/95 lg:hidden"
        >
          <div class="mx-auto grid max-w-md grid-cols-5 gap-1">
            {MOBILE_QUICK_TABS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const label = t(item.mobileLabelKey ?? item.labelKey);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelect(item.id)}
                  class={`flex flex-col items-center justify-center gap-1 rounded-md border-t-2 px-1 py-1.5 text-[11px] font-semibold transition-[color,background-color,border-color,transform] duration-150 active:scale-95 ${
                    active
                      ? 'border-brand-500 bg-brand-500/10 text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-300'
                      : 'border-transparent text-lab-500 hover:text-lab-900 dark:text-lab-400 dark:hover:text-lab-100'
                  }`}
                >
                  <Icon class={`h-4 w-4 ${active ? 'text-brand-600 dark:text-brand-400' : ''}`} />
                  <span class="max-w-full truncate">{label}</span>
                </button>
              );
            })}

            <button
              type="button"
              role="tab"
              aria-selected={mobileOpen || isDrawerOnlyTab}
              onClick={() => setMobileOpen(true)}
              class={`relative flex flex-col items-center justify-center gap-1 rounded-md border-t-2 px-1 py-1.5 text-[11px] font-semibold transition-[color,background-color,border-color,transform] duration-150 active:scale-95 ${
                mobileOpen || isDrawerOnlyTab
                  ? 'border-hazmat-500 bg-hazmat-500/12 text-hazmat-700 dark:border-hazmat-400 dark:text-hazmat-300'
                  : 'border-transparent text-lab-500 hover:text-lab-900 dark:text-lab-400 dark:hover:text-lab-100'
              }`}
            >
              <Menu class="h-4 w-4" />
              <span class="max-w-full truncate">{t('navMore')}</span>
              {isDrawerOnlyTab && (
                <span class="absolute end-3 top-1.5 h-1.5 w-1.5 rounded-full bg-hazmat-500" />
              )}
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
