// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CIPHER_SUITES_PRESETS, FINAL_MASK_PRESETS } from '../../src/shared/constants';
import { createDefaultSettings } from '../../src/shared/defaults';
import type {
  PanelSettings,
  PanelStatusResponse,
  SubscriptionUrls,
} from '../../src/shared/types';
import { App } from '../../web/src/App';
import { createMockWarpAccount } from '../fixtures/mock-kv';

function makeStatus(overrides?: Partial<PanelStatusResponse>): PanelStatusResponse {
  return {
    appName: 'Vasl Panel',
    version: '1.0.0',
    isInitialized: true,
    authenticated: true,
    kvBound: true,
    colo: 'FRA',
    hostname: 'edge.vasl.test',
    panelPath: 'panel',
    telegramEnabled: true,
    protocols: {
      vless: true,
      trojan: true,
      warp: true,
      doh: true,
    },
    ...overrides,
  };
}

function makeSubs(): SubscriptionUrls {
  const base = 'https://edge.vasl.test/sub';
  const token = 'FUoJcYUgIzC2UzFu';
  return {
    auto: `${base}/${token}#Vasl-Auto`,
    normal: `${base}/normal/${token}#Vasl-Normal`,
    xray: `${base}/xray/${token}#Vasl-Xray`,
    singbox: `${base}/singbox/${token}#Vasl-Singbox`,
    clash: `${base}/clash/${token}#Vasl-Clash`,
    antiDpi: `${base}/anti-dpi/${token}#Vasl-Anti-DPI`,
    sniSpoof: `${base}/sni-spoof/${token}#Vasl-SNI-Spoof`,
    pattngXray: `${base}/pattng/xray/${token}#Vasl-Pattng-Xray`,
    pattngAntiDpi: `${base}/pattng/anti-dpi/${token}#Vasl-Pattng-Anti-DPI`,
    pattngSniSpoof: `${base}/pattng/sni-spoof/${token}#Vasl-Pattng-SNI-Spoof`,
    pattngPsiphonXray: `${base}/pattng/psiphon-xray/${token}#Vasl-Pattng-Psiphon-Xray`,
    pattngPsiphonAntiDpi: `${base}/pattng/psiphon-anti-dpi/${token}#Vasl-Pattng-Psiphon-Anti-DPI`,
    pattngPsiphonSniSpoof: `${base}/pattng/psiphon-sni-spoof/${token}#Vasl-Pattng-Psiphon-SNI-Spoof`,
    pattngWarp: `${base}/pattng/warp/${token}#Vasl-Pattng-WARP`,
    warpXray: `${base}/warp/${token}?core=xray#Vasl-WARP-Xray`,
    warpSingbox: `${base}/warp/${token}?core=singbox#Vasl-WARP-Singbox`,
    warpClash: `${base}/warp/${token}?core=clash#Vasl-WARP-Clash`,
    warpWireguard: `${base}/warp/${token}?core=wg#Vasl-WARP-WireGuard`,
    warpAmnezia: `${base}/warp/${token}?core=amnezia#Vasl-WARP-AmneziaWG`,
    doh: 'https://edge.vasl.test/dns-query',
  };
}

function jsonOk(data: unknown): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Vasl Panel Frontend UI (@testing-library/preact + jsdom)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    document.documentElement.className = '';
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders First-Time Setup Wizard, validates password mismatch, and transitions to Dashboard after setup', async () => {
    let initialized = false;
    let authenticated = false;
    const settings = createDefaultSettings();

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();

      if (url === '/api/status') {
        return jsonOk(makeStatus({ isInitialized: initialized, authenticated }));
      }
      if (url === '/api/auth/setup' && method === 'POST') {
        initialized = true;
        authenticated = true;
        return jsonOk({ initialized: true, authenticated: true });
      }
      if (url === '/api/settings' && method === 'GET') {
        return jsonOk(settings);
      }
      if (url === '/api/subscriptions/info') {
        return jsonOk(makeSubs());
      }
      return new Response('Not Found', { status: 404 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('First-Time Setup')).toBeTruthy();
    });

    const passInput = screen.getByPlaceholderText(
      'Enter admin password (min. 6 characters)',
    ) as HTMLInputElement;
    const confirmInput = screen.getByPlaceholderText(
      'Re-enter your admin password',
    ) as HTMLInputElement;
    const submitBtn = screen.getByRole('button', { name: 'Initialize Panel' });

    // Mismatch shows validation message without calling API
    fireEvent.input(passInput, { target: { value: 'SecretPass123' } });
    fireEvent.input(confirmInput, { target: { value: 'DifferentPass' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Passwords do not match.')).toBeTruthy();
    });

    // Matching passwords submit to /api/auth/setup and load Dashboard
    fireEvent.input(confirmInput, { target: { value: 'SecretPass123' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('System Overview')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/setup',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('renders Login page for initialized unauthenticated panel and signs in cleanly', async () => {
    let authenticated = false;
    const settings = createDefaultSettings();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      if (url === '/api/status') {
        return jsonOk(makeStatus({ isInitialized: true, authenticated }));
      }
      if (url === '/api/auth/login' && method === 'POST') {
        authenticated = true;
        return jsonOk({ authenticated: true });
      }
      if (url === '/api/settings') return jsonOk(settings);
      if (url === '/api/subscriptions/info') return jsonOk(makeSubs());
      return new Response('Not Found', { status: 404 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Welcome Back')).toBeTruthy();
    });

    const passInput = screen.getByPlaceholderText(
      'Enter admin password (min. 6 characters)',
    ) as HTMLInputElement;
    fireEvent.input(passInput, { target: { value: 'AdminPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByText('System Overview')).toBeTruthy();
    });
  });

  it('toggles language between English (LTR) and Persian (RTL), renders Dashboard telemetry & offline SVG QR modal', async () => {
    const settings = createDefaultSettings();
    const status = makeStatus({ colo: 'FRA', kvBound: true });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/status') return jsonOk(status);
      if (url === '/api/settings') return jsonOk(settings);
      if (url === '/api/subscriptions/info') return jsonOk(makeSubs());
      return new Response('Not Found', { status: 404 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('System Overview')).toBeTruthy();
    });

    // Edge Colo & KV status badges visible
    expect(screen.getAllByText('FRA').length).toBeGreaterThan(0);
    expect(screen.getByText('KV Connected')).toBeTruthy();
    expect(screen.getByText('KV Persistent')).toBeTruthy();
    expect(screen.getByText('VLESS')).toBeTruthy();
    expect(screen.getByText('Trojan')).toBeTruthy();
    expect(screen.getAllByText('WARP').length).toBeGreaterThan(0);
    expect(screen.getByText('DoH')).toBeTruthy();

    // Default English LTR
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');

    // Toggle to Persian (FA RTL)
    const langBtn = screen.getByRole('button', { name: 'فارسی' });
    fireEvent.click(langBtn);

    await waitFor(() => {
      expect(document.documentElement.dir).toBe('rtl');
      expect(document.documentElement.lang).toBe('fa');
      expect(screen.getByText('نمای کلی سیستم')).toBeTruthy();
      expect(screen.getByText('پنل وصل')).toBeTruthy();
    });

    // Toggle back to English (EN LTR)
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() => {
      expect(document.documentElement.dir).toBe('ltr');
      expect(document.documentElement.lang).toBe('en');
      expect(screen.getByText('System Overview')).toBeTruthy();
    });

    // Open QR Code modal from Quick Subscriptions
    const qrButtons = screen.getAllByTitle('QR Code');
    expect(qrButtons.length).toBeGreaterThan(0);
    fireEvent.click(qrButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('Scan or Import Subscription')).toBeTruthy();
    });

    // Verify offline SVG data URI is rendered (no external QR API)
    const qrImg = screen.getByAltText('Smart Auto-Detect') as HTMLImageElement;
    expect(qrImg).toBeTruthy();
    expect(qrImg.src.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(qrImg.src)).toContain('<svg');
    expect(decodeURIComponent(qrImg.src)).toContain('<rect');

    // Verify one-click app deep-links exist
    expect(screen.getByText('v2rayNG')).toBeTruthy();
    expect(screen.getByText('Hiddify')).toBeTruthy();
    expect(screen.getByText('Clash / Mihomo')).toBeTruthy();

    // Close modal via Escape key
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByText('Scan or Import Subscription')).toBeNull();
    });
  });

  it('navigates Protocols, WARP & Routing tabs, edits settings, shows dirty save bar, and persists PUT /api/settings', async () => {
    let currentSettings: PanelSettings = createDefaultSettings();
    currentSettings.warp.primaryAccount = createMockWarpAccount();
    let savedPayload: PanelSettings | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();

      if (url === '/api/status') return jsonOk(makeStatus());
      if (url === '/api/settings' && method === 'GET') return jsonOk(currentSettings);
      if (url === '/api/settings' && method === 'PUT') {
        savedPayload = JSON.parse(String(init?.body)) as PanelSettings;
        currentSettings = savedPayload;
        return jsonOk(savedPayload);
      }
      if (url === '/api/subscriptions/info') return jsonOk(makeSubs());
      return new Response('Not Found', { status: 404 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('System Overview')).toBeTruthy();
    });

    // Navigate to Protocols tab and update WS path
    fireEvent.click(screen.getByRole('button', { name: 'Protocols' }));
    await waitFor(() => {
      expect(screen.getByText('Core Protocols & TLS')).toBeTruthy();
    });

    const wsInput = screen.getByPlaceholderText('/ws') as HTMLInputElement;
    fireEvent.input(wsInput, { target: { value: '/custom-cdn-ws' } });

    // Sticky unsaved-changes bar appears
    await waitFor(() => {
      expect(screen.getByText('You have unsaved changes')).toBeTruthy();
    });

    // Navigate to WARP tab and verify WARP Pro section renders
    fireEvent.click(screen.getByRole('button', { name: 'WARP & WARP Pro' }));
    await waitFor(() => {
      expect(screen.getByText('WARP, WoW & WARP Pro (AmneziaWG)')).toBeTruthy();
      expect(screen.getByText('WARP Pro / AmneziaWG Obfuscation')).toBeTruthy();
    });

    // Navigate to Routing & DNS tab and toggle Bypass China
    fireEvent.click(screen.getByRole('button', { name: 'Routing & DNS' }));
    await waitFor(() => {
      expect(screen.getByText('Routing Rules & DNS / DoH')).toBeTruthy();
    });

    const bypassChinaLabel = screen.getByText('Bypass China (GeoIP / GeoSite CN)');
    const chinaSwitch = bypassChinaLabel.closest('label')!.querySelector('button[role="switch"]')!;
    fireEvent.click(chinaSwitch);

    // Click Save Changes
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => {
      expect(savedPayload).not.toBeNull();
    });

    expect(savedPayload!.wsPath).toBe('/custom-cdn-ws');
    expect(savedPayload!.routing.bypassChina).toBe(true);

    // Dirty bar disappears after successful save
    await waitFor(() => {
      expect(screen.queryByText('You have unsaved changes')).toBeNull();
    });
  });

  it('configures Anti-DPI options (auto-switching to unsafe, finalMask override notice, presets), saves via PUT /api/settings, and shows ANTI-DPI card in Subscriptions', async () => {
    let currentSettings: PanelSettings = createDefaultSettings();
    let savedPayload: PanelSettings | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();

      if (url === '/api/status') return jsonOk(makeStatus());
      if (url === '/api/settings' && method === 'GET') return jsonOk(currentSettings);
      if (url === '/api/settings' && method === 'PUT') {
        savedPayload = JSON.parse(String(init?.body)) as PanelSettings;
        currentSettings = savedPayload;
        return jsonOk(savedPayload);
      }
      if (url === '/api/subscriptions/info') return jsonOk(makeSubs());
      return new Response('Not Found', { status: 404 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('System Overview')).toBeTruthy();
    });

    // Navigate to Anti-DPI tab
    fireEvent.click(screen.getByRole('button', { name: 'Anti-DPI' }));
    await waitFor(() => {
      expect(screen.getByText('Anti-DPI & Obfuscation')).toBeTruthy();
    });

    // Confirm dialMode (SNI-Spoof) is placed directly below TLS / TCP Fragment and defaults to enabled with Decoy222.auto.chatgpt.com
    const fragmentHeading = screen.getByText('TLS / TCP Fragment');
    const dialModeHeading = screen.getByText('Sockopt dialMode (SNI-Spoof)');
    const noiseHeading = screen.getByText('Packet Noise Injection');
    expect(
      fragmentHeading.compareDocumentPosition(dialModeHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      dialModeHeading.compareDocumentPosition(noiseHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const dialModeLabel = screen.getByText('Enable dialMode');
    const dialModeSwitch = dialModeLabel.closest('label')!.querySelector('button[role="switch"]')!;
    expect(dialModeSwitch.getAttribute('aria-checked')).toBe('true');
    const dialModeInput = screen.getByPlaceholderText('Decoy222.auto.chatgpt.com') as HTMLInputElement;
    expect(dialModeInput.value).toBe('Decoy222.auto.chatgpt.com');

    // Confirm fingerprint starts inherited (''), enable Cipher Suites -> auto-switches to 'unsafe'
    const fpLabel = screen.getByText('Anti-DPI TLS Fingerprint');
    const fpSelect = fpLabel.closest('div')!.querySelector('select') as HTMLSelectElement;
    expect(fpSelect.value).toBe('');

    const cipherToggleLabel = screen.getByText('Enable Custom Cipher Suites');
    const cipherSwitch = cipherToggleLabel.closest('label')!.querySelector('button[role="switch"]')!;
    fireEvent.click(cipherSwitch);

    await waitFor(() => {
      expect(fpSelect.value).toBe('unsafe');
    });

    // Select real-firefox-cipherSuites preset
    fireEvent.click(screen.getByRole('button', { name: 'real-firefox-cipherSuites' }));

    // Enable finalMask -> legacy Fragment override notice appears (fragment.enabled defaults to true)
    expect(screen.queryByText('Legacy Fragment Automatically Skipped')).toBeNull();
    const finalMaskLabel = screen.getByText('Enable finalMask');
    const finalMaskSwitch = finalMaskLabel.closest('label')!.querySelector('button[role="switch"]')!;
    fireEvent.click(finalMaskSwitch);

    await waitFor(() => {
      expect(screen.getByText('Legacy Fragment Automatically Skipped')).toBeTruthy();
    });

    // Select a finalMask preset
    fireEvent.click(screen.getByRole('button', { name: 'tlshello (6-98-1-0-0-114-1-1-11)' }));

    // Select ttl.10 preset for dialMode (already enabled by default)
    fireEvent.click(screen.getByRole('button', { name: 'ttl.10' }));

    // Save changes via PUT /api/settings
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => {
      expect(savedPayload).not.toBeNull();
    });

    expect(savedPayload!.antiDpiTls.fingerprint).toBe('unsafe');
    expect(savedPayload!.antiDpiTls.cipherSuitesEnabled).toBe(true);
    expect(savedPayload!.antiDpiTls.cipherSuites).toBe(CIPHER_SUITES_PRESETS[1].value);
    expect(savedPayload!.finalMask.enabled).toBe(true);
    expect(savedPayload!.finalMask.rawJson).toBe(FINAL_MASK_PRESETS[1].value);
    expect(savedPayload!.dialMode.enabled).toBe(true);
    expect(savedPayload!.dialMode.mode).toBe('ttl.10');

    // Navigate to Subscriptions tab and verify all 7 client-grouped cards and URLs render
    fireEvent.click(screen.getByRole('button', { name: 'Subscriptions' }));
    await waitFor(() => {
      expect(screen.getByText('Subscriptions Hub')).toBeTruthy();
    });

    // All 7 client group headings
    expect(screen.getByText('Universal / Shared Clients')).toBeTruthy();
    expect(screen.getByText('PattNG / PattN')).toBeTruthy();
    expect(screen.getByText('v2rayNG / v2rayN / Streisand')).toBeTruthy();
    expect(screen.getByText('Hiddify / Sing-box / Nekobox')).toBeTruthy();
    expect(screen.getByText('Clash Meta / Mihomo / FlClash')).toBeTruthy();
    expect(screen.getByText('WireGuard / AmneziaWG')).toBeTruthy();
    expect(screen.getByText('Private Services')).toBeTruthy();

    // Shared URLs
    expect(screen.getByText('https://edge.vasl.test/sub/FUoJcYUgIzC2UzFu#Vasl-Auto')).toBeTruthy();
    expect(
      screen.getByText('https://edge.vasl.test/sub/normal/FUoJcYUgIzC2UzFu#Vasl-Normal'),
    ).toBeTruthy();

    // All 7 PattNG URLs and badges (4 standard PattNG + 3 PattNG Psiphon)
    expect(screen.getByText('PATTNG XRAY')).toBeTruthy();
    expect(
      screen.getByText('https://edge.vasl.test/sub/pattng/xray/FUoJcYUgIzC2UzFu#Vasl-Pattng-Xray'),
    ).toBeTruthy();
    expect(screen.getByText('PATTNG ANTI-DPI')).toBeTruthy();
    expect(
      screen.getByText(
        'https://edge.vasl.test/sub/pattng/anti-dpi/FUoJcYUgIzC2UzFu#Vasl-Pattng-Anti-DPI',
      ),
    ).toBeTruthy();
    expect(screen.getByText('PATTNG SNI-SPOOF')).toBeTruthy();
    expect(
      screen.getByText(
        'https://edge.vasl.test/sub/pattng/sni-spoof/FUoJcYUgIzC2UzFu#Vasl-Pattng-SNI-Spoof',
      ),
    ).toBeTruthy();
    expect(screen.getByText('PATTNG WARP')).toBeTruthy();
    expect(
      screen.getByText('https://edge.vasl.test/sub/pattng/warp/FUoJcYUgIzC2UzFu#Vasl-Pattng-WARP'),
    ).toBeTruthy();
    expect(screen.getByText('PSIPHON XRAY')).toBeTruthy();
    expect(
      screen.getByText(
        'https://edge.vasl.test/sub/pattng/psiphon-xray/FUoJcYUgIzC2UzFu#Vasl-Pattng-Psiphon-Xray',
      ),
    ).toBeTruthy();
    expect(screen.getByText('PSIPHON ANTI-DPI')).toBeTruthy();
    expect(
      screen.getByText(
        'https://edge.vasl.test/sub/pattng/psiphon-anti-dpi/FUoJcYUgIzC2UzFu#Vasl-Pattng-Psiphon-Anti-DPI',
      ),
    ).toBeTruthy();
    expect(screen.getByText('PSIPHON SNI-SPOOF')).toBeTruthy();
    expect(
      screen.getByText(
        'https://edge.vasl.test/sub/pattng/psiphon-sni-spoof/FUoJcYUgIzC2UzFu#Vasl-Pattng-Psiphon-SNI-Spoof',
      ),
    ).toBeTruthy();

    // All 4 standard v2rayNG URLs and badges
    expect(screen.getByText('XRAY')).toBeTruthy();
    expect(
      screen.getByText('https://edge.vasl.test/sub/xray/FUoJcYUgIzC2UzFu#Vasl-Xray'),
    ).toBeTruthy();
    expect(screen.getByText('ANTI-DPI')).toBeTruthy();
    expect(
      screen.getByText('https://edge.vasl.test/sub/anti-dpi/FUoJcYUgIzC2UzFu#Vasl-Anti-DPI'),
    ).toBeTruthy();
    expect(screen.getByText('SNI-SPOOF')).toBeTruthy();
    expect(
      screen.getByText('https://edge.vasl.test/sub/sni-spoof/FUoJcYUgIzC2UzFu#Vasl-SNI-Spoof'),
    ).toBeTruthy();
    expect(screen.getByText('WARP XRAY')).toBeTruthy();
    expect(
      screen.getByText('https://edge.vasl.test/sub/warp/FUoJcYUgIzC2UzFu?core=xray#Vasl-WARP-Xray'),
    ).toBeTruthy();

    // PattNG deep links point to v2rayng://install-config with encoded PattNG URL
    const pattngLinks = screen.getAllByRole('link', { name: 'PattNG' });
    expect(pattngLinks).toHaveLength(7);
    expect(pattngLinks[0].getAttribute('href')).toBe(
      `v2rayng://install-config?url=${encodeURIComponent('https://edge.vasl.test/sub/pattng/xray/FUoJcYUgIzC2UzFu#Vasl-Pattng-Xray')}`,
    );
    expect(pattngLinks[4].getAttribute('href')).toBe(
      `v2rayng://install-config?url=${encodeURIComponent('https://edge.vasl.test/sub/pattng/psiphon-xray/FUoJcYUgIzC2UzFu#Vasl-Pattng-Psiphon-Xray')}`,
    );

    // Ensure Hiddify deep link does not append a duplicate '#' fragment
    const hiddifyLinks = screen.getAllByRole('link', { name: 'Hiddify' });
    expect(hiddifyLinks[0].getAttribute('href')).toBe(
      'hiddify://import/https://edge.vasl.test/sub/FUoJcYUgIzC2UzFu#Vasl-Auto',
    );
    expect(hiddifyLinks[0].getAttribute('href')!.split('#')).toHaveLength(2);

    // Regenerate 16-char subToken updates draft input
    const regenBtn = screen.getByRole('button', { name: 'Regenerate' });
    fireEvent.click(regenBtn);
    await waitFor(() => {
      const tokenInput = screen.getByDisplayValue(/^[A-Za-z0-9]{16}$/) as HTMLInputElement;
      expect(tokenInput.value).not.toBe('VaslDefaultSub16');
    });
  });

  it('navigates from Dashboard Telegram card to Tools and manages masked Telegram Bot & Webhook controls', async () => {
    const initialSettings = createDefaultSettings();
    let savedTgPayload: Record<string, unknown> | null = null;
    let registerCalled = false;

    const tgPublic = {
      enabled: true,
      source: 'kv',
      hasBotToken: true,
      maskedBotToken: '123456789:••••2345',
      hasWebhookSecret: true,
      allowedChatIds: ['987654321'],
      webhookUrl: 'https://edge.vasl.test/api/telegram/webhook',
      updatedAt: '2026-12-19T17:00:00.000Z',
      ready: true,
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();

      if (url.endsWith('/api/status')) {
        return new Response(JSON.stringify({ success: true, data: makeStatus() }), { status: 200 });
      }
      if (url.endsWith('/api/settings')) {
        return new Response(JSON.stringify({ success: true, data: initialSettings }), {
          status: 200,
        });
      }
      if (url.endsWith('/api/subscriptions/info')) {
        return new Response(JSON.stringify({ success: true, data: makeSubs() }), { status: 200 });
      }
      if (url.endsWith('/api/telegram/config') && method === 'GET') {
        return new Response(JSON.stringify({ success: true, data: tgPublic }), { status: 200 });
      }
      if (url.endsWith('/api/telegram/config') && method === 'PUT') {
        savedTgPayload = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({ success: true, data: tgPublic }), { status: 200 });
      }
      if (url.endsWith('/api/telegram/webhook/register') && method === 'POST') {
        registerCalled = true;
        return new Response(
          JSON.stringify({
            success: true,
            data: { registered: true, webhookUrl: tgPublic.webhookUrl },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/telegram/webhook/info') && method === 'GET') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              url: tgPublic.webhookUrl,
              hasCustomCertificate: false,
              pendingUpdateCount: 0,
              lastErrorDate: null,
              lastErrorMessage: null,
              maxConnections: 40,
              allowedUpdates: ['message'],
              matchesCurrentHost: true,
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });

    render(<App />);
    await screen.findByText('System Overview');

    // Quick-navigate from Dashboard Telegram card to Tools
    fireEvent.click(screen.getByRole('button', { name: 'Configure' }));
    await screen.findByText('Telegram Bot & Secured Webhook');
    await screen.findByText('Ready & Secured');
    expect(screen.getByText('32-Byte Secret Token Active')).toBeTruthy();
    expect(screen.getByPlaceholderText('123456789:••••2345')).toBeTruthy();

    // Save Telegram Config without re-typing token
    fireEvent.click(screen.getByRole('button', { name: 'Save Telegram Config' }));
    await waitFor(() => {
      expect(savedTgPayload).not.toBeNull();
    });
    expect(savedTgPayload).toEqual({
      enabled: true,
      allowedChatIds: ['987654321'],
    });

    // Register webhook & check live webhook status
    fireEvent.click(screen.getByRole('button', { name: 'Set Webhook' }));
    await waitFor(() => {
      expect(registerCalled).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Check Status' }));
    await screen.findByText('Matches Current Host');
  });

  it('supports desktop sidebar collapse persistence, mobile bottom tab navigation, InfoTooltip popover, and Subscriptions category filters', async () => {
    const settings = createDefaultSettings();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/status') return jsonOk(makeStatus());
      if (url === '/api/settings') return jsonOk(settings);
      if (url === '/api/subscriptions/info') return jsonOk(makeSubs());
      return new Response('Not Found', { status: 404 });
    });

    render(<App />);
    await screen.findByText('System Overview');

    // Desktop sidebar collapse & persistence
    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' });
    fireEvent.click(collapseBtn);
    await waitFor(() => {
      expect(localStorage.getItem('vasl_sidebar_collapsed')).toBe('1');
      expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeTruthy();
    });

    // Navigate via mobile bottom tab bar (role="tab") to Subscriptions
    fireEvent.click(screen.getByRole('tab', { name: 'Subscriptions' }));
    await screen.findByText('Subscriptions Hub');

    // Category filter narrows visible groups to Clash only
    fireEvent.click(screen.getByRole('tab', { name: 'Clash' }));
    await waitFor(() => {
      expect(screen.getByText('Clash Meta / Mihomo / FlClash')).toBeTruthy();
      expect(screen.queryByText('WireGuard / AmneziaWG')).toBeNull();
    });

    // Reset filter back to All
    fireEvent.click(screen.getByRole('tab', { name: 'All' }));
    await screen.findByText('WireGuard / AmneziaWG');

    // Open interactive InfoTooltip via click/tap and close with Escape
    const infoTriggers = screen.getAllByRole('button', { name: 'More info' });
    expect(infoTriggers.length).toBeGreaterThan(0);
    fireEvent.click(infoTriggers[0]);
    await waitFor(() => {
      expect(screen.getByRole('tooltip')).toBeTruthy();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('tooltip')).toBeNull();
    });
  });
});
