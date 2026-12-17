// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  return {
    auto: base,
    normal: `${base}/normal`,
    xray: `${base}/xray`,
    singbox: `${base}/singbox`,
    clash: `${base}/clash`,
    fragment: `${base}/fragment`,
    warpXray: `${base}/warp?core=xray`,
    warpSingbox: `${base}/warp?core=singbox`,
    warpClash: `${base}/warp?core=clash`,
    warpWireguard: `${base}/warp?core=wg`,
    warpAmnezia: `${base}/warp?core=amnezia`,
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
});
