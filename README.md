<div align="center">

# Vasl Panel

**Serverless Cloudflare Workers & Pages Proxy Control Panel for VLESS, Trojan, and WARP / WARP Pro**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](docs/deployment-workers.md)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare-Pages-F38020?logo=cloudflarepages&logoColor=white)](docs/deployment-pages.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Preact](https://img.shields.io/badge/UI-Preact%20%2B%20Tailwind-673AB8?logo=preact&logoColor=white)](package.json)
[![Version](https://img.shields.io/badge/Version-1.0.0-10B981)](package.json)

**[English](README.md)** · **[فارسی (Persian)](README.fa.md)**

</div>

---

**Vasl Panel** is a lightweight, zero-server proxy panel engineered to deploy seamlessly on both **Cloudflare Workers** (`dist/worker/worker.js`) and **Cloudflare Pages** (`dist/pages/`). It bundles a modern bilingual (**English / Persian RTL**) Preact dashboard, multi-protocol WebSocket tunneling (**VLESS & Trojan**), **WARP / WARP Pro (AmneziaWG) / WARP-on-WARP (WoW)** profile generation, multi-engine outbound fallback, anti-DPI tuning, Private DoH, and site camouflage — all compiled into a **minified and obfuscated** edge bundle.

---

## Feature Overview

| Category | Capabilities |
| --- | --- |
| **Core Protocols** | **VLESS** & **Trojan** over WebSocket (`wsPath`, 0-RTT Early Data `0–8192` bytes), TLS ports (`443, 8443, 2053, 2083, 2087, 2096`), optional Non-TLS ports (`80, 8080, 8880, 2052, 2082, 2086, 2095`), Clean IPs & Clean Domains, uTLS Fingerprint (`chrome`, `firefox`, `safari`, `ios`, `android`, `edge`, `randomized`), ALPN & ECH. |
| **WARP / WARP Pro / WoW** | Built-in Cloudflare WARP account registration (`primaryAccount` & `secondaryAccount`), **WARP-on-WARP (WoW)** chaining, **WARP Pro (AmneziaWG)** junk & magic headers (`Jc`, `Jmin`, `Jmax`, `S1`, `S2`, `H1–H4`), and exports for Xray, Sing-box, Clash, Official WireGuard, and AmneziaVPN. |
| **Anti-DPI Engine** | Configurable **Fragment** (`tlshello`, length & interval ranges), **Xray `finalMask`** (4 presets: `tlshello-0-len`, `tlshello`, `udp-noise`, `merge`; auto-suppresses legacy Fragment when active), **TLS Fingerprint & Cipher Suites** (`unsafe` Go `crypto/tls` + `semi-python` / `real-firefox` presets), **Sockopt `dialMode` (SNI-Spoof)** (enabled by default as `Decoy222.auto.chatgpt.com`; presets: `oob.0`, `oob.0,0`, `ttl.10`, `Decoy222.auto.chatgpt.com`), **PattNG Psiphon Chaining** (`aetherCommand`, bidirectional `Worker → Psiphon` or `Psiphon → Worker`, region/mode/CDN sets/tactics controls), **Noise** injection (`rand`, `base64`, `str`, IPv4/IPv6 targeting), and **Mux** concurrency. |
| **Outbound & Fallback** | Worker-side outbound engine supporting **Direct**, **ProxyIP** (with built-in latency checker `/api/tools/check-proxyip`), **NAT64** (`2602:fc59:b0:64::`), **SOCKS5**, and **HTTP CONNECT**, plus **Client-Side Chain Proxy** (`vless://`, `trojan://`, `ss://`, `socks5://`, `http://`). |
| **Smart Subscriptions** | User-Agent auto-detecting `/<subPath>` plus a **7-group Subscriptions Hub** (Universal/Shared, PattNG/PattN, v2rayNG/v2rayN/Streisand, Hiddify/Sing-box/Nekobox, Clash Meta/Mihomo/FlClash, WireGuard/AmneziaWG, Private Services) with explicit endpoints for **Normal (Base64)**, **Xray**, **Anti-DPI** (`/anti-dpi`), **SNI-Spoof** (`/sni-spoof`), **PattNG** (`/pattng/xray`, `/pattng/anti-dpi`, `/pattng/sni-spoof`, `/pattng/psiphon-xray`, `/pattng/psiphon-anti-dpi`, `/pattng/psiphon-sni-spoof`, `/pattng/warp`), **Sing-box**, **Clash (Mihomo)**, and **WARP** cores with `profile-title` & auto-update headers and QR codes. |
| **Routing & Private DoH** | One-click geo-bypass (LAN, Iran, China, Russia), ad/malware/phishing/porn/QUIC blocking, custom domain/IP lists, FakeDNS toggle, and a built-in RFC 8484 **Private DNS-over-HTTPS** relay at `/dns-query`. |
| **Camouflage & Security** | Secret `panelPath` and `subPath` routing, built-in decoy templates (`blog`, `maintenance`, `nginx`) or live `reverse-proxy` to `fallbackUrl`, salted password hashing in KV (`vasl:auth`), `HttpOnly` signed session cookies (`vasl_session`), and KV brute-force rate limiting (8 attempts / 5 min). |
| **Bilingual Preact UI** | Responsive dark/light dashboard in **English (LTR)** and **Persian (RTL)** with settings export/import, live ProxyIP checker, WARP generator, and QR code sharing. |
| **Telegram Bot Webhook** | In-panel Telegram Bot & Webhook manager (**Tools** page) with isolated KV storage (`vasl:telegram`, excluded from backups), mandatory 32-byte `X-Telegram-Bot-Api-Secret-Token` (stealth `404` fail-closed), multi-Chat ID allowlist, one-click `setWebhook` / `getWebhookInfo` / secret rotation / test message, and env fallback (`TG_BOT_TOKEN`, `TG_CHAT_ID`, `TG_WEBHOOK_SECRET`). |
| **Minified & Obfuscated Builds** | Automated `esbuild` + `javascript-obfuscator` pipeline producing both a self-contained Worker (`dist/worker/worker.js`) and a Pages bundle (`dist/pages/_worker.js` + static `ASSETS`). |

> **PattNG / PattN Note:** PattNG's default `User-Agent` still sends `v2rayNG/...`, so Auto-Detect (`/<subPath>`) does not select the PattNG routing profile. Use the explicit `/<subPath>/pattng/xray`, `/<subPath>/pattng/anti-dpi`, `/<subPath>/pattng/sni-spoof`, `/<subPath>/pattng/psiphon-xray`, `/<subPath>/pattng/psiphon-anti-dpi`, `/<subPath>/pattng/psiphon-sni-spoof`, and `/<subPath>/pattng/warp` links instead (single `socks` inbound with no hardcoded `tun`, `dns-out` outbound, `dns-module` with `disableFallbackIfMatch: true`, no top-level `fakedns`, `tun`/`socks` port 53 → `dns-out`, conditional `domestic-dns` → `direct`, `dns-module` → proxy/balancer, `bittorrent` → `direct`, plus `geosite:category-ir` and `geosite:private`; the `/pattng/psiphon-*` routes also embed PattNG's `aetherCommand` sidecar for bidirectional Worker ↔ Psiphon chaining). See [Client Setup Guide](docs/clients.md) and [API Reference](docs/api.md).

---

## Quick Start

### 1. Install Dependencies & Build

```bash
git clone <your-repo-url> vasl-panel
cd vasl-panel
npm install
```

Build **both** Cloudflare Workers and Cloudflare Pages minified & obfuscated outputs:

```bash
npm run build
```

Or build a single target:

```bash
# Minified & obfuscated single-file Worker (dist/worker/worker.js)
npm run build:worker

# Minified & obfuscated Pages bundle (dist/pages/_worker.js + static UI)
npm run build:pages
```

### 2. Deploy to Cloudflare Workers

```bash
npx wrangler login
npx wrangler kv namespace create PANEL_KV
```

Add the generated KV namespace ID to `wrangler.toml` under `[[kv_namespaces]]` with `binding = "PANEL_KV"`, then deploy:

```bash
npx wrangler deploy
```

> **No CLI?** You can also paste `dist/worker/worker.js` directly into the Cloudflare Workers Dashboard editor and bind a KV namespace named `PANEL_KV`. See [Workers Deployment Guide](docs/deployment-workers.md).

### 3. Deploy to Cloudflare Pages

```bash
npm run build:pages
npx wrangler pages deploy dist/pages --project-name vasl-panel
```

Then bind `PANEL_KV` and enable the `nodejs_compat` compatibility flag (compatibility date `2025-01-15`) in your Pages project settings. See [Pages Deployment Guide](docs/deployment-pages.md) for Wrangler CLI, Direct Upload, and Git CI/CD instructions.

### 4. First Login

Visit `https://<your-domain>/panel` (or your custom `PANEL_PATH`) to set your admin password, configure Clean IPs / Outbound settings, generate WARP accounts, and grab your subscription links.

---

## ProxyIP Guide: Finding, Testing & Configuring

**ProxyIP** allows Cloudflare Workers to reach websites hosted behind Cloudflare (such as `chatgpt.com` or `ip.sb`), since Cloudflare Workers block direct Worker-to-Cloudflare TCP connections by default.

> **Important:** ProxyIP is a **Worker-side** setting stored in Cloudflare KV. Unlike **Clean IPs / Clean Domains** (which generate client-side nodes in your subscription), adding ProxyIPs does not change your subscription links — **it takes effect immediately for all existing configs as soon as you click Save in the panel (no client subscription refresh needed).**

### 1. Where to Get ProxyIPs

* **Public ProxyIP Domains (Quickest):**
  You can add one or more auto-maintained public domains:
  * `bpb.yousef.isegaro.com:443`
  * `proxyip.fxxk.dedyn.io:443`
  * `proxyip.sg.fxxk.dedyn.io:443` (Singapore)
  * `proxyip.us.fxxk.dedyn.io:443` (United States)
  * `proxyip.jp.fxxk.dedyn.io:443` (Japan)
  * You can also search GitHub for `cloudflare proxyip list` to find daily-scanned ProxyIP lists.
* **Find Dedicated, Low-Load ProxyIPs (Best Speed):**
  Use **FOFA**, **Shodan**, or **Censys** to find non-Cloudflare hosts (`ASN != 13335`) that relay Cloudflare traffic on port `443`. Example FOFA query:
  ```text
  server=="cloudflare" && port=="443" && asn!="13335" && country=="DE"
  ```
  *(Replace `DE` with other country codes like `NL`, `FI`, `GB`, or `US`.)*
* **Zero-Maintenance Alternative (NAT64):**
  If you prefer not to maintain ProxyIPs, go to **Network → Worker-Side Outbound Mode** and select **NAT64 Translation (IPv6)**. The default prefix (`2602:fc59:b0:64::`) is pre-configured and routes Cloudflare-fronted destinations without external ProxyIPs.

### 2. Testing & Enabling in Vasl Panel

1. Open the **Tools** tab in Vasl Panel and use the built-in **ProxyIP Connectivity Checker** (`/api/tools/check-proxyip`) to verify reachability and latency before saving.
2. Go to **Network → Worker-Side Outbound Mode**, select **ProxyIP Relay**, and enter 2–3 healthy targets (`host:port` or `ip:port`).
3. Click **Save**, then test a Cloudflare-fronted site (such as `chatgpt.com` or `ip.sb`) through your existing proxy connection.

---

## Useful Scripts

| Script | Description |
| --- | --- |
| `npm run build` | Builds minified & obfuscated bundles for both Workers and Pages. |
| `npm run build:worker` | Builds inline single-file UI + obfuscated `dist/worker/worker.js`. |
| `npm run build:pages` | Builds static UI + obfuscated `dist/pages/_worker.js`. |
| `npm run dev:ui` | Launches the local Vite dev server for the Preact frontend. |
| `npm run typecheck` | Type-checks both backend (`src/`) and frontend (`web/`). |
| `npm test` | Runs the Vitest unit & integration test suite. |

---

## CI/CD & Automated GitHub Releases

- **CI (`.github/workflows/ci.yml`):** Automatically runs `npm ci`, `npm run typecheck`, `npm run build`, and `npm test` on pushes and pull requests to `main`.
- **Automated Releases (`.github/workflows/release.yml`):** Pushing any version tag matching `v*` runs the full typecheck/build/test gate (injecting the tag version into `APP_VERSION`) and publishes a GitHub Release with the annotated tag message (or auto-generated GitHub notes for lightweight tags), automatic prerelease detection for hyphenated tags (`v1.2.0-beta.1`), and three attached assets:
  - `worker.js` — obfuscated standalone Cloudflare Worker (`dist/worker/worker.js`)
  - `pages.zip` — root-level Cloudflare Pages bundle (`_worker.js`, `index.html`, `assets/*`) ready for Direct Upload
  - `SHA256SUMS.txt` — SHA-256 checksums for release verification

```bash
git tag -a v1.1.0 -m "Release v1.1.0 summary..."
git push origin v1.1.0
```

---

## Documentation

- [System Architecture](docs/architecture.md) — Request routing, protocol & outbound fallback diagrams, dual Workers/Pages model, and obfuscation pipeline.
- [Deploy to Cloudflare Workers](docs/deployment-workers.md) — Wrangler CLI and Cloudflare Dashboard direct paste deployment + `PANEL_KV` setup.
- [Deploy to Cloudflare Pages](docs/deployment-pages.md) — Wrangler Pages CLI, Git integration, and Direct Upload setup.
- [Configuration Reference](docs/configuration.md) — Complete guide to all Environment Variables (`.env.example`), KV keys, and `PanelSettings`.
- [Client Setup Guide](docs/clients.md) — Step-by-step instructions for v2rayNG, v2rayN, Hiddify, Sing-box, Clash Verge Rev / FlClash, Streisand, Shadowrocket, AmneziaVPN, WireGuard, and Private DoH.
- [REST API, Subscriptions, DoH & Telegram Webhook](docs/api.md) — Full endpoint contracts, authentication flow, User-Agent auto-detection, and Telegram setup.
