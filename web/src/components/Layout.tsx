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
import { useState } from 'preact/hooks';
import { useI18n } from '../i18n/context';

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

  const navItems: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: t('navDashboard'), icon: LayoutDashboard },
    { id: 'protocols', label: t('navProtocols'), icon: Sliders },
    { id: 'network', label: t('navNetwork'), icon: Network },
    { id: 'antidpi', label: t('navAntiDpi'), icon: Shield },
    { id: 'warp', label: t('navWarp'), icon: Sparkles },
    { id: 'routing', label: t('navRoutingDns'), icon: Globe },
    { id: 'subscriptions', label: t('navSubscriptions'), icon: Link2 },
    { id: 'tools', label: t('navTools'), icon: Wrench },
  ];

  const handleSelect = (tab: NavTab) => {
    onTabChange(tab);
    setMobileOpen(false);
  };

  const SidebarContent = (
    <div class="flex h-full flex-col">
      {/* Brand */}
      <div class="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-slate-800/80">
        <div class="flex items-center gap-3">
          <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-cyan-500 text-white shadow-md shadow-brand-500/25">
            <svg viewBox="0 0 64 64" class="h-6 w-6" fill="none">
              <path d="M16 18l16 30 16-30h-9l-7 13.5L25 18h-9z" fill="currentColor" />
            </svg>
          </div>
          <div>
            <div class="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
              {t('appName')}
            </div>
            <div class="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              v{status.version}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          class="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 lg:hidden"
          aria-label={t('close')}
        >
          <X class="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav class="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              class={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                active
                  ? 'bg-gradient-to-r from-brand-600 to-cyan-600 text-white shadow-md shadow-brand-600/20'
                  : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-white'
              }`}
            >
              <Icon class="h-4 w-4 shrink-0" />
              <span class="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Sidebar Footer */}
      <div class="border-t border-slate-200/80 p-3 dark:border-slate-800/80">
        <button
          type="button"
          onClick={onLogout}
          class="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-slate-800 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
        >
          <LogOut class="h-4 w-4" />
          <span>{t('logout')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div class="flex min-h-screen overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside class="sticky top-0 hidden h-screen w-64 shrink-0 border-e border-slate-200/80 bg-white/75 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-900/75 lg:block">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside class="h-full w-72 max-w-[82vw] bg-white shadow-2xl dark:bg-slate-900">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div class="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header class="sticky top-0 z-30 border-b border-slate-200/80 bg-white/75 px-4 py-3 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/75 sm:px-6">
          <div class="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                class="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 lg:hidden"
                aria-label="Menu"
              >
                <Menu class="h-5 w-5" />
              </button>

              {/* Edge Colo Badge */}
              <span class="badge-pill bg-brand-500/10 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                <Activity class="h-3.5 w-3.5" />
                <span>{t('edgeColo')}:</span>
                <strong class="font-mono">{status.colo || 'CF'}</strong>
              </span>

              {/* KV Status Badge */}
              <span
                class={`badge-pill hidden sm:inline-flex ${
                  status.kvBound
                    ? 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                }`}
              >
                <Database class="h-3.5 w-3.5" />
                <span>{status.kvBound ? t('kvBound') : t('kvStateless')}</span>
              </span>
            </div>

            {/* Right controls */}
            <div class="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLocale}
                class="btn-secondary px-3 py-1.5 text-xs"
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
                {theme === 'dark' ? <Sun class="h-4 w-4 text-amber-400" /> : <Moon class="h-4 w-4" />}
              </button>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main class="mx-auto w-full min-w-0 max-w-6xl flex-1 px-3 py-5 pb-28 sm:px-6 sm:py-6">
          {children}
        </main>

        {/* Sticky Dirty Save Bar */}
        {isDirty && (
          <div class="fixed bottom-4 inset-x-4 z-40 mx-auto max-w-3xl lg:start-64">
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-500/30 bg-slate-900/95 px-4 py-3 text-white shadow-2xl backdrop-blur-xl dark:border-brand-400/30 dark:bg-slate-900/95">
              <div class="flex items-center gap-2.5 text-sm font-medium">
                <span class="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-400" />
                <span>{t('unsavedChanges')}</span>
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onDiscard}
                  disabled={isSaving}
                  class="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
                >
                  <RotateCcw class="h-3.5 w-3.5" />
                  <span>{t('discard')}</span>
                </button>
                <button
                  type="button"
                  onClick={onSave}
                  disabled={isSaving}
                  class="btn-primary px-4 py-2 text-xs"
                >
                  <Save class="h-3.5 w-3.5" />
                  <span>{isSaving ? t('saving') : t('save')}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
