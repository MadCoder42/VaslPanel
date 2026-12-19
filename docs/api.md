# API, Subscription, DoH & Telegram Webhook Reference

All JSON API responses follow the unified `ApiResponse<T>` envelope defined in `src/shared/types.ts`:

```json
{
  "success": true,
  "data": { "...": "..." }
}
```

On validation or runtime errors:

```json
{
  "success": false,
  "error": "Validation failed",
  "details": {
    "uuid": "UUID must be a valid RFC 4122 UUID."
  }
}
```

---

## 1. Authentication & Session Flow

Vasl Panel uses signed, `HttpOnly` session cookies (`vasl_session`, TTL **7 days** / `604800` seconds).

- **Rate limiting**: Login attempts are tracked per client IP in `PANEL_KV` under `vasl:rl:<ip>`. Exceeding **8 attempts** within **300 seconds (5 minutes)** returns HTTP `429 Too Many Requests`.
- **Protected endpoints**: All settings, WARP generation, proxy check, and subscription-info endpoints require a valid `vasl_session` cookie (returning `401 Unauthorized` otherwise).

### `GET /api/status`
Public bootstrap & health endpoint used by the Preact UI on startup.

**Response (`PanelStatusResponse`):**
```json
{
  "success": true,
  "data": {
    "appName": "Vasl Panel",
    "version": "1.0.0",
    "isInitialized": true,
    "authenticated": false,
    "kvBound": true,
    "colo": "FRA",
    "hostname": "cdn.example.com",
    "panelPath": "panel",
    "telegramEnabled": false,
    "protocols": {
      "vless": true,
      "trojan": true,
      "warp": true,
      "doh": true
    }
  }
}
```

### `POST /api/auth/setup`
Initializes the admin password on a fresh installation (`isInitialized: false`). Sets the `vasl_session` cookie on success.

**Request Body:**
```json
{
  "password": "your-strong-admin-password"
}
```

### `POST /api/auth/login`
Authenticates an existing admin and issues a `Set-Cookie: vasl_session=...; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800` header.

**Request Body:**
```json
{
  "password": "your-strong-admin-password"
}
```

### `POST /api/auth/logout`
Clears the `vasl_session` cookie.

### `POST /api/auth/password` *(Auth required)*
Changes the admin password and rotates the stored salt/hash in `vasl:auth`.

**Request Body:**
```json
{
  "currentPassword": "old-password",
  "newPassword": "new-strong-password"
}
```

---

## 2. Panel Settings Endpoints *(Auth required)*

### `GET /api/settings`
Returns the current `PanelSettings` object (merged with schema defaults).

### `PUT /api/settings` *(also supports partial merge)*
Validates and persists updated `PanelSettings` to `vasl:settings` in `PANEL_KV`. All fields are validated by `validateSettings()` (`src/shared/validators.ts`), returning HTTP `400` with field-level `details` on invalid input.

### `POST /api/settings/reset`
Resets `vasl:settings` back to factory defaults (`createDefaultSettings(env)`) and returns the new `PanelSettings`.

### `GET /api/settings/export`
Downloads the full current `PanelSettings` JSON backup for migration or offline archival.

### `POST /api/settings/import`
Validates and restores a previously exported `PanelSettings` JSON payload into `PANEL_KV`.

---

## 3. WARP & Diagnostic Tools *(Auth required)*

### `POST /api/warp/generate`
Registers fresh Cloudflare WARP / WireGuard account keypairs (`WarpAccount`: `privateKey`, `publicKey`, `peerPublicKey`, `ipv4`, `ipv6`, `reserved`, `clientId`, `mtu`, `createdAt`) and stores them in `settings.warp`.

**Request Body (optional target slot):**
```json
{
  "slot": "primary"
}
```
Supported slots: `"primary"` (updates `warp.primaryAccount`), `"secondary"` (updates `warp.secondaryAccount` for WARP-on-WARP), or `"both"`.

### `POST /api/tools/check-proxyip`
Tests TCP connectivity and latency from the Cloudflare edge to one or more ProxyIP targets (`host`, `ipv4:port`, or `[ipv6]:port`).

**Request Body:**
```json
{
  "targets": ["1.2.3.4:443", "proxy.example.com:443"]
}
```

**Response (`ProxyCheckResult[]`):**
```json
{
  "success": true,
  "data": [
    {
      "target": "1.2.3.4:443",
      "ok": true,
      "latencyMs": 42
    },
    {
      "target": "proxy.example.com:443",
      "ok": false,
      "latencyMs": 3001,
      "error": "Connection timed out"
    }
  ]
}
```

### `GET /api/subscriptions/info`
Returns all computed subscription and service URLs (`SubscriptionUrls`) for the current host and configured `subPath`:

```json
{
  "success": true,
  "data": {
    "auto": "https://cdn.example.com/sub",
    "normal": "https://cdn.example.com/sub/normal",
    "xray": "https://cdn.example.com/sub/xray",
    "singbox": "https://cdn.example.com/sub/singbox",
    "clash": "https://cdn.example.com/sub/clash",
    "antiDpi": "https://cdn.example.com/sub/anti-dpi/FUoJcYUgIzC2UzFu#Vasl-Anti-DPI",
    "sniSpoof": "https://cdn.example.com/sub/sni-spoof/FUoJcYUgIzC2UzFu#Vasl-SNI-Spoof",
    "pattngXray": "https://cdn.example.com/sub/pattng/xray/FUoJcYUgIzC2UzFu#Vasl-Pattng-Xray",
    "pattngAntiDpi": "https://cdn.example.com/sub/pattng/anti-dpi/FUoJcYUgIzC2UzFu#Vasl-Pattng-Anti-DPI",
    "pattngSniSpoof": "https://cdn.example.com/sub/pattng/sni-spoof/FUoJcYUgIzC2UzFu#Vasl-Pattng-SNI-Spoof",
    "pattngPsiphonXray": "https://cdn.example.com/sub/pattng/psiphon-xray/FUoJcYUgIzC2UzFu#Vasl-Pattng-Psiphon-Xray",
    "pattngPsiphonAntiDpi": "https://cdn.example.com/sub/pattng/psiphon-anti-dpi/FUoJcYUgIzC2UzFu#Vasl-Pattng-Psiphon-Anti-DPI",
    "pattngPsiphonSniSpoof": "https://cdn.example.com/sub/pattng/psiphon-sni-spoof/FUoJcYUgIzC2UzFu#Vasl-Pattng-Psiphon-SNI-Spoof",
    "pattngWarp": "https://cdn.example.com/sub/pattng/warp/FUoJcYUgIzC2UzFu#Vasl-Pattng-WARP",
    "warpXray": "https://cdn.example.com/sub/warp/FUoJcYUgIzC2UzFu?core=xray#Vasl-WARP-Xray",
    "warpSingbox": "https://cdn.example.com/sub/warp/FUoJcYUgIzC2UzFu?core=singbox#Vasl-WARP-Singbox",
    "warpClash": "https://cdn.example.com/sub/warp/FUoJcYUgIzC2UzFu?core=clash#Vasl-WARP-Clash",
    "warpWireguard": "https://cdn.example.com/sub/warp/FUoJcYUgIzC2UzFu?core=wg#Vasl-WARP-WireGuard",
    "warpAmnezia": "https://cdn.example.com/sub/warp/FUoJcYUgIzC2UzFu?core=amnezia#Vasl-WARP-AmneziaWG",
    "doh": "https://cdn.example.com/dns-query"
  }
}
```

---

## 4. Subscription Endpoints

Subscriptions are mounted under `/<subPath>` (default `sub`) and protected by a mandatory, case-sensitive 16-character alphanumeric `subToken` appended to every subscription URL (`/<subPath>/<route>/<subToken>#<Prefix>-<Name>`). Requests without a valid `subToken` return fail-closed `404 Not Found`. Regenerating `subToken` in the Subscriptions Hub immediately revokes all previous links. Each response also syncs its Base64 `profile-title` header with its `#<Prefix>-<Name>` fragment.

### Auto-Detect Endpoint: `GET /<subPath>/<subToken>`
Inspects the incoming `User-Agent` header to automatically return the ideal format for the requesting client:

| Detected `User-Agent` Pattern | Served Format (`SubscriptionCore`) | Content-Type |
| --- | --- | --- |
| `clash`, `mihomo`, `meta`, `flclash`, `stash` | `clash` (Mihomo YAML) | `text/yaml; charset=utf-8` |
| `sing-box`, `singbox`, `hiddify`, `sfa`, `sfi`, `sfm` | `singbox` (Sing-box JSON) | `application/json; charset=utf-8` |
| `v2rayng`, `v2rayn`, `streisand`, `shadowrocket`, `nekobox`, others | `normal` (Base64 VLESS/Trojan URIs) | `text/plain; charset=utf-8` |

> **Note for PattNG users:** PattNG's default `User-Agent` still sends `v2rayNG/...`, so Auto-Detect (`GET /<subPath>`) serves the standard `normal` Base64 format. Always use the explicit `/<subPath>/pattng/*` links below for the PattNG-tailored Xray routing profile.

### Explicit Format Endpoints

| Endpoint | Core / Output | Description |
| --- | --- | --- |
| `GET /<subPath>/normal` | `normal` | Base64-encoded list of `vless://` and `trojan://` share URIs across configured Clean IPs, Clean Domains, and TLS/Non-TLS ports. |
| `GET /<subPath>/xray` | `xray` | Complete Xray-core JSON configuration with routing rules, DNS, and optional Chain Proxy. |
| `GET /<subPath>/anti-dpi` | `anti-dpi` | Xray-core JSON configuration (`(Anti-DPI)` remarks) with TLS `fragment`, optional `finalmask` (auto-suppresses legacy `fragment` outbound), `unsafe` fingerprint / `cipherSuites`, `noise`, and `mux`. Independent of `dialMode` / `/sni-spoof`. Legacy `/<subPath>/fragment` returns `404`. |
| `GET /<subPath>/sni-spoof` | `sni-spoof` | Dedicated Xray-core JSON configuration (`(SNI-Spoof)` remarks) with `streamSettings.sockopt.dialMode` (enabled by default as `Decoy222.auto.chatgpt.com`). Independent of Anti-DPI (`fragment`, `finalmask`, `unsafe` fingerprint, and `cipherSuites` are not applied). |
| `GET /<subPath>/pattng/xray` | `xray` (`profile: 'pattng'`) | PattNG-tuned Xray-core JSON configuration (`(PattNG)` remarks) using the PattNG routing/DNS profile (single `socks` inbound, `dns-out`, `dns-module`, `disableFallbackIfMatch: true`, no top-level `fakedns`). |
| `GET /<subPath>/pattng/anti-dpi` | `anti-dpi` (`profile: 'pattng'`) | PattNG-tuned Xray-core JSON configuration (`(PattNG Anti-DPI)` remarks) combining Anti-DPI settings (`finalmask`, `fragment`, `unsafe` FP, `cipherSuites`, `noise`, `mux`) with the PattNG routing/DNS profile. |
| `GET /<subPath>/pattng/sni-spoof` | `sni-spoof` (`profile: 'pattng'`) | PattNG-tuned Xray-core JSON configuration (`(PattNG SNI-Spoof)` remarks) combining `sockopt.dialMode` with the PattNG routing/DNS profile. Independent of Anti-DPI. |
| `GET /<subPath>/pattng/psiphon-xray` | `xray` (`profile: 'pattng', psiphon: true`) | PattNG Xray-core JSON (`(PattNG Psiphon)` remarks) chaining Worker nodes with PattNG's Aether + Psiphon sidecar (`aetherCommand`, `psiphon` SOCKS5 outbound on `127.0.0.1:10819`) in either `worker-to-psiphon` (default, with `secondary-socks:10822` + `--upstream`) or `psiphon-to-worker` (`dialerProxy: "psiphon"`). Ignores `chainProxyUri`. |
| `GET /<subPath>/pattng/psiphon-anti-dpi` | `anti-dpi` (`profile: 'pattng', psiphon: true`) | PattNG Psiphon chained JSON (`(PattNG Psiphon Anti-DPI)` remarks) combining Anti-DPI (`finalmask`, `fragment`, `unsafe` FP, `cipherSuites`, `noise`, `mux`) with `aetherCommand` Psiphon chaining. |
| `GET /<subPath>/pattng/psiphon-sni-spoof` | `sni-spoof` (`profile: 'pattng', psiphon: true`) | PattNG Psiphon chained JSON (`(PattNG Psiphon SNI-Spoof)` remarks) combining `sockopt.dialMode` with `aetherCommand` Psiphon chaining. Independent of Anti-DPI. |
| `GET /<subPath>/pattng/warp` | `warp` (`profile: 'pattng'`) | PattNG-tuned Xray-core WARP / WoW JSON configuration (`(PattNG)` remarks) with `dns-out` and the PattNG routing/DNS profile. |
| `GET /<subPath>/singbox` | `singbox` | Full Sing-box JSON profile (DNS, FakeDNS, geo/custom routing, VLESS/Trojan outbounds, optional Chain Proxy). |
| `GET /<subPath>/clash` | `clash` | Mihomo (Clash Meta) YAML profile with proxy groups (`Auto`, `Select`), rules, and DNS settings. |
| `GET /<subPath>/warp?core=<WarpOutputCore>` | `xray` \| `singbox` \| `clash` \| `wg` \| `amnezia` | WARP, WARP Pro (AmneziaWG), and WARP-on-WARP (WoW) profiles in the requested client format. |

Any unknown `/<subPath>/pattng/*` path returns `404`.

### PattNG Xray Routing Profile vs. Standard v2rayNG

| Feature | Standard (`profile: 'standard'`) | PattNG (`profile: 'pattng'`) |
| --- | --- | --- |
| **Inbounds** | Standard inbounds (socks/http as configured) | Single `socks` inbound (`127.0.0.1:10808`, `udp: true`, `routeOnly: true`) — no hardcoded `tun` inbound so PattNG injects `tun` with real device MTU |
| **DNS Object** | Standard DNS block | `tag: "dns-module"`, `queryStrategy: "UseIP"`, `disableFallbackIfMatch: true` |
| **Top-level `fakedns`** | Emitted when `dns.fakeDns` is `true` | Omitted (PattNG detects `'fakedns'` inside `dns.servers` directly) |
| **DNS Outbound** | None | Appends `{ tag: "dns-out", protocol: "dns", settings: { userLevel: 12 } }` |
| **Prepended Routing Rules** | Panel rules only | 1) `inboundTag: ["tun", "socks"]`, `port: "53"` → `dns-out`<br>2) Conditional `inboundTag: ["domestic-dns"]` → `direct` (when Anti-Sanction `direct-dns` or bypass domains are active)<br>3) `inboundTag: ["dns-module"]` → proxy/balancer<br>4) `protocol: ["bittorrent"]` → `direct` |
| **Direct Geo Rules** | `domain:ir` + `geoip:ir`, `geoip:private` | Adds `geosite:category-ir` (with `domain:ir` + `geoip:ir`) and `geosite:private` (with `geoip:private`) |
| **Psiphon Chaining (`/pattng/psiphon-*`)** | Never emitted on standard v2rayNG | Emits top-level `aetherCommand` + `psiphon` SOCKS5 outbound (`127.0.0.1:10819`). In `worker-to-psiphon` (default): adds `secondary-socks` (`127.0.0.1:10822`), Rule 0 `secondary-socks` → Worker (`proxy` / `best-ping`), `dns-module` → Worker, catch-all → `psiphon`, and `--upstream socks5://127.0.0.1:10822`. In `psiphon-to-worker`: omits `secondary-socks` and `--upstream`, and sets `sockopt.dialerProxy: "psiphon"` on Worker outbound(s). |

### Subscription Response Headers
Generated subscriptions include standard client metadata headers derived from `PanelSettings`:
- `profile-title`: Base64-encoded `profileTitle`
- `profile-update-interval`: `updateIntervalHours`
- `subscription-userinfo`: Standard unlimited/panel info header
- `content-disposition`: Suggested filename for direct download

---

## 5. Private DNS-over-HTTPS (DoH) Endpoint

Vasl Panel exposes an **RFC 8484** compliant DNS-over-HTTPS relay at:

```text
https://<your-domain>/dns-query
```

- **Supported Methods**:
  - `POST /dns-query` with `Content-Type: application/dns-message` and raw DNS wire-format body
  - `GET /dns-query?dns=<base64url-encoded-dns-query>` with `Accept: application/dns-message`
  - `GET /dns-query?name=example.com&type=A` with `Accept: application/dns-json` (JSON DoH)
- **Upstream Resolver**: Controlled by `settings.dns.dohUpstream` (default: `https://cloudflare-dns.com/dns-query`).

**Example `curl` verification (JSON DoH):**
```bash
curl -H "Accept: application/dns-json" \
  "https://<your-domain>/dns-query?name=cloudflare.com&type=A"
```

---

## 6. Hardened Telegram Bot & Webhook Management

Vasl Panel lets you configure and manage the Telegram admin bot directly from **Tools → Telegram Bot & Secured Webhook** (persisted in isolated KV key `vasl:telegram`, completely excluded from `PanelSettings` and JSON backups) or via Cloudflare Worker/Pages secrets (`TG_BOT_TOKEN`, `TG_CHAT_ID`, `TG_WEBHOOK_SECRET`).

### Authenticated Admin Management Endpoints

All endpoints below require an authenticated admin session cookie (`vasl_session`):

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/telegram/config` | Returns redacted Telegram config (`maskedBotToken`, `hasWebhookSecret`, `allowedChatIds`, `webhookUrl`, `ready`). Raw secrets are never returned. |
| `PUT` | `/api/telegram/config` | Saves `{ enabled, botToken?, clearBotToken?, allowedChatIds }` to `vasl:telegram` and auto-generates a 32-byte Base64URL `webhookSecret` if absent. |
| `POST` | `/api/telegram/webhook/register` | Registers `https://<host>/api/telegram/webhook` with Telegram `setWebhook` (`secret_token`, `allowed_updates: ["message"]`, optional `dropPendingUpdates`). Requires token + ≥1 Allowed Chat ID. |
| `GET` | `/api/telegram/webhook/info` | Calls Telegram `getWebhookInfo` and returns sanitized diagnostics (`url`, `pendingUpdateCount`, `lastErrorMessage`, `matchesCurrentHost`). |
| `POST` | `/api/telegram/webhook/rotate-secret` | Generates a new 32-byte secret, syncs Telegram `setWebhook` first, and persists to KV only after Telegram confirms `ok: true`. |
| `POST` | `/api/telegram/webhook/delete` | Calls Telegram `deleteWebhook` (optional `dropPendingUpdates`). |
| `POST` | `/api/telegram/test` | Sends a verification message to an Allowed Chat ID. |

### Incoming Webhook Endpoint

```text
POST https://<your-domain>/api/telegram/webhook
```

### Security Model (Fail-Closed)

1. **Mandatory `X-Telegram-Bot-Api-Secret-Token`:** Verified using constant-time comparison (`constantTimeEqual`). Non-POST requests, disabled/unconfigured bots, missing/mismatched secret tokens, or payloads larger than **64 KB** all return a stealth `404 Not Found`.
2. **Mandatory Allowed Chat ID Allowlist:** Supports 1–20 numeric Chat IDs (comma/newline separated). If empty or mismatched, the webhook silently ignores the update with zero outbound Telegram API calls.
3. **HTML Escaping & Token Redaction:** All dynamic HTML values in bot replies are escaped, and bot tokens are scrubbed from all upstream error messages.

### CLI Setup (Stateless / Env-Only Alternative)

1. Message [@BotFather](https://t.me/BotFather), run `/newbot`, and copy the **Bot Token**.
2. Find your numeric **Chat ID** (e.g., via `@userinfobot`) and generate a random secret (≥16 chars of `[A-Za-z0-9_-]`).
3. Add all three secrets:
   ```bash
   npx wrangler secret put TG_BOT_TOKEN
   npx wrangler secret put TG_CHAT_ID
   npx wrangler secret put TG_WEBHOOK_SECRET
   ```
4. Register the webhook with `secret_token` and `allowed_updates`:
   ```bash
   curl -X POST "https://api.telegram.org/bot<TG_BOT_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url": "https://<your-domain>/api/telegram/webhook", "secret_token": "<TG_WEBHOOK_SECRET>", "allowed_updates": ["message"]}'
   ```
