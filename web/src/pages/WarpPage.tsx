import { DEFAULT_WARP_PEER_PUBLIC_KEY } from '@shared/constants';
import type { PanelSettings, WarpAccount, WarpConfig } from '@shared/types';
import { Key, Plus, RefreshCw, ShieldAlert, Sparkles, Trash2 } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { ApiError, api } from '../api/client';
import {
  Card,
  NumberInput,
  TagListInput,
  TextInput,
  ToggleSwitch,
} from '../components/FormControls';
import { useToast } from '../components/Toast';
import { useI18n } from '../i18n/context';

interface WarpPageProps {
  settings: PanelSettings;
  onChange: (patch: Partial<PanelSettings>) => void;
  onWarpGenerated: (nextWarp: WarpConfig) => void;
}

function createEmptyWarpAccount(): WarpAccount {
  return {
    id: `manual-${Date.now()}`,
    privateKey: '',
    publicKey: '',
    peerPublicKey: DEFAULT_WARP_PEER_PUBLIC_KEY,
    ipv4: '172.16.0.2',
    ipv6: '2606:4700:110:8a36:df92:102a:9602:fa18',
    reserved: [0, 0, 0],
    clientId: '',
    mtu: 1280,
    createdAt: new Date().toISOString(),
  };
}

function parseReserved(raw: string): [number, number, number] {
  const nums = raw
    .split(/[,\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n))
    .map((n) => Math.max(0, Math.min(255, Math.floor(n))));
  return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0];
}

interface AccountEditorProps {
  title: string;
  account: WarpAccount | null;
  onChange: (next: WarpAccount | null) => void;
}

function WarpAccountEditor({ title, account, onChange }: AccountEditorProps) {
  const { t } = useI18n();
  const [reservedRaw, setReservedRaw] = useState(() =>
    account ? account.reserved.join(',') : '0,0,0',
  );

  useEffect(() => {
    if (!account) return;
    const parsed = parseReserved(reservedRaw);
    if (
      parsed[0] !== account.reserved[0] ||
      parsed[1] !== account.reserved[1] ||
      parsed[2] !== account.reserved[2]
    ) {
      setReservedRaw(account.reserved.join(','));
    }
  }, [account?.reserved[0], account?.reserved[1], account?.reserved[2]]);

  if (!account) {
    return (
      <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-5 text-center dark:border-slate-700 dark:bg-slate-950/40">
        <p class="text-xs font-semibold text-slate-700 dark:text-slate-300">{title}</p>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('warpNoAccount')}</p>
        <button
          type="button"
          onClick={() => onChange(createEmptyWarpAccount())}
          class="btn-secondary mt-3 text-xs"
        >
          <Plus class="h-3.5 w-3.5" />
          <span>{t('warpManualCreate')}</span>
        </button>
      </div>
    );
  }

  const update = (patch: Partial<WarpAccount>) => onChange({ ...account, ...patch });

  return (
    <div class="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/45">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
          {account.createdAt && (
            <p class="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {t('warpCreatedAt')}: {account.createdAt.slice(0, 19).replace('T', ' ')}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          class="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400"
        >
          <Trash2 class="h-3.5 w-3.5" />
          <span>{t('warpClearAccount')}</span>
        </button>
      </div>

      <div class="grid gap-4 md:grid-cols-2">
        <TextInput
          label={t('warpPrivateKey')}
          value={account.privateKey}
          onChange={(privateKey) => update({ privateKey })}
          mono
          ltr
        />
        <TextInput
          label={t('warpPublicKey')}
          value={account.publicKey}
          onChange={(publicKey) => update({ publicKey })}
          mono
          ltr
        />
        <TextInput
          label={t('warpPeerPublicKey')}
          value={account.peerPublicKey}
          onChange={(peerPublicKey) => update({ peerPublicKey })}
          mono
          ltr
        />
        <TextInput
          label={t('warpReserved')}
          value={reservedRaw}
          onChange={(raw) => {
            setReservedRaw(raw);
            update({ reserved: parseReserved(raw) });
          }}
          placeholder="0,0,0"
          mono
          ltr
        />
        <TextInput
          label={t('warpIpv4')}
          value={account.ipv4}
          onChange={(ipv4) => update({ ipv4 })}
          mono
          ltr
        />
        <TextInput
          label={t('warpIpv6')}
          value={account.ipv6}
          onChange={(ipv6) => update({ ipv6 })}
          mono
          ltr
        />
        <NumberInput
          label={t('warpMtu')}
          value={account.mtu}
          onChange={(mtu) => update({ mtu })}
          min={1200}
          max={1500}
        />
      </div>
    </div>
  );
}

export function WarpPage({ settings, onChange, onWarpGenerated }: WarpPageProps) {
  const { t } = useI18n();
  const toast = useToast();
  const [generatingSlot, setGeneratingSlot] = useState<'primary' | 'secondary' | 'both' | null>(
    null,
  );

  const updateWarp = (patch: Partial<WarpConfig>) => {
    onChange({ warp: { ...settings.warp, ...patch } });
  };

  const updatePro = (patch: Partial<WarpConfig['pro']>) => {
    updateWarp({ pro: { ...settings.warp.pro, ...patch } });
  };

  const handleGenerate = async (slot: 'primary' | 'secondary' | 'both') => {
    setGeneratingSlot(slot);
    try {
      const result = await api.generateWarp(slot);
      const nextWarp = 'warp' in result ? result.warp : result;
      onWarpGenerated(nextWarp);
      toast.success(t('warpGenSuccess'));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setGeneratingSlot(null);
    }
  };

  return (
    <div class="space-y-6">
      <div>
        <h1 class="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
          {t('warpTitle')}
        </h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('warpDesc')}</p>
      </div>

      {/* General & Endpoints */}
      <Card title={t('warpGeneralCard')} icon={<Sparkles class="h-5 w-5" />}>
        <div class="grid gap-4 md:grid-cols-2">
          <ToggleSwitch
            checked={settings.warp.enabled}
            onChange={(enabled) => updateWarp({ enabled })}
            label={t('warpEnable')}
            description={t('warpEnableDesc')}
          />
          <ToggleSwitch
            checked={settings.warp.wowEnabled}
            onChange={(wowEnabled) => updateWarp({ wowEnabled })}
            label={t('warpWowEnable')}
            description={t('warpWowDesc')}
          />
        </div>

        <div class="mt-5">
          <TagListInput
            label={t('warpEndpoints')}
            values={settings.warp.endpoints}
            onChange={(endpoints) => updateWarp({ endpoints })}
            hint={t('warpEndpointsHint')}
            placeholder="162.159.192.1:2408&#10;188.114.96.3:2408"
            rows={4}
          />
        </div>
      </Card>

      {/* Account Generator & Key Management */}
      <Card
        title={t('warpGenCard')}
        icon={<Key class="h-5 w-5" />}
        actions={
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={generatingSlot !== null}
              onClick={() => handleGenerate('primary')}
              class="btn-primary text-xs"
            >
              <RefreshCw class={`h-3.5 w-3.5 ${generatingSlot === 'primary' ? 'animate-spin' : ''}`} />
              <span>{generatingSlot === 'primary' ? t('generating') : t('warpGenPrimary')}</span>
            </button>
            <button
              type="button"
              disabled={generatingSlot !== null}
              onClick={() => handleGenerate('secondary')}
              class="btn-secondary text-xs"
            >
              <RefreshCw
                class={`h-3.5 w-3.5 ${generatingSlot === 'secondary' ? 'animate-spin' : ''}`}
              />
              <span>
                {generatingSlot === 'secondary' ? t('generating') : t('warpGenSecondary')}
              </span>
            </button>
            <button
              type="button"
              disabled={generatingSlot !== null}
              onClick={() => handleGenerate('both')}
              class="btn-secondary text-xs"
            >
              <RefreshCw class={`h-3.5 w-3.5 ${generatingSlot === 'both' ? 'animate-spin' : ''}`} />
              <span>{generatingSlot === 'both' ? t('generating') : t('warpGenBoth')}</span>
            </button>
          </div>
        }
      >
        <div class="space-y-5">
          <WarpAccountEditor
            title={t('warpPrimaryTitle')}
            account={settings.warp.primaryAccount}
            onChange={(primaryAccount) => updateWarp({ primaryAccount })}
          />
          <WarpAccountEditor
            title={t('warpSecondaryTitle')}
            account={settings.warp.secondaryAccount}
            onChange={(secondaryAccount) => updateWarp({ secondaryAccount })}
          />
        </div>
      </Card>

      {/* WARP Pro / AmneziaWG */}
      <Card title={t('warpProCard')} icon={<ShieldAlert class="h-5 w-5" />}>
        <div class="space-y-5">
          <ToggleSwitch
            checked={settings.warp.pro.enabled}
            onChange={(enabled) => updatePro({ enabled })}
            label={t('warpProEnable')}
            description={t('warpProDesc')}
          />

          <div class="grid gap-4 sm:grid-cols-3">
            <NumberInput
              label={t('warpProJc')}
              value={settings.warp.pro.jc}
              onChange={(jc) => updatePro({ jc })}
              min={0}
              max={128}
              disabled={!settings.warp.pro.enabled}
            />
            <NumberInput
              label={t('warpProJmin')}
              value={settings.warp.pro.jmin}
              onChange={(jmin) => updatePro({ jmin })}
              min={0}
              max={1280}
              disabled={!settings.warp.pro.enabled}
            />
            <NumberInput
              label={t('warpProJmax')}
              value={settings.warp.pro.jmax}
              onChange={(jmax) => updatePro({ jmax })}
              min={0}
              max={1280}
              disabled={!settings.warp.pro.enabled}
            />
            <NumberInput
              label={t('warpProS1')}
              value={settings.warp.pro.s1}
              onChange={(s1) => updatePro({ s1 })}
              min={0}
              max={1132}
              disabled={!settings.warp.pro.enabled}
            />
            <NumberInput
              label={t('warpProS2')}
              value={settings.warp.pro.s2}
              onChange={(s2) => updatePro({ s2 })}
              min={0}
              max={1188}
              disabled={!settings.warp.pro.enabled}
            />
            <NumberInput
              label={t('warpProH1')}
              value={settings.warp.pro.h1}
              onChange={(h1) => updatePro({ h1 })}
              min={1}
              disabled={!settings.warp.pro.enabled}
            />
            <NumberInput
              label={t('warpProH2')}
              value={settings.warp.pro.h2}
              onChange={(h2) => updatePro({ h2 })}
              min={1}
              disabled={!settings.warp.pro.enabled}
            />
            <NumberInput
              label={t('warpProH3')}
              value={settings.warp.pro.h3}
              onChange={(h3) => updatePro({ h3 })}
              min={1}
              disabled={!settings.warp.pro.enabled}
            />
            <NumberInput
              label={t('warpProH4')}
              value={settings.warp.pro.h4}
              onChange={(h4) => updatePro({ h4 })}
              min={1}
              disabled={!settings.warp.pro.enabled}
            />
          </div>
        </div>
      </Card>
    </div>
  );
}
