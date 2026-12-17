# Deploying Vasl Panel to Cloudflare Pages

Cloudflare Pages deployment splits Vasl Panel cleanly into:
- **Static Preact UI assets** (`dist/pages/index.html`, JS/CSS bundles) served directly from Cloudflare's edge CDN via the `ASSETS` binding.
- **Minified & obfuscated `_worker.js`** (`dist/pages/_worker.js`) handling VLESS/Trojan WebSockets, REST API, subscriptions, Private DoH, camouflage, and Telegram webhooks.

This gives you `*.pages.dev` hosting (in addition to custom domains), built-in Git CI/CD previews, and ultra-fast static UI delivery.

---

## Prerequisites

- A Cloudflare account
- Node.js 18+ and npm
- Optional: A GitHub or GitLab repository for automated Git deployments

---

## Step 1: Build the Pages Output

```bash
git clone <your-repo-url> vasl-panel
cd vasl-panel
npm install
npm run build:pages
```

This generates the complete Pages directory at `dist/pages/`:
- `dist/pages/_worker.js` — Minified & obfuscated Advanced Mode Pages Worker
- `dist/pages/index.html` & `dist/pages/assets/*` — Compiled Preact + Tailwind CSS frontend

---

## Method A: Deploy via Wrangler Pages CLI

### 1. Login to Cloudflare

```bash
npx wrangler login
```

### 2. Create a KV Namespace

```bash
npx wrangler kv namespace create PANEL_KV
```

Note the returned KV Namespace ID.

### 3. Deploy `dist/pages`

```bash
npx wrangler pages deploy dist/pages --project-name vasl-panel
```

On the first run, Wrangler prompts to create the `vasl-panel` Pages project if it doesn't already exist.

### 4. Bind `PANEL_KV` and Compatibility Flags

In the [Cloudflare Dashboard](https://dash.cloudflare.com/):
1. Go to **Workers & Pages → vasl-panel → Settings**.
2. Under **Bindings → Add → KV Namespace**:
   - **Variable name**: `PANEL_KV`
   - **KV namespace**: Select the namespace created above
   - Apply to both **Production** and **Preview** environments as needed.
3. Under **Runtime**:
   - Set **Compatibility date** to `2025-01-15` (or newer).
   - Add **Compatibility flag**: `nodejs_compat`.
4. Under **Variables and Secrets**, optionally set:
   - `PANEL_PATH` (e.g., `my-panel`)
   - `SUB_PATH` (e.g., `my-sub`)
   - `PROXY_IP`, `FALLBACK_URL`, `TG_BOT_TOKEN`, `TG_CHAT_ID`, etc.
5. Re-run `npx wrangler pages deploy dist/pages --project-name vasl-panel` (or trigger a redeploy in the Dashboard) so the new bindings take effect.

---

## Method B: Deploy via Cloudflare Pages Git Integration

Automate builds and deployments whenever you push to GitHub or GitLab:

1. Push your repository to GitHub or GitLab.
2. In the Cloudflare Dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**.
3. Select your repository and configure build settings:
   - **Framework preset**: `None`
   - **Build command**: `npm run build:pages`
   - **Build output directory**: `dist/pages`
   - **Environment variables (Build)**:
     - `NODE_VERSION` = `20`
4. Click **Save and Deploy**.
5. After the first build finishes, open **Settings**:
   - **Bindings**: Add KV Namespace binding `PANEL_KV`.
   - **Runtime**: Set compatibility date `2025-01-15` and add compatibility flag `nodejs_compat`.
   - **Variables and Secrets**: Configure any optional runtime variables (`PANEL_PATH`, `SUB_PATH`, `PROXY_IP`, `FALLBACK_URL`, `ADMIN_PASSWORD`, etc.).
6. Go to **Deployments** and click **Retry deployment** on the latest build so the KV binding and compatibility flags become active.

---

## Method C: Direct Upload in Cloudflare Dashboard

1. Run `npm run build:pages` locally.
2. Go to **Workers & Pages → Create → Pages → Direct Upload**.
3. Name your project (e.g., `vasl-panel`) and upload the entire `dist/pages` folder (or a `.zip` archive of its contents, ensuring `_worker.js` is at the archive root).
4. After deployment, configure **Settings → Bindings (`PANEL_KV`)** and **Settings → Runtime (`nodejs_compat`, `2025-01-15`)**, then upload/redeploy once to activate the binding.

---

## Attaching a Custom Domain

1. Navigate to your Pages project → **Custom domains → Set up a custom domain**.
2. Enter your domain or subdomain (e.g., `app.example.com`).
3. Confirm DNS record creation and wait for TLS issuance.

---

## Workers vs. Pages — Quick Comparison

| Aspect | Cloudflare Workers (`dist/worker/worker.js`) | Cloudflare Pages (`dist/pages/`) |
| --- | --- | --- |
| Build Command | `npm run build:worker` | `npm run build:pages` |
| UI Delivery | Inlined single-file HTML inside Worker JS | Served via edge `ASSETS` binding |
| Dashboard Paste Deploy | Supported (single file) | Direct Upload folder or Git CI/CD |
| Default Domain | `*.workers.dev` | `*.pages.dev` |
| KV Binding Name | `PANEL_KV` | `PANEL_KV` |
| Compatibility Flag | `nodejs_compat` | `nodejs_compat` |
