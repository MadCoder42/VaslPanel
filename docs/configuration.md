# Configuration Reference

Vasl Panel can be configured at two layers:

1. **Cloudflare Runtime Environment (`Env` & Bindings)** — used for KV storage, Pages static assets, initial bootstrap values, and optional Telegram integration.
2. **Panel Settings (`PanelSettings`)** — stored persistently in Cloudflare KV under `vasl:settings` and managed interactively via the Web Dashboard or REST API.

When `PANEL_KV` is bound, values saved in KV override bootstrap environment variables. If `PANEL_KV` is **not** bound, Vasl Panel operates in stateless/read-only fallback mode using defaults combined with your environment variables.

---

## 1. Bindings (`wrangler.toml` / Dashboard)

| Binding | Type | Required | Description |
| --- | --- | --- | --- |
| `PANEL_KV` | KV Namespace | Recommended | Stores persistent panel settings (`vasl:settings`), authentication state (`vasl:auth`), and login rate-limit counters (`vasl:rl:*`). |
| `ASSETS` | Fetcher | Pages only | Automatically bound by Cloudflare Pages to serve static Preact UI assets from `dist/pages/`. |

---

## 2. Environment Variables (`Env`)

All variables correspond directly to the `Env` interface in `src/shared/types.ts`.

| Variable | Type / Format | Default | Description |
| --- | --- | --- | --- |
| `UUID` | RFC 4122 UUID | Auto-generated | Initial/fallback VLESS user UUID. |
| `TROJAN_PASSWORD` | String (min 6 chars) | Auto-generated (20 chars) | Initial/fallback Trojan password. |
| `ADMIN_PASSWORD` | String | *(none)* | Optional bootstrap admin password. On first launch with KV bound, you can alternatively set the password via the web setup screen. |
| `SESSION_SECRET` | String | Auto-generated in KV | Secret key used to sign/verify the `vasl_session` cookie. Set this explicitly in stateless deployments or to invalidate existing sessions on rotation. |
| `PANEL_PATH` | `2–64` chars (`a-zA-Z0-9_-`) | `panel` | Secret path segment where the Web UI is mounted (e.g., `https://example.com/<PANEL_PATH>`). |
| `SUB_PATH` | `2–64` chars (`a-zA-Z0-9_-`) | `sub` | Secret path segment for subscription endpoints (must differ from `PANEL_PATH`). |
| `PROXY_IP` | Comma-separated `host[:port]` | `""` | Initial list of ProxyIPs (IPv4, domain, or bracketed `[IPv6]:port`). If non-empty, default `outboundMode` becomes `proxyip`; otherwise `direct`. |
| `FALLBACK_URL` | `http://` or `https://` URL | `""` | Initial reverse-proxy camouflage target for root/unknown paths. If non-empty, default `camouflage.mode` becomes `reverse-proxy`; otherwise `template`. |
| `TG_BOT_TOKEN` | String | `""` | Optional Telegram Bot token fallback from `@BotFather` (KV `vasl:telegram` takes priority when configured in-panel). |
| `TG_CHAT_ID` | Comma-separated numeric IDs | `""` | Required (in KV or env) numeric Telegram Chat ID(s) authorized to interact with the bot (fail-closed when empty). |
| `TG_WEBHOOK_SECRET` | String (`[A-Za-z0-9_-]{16,256}`) | `""` | Required in stateless env-only deployments to verify `X-Telegram-Bot-Api-Secret-Token` (auto-generated 32-byte secret in KV mode). |

---

## 3. Cloudflare KV Keys

Defined in `KV_KEYS` (`src/shared/constants.ts`):

| KV Key | Stored Structure | Purpose |
| --- | --- | --- |
| `vasl:settings` | `PanelSettings` (JSON) | All panel configuration, routing, anti-DPI, WARP accounts, and camouflage settings. |
| `vasl:auth` | `AuthState` (JSON) | Salted password hash (`passwordHash`, `salt`), `sessionSecret`, and `updatedAt` timestamp. |
| `vasl:telegram` | `TelegramStoredConfig` (JSON) | Isolated Telegram bot credentials (`enabled`, `botToken`, `allowedChatIds`, 32-byte `webhookSecret`, `updatedAt`), excluded from settings backups. |
| `vasl:rl:<client-ip>` | Counter / TTL entry | Brute-force protection on login endpoints. Allows up to **8 attempts** per **300 seconds (5 minutes)**. |

---

## 4. Panel Settings Reference (`PanelSettings`)

Schema version: `1` (`SETTINGS_SCHEMA_VERSION`).

### 4.1 Security & Secret Routes

| Field | Type | Default | Validation / Notes |
| --- | --- | --- | --- |
| `version` | `number` | `1` | Settings schema version. |
| `panelPath` | `string` | `PANEL_PATH` or `"panel"` | 2–64 chars (`a-z`, `A-Z`, `0-9`, `-`, `_`). |
| `subPath` | `string` | `SUB_PATH` or `"sub"` | 2–64 chars (`a-z`, `A-Z`, `0-9`, `-`, `_`). Must not equal `panelPath`. |
| `subToken` | `string` | Random 16-char alphanumeric | Mandatory 16-char (`[A-Za-z0-9]{16}`) secret appended to every subscription URL (`/<subPath>/.../<subToken>#<Prefix>-<Name>`). Strictly verified fail-closed (`404` on missing/mismatch). |

### 4.2 Core Proxy Protocols

| Field | Type | Default | Validation / Notes |
| --- | --- | --- | --- |
| `vlessEnabled` | `boolean` | `true` | Enables VLESS over WebSocket handling and subscription generation. |
| `trojanEnabled` | `boolean` | `true` | Enables Trojan over WebSocket handling and subscription generation. |
| `uuid` | `string` | `UUID` or random UUIDv4 | Must be a valid RFC 4122 UUID. |
| `trojanPassword` | `string` | `TROJAN_PASSWORD` or random 20-char token | Required to be at least 6 characters when `trojanEnabled` is `true`. |
| `wsPath` | `string` | `"/ws"` | WebSocket upgrade path. Must start with `/`. |
| `earlyData` | `number` | `2048` | WebSocket 0-RTT early data (`?ed=`) size in bytes (`0` to `8192`). |

### 4.3 Clean IPs, Ports & TLS Tuning

| Field | Type | Default | Validation / Notes |
| --- | --- | --- | --- |
| `cleanIPs` | `string[]` | `[]` | Clean Cloudflare IPv4/IPv6 addresses or domains used as node endpoints in subscriptions. |
| `cleanDomains` | `string[]` | `[]` | Clean Cloudflare domains (must be valid domain names). |
| `tlsPorts` | `number[]` | `[443, 8443, 2053, 2083]` | Allowed Cloudflare TLS ports: `443`, `8443`, `2053`, `2083`, `2087`, `2096`. At least one required. |
| `nonTlsPorts` | `number[]` | `[80, 8080, 8880]` | Allowed Cloudflare Non-TLS ports: `80`, `8080`, `8880`, `2052`, `2082`, `2086`, `2095`. |
| `enableNonTls` | `boolean` | `false` | Whether to include plain HTTP/WebSocket non-TLS nodes in generated subscriptions (only works on custom domains, not `*.workers.dev` with Always Use HTTPS). |
| `fingerprint` | `FingerprintType` | `"chrome"` | uTLS client hello fingerprint: `chrome`, `firefox`, `safari`, `ios`, `android`, `edge`, `randomized`. |
| `alpn` | `string[]` | `["h2", "http/1.1"]` | TLS ALPN negotiation list. |
| `allowInsecure` | `boolean` | `false` | Sets TLS certificate verification bypass on client configs (keep `false` unless testing). |
| `echEnabled` | `boolean` | `false` | Enables Encrypted Client Hello (ECH) in compatible client configs. |
| `echConfig` | `string` | `"cloudflare-ech.com"` | ECH config domain/record. |

### 4.4 Worker-Side Outbound Engine

Controls how the Worker connects to destination targets (and falls back when direct connections to Cloudflare-proxied IPs are rejected by the edge).

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `outboundMode` | `OutboundMode` | `"proxyip"` (if `PROXY_IP` set) else `"direct"` | One of: `direct`, `proxyip`, `nat64`, `socks5`, `http`. |
| `proxyIPs` | `string[]` | Parsed from `PROXY_IP` or `[]` | List of `host`, `ipv4:port`, or `[ipv6]:port` ProxyIP relays. |
| `nat64Prefix` | `string` | `"2602:fc59:b0:64::"` | IPv6 NAT64 synthesis prefix (must contain `:` when `outboundMode` is `nat64`). |
| `socks5Proxy` | `string` | `""` | Upstream SOCKS5 relay (`[user:pass@]host:port`) used when `outboundMode` is `socks5`. |
| `httpProxy` | `string` | `""` | Upstream HTTP CONNECT proxy (`[user:pass@]host:port`) used when `outboundMode` is `http`. |

### 4.5 Client-Side Chain Proxy

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `chainProxyUri` | `string` | `""` | Optional second-hop proxy URI (`vless://`, `trojan://`, `ss://`, `socks://`, `socks5://`, `http://`, or `https://`) chained after the Worker node in client configs (Xray / Sing-box / Clash) for a dedicated exit IP. |

### 4.6 Anti-DPI (`fragment`, `noise`, `mux`, `antiDpiTls`, `finalMask`, `dialMode`, `psiphon`)

> The settings below apply to the `/<subPath>/anti-dpi`, `/<subPath>/pattng/anti-dpi`, and `/<subPath>/pattng/psiphon-anti-dpi` Xray JSON endpoints (legacy `/<subPath>/fragment` returns `404`), except `dialMode`, which applies exclusively to **`SNI-Spoof`** (`/<subPath>/sni-spoof`, `/<subPath>/pattng/sni-spoof`, `/<subPath>/pattng/psiphon-sni-spoof`), and `psiphon`, which applies exclusively to the PattNG Psiphon routes (`/<subPath>/pattng/psiphon-xray`, `/<subPath>/pattng/psiphon-anti-dpi`, `/<subPath>/pattng/psiphon-sni-spoof`). Standard `/xray`, `/pattng/xray`, `/singbox`, `/clash`, and `/normal` endpoints remain unaffected by `antiDpiTls`, `finalMask`, `dialMode`, and `psiphon`.

#### `fragment` (`FragmentConfig`)
| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `fragment.enabled` | `boolean` | `true` | Enables legacy TLS/TCP packet fragmentation (`dialerProxy: "fragment"`) in `/anti-dpi` subscriptions. Automatically suppressed when `finalMask.enabled` is `true` with valid JSON. |
| `fragment.packets` | `string` | `"tlshello"` | Fragmentation target (`tlshello` or packet range such as `1-3`). |
| `fragment.length` | `string` | `"100-200"` | Fragment chunk length in bytes (single integer or `min-max` range). |
| `fragment.interval` | `string` | `"10-20"` | Delay between fragments in milliseconds (single integer or `min-max` range). |

#### `antiDpiTls` (`AntiDpiTlsConfig`) — Xray TLS Overrides
| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `antiDpiTls.fingerprint` | `"" \| "unsafe" \| FingerprintType` | `""` | Overrides `tlsSettings.fingerprint` on `/anti-dpi`. Empty inherits `settings.fingerprint`; `"unsafe"` selects Go `crypto/tls` to allow custom `cipherSuites`. |
| `antiDpiTls.cipherSuitesEnabled` | `boolean` | `false` | Injects normalized `tlsSettings.cipherSuites` on `/anti-dpi`. Requires `antiDpiTls.fingerprint === "unsafe"`. |
| `antiDpiTls.cipherSuites` | `string` | `semi-python` preset | Colon-separated list of TLS cipher suite names. Built-in presets (`CIPHER_SUITES_PRESETS`): `semi-python` (`semi-python-cipherSuites`) and `real-firefox` (`real-firefox-cipherSuites`). |

#### `finalMask` (`FinalMaskConfig`) — Xray `streamSettings.finalmask`
| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `finalMask.enabled` | `boolean` | `false` | Injects parsed JSON object into lowercase `streamSettings.finalmask` on `/anti-dpi` and suppresses legacy `fragment` outbound / `dialerProxy: "fragment"`. |
| `finalMask.rawJson` | `string` | `tlshello-0-len` preset | Valid JSON object string (arrays/primitives rejected). Built-in presets (`FINAL_MASK_PRESETS`): `tlshello-0-len`, `tlshello`, `udp-noise`, and `merge`. |

#### `dialMode` (`DialModeConfig`) — Dedicated `SNI-Spoof` (`/<subPath>/sni-spoof`)
| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `dialMode.enabled` | `boolean` | `true` | Sets `streamSettings.sockopt.dialMode` exclusively on the dedicated `/sni-spoof` (`SNI-Spoof`) subscription without affecting `/anti-dpi` or removing `tcpKeepAliveIdle`, `tcpNoDelay`, or `domainStrategy`. |
| `dialMode.mode` | `string` | `"Decoy222.auto.chatgpt.com"` | Non-empty single-line mode string. Built-in presets (`DIAL_MODE_PRESETS`): `oob-0` (`oob.0`), `oob-0-0` (`oob.0,0`), `ttl-10` (`ttl.10`), and `decoy-chatgpt` (`Decoy222.auto.chatgpt.com`). |

#### `noise` (`NoiseConfig`)
| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `noise.enabled` | `boolean` | `false` | Enables UDP/packet noise injection for anti-DPI evasion. |
| `noise.type` | `NoiseType` | `"rand"` | Payload generator type: `rand`, `base64`, or `str`. |
| `noise.packet` | `string` | `"10-20"` | Noise packet size or range. |
| `noise.delay` | `string` | `"10-16"` | Noise delay in milliseconds or range. |
| `noise.applyTo` | `NoiseApplyTo` | `"ip"` | Target address family: `ip`, `ipv4`, or `ipv6`. |

#### `mux` (`MuxConfig`)
| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `mux.enabled` | `boolean` | `false` | Enables client-side connection multiplexing. |
| `mux.concurrency` | `number` | `8` | Maximum concurrent streams per mux connection. |

#### `psiphon` (`PsiphonConfig`) — PattNG Psiphon Chaining (`/<subPath>/pattng/psiphon-*`)
| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `psiphon.chainDirection` | `"worker-to-psiphon" \| "psiphon-to-worker"` | `"worker-to-psiphon"` | Chaining direction. `worker-to-psiphon` tunnels Psiphon through the Worker via `secondary-socks` (`127.0.0.1:10822`, `--upstream socks5://127.0.0.1:10822`) and exits via `psiphon` (`127.0.0.1:10819`); `psiphon-to-worker` dials Worker outbound(s) through `dialerProxy: "psiphon"` without `--upstream`. Ignores `chainProxyUri`. |
| `psiphon.region` | `string` | `""` | Optional 2-letter ISO country code (`^[A-Za-z]{2}$`, e.g., `DE`, `NL`, `US`, `GB`, `JP`, `SG`; emitted uppercased as `--psiphon-region <CC>`). Empty selects Auto / Best. |
| `psiphon.mode` | `"auto" \| "cdn" \| "direct"` | `"auto"` | Psiphon transport mode (`--psiphon-mode <mode>`). `direct` omits all `--psiphon-cdn-*` CLI flags. |
| `psiphon.cdnSets` | `PsiphonCdnSet[]` | `[]` | Built-in PattNG CDN sets (emitted in canonical order: `cloudflare`, `fastly`, `cloudfront`, `psiphon-akamai`, `psiphon-bunny`, `vercel`, `github`, `curated-fronting`, `legacy-android-overrides`). Active when `mode !== "direct"`. |
| `psiphon.cdnIps` | `string` | `""` | Optional comma-separated custom CDN IPv4/IPv6 addresses (`--psiphon-cdn-ips`). Active when `mode !== "direct"`. |
| `psiphon.cdnSni` | `string` | `""` | Optional CDN fronting SNI domain (`--psiphon-cdn-sni`). Emitted only when `mode !== "direct"` and `cdnIps` is non-empty. |
| `psiphon.tactics` | `"auto" \| "off" \| "on"` | `"auto"` | Psiphon tactics mode (`off` → `--psiphon-tactics 0`, `on` → `--psiphon-tactics 1`, `auto` omits the flag). |
| `psiphon.useBundledList` | `boolean` | `true` | When `true`, emits `--psiphon-server-entries shipped-list` to use PattNG's bundled Psiphon server entries. |

### 4.7 WARP, WARP Pro (AmneziaWG) & WoW (`warp`)

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `warp.enabled` | `boolean` | `true` | Enables WARP subscription generation. |
| `warp.endpoints` | `string[]` | 6 Cloudflare WARP IPv4/IPv6 `:2408` endpoints | List of WARP UDP endpoints (`host:port` or `[ipv6]:port`). |
| `warp.primaryAccount` | `WarpAccount \| null` | `null` | Primary registered WireGuard/WARP account credentials (auto-registered via `/api/warp/generate`). |
| `warp.secondaryAccount` | `WarpAccount \| null` | `null` | Secondary WARP account used for **WARP-on-WARP (WoW)** chaining. |
| `warp.wowEnabled` | `boolean` | `false` | Chains `secondaryAccount` over `primaryAccount` (WoW) to hide exit IP or bypass regional blocks. |
| `warp.pro.enabled` | `boolean` | `true` | Adds AmneziaWG (WARP Pro) obfuscation parameters to generated profiles. |
| `warp.pro.jc` | `number` | `4` | Junk packet count (`Jc`). |
| `warp.pro.jmin` | `number` | `40` | Minimum junk packet size in bytes (`Jmin`). |
| `warp.pro.jmax` | `number` | `70` | Maximum junk packet size in bytes (`Jmax`). |
| `warp.pro.s1` | `number` | `0` | Init packet junk size (`S1`). |
| `warp.pro.s2` | `number` | `0` | Response packet junk size (`S2`). |
| `warp.pro.h1` | `number` | `1` | Init packet magic header (`H1`). |
| `warp.pro.h2` | `number` | `2` | Response packet magic header (`H2`). |
| `warp.pro.h3` | `number` | `3` | Underload packet magic header (`H3`). |
| `warp.pro.h4` | `number` | `4` | Transport packet magic header (`H4`). |

Default WARP endpoints (`DEFAULT_WARP_ENDPOINTS`):
- `162.159.192.1:2408`
- `162.159.193.10:2408`
- `162.159.195.1:2408`
- `188.114.96.3:2408`
- `188.114.97.3:2408`
- `[2606:4700:d0::a29f:c001]:2408`

### 4.8 Routing Rules (`routing`)

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `routing.bypassLan` | `boolean` | `true` | Route private/LAN CIDR ranges directly. |
| `routing.bypassIran` | `boolean` | `true` | Route Iranian IPs & `.ir` domains directly. |
| `routing.bypassChina` | `boolean` | `false` | Route Chinese IPs & domains directly. |
| `routing.bypassRussia` | `boolean` | `false` | Route Russian IPs & domains directly. |
| `routing.blockAds` | `boolean` | `true` | Block known advertisement domains (`geosite:category-ads-all`). |
| `routing.blockMalware` | `boolean` | `true` | Block malware domains. |
| `routing.blockPhishing` | `boolean` | `true` | Block phishing domains. |
| `routing.blockPorn` | `boolean` | `false` | Block adult/pornography domains. |
| `routing.blockQuic` | `boolean` | `true` | Reject UDP port 443 (QUIC) to prevent leaks and stabilize TCP/WS tunneling. |
| `routing.customBypassDomains` | `string[]` | `[]` | Extra domains forced to `direct`. |
| `routing.customBypassIPs` | `string[]` | `[]` | Extra IPs/CIDRs forced to `direct`. |
| `routing.customBlockDomains` | `string[]` | `[]` | Extra domains forced to `block`. |
| `routing.customBlockIPs` | `string[]` | `[]` | Extra IPs/CIDRs forced to `block`. |
| `routing.customProxyDomains` | `string[]` | `[]` | Extra domains forced to `proxy`. |
| `routing.customProxyIPs` | `string[]` | `[]` | Extra IPs/CIDRs forced to `proxy`. |

### 4.9 DNS & Private DoH (`dns`)

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `dns.remoteDns` | `string` | `"https://8.8.8.8/dns-query"` | Remote DNS server embedded in generated client configs. |
| `dns.localDns` | `string` | `"8.8.8.8"` | Local/direct DNS server for bypassed domestic domains. |
| `dns.fakeDns` | `boolean` | `false` | Enables FakeDNS mode in Sing-box / Clash / Xray configs. On the PattNG profile (`/<subPath>/pattng/*`), `'fakedns'` is placed inside `dns.servers` and the top-level `fakedns` block is omitted so PattNG can manage it natively. |
| `dns.dohUpstream` | `string` | `"https://cloudflare-dns.com/dns-query"` | Upstream DoH resolver used by Vasl Panel's built-in `/dns-query` relay. |

### 4.10 Camouflage & Subscription Metadata

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `camouflage.mode` | `CamouflageMode` | `"reverse-proxy"` (if `FALLBACK_URL` set) else `"template"` | Determines what unauthorized visitors see on `/` and unknown routes. |
| `camouflage.templateName` | `CamouflageTemplate` | `"blog"` | Built-in decoy HTML template when `mode` is `"template"`: `blog`, `maintenance`, or `nginx`. |
| `camouflage.fallbackUrl` | `string` | `FALLBACK_URL` or `""` | Target `http://` or `https://` website proxied when `mode` is `"reverse-proxy"`. |
| `profileTitle` | `string` | `"Vasl Panel"` | Display name sent in `profile-title` subscription headers. |
| `updateIntervalHours` | `number` | `12` | Auto-update interval advertised to clients (`1`–`168` hours). |
