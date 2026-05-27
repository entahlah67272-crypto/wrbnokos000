<p align="center">
  <img src="./public/site-logo.jpg" alt="ARYANOKOS Logo" width="120" />
</p>

<h1 align="center">ARYANOKOS</h1>

<p align="center">
  Platform web untuk layanan nomor virtual/OTP, top up saldo, reseller API, dashboard admin, integrasi Telegram, dan monitoring status layanan.
</p>

<p align="center">
  <a href="#quick-start">
    <img src="https://img.shields.io/badge/Quick_Start-Jalankan_Lokal-111827?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Quick Start" />
  </a>
  <a href="#tech-stack">
    <img src="https://img.shields.io/badge/Tech_Stack-Modern_Web-2563eb?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Tech Stack" />
  </a>
  <a href="./docs/RESELLER-API.md">
    <img src="https://img.shields.io/badge/Docs-Reseller_API-f97316?style=for-the-badge&logo=readme&logoColor=white" alt="Reseller API Docs" />
  </a>
  <a href="./docs/TELEGRAM-INTEGRATION.md">
    <img src="https://img.shields.io/badge/Docs-Telegram-26a5e4?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram Integration Docs" />
  </a>
  <a href="./.env.example">
    <img src="https://img.shields.io/badge/Env-Example-16a34a?style=for-the-badge&logo=dotenv&logoColor=white" alt="Environment Example" />
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=nextdotjs" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=111827" alt="React" />
  <img src="https://img.shields.io/badge/Bootstrap-5-7952b3?style=flat-square&logo=bootstrap&logoColor=white" alt="Bootstrap" />
  <img src="https://img.shields.io/badge/Node.js-Runtime-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/License-Private-red?style=flat-square" alt="Private Project" />
</p>

<p align="center">
  <img src="./public/og-image.jpg" alt="ARYANOKOS Preview" width="720" />
</p>

---

## Daftar Isi

- [Tentang Project](#tentang-project)
- [Untuk Siapa](#untuk-siapa)
- [Fitur Utama](#fitur-utama)
- [Tech Stack](#tech-stack)
- [Quick Start](#quick-start)
- [Environment](#environment)
- [Script NPM](#script-npm)
- [Route Penting](#route-penting)
- [Struktur Project](#struktur-project)
- [Dokumentasi](#dokumentasi)
- [Deploy](#deploy)
- [Keamanan](#keamanan)

## Tentang Project

ARYANOKOS adalah aplikasi full-stack berbasis Next.js App Router untuk mengelola layanan nomor virtual/OTP. Di dalamnya sudah tersedia halaman pengguna, dashboard admin, sistem reseller, top up saldo, auth modern, integrasi provider OTP, integrasi Telegram, dan halaman status layanan.

Fokus project ini adalah membuat satu panel yang rapi untuk operasional layanan: user bisa membeli dan memantau order, admin bisa mengelola data, dan reseller bisa memakai API.

## Untuk Siapa

| Pengguna | Kebutuhan yang Dibantu |
| --- | --- |
| User | Membeli nomor virtual, top up saldo, melihat order, dan memberi rating |
| Admin | Mengelola user, order, promo, popup, blog, pricing, database, dan statistik |
| Reseller | Menggunakan API key untuk integrasi layanan ke sistem sendiri |
| Developer | Mengembangkan fitur Next.js, API routes, integrasi provider, dan deployment |

## Fitur Utama

| Area | Fitur |
| --- | --- |
| User App | Landing page, dashboard, orders, top up, reviews, profile |
| Authentication | Register, login, OTP, reset password, Google OAuth, GitHub OAuth, Telegram login, WebAuthn |
| OTP/Nokos | Countries, providers, services, purchase, status check, auto check, auto cancel |
| Payment | Pakasir, QR generator, payment method assets, top up flow |
| Admin Panel | Users, stats, promo, popup, blog, database backup, site settings |
| Reseller API | API key, request logs, balance, servers, countries, providers, services, purchase API |
| Telegram | Telegram bot login, GramJS session, admin-managed Telegram accounts |
| Monitoring | Health ping, downtime, traffic stats, status page, sitemap, robots |
| UI/UX | Responsive layout, dark mode support, progress bar, skeleton loader, popup, language switcher |

## Tech Stack

<p align="center">
  <img src="https://skillicons.dev/icons?i=nextjs,react,bootstrap,nodejs,js,html,css,github,vercel" alt="Core tech stack icons" />
</p>

| Icon | Layer | Teknologi | Peran |
| --- | --- | --- | --- |
| <img src="https://img.shields.io/badge/-Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js" /> | Framework | Next.js 16 App Router | Routing, SSR, API routes, dan build production |
| <img src="https://img.shields.io/badge/-React-61dafb?style=flat-square&logo=react&logoColor=111827" alt="React" /> | Frontend | React 19 | UI interaktif untuk user, admin, reseller, dan status page |
| <img src="https://img.shields.io/badge/-Bootstrap-7952b3?style=flat-square&logo=bootstrap&logoColor=white" alt="Bootstrap" /> | Styling | Bootstrap 5, Bootstrap Icons, CSS custom | Layout responsif, komponen, icon UI, dan tema |
| <img src="https://img.shields.io/badge/-Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js" /> | Backend Runtime | Node.js, Next.js Route Handlers | Endpoint API, integrasi provider, cron, dan server runtime |
| <img src="https://img.shields.io/badge/-Zustand-111827?style=flat-square&logo=react&logoColor=white" alt="Zustand" /> | State Management | Zustand | State client yang ringan untuk auth, settings, dan UI |
| <img src="https://img.shields.io/badge/-TanStack-ff4154?style=flat-square&logo=reactquery&logoColor=white" alt="TanStack Query" /> | Data Fetching | TanStack React Query, SWR, Axios | Fetching, cache, polling status OTP, dan request HTTP |
| <img src="https://img.shields.io/badge/-Security-0f172a?style=flat-square&logo=webauthn&logoColor=white" alt="Security" /> | Auth & Security | bcryptjs, WebAuthn, CSRF guard, OAuth Google/GitHub, Telegram login | Login aman, OTP, passkey, dan proteksi request |
| <img src="https://img.shields.io/badge/-Payment-16a34a?style=flat-square&logo=qrcode&logoColor=white" alt="Payment and QR" /> | Payment & QR | Pakasir integration, QRCode | Top up saldo, invoice, QR payment, dan validasi pembayaran |
| <img src="https://img.shields.io/badge/-SendGrid-1a82e2?style=flat-square&logo=maildotru&logoColor=white" alt="SendGrid" /> | Email | SendGrid | Email OTP, reset password, dan notifikasi akun |
| <img src="https://img.shields.io/badge/-Telegram-26a5e4?style=flat-square&logo=telegram&logoColor=white" alt="Telegram" /> | Telegram | node-telegram-bot-api, GramJS | Bot login, notifikasi order/OTP, dan session Telegram admin |
| <img src="https://img.shields.io/badge/-Gemini-8e75b2?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini" /> | AI | Google GenAI / Gemini API | Fitur asisten AI dan integrasi model generatif |
| <img src="https://img.shields.io/badge/-dotenv-ecd53f?style=flat-square&logo=dotenv&logoColor=111827" alt="dotenv" /> | Config | dotenv, environment variables | Konfigurasi secret, provider API key, OAuth, dan runtime |
| <img src="https://img.shields.io/badge/-ESLint-4b32c3?style=flat-square&logo=eslint&logoColor=white" alt="ESLint" /> | Tooling | ESLint, custom dev/start scripts | Linting, development server, dan production start script |

## Quick Start

Install dependency:

```bash
npm install
```

Copy env example:

```bash
cp .env.example .env
```

Jalankan development server:

```bash
npm run dev
```

Buka aplikasi:

```text
http://localhost:3000
```

## Environment

Project ini menyediakan dua template environment:

| File | Fungsi |
| --- | --- |
| `.env.example` | Template lengkap untuk production/staging |
| `.env.local.example` | Template ringan untuk development lokal |

File secret asli tidak boleh ikut commit:

```text
.env
.env.local
.env.*
```

File contoh yang boleh di-commit:

```text
.env.example
.env.local.example
```

Minimal env lokal yang biasanya perlu disiapkan:

```env
AUTH_SECRET=change-me
SESSION_COOKIE_SECRET=change-me
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SITE_NAME=ARYANOKOS
PORT=3000
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
TURNSTILE_ENABLED=false
```

## Script NPM

| Command | Fungsi |
| --- | --- |
| `npm run dev` | Menjalankan server development |
| `npm run build` | Build production |
| `npm run start` | Menjalankan server production |
| `npm run lint` | Menjalankan ESLint |

## Route Penting

| Route | Fungsi |
| --- | --- |
| `/` | Landing page |
| `/login` | Login user |
| `/register` | Register user |
| `/security-verification` | Halaman verifikasi awal Cloudflare Turnstile |
| `/dashboard` | Dashboard user |
| `/orders` | Riwayat order |
| `/topup` | Top up saldo |
| `/profile` | Profile user |
| `/reviews` | Review layanan |
| `/reseller` | Halaman reseller |
| `/admin` | Dashboard admin |
| `/status` | Status layanan |
| `/api/reseller/v1/*` | Endpoint reseller API |

## Tombol Lokal

Setelah `npm run dev`, gunakan link ini di browser:

<p>
  <a href="http://localhost:3000">
    <img src="https://img.shields.io/badge/Open-App-0f172a?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open App" />
  </a>
  <a href="http://localhost:3000/admin">
    <img src="https://img.shields.io/badge/Open-Admin-7c3aed?style=for-the-badge&logo=vercel&logoColor=white" alt="Open Admin" />
  </a>
  <a href="http://localhost:3000/status">
    <img src="https://img.shields.io/badge/Open-Status-059669?style=for-the-badge&logo=uptimekuma&logoColor=white" alt="Open Status" />
  </a>
  <a href="http://localhost:3000/reseller">
    <img src="https://img.shields.io/badge/Open-Reseller-f97316?style=for-the-badge&logo=swagger&logoColor=white" alt="Open Reseller" />
  </a>
</p>

## Struktur Project

```text
docs/                 Dokumentasi API reseller dan integrasi Telegram
loading/              Asset loading animation
public/               Gambar, icon, logo, dan asset publik
scripts/              Script utilitas project
src/app/              App Router pages dan API routes
src/components/       Komponen UI reusable
src/hooks/            React hooks
src/lib/              Helper backend, provider API, auth, dan storage
src/stores/           State store client
```

## Dokumentasi

| Dokumen | Isi |
| --- | --- |
| [Reseller API](./docs/RESELLER-API.md) | Endpoint dan autentikasi API reseller |
| [Telegram Integration](./docs/TELEGRAM-INTEGRATION.md) | Alur integrasi Telegram untuk admin |
| [Environment Example](./.env.example) | Template env lengkap |
| [Local Environment Example](./.env.local.example) | Template env development lokal |

## Deploy

Sebelum deploy, pastikan environment variable production sudah lengkap.

```bash
npm run build
npm run start
```

Checklist deploy:

- Set `NEXT_PUBLIC_SITE_URL` ke domain production.
- Set OAuth callback URL sesuai domain production.
- Isi API key provider OTP yang digunakan.
- Isi secret auth, session, cron, payment, email, dan Telegram.
- Pastikan `.env` asli tidak ikut upload ke repository publik.

## Keamanan

- Simpan API key, OAuth secret, token bot, admin password, dan cron secret hanya di environment variable.
- Jangan commit `.env`, `.env.local`, database lokal, log, atau file backup sensitif.
- Untuk mengaktifkan halaman verifikasi awal, isi `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, dan `TURNSTILE_COOKIE_SECRET` dari Cloudflare Turnstile.
- Gunakan HTTPS di production.
- Rotasi secret jika pernah terlanjur masuk repository publik.
- Batasi akses dashboard admin dan API key reseller sesuai kebutuhan.

---

<p align="center">
  <strong>ARYANOKOS</strong><br />
  Next.js, React, Telegram, OTP providers, payment, reseller tooling, and admin operations in one app.
</p>
