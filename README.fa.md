<div dir="rtl" align="center">

# پنل وصل (Vasl Panel)

**پنل پروکسی بدون سرور (Serverless) روی Cloudflare Workers و Cloudflare Pages با پشتیبانی از VLESS، Trojan و WARP / WARP Pro**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](docs/deployment-workers.md)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare-Pages-F38020?logo=cloudflarepages&logoColor=white)](docs/deployment-pages.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Preact](https://img.shields.io/badge/UI-Preact%20%2B%20Tailwind-673AB8?logo=preact&logoColor=white)](package.json)
[![Version](https://img.shields.io/badge/Version-1.0.0-10B981)](package.json)

**[English](README.md)** · **[فارسی](README.fa.md)**

</div>

---

<div dir="rtl">

**پنل وصل (Vasl Panel)** یک پنل مدیریت پروکسی سبک، سریع و بدون نیاز به سرور اختصاصی است که با یک کدبیس واحد هم روی **Cloudflare Workers** (`dist/worker/worker.js`) و هم روی **Cloudflare Pages** (`dist/pages/`) اجرا می‌شود. این پروژه شامل داشبورد دوزبانه (**فارسی راست‌به‌چپ و انگلیسی**)، تانلینگ **VLESS** و **Trojan** روی WebSocket، ساخت خودکار اکانت‌های **WARP / WARP Pro (AmneziaWG) / WARP-on-WARP (WoW)**، موتور خروجی چندحالته، ابزارهای ضد فیلترینگ (Fragment / Noise / Mux)، سرور اختصاصی **DoH** و لایه استتار (Camouflage) است و به‌صورت خودکار **فشرده‌سازی (Minified) و مبهم‌سازی (Obfuscated)** می‌شود.

---

## امکانات و ویژگی‌ها

| بخش | قابلیت‌ها |
| --- | --- |
| **پروتکل‌های اصلی** | پشتیبانی کامل از **VLESS** و **Trojan** روی WebSocket (`wsPath` و Early Data تا `8192` بایت)، پورت‌های TLS (`443, 8443, 2053, 2083, 2087, 2096`) و Non-TLS اختیاری (`80, 8080, 8880, 2052, 2082, 2086, 2095`)، آی‌پی و دامنه تمیز (Clean IP / Domain)، تنظیم uTLS Fingerprint (`chrome`, `firefox`, `safari`, `ios`, `android`, `edge`, `randomized`)، ALPN و ECH. |
| **WARP / WARP Pro / WoW** | ثبت خودکار اکانت‌های کلادفلر WARP (اکانت اول و دوم)، پشتیبانی از **WARP-on-WARP (WoW)**، پارامترهای ضد فیلترینگ **WARP Pro (AmneziaWG)** شامل `Jc`، `Jmin`، `Jmax`، `S1`، `S2` و `H1–H4` با خروجی آماده برای Xray، Sing-box، Clash، WireGuard رسمی و AmneziaVPN. |
| **ابزارهای ضد DPI** | تنظیم دقیق **Fragment** (`tlshello`، طول و بازه زمانی)، **`finalMask` در Xray** (با ۴ پیش‌تنظیم `tlshello-0-len`، `tlshello`، `udp-noise` و `merge` با غیرفعال‌سازی خودکار Fragment قدیمی)، **فینگرپرینت `unsafe` و `cipherSuites`** (۲ پیش‌تنظیم `semi-python` و `real-firefox`)، **`dialMode` (اشتراک مستقل `SNI-Spoof`)** (پیش‌فرض روشن با مقدار `Decoy222.auto.chatgpt.com` و پیش‌تنظیم‌های `oob.0`، `oob.0,0`، `ttl.10` و `Decoy222.auto.chatgpt.com`)، **زنجیره‌سازی Psiphon در PattNG** (`aetherCommand` دوطرفه `Worker → Psiphon` یا `Psiphon → Worker` با کنترل منطقه، حالت، مجموعه‌های CDN و تاکتیک‌ها)، تزریق **Noise** (`rand`, `base64`, `str` برای IPv4/IPv6) و **Mux**. |
| **موتور خروجی و زنجیره‌ای** | پشتیبانی از حالت‌های **Direct**، **ProxyIP** (همراه با تستر داخلی تاخیر و اتصال `/api/tools/check-proxyip`)، **NAT64** (`2602:fc59:b0:64::`)، **SOCKS5** و **HTTP CONNECT** در سمت Worker، به علاوه **Chain Proxy** در سمت کلاینت (`vless://`, `trojan://`, `ss://`, `socks5://`, `http://`). |
| **اشتراک هوشمند (Subscription)** | تشخیص خودکار کلاینت از طریق `User-Agent` روی مسیر `/<subPath>` به همراه **دسته‌بندی ۷گروهی کلاینت‌ها** در هاب اشتراک‌ها (عمومی/مشترک، PattNG/PattN، v2rayNG/v2rayN/Streisand، Hiddify/Sing-box/Nekobox، Clash Meta/Mihomo/FlClash، WireGuard/AmneziaWG و سرویس‌های اختصاصی) و لینک‌های مجزا برای **Normal (Base64)**، **Xray**، **Anti-DPI** (`/anti-dpi`)، **SNI-Spoof** (`/sni-spoof`)، **PattNG** (`/pattng/xray`، `/pattng/anti-dpi`، `/pattng/sni-spoof`، `/pattng/psiphon-xray`، `/pattng/psiphon-anti-dpi`، `/pattng/psiphon-sni-spoof`، `/pattng/warp`)، **Sing-box**، **Clash (Mihomo)** و **WARP** همراه با هدرهای عنوان، بروزرسانی خودکار و QR Code. |
| **مسیریابی و DoH اختصاصی** | دور زدن ترافیک شبکه داخلی و ایران/چین/روسیه، مسدودسازی تبلیغات، بدافزار، فیشینگ، پورن و QUIC، لیست‌های دلخواه دامنه و آی‌پی، پشتیبانی از FakeDNS و سرویس **DNS-over-HTTPS** اختصاصی استاندارد RFC 8484 روی `/dns-query`. |
| **استتار و امنیت** | مسیرهای مخفی و قابل تغییر `panelPath` و `subPath`، صفحات پوششی آماده (`blog`, `maintenance`, `nginx`) یا ریورس‌پروکسی زنده (`reverse-proxy`) به `fallbackUrl`، ذخیره امن رمز عبور با Salt و Hash در KV (`vasl:auth`)، کوکی نشست امضاشده (`vasl_session`) و محدودسازی تلاش‌های ناموفق ورود (۸ تلاش در ۵ دقیقه). |
| **رابط کاربری دوزبانه Preact** | داشبورد مدرن و واکنش‌گرا با پشتیبانی کامل از **فارسی (RTL)** و **انگلیسی (LTR)**، پشتیبان‌گیری و بازیابی JSON تنظیمات، تست ProxyIP و مدیریت WARP. |
| **وب‌هوک امن ربات تلگرام** | مدیریت کامل ربات و Webhook تلگرام از داخل صفحه **ابزارها (Tools)** با ذخیره‌سازی ایزوله در KV (`vasl:telegram`، جدا از بکاپ)، احراز هویت اجباری `X-Telegram-Bot-Api-Secret-Token` (حالت Fail-Closed با `404` مخفیانه)، لیست مجاز Chat ID، دکمه‌های یک‌کلیک ثبت/بررسی/حذف Webhook و چرخش سکرت، همراه با fallback به `env` (`TG_BOT_TOKEN`، `TG_CHAT_ID`، `TG_WEBHOOK_SECRET`). |
| **بیلد فشرده و مبهم‌سازی‌شده** | پایپ‌لاین خودکار `esbuild` + `javascript-obfuscator` برای تولید خروجی تک‌فایل Workers (`dist/worker/worker.js`) و خروجی کامل Pages (`dist/pages/_worker.js` + فایل‌های استاتیک). |

> **نکته ویژه کلاینت PattNG / PattN:** مقدار پیش‌فرض `User-Agent` در PattNG همچنان `v2rayNG/...` ارسال می‌شود؛ بنابراین تشخیص خودکار (`/<subPath>`) پروفایل مسیریابی PattNG را انتخاب نمی‌کند. به‌جای آن از لینک‌های صریح `/<subPath>/pattng/xray`، `/<subPath>/pattng/anti-dpi`، `/<subPath>/pattng/sni-spoof`، `/<subPath>/pattng/psiphon-xray`، `/<subPath>/pattng/psiphon-anti-dpi`، `/<subPath>/pattng/psiphon-sni-spoof` و `/<subPath>/pattng/warp` استفاده کنید. این پروفایل شامل یک inbound از نوع `socks` (بدون `tun` ثابت تا PattNG مقدار MTU واقعی دستگاه را تزریق کند)، خروجی `dns-out`، تنظیم `dns-module` با `disableFallbackIfMatch: true`، حذف بلوک سطح بالای `fakedns`، قوانین `tun`/`socks` پورت 53 → `dns-out`، قانون شرطی `domestic-dns` → `direct`، `dns-module` → proxy/balancer، `bittorrent` → `direct` و همچنین `geosite:category-ir` و `geosite:private` است (مسیرهای `/pattng/psiphon-*` نیز `aetherCommand` را برای زنجیره‌سازی دوطرفه Worker و Psiphon اضافه می‌کنند). جزئیات کامل در [راهنمای کلاینت‌ها](docs/clients.md) و [مرجع API](docs/api.md) قرار دارد.

---

## شروع سریع (Quick Start)

### ۱. نصب وابستگی‌ها و ساخت خروجی مبهم‌سازی‌شده

</div>

```bash
git clone <your-repo-url> vasl-panel
cd vasl-panel
npm install
```

<div dir="rtl">

برای ساخت هم‌زمان خروجی فشرده و مبهم‌سازی‌شده **Workers** و **Pages**:

</div>

```bash
npm run build
```

<div dir="rtl">

یا ساخت جداگانه هر هدف:

</div>

```bash
# ساخت تک‌فایل فشرده و مبهم‌سازی‌شده برای Cloudflare Workers (dist/worker/worker.js)
npm run build:worker

# ساخت خروجی کامل برای Cloudflare Pages (dist/pages/_worker.js + رابط کاربری استاتیک)
npm run build:pages
```

<div dir="rtl">

### ۲. استقرار روی Cloudflare Workers

</div>

```bash
npx wrangler login
npx wrangler kv namespace create PANEL_KV
```

<div dir="rtl">

شناسه KV ساخته‌شده را در فایل `wrangler.toml` زیر بخش `[[kv_namespaces]]` با نام بایندینگ `PANEL_KV` وارد کنید و سپس دستور زیر را اجرا کنید:

</div>

```bash
npx wrangler deploy
```

<div dir="rtl">

> **بدون نیاز به CLI:** می‌توانید پس از اجرای `npm run build:worker` محتوای فایل `dist/worker/worker.js` را مستقیماً در ویرایشگر داشبورد کلادفلر جای‌گذاری (Paste) کرده و فضای KV با نام `PANEL_KV` و فلگ `nodejs_compat` را متصل کنید. راهنمای کامل در [راهنمای استقرار روی Workers](docs/deployment-workers.md) موجود است.

### ۳. استقرار روی Cloudflare Pages

</div>

```bash
npm run build:pages
npx wrangler pages deploy dist/pages --project-name vasl-panel
```

<div dir="rtl">

سپس در تنظیمات پروژه Pages در داشبورد کلادفلر، فضای KV را با نام `PANEL_KV` متصل کرده و فلگ `nodejs_compat` (با تاریخ سازگاری `2025-01-15`) را فعال کنید. جزئیات استقرار با Git و آپلود مستقیم در [راهنمای استقرار روی Pages](docs/deployment-pages.md) آمده است.

### ۴. اولین ورود و راه‌اندازی پنل

پس از استقرار، آدرس `https://<your-domain>/panel` (یا مقدار دلخواه `PANEL_PATH`) را باز کنید، رمز عبور مدیریت را تعریف کنید، آی‌پی‌های تمیز و تنظیمات Outbound/Fragment را وارد کرده، اکانت‌های WARP را بسازید و لینک‌های اشتراک یا QR Code را در کلاینت خود ایمپورت کنید.

---

## راهنمای دریافت، تست و تنظیم ProxyIP

**ProxyIP** برای عبور ترافیک سایت‌های پشت شبکه Cloudflare (مانند `chatgpt.com` یا `ip.sb`) استفاده می‌شود، زیرا Cloudflare Workers به‌صورت پیش‌فرض اجازه اتصال مستقیم به سایر دامنه‌های پشت کلودفلر را نمی‌دهد.

> **نکته مهم:** ProxyIP یک تنظیم **سمت سرور (Worker)** است و در Cloudflare KV ذخیره می‌شود. برخلاف **Clean IP** (که نودهای جدید در سابسکریپشن می‌سازد)، اضافه کردن ProxyIP تغییری در متن کانفیگ‌ها ایجاد نمی‌کند و **به‌محض زدن دکمه ذخیره (Save) در پنل، بدون نیاز به آپدیت سابسکریپشن در کلاینت فعال می‌شود.**

### ۱. روش‌های تهیه ProxyIP

* **دامنه‌های عمومی آماده (سریع‌ترین راه):**
  می‌توانید چند مورد از دامنه‌های عمومی زیر را (که به‌صورت خودکار به ProxyIPهای سالم متصل می‌شوند) وارد کنید:
  * `bpb.yousef.isegaro.com:443`
  * `proxyip.fxxk.dedyn.io:443`
  * `proxyip.sg.fxxk.dedyn.io:443` (سنگاپور)
  * `proxyip.us.fxxk.dedyn.io:443` (آمریکا)
  * `proxyip.jp.fxxk.dedyn.io:443` (ژاپن)
  * همچنین با جستجوی `cloudflare proxyip list` در GitHub می‌توانید لیست‌های روزانه IPهای سالم را پیدا کنید.
* **پیدا کردن ProxyIP اختصاصی و خلوت (بهترین سرعت):**
  در موتورهای جستجوی **FOFA**، **Shodan** یا **Censys** به دنبال سرورهایی بگردید که متعلق به شبکه کلودفلر نیستند (`ASN != 13335`) ولی به درخواست‌های Cloudflare روی پورت `443` پاسخ می‌دهند. مثال جستجو در FOFA:

</div>

```text
server=="cloudflare" && port=="443" && asn!="13335" && country=="DE"
```

<div dir="rtl">

  *(می‌توانید به‌جای `DE` از کد کشورهای دیگر مانند `NL`، `FI`، `GB` یا `US` استفاده کنید.)*
* **جایگزین بدون نیاز به ProxyIP (NAT64):**
  اگر نمی‌خواهید درگیر پیدا کردن ProxyIP شوید، در تب **شبکه ← استراتژی خروجی** گزینه **ترجمه NAT64 (IPv6)** را انتخاب کنید. پیشوند پیش‌فرض `2602:fc59:b0:64::` از قبل تنظیم شده است و بدون نیاز به ProxyIP خارجی، ترافیک سایت‌های پشت کلودفلر را عبور می‌دهد.

### ۲. تست و فعال‌سازی در پنل

1. وارد تب **ابزارها (Tools)** در پنل وصل شوید و لیست IP یا دامنه‌های ProxyIP را در بخش **تست اتصال ProxyIP** وارد کرده و بررسی کنید تا از باز بودن پورت و پینگ مناسب آن‌ها مطمئن شوید.
2. به تب **شبکه (Network) ← حالت خروجی سمت ورکر** بروید، استراتژی خروجی را روی **پروکسی آی‌پی (ProxyIP Relay)** بگذارید و ۲ تا ۳ مورد از ProxyIPهای سالم (به فرمت `host:port` یا `ip:port`) را وارد کنید.
3. دکمه **ذخیره (Save)** را بزنید. سپس با کانفیگ فعلی خود یک سایت پشت کلودفلر (مثل `chatgpt.com` یا `ip.sb`) را برای اطمینان باز کنید.

---

## دستورات کاربردی پروژه

| دستور | توضیح |
| --- | --- |
| `npm run build` | ساخت خروجی فشرده و مبهم‌سازی‌شده برای Workers و Pages. |
| `npm run build:worker` | ساخت رابط کاربری تک‌فایل + `dist/worker/worker.js`. |
| `npm run build:pages` | ساخت فایل‌های استاتیک UI + `dist/pages/_worker.js`. |
| `npm run dev:ui` | اجرای سرور توسعه محلی Vite برای رابط کاربری Preact. |
| `npm run typecheck` | بررسی خطاهای TypeScript در بک‌اند و فرانت‌اند. |
| `npm test` | اجرای تست‌های واحد و یکپارچگی با Vitest. |

---

## CI/CD و انتشار خودکار Release روی GitHub

- **CI (`.github/workflows/ci.yml`):** در هر `push` یا `pull_request` روی شاخه `main` به‌صورت خودکار `typecheck`، `build` و `test` را اجرا می‌کند.
- **انتشار خودکار (`.github/workflows/release.yml`):** با Push کردن هر تگ با الگوی `v*`، ابتدا گیت کامل `typecheck → build → test` (با تزریق خودکار شماره تگ به `APP_VERSION`) اجرا شده و سپس یک GitHub Release با متن توضیحات Annotated Tag (یا fallback خودکار به لیست تغییرات GitHub در تگ‌های ساده) و تشخیص خودکار prerelease برای تگ‌های دارای خط تیره (`v1.2.0-beta.1`) همراه با ۳ فایل Asset منتشر می‌شود:
  - `worker.js` — خروجی مبهم‌شده مستقل Cloudflare Worker (`dist/worker/worker.js`)
  - `pages.zip` — آرشیو آماده آپلود مستقیم در Cloudflare Pages (`_worker.js`، `index.html` و `assets/*` در ریشه فایل zip)
  - `SHA256SUMS.txt` — هش‌های SHA-256 برای بررسی اصالت فایل‌ها

</div>

```bash
git tag -a v1.1.0 -m "توضیحات نسخه v1.1.0..."
git push origin v1.1.0
```

<div dir="rtl">

---

## مستندات کامل

- [معماری سیستم (Architecture)](docs/architecture.md) — نمودارهای Mermaid مسیر درخواست‌ها، پروتکل‌ها، Fallback، استقرار دوگانه و پایپ‌لاین مبهم‌سازی.
- [راهنمای استقرار روی Cloudflare Workers](docs/deployment-workers.md) — استقرار با Wrangler CLI و آپلود/جای‌گذاری مستقیم در داشبورد کلادفلر + ساخت `PANEL_KV`.
- [راهنمای استقرار روی Cloudflare Pages](docs/deployment-pages.md) — استقرار با Wrangler Pages، اتصال مستقیم به Git و آپلود دستی `dist/pages`.
- [مرجع کامل پیکربندی (Configuration)](docs/configuration.md) — توضیح تمام متغیرهای محیطی (`.env.example`)، کلیدهای KV و تمامی تنظیمات `PanelSettings`.
- [راهنمای اتصال کلاینت‌ها (Clients)](docs/clients.md) — آموزش گام‌به‌گام ایمپورت در v2rayNG، v2rayN، Hiddify، Sing-box، Clash Verge Rev / FlClash، Streisand، Shadowrocket، AmneziaVPN، WireGuard و DoH.
- [مرجع REST API، اشتراک‌ها، DoH و وب‌هوک تلگرام](docs/api.md) — تمام اندپوینت‌ها، احراز هویت کوکی، تشخیص خودکار User-Agent و تنظیم ربات تلگرام.

</div>
