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
| **Anti-DPI Engine** | Configurable **Fragment** (`tlshello`, length & interval ranges), **Noise** injection (`rand`, `base64`, `str`, IPv4/IPv6 targeting), and **Mux** concurrency for resilient connections on censored networks. |
| **Outbound & Fallback** | Worker-side outbound engine supporting **Direct**, **ProxyIP** (with built-in latency checker `/api/tools/check-proxyip`), **NAT64** (`2602:fc59:b0:64::`), **SOCKS5**, and **HTTP CONNECT**, plus **Client-Side Chain Proxy** (`vless://`, `trojan://`, `ss://`, `socks5://`, `http://`). |
| **Smart Subscriptions** | User-Agent auto-detecting `/<subPath>` plus explicit endpoints for **Normal (Base64)**, **Xray**, **Fragment**, **Sing-box**, **Clash (Mihomo)**, and **WARP** cores with `profile-title` & auto-update headers and QR codes. |
| **Routing & Private DoH** | One-click geo-bypass (LAN, Iran, China, Russia), ad/malware/phishing/porn/QUIC blocking, custom domain/IP lists, FakeDNS toggle, and a built-in RFC 8484 **Private DNS-over-HTTPS** relay at `/dns-query`. |
| **Camouflage & Security** | Secret `panelPath` and `subPath` routing, built-in decoy templates (`blog`, `maintenance`, `nginx`) or live `reverse-proxy` to `fallbackUrl`, salted password hashing in KV (`vasl:auth`), `HttpOnly` signed session cookies (`vasl_session`), and KV brute-force rate limiting (8 attempts / 5 min). |
| **Bilingual Preact UI** | Responsive dark/light dashboard in **English (LTR)** and **Persian (RTL)** with settings export/import, live ProxyIP checker, WARP generator, and QR code sharing. |
| **Telegram Bot Webhook** | Optional Telegram Bot integration (`/api/telegram/webhook`) authenticated strictly against `TG_BOT_TOKEN` & `TG_CHAT_ID`. |
| **Minified & Obfuscated Builds** | Automated `esbuild` + `javascript-obfuscator` pipeline producing both a self-contained Worker (`dist/worker/worker.js`) and a Pages bundle (`dist/pages/_worker.js` + static `ASSETS`). |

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

## Documentation

- [System Architecture](docs/architecture.md) — Request routing, protocol & outbound fallback diagrams, dual Workers/Pages model, and obfuscation pipeline.
- [Deploy to Cloudflare Workers](docs/deployment-workers.md) — Wrangler CLI and Cloudflare Dashboard direct paste deployment + `PANEL_KV` setup.
- [Deploy to Cloudflare Pages](docs/deployment-pages.md) — Wrangler Pages CLI, Git integration, and Direct Upload setup.
- [Configuration Reference](docs/configuration.md) — Complete guide to all Environment Variables (`.env.example`), KV keys, and `PanelSettings`.
- [Client Setup Guide](docs/clients.md) — Step-by-step instructions for v2rayNG, v2rayN, Hiddify, Sing-box, Clash Verge Rev / FlClash, Streisand, Shadowrocket, AmneziaVPN, WireGuard, and Private DoH.
- [REST API, Subscriptions, DoH & Telegram Webhook](docs/api.md) — Full endpoint contracts, authentication flow, User-Agent auto-detection, and Telegram setup.
