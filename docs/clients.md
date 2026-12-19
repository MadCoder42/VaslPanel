# Client Setup Guide

Vasl Panel generates ready-to-import subscriptions and WARP/AmneziaWG profiles for every major desktop and mobile proxy client.

> **Finding your links:** Log into your Vasl Panel dashboard (`https://<your-domain>/<PANEL_PATH>`), open the **Subscriptions** tab, and copy the relevant URL or scan its QR code directly from your device.

---

## Subscriptions Hub Layout (7 Client Groups)

The **Subscriptions** tab organizes all links into 7 client-oriented cards:

1. **Universal / Shared Clients** — `auto` (Smart Auto-Detect) and `normal` (Standard Base64 URIs).
2. **PattNG / PattN** — Dedicated PattNG-profile endpoints: `pattngXray` (`/<subPath>/pattng/xray`), `pattngAntiDpi` (`/<subPath>/pattng/anti-dpi`), `pattngSniSpoof` (`/<subPath>/pattng/sni-spoof`), `pattngPsiphonXray` (`/<subPath>/pattng/psiphon-xray`), `pattngPsiphonAntiDpi` (`/<subPath>/pattng/psiphon-anti-dpi`), `pattngPsiphonSniSpoof` (`/<subPath>/pattng/psiphon-sni-spoof`), and `pattngWarp` (`/<subPath>/pattng/warp`).
3. **v2rayNG / v2rayN / Streisand** — Standard Xray endpoints: `xray`, `antiDpi`, `sniSpoof`, and `warpXray`.
4. **Hiddify / Sing-box / Nekobox** — `singbox` and `warpSingbox`.
5. **Clash Meta / Mihomo / FlClash** — `clash` and `warpClash`.
6. **WireGuard / AmneziaWG** — `warpWireguard` (`vasl-warp.conf`) and `warpAmnezia` (`vasl-amneziawg.conf`).
7. **Private Services** — Built-in RFC 8484 Private DoH (`doh`).

---

## Quick Format Reference

| Client App | Platform | Recommended Subscription URL | Notes |
| --- | --- | --- | --- |
| **PattNG / PattN** | Android | `pattngXray`, `pattngAntiDpi`, `pattngSniSpoof`, `pattngPsiphonXray`, `pattngPsiphonAntiDpi`, `pattngPsiphonSniSpoof`, or `pattngWarp` | Use the explicit `/pattng/*` links (PattNG's default User-Agent still sends `v2rayNG/...`, so Auto-Detect does not pick the PattNG profile). Injects `tun` automatically with device MTU, `dns-out`, `dns-module`, `disableFallbackIfMatch: true`, no top-level `fakedns`, and `geosite:category-ir` / `geosite:private`; `/pattng/psiphon-*` also chains Worker nodes with PattNG's built-in Aether + Psiphon sidecar (`aetherCommand`). |
| **v2rayNG** | Android | `auto`, `normal`, `xray`, `antiDpi`, `sniSpoof`, or `warpXray` | Supports Xray Anti-DPI (`fragment`, `finalmask`, `noise`, `mux`), `unsafe` fingerprint, `cipherSuites`, and dedicated `SNI-Spoof` `dialMode`. |
| **v2rayN** | Windows / Linux / macOS | `auto`, `normal`, `xray`, `antiDpi`, or `warpXray` | Switch core to Xray-core or Sing-box inside v2rayN. |
| **Hiddify** | Android / iOS / Windows / macOS / Linux | `auto`, `singbox`, or `warpSingbox` | Auto-detects Sing-box / Clash features via User-Agent. |
| **Sing-box (SFA / SFI / SFM)** | Android / iOS / macOS | `singbox` or `warpSingbox` | Full JSON profile with DNS, routing rules, FakeDNS, and WARP. |
| **Clash Verge Rev / FlClash / Mihomo** | Windows / macOS / Linux / Android | `clash` or `warpClash` | Mihomo (Clash Meta) YAML with rule providers and WireGuard/WARP support. |
| **Streisand** | iOS / macOS | `auto`, `normal`, `antiDpi`, or `warpXray` | Native iOS client with Xray Fragment & Noise support. |
| **Shadowrocket** | iOS | `auto` or `normal` | Base64 VLESS/Trojan URI subscription; supports auto-update headers. |
| **AmneziaVPN / AmneziaWG** | Android / iOS / Windows / macOS / Linux | `warpAmnezia` | WARP Pro `.conf` with AmneziaWG obfuscation (`Jc`, `Jmin`, `Jmax`, `S1`, `S2`, `H1–H4`). |
| **WireGuard (Official)** | Android / iOS / Windows / macOS / Linux | `warpWireguard` | Standard WireGuard `.conf` profile (without AmneziaWG junk headers). |

---

## 1. v2rayNG (Android)

1. Open **v2rayNG** → tap the menu (`☰`) → **Subscription group setting**.
2. Tap **`+`** to add a new subscription.
3. Give it a remark (e.g., `Vasl Panel`) and paste your **`auto`**, **`normal`**, or **`antiDpi`** (`/<subPath>/anti-dpi`) subscription URL.
4. Return to the main screen, tap the top-right **`⋮`** menu → **Update subscription**.
5. Select a node (or run **Real delay all configuration** to pick the fastest Clean IP) and tap the **Connect (V)** button.

> **Tip for Anti-DPI / SNI-Spoof:** If normal TLS handshakes are throttled on your ISP, import the **`antiDpi`** (`/<subPath>/anti-dpi`) subscription URL (replacing legacy `/fragment`) or the dedicated **`sniSpoof`** (`/<subPath>/sni-spoof`) subscription URL. In Vasl Panel → **Anti-DPI**, you can configure legacy Fragment, **`dialMode` (`SNI-Spoof`)** (enabled by default as `Decoy222.auto.chatgpt.com`; presets: `oob.0`, `oob.0,0`, `ttl.10`, `Decoy222.auto.chatgpt.com` — applies only to `/sni-spoof`), Xray **`finalMask`** (`tlshello-0-len`, `tlshello`, `udp-noise`, `merge` — automatically suppresses legacy Fragment to avoid double-fragmentation), and **`unsafe`** fingerprint with **`cipherSuites`** (`semi-python`, `real-firefox`). Standard `/xray`, `/singbox`, `/clash`, and `/normal` endpoints remain unaffected. Make sure you are running v2rayNG v1.8.19+ (Xray-core 1.8.8+) or a compatible Xray client for advanced Anti-DPI and SNI-Spoof fields.

### PattNG / PattN (Android)

Because **PattNG**'s default `User-Agent` still sends `v2rayNG/...`, relying on the Auto-Detect link (`/<subPath>`) returns the standard Base64 list rather than the PattNG routing profile. Always import one of the explicit **`/pattng/*`** links from the **PattNG / PattN** group in the Subscriptions Hub:

- **`/<subPath>/pattng/xray`** — Standard Xray nodes with the PattNG routing & DNS profile (`(PattNG)` remarks).
- **`/<subPath>/pattng/anti-dpi`** — Anti-DPI settings (`finalmask`, `fragment`, `unsafe` fingerprint, `cipherSuites`, `noise`, `mux`) with the PattNG profile (`(PattNG Anti-DPI)` remarks).
- **`/<subPath>/pattng/sni-spoof`** — Dedicated `sockopt.dialMode` (`SNI-Spoof`) with the PattNG profile (`(PattNG SNI-Spoof)` remarks).
- **`/<subPath>/pattng/psiphon-xray`** — Standard Xray nodes chained with PattNG's Aether + Psiphon sidecar (`(PattNG Psiphon)` remarks).
- **`/<subPath>/pattng/psiphon-anti-dpi`** — Anti-DPI settings (`finalmask`, `fragment`, `unsafe` fingerprint, `cipherSuites`, `noise`, `mux`) chained with PattNG Psiphon (`(PattNG Psiphon Anti-DPI)` remarks).
- **`/<subPath>/pattng/psiphon-sni-spoof`** — Dedicated `sockopt.dialMode` (`SNI-Spoof`) chained with PattNG Psiphon (`(PattNG Psiphon SNI-Spoof)` remarks).
- **`/<subPath>/pattng/warp`** — WARP / WoW Xray profile tuned for PattNG (`(PattNG)` remarks).

> **PattNG Psiphon Chaining Note:** Configure Psiphon options once in Vasl Panel → **Anti-DPI → Psiphon Chain (PattNG)** (`Worker → Psiphon` by default for a clean Psiphon exit IP through your Cloudflare Worker, or `Psiphon → Worker` to dial your Worker through Psiphon). Allow **5–30 seconds** on initial connect for the Psiphon sidecar handshake; standard `/pattng/xray`, `/pattng/anti-dpi`, `/pattng/sni-spoof`, and all `v2rayNG` / `Sing-box` / `Clash` subscriptions remain unaffected and instant-connect.

Compared to standard v2rayNG profiles, the PattNG profile targets **Xray-core v26.09** (`patterniha/AndroidLibXrayLite`): it emits flat outbound `settings` (`address`, `port`, `id`/`password`, without legacy `vnext`/`servers`), `wsSettings.host`, omits removed `tlsSettings.allowInsecure`, converts `Fragment` to `streamSettings.finalmask.tcp` (`type: "fragment"` with `delay`) and WARP `Noise` to `streamSettings.finalmask.udp` (`type: "noise"`) with `remoteDNS: ["1.1.1.1", "8.8.8.8"]` (no legacy `fragment`/`noise` freedom outbounds), uses clean `direct`/`block` outbounds with `policy.levels["12"]`, emits a single `socks` inbound without a hardcoded `tun` inbound (so PattNG injects `tun` with the device's real VPN MTU), adds the `dns-out` outbound (`userLevel: 12`), sets `dns.tag = "dns-module"` with bootstrap `hosts`, `domestic-dns` before `remoteDns`, and `disableFallbackIfMatch: true`, omits the top-level `fakedns` block (keeping `'fakedns'` inside `dns.servers` when FakeDNS is enabled), prepends routing rules for `tun`/`socks` port 53 → `dns-out`, conditional `domestic-dns` → `direct`, `dns-module` → proxy/balancer, and `bittorrent` → `direct`, and expands direct geo rules to include `geosite:category-ir` (with `domain:ir` + `geoip:ir`), `geosite:private` (with `geoip:private`), and `geosite:category-ru` (with `geoip:ru`).

---

## 2. v2rayN (Windows / macOS / Linux)

1. Open **v2rayN** → go to **Subscription group** → **Subscription group settings**.
2. Click **Add**, enter a remark, and paste your **`normal`**, **`xray`**, **`antiDpi`**, or **`warpXray`** URL.
3. Click **Confirm**, then press **Update subscription (with proxy / without proxy)** from the top menu.
4. Press `Ctrl+A` → `Ctrl+R` to test real ping across all generated Clean IP + port combinations.
5. Select the lowest-latency server, press `Enter`, and enable **System Proxy** or **Tun Mode** at the bottom bar.

---

## 3. Hiddify (All Platforms)

1. Open **Hiddify** and click **`+ New Profile`**.
2. Choose **Add from Clipboard** (after copying your **`auto`** or **`singbox`** subscription URL) or **Scan QR Code** from the Vasl Panel dashboard.
3. Hiddify reads Vasl Panel's `profile-title` and `profile-update-interval` headers automatically.
4. Tap the large **Connect** button.
5. For WARP-only tunneling in Hiddify, add the **`warpSingbox`** URL as a separate profile.

---

## 4. Sing-box (SFA / SFI / SFM)

1. Open the official **sing-box** app on Android (SFA), iOS (SFI), or macOS (SFM).
2. Go to **Profiles** → **New Profile** → select **Type: Remote**.
3. Enter a name (e.g., `Vasl Sing-box`) and paste your **`singbox`** URL (or **`warpSingbox`** for WARP / WoW).
4. Enable **Auto Update** (defaults to matching your panel's `updateIntervalHours`, e.g., 12 hours).
5. Tap **Create**, return to the **Dashboard** tab, select the profile, and toggle **Enable**.

---

## 5. Clash Verge Rev / FlClash (Mihomo / Clash Meta)

1. Open **Clash Verge Rev** (Desktop) or **FlClash** (Mobile/Desktop).
2. Navigate to **Profiles**.
3. Paste your **`clash`** URL (or **`warpClash`** for WireGuard/WARP nodes) into the remote profile input box and click **Import**.
4. Select the newly imported profile so it becomes active.
5. Go to **Proxies**, choose **Auto / URL-Test** (or manually select a Clean IP node), and turn on **System Proxy** or **TUN Mode**.

> **Note:** Use a Mihomo / Clash Meta–based client (Clash Verge Rev, FlClash, Clash Nyanpasu). Legacy Clash Original does not support VLESS, uTLS fingerprints, or WireGuard outbounds.

---

## 6. Streisand (iOS / macOS)

1. Open **Streisand** and tap **`+`** in the top-right corner.
2. Select **Import from Clipboard** (using your **`auto`**, **`normal`**, **`antiDpi`**, or **`warpXray`** URL) or **Scan QR Code**.
3. Open the newly created subscription group to view all VLESS/Trojan nodes and latency stats.
4. For Anti-DPI profiles, verify **Settings → Xray Core** is selected.
5. Tap the main toggle button to connect and allow the iOS VPN configuration prompt.

---

## 7. Shadowrocket (iOS)

1. Open **Shadowrocket** and tap **`+`** (top right).
2. Change **Type** to **Subscribe**.
3. Paste your **`auto`** or **`normal`** subscription URL into the **URL** field and give it a remark.
4. Tap **Save**. Shadowrocket downloads the Base64 node list automatically.
5. Enable **Connectivity Test** (`Settings → Delay Test Method → CONNECT`) to benchmark your Clean IPs, pick the best node, and toggle the VPN switch on.

---

## 8. AmneziaVPN & AmneziaWG (WARP Pro)

Vasl Panel generates full **AmneziaWG (WARP Pro)** configurations containing junk packet and magic header parameters (`Jc`, `Jmin`, `Jmax`, `S1`, `S2`, `H1`, `H2`, `H3`, `H4`) to bypass WireGuard DPI blocking.

1. In Vasl Panel → **WARP** tab, make sure you have generated a **Primary Account** and enabled **WARP Pro**.
2. Open the **Subscriptions** tab and download/copy the **`warpAmnezia`** configuration (`.conf` file or QR code).
3. In **AmneziaWG** (or **AmneziaVPN**):
   - Tap **`+`** → **Create from file or archive** (import the downloaded `.conf`) or **Create from QR code**.
4. Toggle the tunnel **ON**.

> If a specific WARP endpoint (`162.159.192.1:2408`, etc.) is blocked on your network, update the **WARP Endpoints** list in the Vasl Panel dashboard and re-export the profile.

---

## 9. Official WireGuard App

1. In Vasl Panel → **WARP** tab, generate a **Primary Account**.
2. In the **Subscriptions** tab, download or scan the QR code for **`warpWireguard`**.
3. Open the official **WireGuard** app → click **`+` / Add Tunnel** → **Import tunnel(s) from file** (or **Scan QR code**).
4. Click **Activate** to connect.

> Standard WireGuard profiles omit AmneziaWG-only fields (`Jc`/`Jmin`/`Jmax`/`S1`/`S2`/`H1–H4`) so they remain 100% compatible with the official WireGuard client.

---

## 10. Using Your Private DoH Endpoint

In addition to proxy tunnels, you can configure your browser, OS, or proxy client to use Vasl Panel's built-in **DNS-over-HTTPS** server:

```text
https://<your-domain>/dns-query
```

- **Chrome / Edge / Brave / Firefox**: Settings → Security / Privacy → Use Secure DNS → Custom → enter `https://<your-domain>/dns-query`.
- **Android / iOS / Intra / Nebulo**: Configure custom DoH provider pointing to `https://<your-domain>/dns-query`.
- **Proxy Clients**: Set `dns.remoteDns` in Vasl Panel to `https://<your-domain>/dns-query` so all remote DNS queries stay encrypted through your own Cloudflare Worker.
