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
| **ابزارهای ضد DPI** | تنظیم دقیق **Fragment** (`tlshello`، طول و بازه زمانی)، تزریق **Noise** (`rand`, `base64`, `str` برای IPv4/IPv6) و **Mux** جهت عبور پایدار از محدودیت‌های شبکه. |
| **موتور خروجی و زنجیره‌ای** | پشتیبانی از حالت‌های **Direct**، **ProxyIP** (همراه با تستر داخلی تاخیر و اتصال `/api/tools/check-proxyip`)، **NAT64** (`2602:fc59:b0:64::`)، **SOCKS5** و **HTTP CONNECT** در سمت Worker، به علاوه **Chain Proxy** در سمت کلاینت (`vless://`, `trojan://`, `ss://`, `socks5://`, `http://`). |
| **اشتراک هوشمند (Subscription)** | تشخیص خودکار کلاینت از طریق `User-Agent` روی مسیر `/<subPath>` به همراه لینک‌های مجزا برای **Normal (Base64)**، **Xray**، **Fragment**، **Sing-box**، **Clash (Mihomo)** و **WARP** همراه با هدرهای عنوان، بروزرسانی خودکار و QR Code. |
| **مسیریابی و DoH اختصاصی** | دور زدن ترافیک شبکه داخلی و ایران/چین/روسیه، مسدودسازی تبلیغات، بدافزار، فیشینگ، پورن و QUIC، لیست‌های دلخواه دامنه و آی‌پی، پشتیبانی از FakeDNS و سرویس **DNS-over-HTTPS** اختصاصی استاندارد RFC 8484 روی `/dns-query`. |
| **استتار و امنیت** | مسیرهای مخفی و قابل تغییر `panelPath` و `subPath`، صفحات پوششی آماده (`blog`, `maintenance`, `nginx`) یا ریورس‌پروکسی زنده (`reverse-proxy`) به `fallbackUrl`، ذخیره امن رمز عبور با Salt و Hash در KV (`vasl:auth`)، کوکی نشست امضاشده (`vasl_session`) و محدودسازی تلاش‌های ناموفق ورود (۸ تلاش در ۵ دقیقه). |
| **رابط کاربری دوزبانه Preact** | داشبورد مدرن و واکنش‌گرا با پشتیبانی کامل از **فارسی (RTL)** و **انگلیسی (LTR)**، پشتیبان‌گیری و بازیابی JSON تنظیمات، تست ProxyIP و مدیریت WARP. |
| **وب‌هوک ربات تلگرام** | اتصال اختیاری به ربات تلگرام از طریق `/api/telegram/webhook` با احراز هویت اختصاصی بر اساس `TG_BOT_TOKEN` و `TG_CHAT_ID`. |
| **بیلد فشرده و مبهم‌سازی‌شده** | پایپ‌لاین خودکار `esbuild` + `javascript-obfuscator` برای تولید خروجی تک‌فایل Workers (`dist/worker/worker.js`) و خروجی کامل Pages (`dist/pages/_worker.js` + فایل‌های استاتیک). |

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

## مستندات کامل

- [معماری سیستم (Architecture)](docs/architecture.md) — نمودارهای Mermaid مسیر درخواست‌ها، پروتکل‌ها، Fallback، استقرار دوگانه و پایپ‌لاین مبهم‌سازی.
- [راهنمای استقرار روی Cloudflare Workers](docs/deployment-workers.md) — استقرار با Wrangler CLI و آپلود/جای‌گذاری مستقیم در داشبورد کلادفلر + ساخت `PANEL_KV`.
- [راهنمای استقرار روی Cloudflare Pages](docs/deployment-pages.md) — استقرار با Wrangler Pages، اتصال مستقیم به Git و آپلود دستی `dist/pages`.
- [مرجع کامل پیکربندی (Configuration)](docs/configuration.md) — توضیح تمام متغیرهای محیطی (`.env.example`)، کلیدهای KV و تمامی تنظیمات `PanelSettings`.
- [راهنمای اتصال کلاینت‌ها (Clients)](docs/clients.md) — آموزش گام‌به‌گام ایمپورت در v2rayNG، v2rayN، Hiddify، Sing-box، Clash Verge Rev / FlClash، Streisand، Shadowrocket، AmneziaVPN، WireGuard و DoH.
- [مرجع REST API، اشتراک‌ها، DoH و وب‌هوک تلگرام](docs/api.md) — تمام اندپوینت‌ها، احراز هویت کوکی، تشخیص خودکار User-Agent و تنظیم ربات تلگرام.

</div>
