# System Architecture

Vasl Panel is a zero-server, edge-native proxy control panel engineered to run identically on **Cloudflare Workers** and **Cloudflare Pages** from a single TypeScript codebase.

---

## 1. High-Level Request Routing

Every incoming HTTP or WebSocket request enters the Cloudflare edge runtime and is dispatched through a deterministic routing pipeline:

```mermaid
flowchart TD
    Client["Client (Browser / Proxy Client / DNS / Telegram)"] --> Edge["Cloudflare Edge (Worker or Pages _worker.js)"]
    Edge --> Upgrade{"Upgrade: websocket?"}

    Upgrade -- Yes --> Proto["Protocol Detector (VLESS / Trojan)"]
    Proto --> AuthCheck{"Valid UUID or Trojan Password?"}
    AuthCheck -- No --> Reject["Close / 400 Bad Request"]
    AuthCheck -- Yes --> Outbound["Outbound Engine (Direct / ProxyIP / NAT64 / SOCKS5 / HTTP)"]
    Outbound --> Target["Destination TCP / UDP-DNS Target"]

    Upgrade -- No --> Route{"Request Path"}
    Route -- "/dns-query" --> DoH["Private DoH Relay (RFC 8484 -> dns.dohUpstream)"]
    Route -- "/api/*" --> ApiRouter["REST API & Auth / Rate Limiter / Telegram Webhook"]
    ApiRouter --> KV[("PANEL_KV (vasl:settings, vasl:auth, vasl:rl:*)")]
    Route -- "/<subPath>/*" --> SubEngine["Subscription Generator (UA Auto-Detect / Xray / PattNG / Sing-box / Clash / Anti-DPI / SNI-Spoof / WARP)"]
    Route -- "/<panelPath>*" --> UI["Bilingual Preact SPA (Inline on Worker / ASSETS on Pages)"]
    Route -- "All Other Paths" --> Camo["Camouflage Layer (Built-in Template or Reverse Proxy)"]
```

---

## 2. Protocol & Outbound Fallback Pipeline

When a WebSocket tunnel is established on `wsPath` (default `/ws`, with optional `0-RTT` Early Data via `Sec-WebSocket-Protocol` up to `8192` bytes):

```mermaid
sequenceDiagram
    participant C as Proxy Client
    participant W as Vasl Panel Edge Worker
    participant P as Direct / ProxyIP / NAT64 / SOCKS5 / HTTP
    participant D as Destination Server

    C->>W: HTTPS GET /ws (Upgrade: websocket, optional Early Data)
    W->>W: Parse VLESS Header (UUID, Cmd, Addr, Port) or Trojan Header (SHA224 Password, Cmd, Addr, Port)
    alt DNS UDP Packet (VLESS UDP Port 53)
        W->>P: Resolve via DoH (dns.dohUpstream)
        P-->>W: DNS Response Wire Payload
        W-->>C: Encapsulated VLESS UDP Frame
    else TCP Tunnel
        W->>P: Attempt Primary Outbound (per outboundMode)
        alt Primary Fails (e.g. Cloudflare IP blocked on Direct)
            W->>P: Fallback via ProxyIP / NAT64 / SOCKS5 / HTTP
        end
        P->>D: Establish TCP Socket via cloudflare:sockets
        D-->>P: Bidirectional Stream
        P-->>W: Piped Readable/Writable Stream
        W-->>C: Bidirectional WebSocket Binary Frames
    end
```

### Supported Outbound Modes (`OutboundMode`)

| Mode | Mechanism | Best Use Case |
| --- | --- | --- |
| `direct` | Direct `connect()` to destination host:port | Fastest for non-Cloudflare destinations. |
| `proxyip` | Routes fallback/Cloudflare-bound traffic through configured `proxyIPs` (`host[:port]` or `[ipv6]:port`) | Accessing Cloudflare-proxied sites reliably. |
| `nat64` | Synthesizes IPv6 destination addresses using `nat64Prefix` (default `2602:fc59:b0:64::`) | Bypassing IPv4 Cloudflare-to-Cloudflare restrictions without maintaining a ProxyIP list. |
| `socks5` | Tunnels TCP through an external SOCKS5 server (`socks5Proxy`) | Dedicated residential/VPS exit IP at the Worker level. |
| `http` | Tunnels TCP via HTTP `CONNECT` (`httpProxy`) | Environments where only an HTTP proxy upstream is available. |

In addition to Worker-side outbounds, Vasl Panel supports **Client-Side Chain Proxy** (`chainProxyUri` supporting `vless://`, `trojan://`, `ss://`, `socks://`, `socks5://`, `http://`, and `https://`) embedded directly into generated Xray (legacy `vnext`/`servers` for standard clients, Xray-core v26 flat `settings` for `/pattng/*`), Sing-box, and Clash configurations. The `/pattng/*` Xray profile additionally emits `finalmask.tcp` fragment / `finalmask.udp` WARP noise, omits `tlsSettings.allowInsecure`, and uses clean `direct`/`block`/`dns-out` outbounds with `policy.levels["12"]`.

---

## 3. Dual Deployment Model (Workers vs. Pages)

The same TypeScript core adapts automatically to both Cloudflare runtimes using the `Env` bindings (`PANEL_KV` and optional `ASSETS`):

```mermaid
flowchart LR
    Src["src/ (TypeScript Core & Shared Contracts)"] --> BuildWorker["npm run build:worker"]
    Web["web/ (Preact + Tailwind Bilingual UI)"] --> UIWorker["npm run build:ui:worker (vite-plugin-singlefile)"]
    UIWorker --> InlineTS["src/generated/ui-bundle.ts"]
    InlineTS --> BuildWorker
    BuildWorker --> DistWorker["dist/worker/worker.js (Single Minified & Obfuscated File)"]

    Src --> BuildPages["npm run build:pages"]
    Web --> UIPages["npm run build:ui:pages (Static Assets)"]
    UIPages --> DistPagesAssets["dist/pages/index.html & assets/*"]
    BuildPages --> DistPagesWorker["dist/pages/_worker.js (Minified & Obfuscated)"]
```

- **Cloudflare Workers (`dist/worker/worker.js`)**: Serves the compiled single-file Preact UI directly from memory (`src/generated/ui-bundle.ts`) when a user visits `/<panelPath>`. Requires zero external asset hosting and can be pasted directly into the Cloudflare Dashboard editor.
- **Cloudflare Pages (`dist/pages/`)**: Serves static UI files from Cloudflare's edge asset store via `env.ASSETS.fetch(...)`, keeping `_worker.js` lightweight while sharing the exact same backend logic.

---

## 4. Minification & Obfuscation Build Pipeline

To reduce script footprint and harden the deployed edge bundle against automated static scraping or signature scanning, `scripts/build.mjs` runs a deterministic multi-stage pipeline:

```mermaid
flowchart TD
    Step1["1. TypeScript & Preact Compilation (Vite + Tailwind)"]
    Step2["2. esbuild Bundling (ESM, target ES2022, minify: true, external: cloudflare:sockets)"]
    Step3["3. JavaScript Obfuscation (javascript-obfuscator: identifier mangling, string encoding, compact output)"]
    Step4["4. Output Artifacts (dist/worker/worker.js and/or dist/pages/_worker.js)"]

    Step1 --> Step2 --> Step3 --> Step4
```

Key design constraints preserved during obfuscation:
- `cloudflare:sockets` remains an external ESM import so Cloudflare's runtime binds native TCP sockets cleanly.
- The standard ESM `export default { fetch(...) {} }` handler signature is preserved for both Cloudflare Workers and Cloudflare Pages Advanced Mode (`_worker.js`).
- Performance-critical hot paths remain within Cloudflare Workers CPU limits.

---

## 5. Security Architecture

- **Secret Mounting Paths**: The dashboard (`panelPath`) and subscriptions (`subPath`) live on configurable secret paths; hitting `/` or unmapped paths always serves the configured **Camouflage Layer** (`blog`, `maintenance`, `nginx` HTML templates, or live `reverse-proxy` to `fallbackUrl`).
- **Authentication & Sessions**: Admin passwords are never stored in plaintext. `vasl:auth` stores a per-installation random salt and cryptographic hash (`passwordHash`, `salt`) plus a `sessionSecret` used to HMAC-sign `HttpOnly`, `Secure`, `SameSite=Lax` cookies (`vasl_session`, TTL 7 days).
- **Brute-Force Rate Limiting**: Failed login attempts are tracked per client IP under `vasl:rl:<ip>` in KV (`RATE_LIMIT_MAX_ATTEMPTS = 8` attempts per `RATE_LIMIT_WINDOW_SECONDS = 300` seconds).
- **Zero-Trust Validation**: Every settings update is validated against `src/shared/validators.ts` (RFC 4122 UUIDs, valid Cloudflare TLS/Non-TLS ports, host:port syntax, range formats, URL protocols, and non-overlapping secret paths).
