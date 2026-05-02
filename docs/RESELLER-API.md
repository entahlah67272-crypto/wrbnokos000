# Reseller API Documentation

Dokumen ini menjelaskan endpoint reseller yang tersedia untuk integrasi backend.

## 1. Autentikasi

Semua endpoint di `/api/reseller/v1/*` memerlukan API key aktif milik akun reseller.

Metode kirim API key:

1. Header `x-api-key` (direkomendasikan)
2. Header `Authorization: Bearer <API_KEY>`
3. Query string `apikey`, `apiKey`, atau `key` (opsional fallback)

Contoh:

```bash
curl -X GET "https://domainkamu.com/api/reseller/v1/balance" \
  -H "x-api-key: YOUR_API_KEY"
```

## 2. Endpoint Dashboard (Session Login)

Endpoint berikut dipakai UI dashboard reseller (bukan API key auth):

- `GET /api/reseller/request`: status reseller, daftar API key aktif, quick docs
- `POST /api/reseller/request`: kirim pengajuan reseller
- `GET /api/reseller/api-key`: daftar API key aktif
- `POST /api/reseller/api-key`: buat API key baru (key lama aktif akan direvoke)
- `PATCH /api/reseller/api-key`: update whitelist IP API key
- `DELETE /api/reseller/api-key`: revoke API key
- `GET /api/reseller/request-logs`: log request API user reseller

## 3. Endpoint Integrasi Reseller (`/api/reseller/v1`)

## 3.1 GET `/api/reseller/v1/servers`

Mengembalikan daftar server nokos aktif.

## 3.2 GET `/api/reseller/v1/services`

Query:

- `serverId` (wajib)
- `countryId` (opsional, dibutuhkan untuk beberapa server)

Contoh:

```bash
curl -X GET "https://domainkamu.com/api/reseller/v1/services?serverId=1&countryId=6" \
  -H "x-api-key: YOUR_API_KEY"
```

## 3.3 GET `/api/reseller/v1/countries`

Query:

- `serverId` (wajib)
- `serviceId` (opsional/bergantung server)

## 3.4 GET `/api/reseller/v1/providers`

Query bervariasi per server, yang paling umum:

- `serverId` (wajib)
- `countryId` (umum)
- `country` dan `providerId` (beberapa server tertentu)

## 3.5 GET `/api/reseller/v1/virtual-numbers`

Mengembalikan daftar virtual number aktif dari database.

## 3.6 GET `/api/reseller/v1/balance`

Mengembalikan saldo user reseller dalam IDR.

Contoh response:

```json
{
  "userId": "usr_xxx",
  "name": "Nama User",
  "role": "reseller",
  "balance": 250000,
  "currency": "IDR"
}
```

## 3.7 POST `/api/reseller/v1/purchase`

Membuat order nomor baru.

Body JSON:

- `serverId` (number, wajib)
- `serviceId` (string, wajib)
- `countryNumberId` (number, wajib)
- `operatorId` (string, wajib)
- `providerId` (number, opsional)
- `expectedPrice` (number, opsional)

Contoh:

```bash
curl -X POST "https://domainkamu.com/api/reseller/v1/purchase" \
  -H "x-api-key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "serverId": 1,
    "serviceId": "tg",
    "countryNumberId": 6,
    "operatorId": "any",
    "providerId": 0,
    "expectedPrice": 10000
  }'
```

## 4. Whitelist IP

Whitelist disimpan per API key.

- Kosong = semua IP diizinkan.
- Isi daftar IP untuk membatasi request ke endpoint API.
- Jika request dari IP yang tidak ada di whitelist, API akan balas `403`.

## 5. Error Umum

- `401`: API key tidak valid/tidak ada
- `403`: akses reseller ditolak / IP tidak diizinkan / akun suspended
- `400`: parameter tidak valid
- `502`: error dari provider upstream

## 6. Saran Implementasi

- Simpan API key di backend environment variable.
- Jangan expose API key di frontend publik.
- Catat response error `source` + `message` untuk monitoring integrasi.
