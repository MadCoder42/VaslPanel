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
    "antiDpi": "https://cdn.example.com/sub/anti-dpi",
    "sniSpoof": "https://cdn.example.com/sub/sni-spoof",
    "warpXray": "https://cdn.example.com/sub/warp?core=xray",
    "warpSingbox": "https://cdn.example.com/sub/warp?core=singbox",
    "warpClash": "https://cdn.example.com/sub/warp?core=clash",
    "warpWireguard": "https://cdn.example.com/sub/warp?core=wg",
    "warpAmnezia": "https://cdn.example.com/sub/warp?core=amnezia",
    "doh": "https://cdn.example.com/dns-query"
  }
}
```

---

## 4. Subscription Endpoints

Subscriptions are mounted under your configured `subPath` (default `sub`). They are **unauthenticated** by design so proxy clients can auto-refresh them on schedule, protected instead by keeping `subPath` secret.

### Auto-Detect Endpoint: `GET /<subPath>`
Inspects the incoming `User-Agent` header to automatically return the ideal format for the requesting client:

| Detected `User-Agent` Pattern | Served Format (`SubscriptionCore`) | Content-Type |
| --- | --- | --- |
| `clash`, `mihomo`, `meta`, `flclash`, `stash` | `clash` (Mihomo YAML) | `text/yaml; charset=utf-8` |
| `sing-box`, `singbox`, `hiddify`, `sfa`, `sfi`, `sfm` | `singbox` (Sing-box JSON) | `application/json; charset=utf-8` |
| `v2rayng`, `v2rayn`, `streisand`, `shadowrocket`, `nekobox`, others | `normal` (Base64 VLESS/Trojan URIs) | `text/plain; charset=utf-8` |

### Explicit Format Endpoints

| Endpoint | Core / Output | Description |
| --- | --- | --- |
| `GET /<subPath>/normal` | `normal` | Base64-encoded list of `vless://` and `trojan://` share URIs across configured Clean IPs, Clean Domains, and TLS/Non-TLS ports. |
| `GET /<subPath>/xray` | `xray` | Complete Xray-core JSON configuration with routing rules, DNS, and optional Chain Proxy. |
| `GET /<subPath>/anti-dpi` | `anti-dpi` | Xray-core JSON configuration (`(Anti-DPI)` remarks) with TLS `fragment`, optional `finalmask` (auto-suppresses legacy `fragment` outbound), `unsafe` fingerprint / `cipherSuites`, `noise`, and `mux`. Independent of `dialMode` / `/sni-spoof`. Legacy `/<subPath>/fragment` returns `404`. |
| `GET /<subPath>/sni-spoof` | `sni-spoof` | Dedicated Xray-core JSON configuration (`(SNI-Spoof)` remarks) with `streamSettings.sockopt.dialMode` (enabled by default as `Decoy222.auto.chatgpt.com`). Independent of Anti-DPI (`fragment`, `finalmask`, `unsafe` fingerprint, and `cipherSuites` are not applied). |
| `GET /<subPath>/singbox` | `singbox` | Full Sing-box JSON profile (DNS, FakeDNS, geo/custom routing, VLESS/Trojan outbounds, optional Chain Proxy). |
| `GET /<subPath>/clash` | `clash` | Mihomo (Clash Meta) YAML profile with proxy groups (`Auto`, `Select`), rules, and DNS settings. |
| `GET /<subPath>/warp?core=<WarpOutputCore>` | `xray` \| `singbox` \| `clash` \| `wg` \| `amnezia` | WARP, WARP Pro (AmneziaWG), and WARP-on-WARP (WoW) profiles in the requested client format. |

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

## 6. Optional Telegram Bot Webhook

If you set both `TG_BOT_TOKEN` and `TG_CHAT_ID` as Worker/Pages secrets, Vasl Panel activates the Telegram Bot webhook at:

```text
POST https://<your-domain>/api/telegram/webhook
```

### Setup Steps

1. Message [@BotFather](https://t.me/BotFather) on Telegram, run `/newbot`, and copy the **Bot Token**.
2. Find your numeric Telegram **Chat ID** (e.g., via `@userinfobot`).
3. Add both secrets to your Cloudflare Worker or Pages deployment:
   ```bash
   npx wrangler secret put TG_BOT_TOKEN
   npx wrangler secret put TG_CHAT_ID
   ```
4. Register the webhook URL with the Telegram Bot API:
   ```bash
   curl -X POST "https://api.telegram.org/bot<TG_BOT_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url": "https://<your-domain>/api/telegram/webhook"}'
   ```
5. Verify registration:
   ```bash
   curl "https://api.telegram.org/bot<TG_BOT_TOKEN>/getWebhookInfo"
   ```

> **Security Note:** Incoming webhook updates are strictly verified against `TG_CHAT_ID`. Messages from any unauthorized Telegram user or group are ignored.
