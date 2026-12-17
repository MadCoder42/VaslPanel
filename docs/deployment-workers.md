# Deploying Vasl Panel to Cloudflare Workers

Vasl Panel builds into a **single, self-contained, minified, and obfuscated** Worker script (`dist/worker/worker.js`) with the entire bilingual Preact dashboard inlined. You can deploy it either via **Wrangler CLI** or by directly pasting/uploading the bundle in the **Cloudflare Dashboard**.

---

## Prerequisites

- A Cloudflare account (Free plan works out of the box)
- Node.js 18+ and npm (to build `dist/worker/worker.js` locally)
- Optional: A custom domain added to Cloudflare (recommended over `*.workers.dev` for lower DPI detection and optional Non-TLS support)

---

## Step 1: Install & Build the Worker Bundle

Clone the repository, install dependencies, and compile the minified + obfuscated Worker artifact:

```bash
git clone <your-repo-url> vasl-panel
cd vasl-panel
npm install
npm run build:worker
```

This runs the full Worker build pipeline:
1. Compiles the Preact SPA into a single inline HTML bundle (`build:ui:worker`).
2. Bundles the TypeScript Worker code (`src/`) with `esbuild` (minified, ESM format).
3. Applies `javascript-obfuscator` to produce the final `dist/worker/worker.js`.

---

## Method A: Deploy via Wrangler CLI (Recommended)

### 1. Authenticate Wrangler

```bash
npx wrangler login
```

### 2. Create the Cloudflare KV Namespace

Vasl Panel uses a KV Namespace named `PANEL_KV` to persist panel settings, hashed admin credentials, login rate limits, and generated WARP accounts.

```bash
npx wrangler kv namespace create PANEL_KV
```

Wrangler prints an ID similar to:

```toml
[[kv_namespaces]]
binding = "PANEL_KV"
id = "0123456789abcdef0123456789abcdef"
```

### 3. Update `wrangler.toml`

Uncomment the `[[kv_namespaces]]` block in `wrangler.toml` and insert your KV namespace ID:

```toml
name = "vasl-panel"
main = "dist/worker/worker.js"
compatibility_date = "2025-01-15"
compatibility_flags = ["nodejs_compat"]

[[kv_namespaces]]
binding = "PANEL_KV"
id = "YOUR_KV_NAMESPACE_ID"

[vars]
PANEL_PATH = "my-secret-panel"
SUB_PATH = "my-secret-sub"
```

> **Tip:** Avoid leaving default values like `panel` or `sub` in production. Choose unique 2–64 character path segments (`a-z`, `A-Z`, `0-9`, `-`, `_`).

### 4. Set Optional Secrets

Never commit passwords or tokens to `wrangler.toml`. Use Wrangler secrets instead:

```bash
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put UUID
npx wrangler secret put TROJAN_PASSWORD
npx wrangler secret put SESSION_SECRET
# Optional Telegram Bot notifications/management:
npx wrangler secret put TG_BOT_TOKEN
npx wrangler secret put TG_CHAT_ID
```

> If `PANEL_KV` is bound, you do **not** need to set `UUID`, `TROJAN_PASSWORD`, or `ADMIN_PASSWORD` as secrets — you can complete initial setup in the browser and manage everything inside the dashboard.

### 5. Deploy

```bash
npx wrangler deploy
```

Wrangler outputs your Worker URL (e.g. `https://vasl-panel.<subdomain>.workers.dev`).

---

## Method B: Deploy via Cloudflare Dashboard (Direct Upload / Paste)

If you prefer not to use Wrangler CLI for deployment:

1. Build the Worker locally with `npm run build:worker` to generate `dist/worker/worker.js`.
2. Open the [Cloudflare Dashboard](https://dash.cloudflare.com/) and navigate to **Storage & Databases → Workers KV**.
3. Click **Create a namespace**, name it `PANEL_KV`, and create it.
4. Navigate to **Workers & Pages → Create → Create Worker**.
5. Name your Worker (e.g., `vasl-panel`) and click **Deploy**.
6. Click **Edit code**, replace the entire default `worker.js` contents with the contents of `dist/worker/worker.js`, and click **Deploy**.
7. Go to the Worker's **Settings → Bindings** tab:
   - Click **Add → KV Namespace**.
   - Set **Variable name** to `PANEL_KV` (exact match, case-sensitive).
   - Select the `PANEL_KV` namespace you created in step 3 and click **Deploy**.
8. Go to **Settings → Runtime**:
   - Ensure **Compatibility date** is `2025-01-15` or newer.
   - Add the compatibility flag `nodejs_compat`.
9. *(Optional)* Under **Settings → Variables and Secrets**, add `PANEL_PATH`, `SUB_PATH`, `PROXY_IP`, `FALLBACK_URL`, etc.

---

## Step 3: Attach a Custom Domain (Recommended)

1. Open your Worker in the Cloudflare Dashboard → **Settings → Domains & Routes**.
2. Click **Add → Custom Domain**.
3. Enter a subdomain on a domain managed by Cloudflare (e.g., `cdn.example.com`) and save.
4. Cloudflare automatically provisions SSL/TLS certificates and routes traffic to your Worker.

---

## Step 4: First-Time Panel Setup

1. Open `https://<your-domain>/<PANEL_PATH>` (default: `/panel`).
2. On first launch, Vasl Panel displays the **Initial Setup** screen.
3. Choose a strong admin password (stored as a salted PBKDF2/SHA hash inside `vasl:auth` in KV).
4. Once logged in:
   - Review your generated **UUID** and **Trojan Password**.
   - Configure **Clean IPs / Domains**, **ProxyIP** (or NAT64/SOCKS5/HTTP outbound), and **Fragment** settings.
   - Visit the **WARP** tab to generate Primary (and optional Secondary for WoW) WARP accounts.
   - Copy your subscription URLs or QR codes from the **Subscriptions** tab.

---

## Troubleshooting

- **Settings do not save / "KV not bound" warning**: Verify the binding name is exactly `PANEL_KV` under **Settings → Bindings** and redeploy.
- **Cannot open Cloudflare-proxied websites through the tunnel**: Cloudflare Workers cannot connect directly to other Cloudflare IPs via `connect()`. Configure one or more **ProxyIPs** (or switch `outboundMode` to `nat64`, `socks5`, or `http`) in the panel's Outbound settings.
- **Root `/` shows a blog/maintenance page instead of the panel**: This is expected camouflage behavior! Access the dashboard using `https://<your-domain>/<PANEL_PATH>`.
