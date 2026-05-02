# WRBNOKOS000

WRBNOKOS000 adalah aplikasi web berbasis Next.js untuk layanan nomor kosong/OTP, reseller API, top up saldo, autentikasi pengguna, dashboard admin, integrasi Telegram, dan monitoring status layanan.

## Fitur Utama

- Landing page dan dashboard pengguna untuk pemesanan nomor virtual.
- Sistem login, register, OTP, reset password, Google OAuth, GitHub OAuth, Telegram login, dan WebAuthn.
- Top up saldo, promo code, rating pembelian, referral, dan riwayat order.
- Dashboard admin untuk statistik, user, blog, popup, promo, pricing, request reseller, database backup, dan site settings.
- Integrasi provider OTP seperti JasaOTP, RuangOTP, RumahOTP, OceanSIM, OTPCepat, VirtuSIM, dan Noktel.
- Reseller API dengan autentikasi API key.
- Integrasi Telegram admin untuk manajemen akun Telegram dan OTP.
- Health/status page, traffic logging, sitemap, robots, PWA manifest, dan security headers.

## Tech Stack

- Next.js 16
- React 19
- Bootstrap 5
- Zustand
- TanStack React Query
- SendGrid
- Telegram/GramJS
- Google GenAI
- Node.js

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

## Persiapan Lokal

1. Install dependency:

```bash
npm install
```

2. Copy file env contoh:

```bash
cp .env.example .env
```

3. Isi value yang dibutuhkan di `.env`.

4. Jalankan development server:

```bash
npm run dev
```

5. Buka:

```text
http://localhost:3000
```

## Environment

Project ini menyediakan dua template env:

- `.env.example` untuk konfigurasi lengkap.
- `.env.local.example` untuk konfigurasi minimum development lokal.

Jangan commit `.env`, `.env.local`, atau file env berisi secret asli.

## Script

```bash
npm run dev      # menjalankan server development
npm run build    # build production
npm run start    # menjalankan server production
npm run lint     # menjalankan ESLint
```

## Dokumentasi Tambahan

- `docs/RESELLER-API.md`
- `docs/TELEGRAM-INTEGRATION.md`

## Deploy

Pastikan semua environment variable production sudah diisi di platform hosting. Jalankan:

```bash
npm run build
npm run start
```

## Catatan Keamanan

- Simpan API key, token bot, OAuth secret, dan admin password hanya di environment variable.
- Gunakan HTTPS di production.
- Rotasi secret jika pernah terlanjur ter-commit ke repository publik.
