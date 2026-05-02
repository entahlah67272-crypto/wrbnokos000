# Telegram Integration untuk ARYANOKOS - Dokumentasi Admin

## Gambaran Umum

Fitur Telegram terbaru memungkinkan admin untuk mengelola akun Telegram (Server 7 - Noktel) dan mengambil OTP real dari akun Telegram langsung. Integrasi menggunakan library Node.js `telegram` (GramJS), tanpa Python dan tanpa Telegram Bot API.

## Fitur Utama

### 1. **Manajemen Akun Telegram**
- Tambah akun Telegram baru dengan nomor telepon
- Hubungkan dengan API Telegram (API ID dan API Hash)
- Monitor status akun (pending, active, inactive)
- Hapus akun yang tidak lagi digunakan

### 2. **OTP via Telegram**
- Kirim OTP langsung melalui aplikasi Telegram
- Input OTP manual melalui form admin
- Verifikasi OTP dengan aman
- Tracking history OTP

### 3. **Password Protection Check**
- Cek apakah akun Telegram dilindungi password 2FA
- Update status password protection kapan saja
- Catat waktu pengecekan terakhir

### 4. **Manajemen Harga**
- Set harga untuk setiap akun Telegram
- Update harga dalam bulk untuk multiple akun
- Pantau harga per negara/label

---

## API Endpoints

### Manajemen Akun

#### GET /api/admin/telegram-accounts
Retrieve semua akun Telegram yang sudah terdaftar.

**Response:**
```json
{
  "telegramAccounts": [
    {
      "id": "acc_123",
      "phoneNumber": "+62812345678",
      "apiId": "12345",
      "apiHash": "***",
      "price": 1500,
      "hasPassword": false,
      "country": "Indonesia",
      "label": "Account 1",
      "status": "active",
      "createdAt": "2024-01-01T00:00:00Z",
      "updatedAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```

#### POST /api/admin/telegram-accounts
Tambah akun Telegram baru.

**Request:**
```json
{
  "phoneNumber": "+62812345678",
  "apiId": "12345",
  "apiHash": "abcdef123456",
  "price": 1500,
  "hasPassword": false,
  "country": "Indonesia",
  "label": "Main Account"
}
```

**Response:** Account object (201 Created)

#### GET /api/admin/telegram-accounts/[id]
Dapatkan detail akun Telegram tertentu.

#### PATCH /api/admin/telegram-accounts/[id]
Update detail akun (price, status, hasPassword, label, country, sessionString).

**Request:**
```json
{
  "price": 2000,
  "status": "active",
  "hasPassword": true,
  "label": "Updated Label"
}
```

#### DELETE /api/admin/telegram-accounts/[id]
Hapus akun Telegram.

---

### OTP Management

#### POST /api/admin/telegram-accounts/[id]/send-otp
Kirim OTP ke nomor telepon target.

**Request:**
```json
{
  "phone": "+628987654321"
}
```

**Response:**
```json
{
  "sessionId": "otp_session_123",
  "status": "waiting_otp",
  "expiresAt": "2024-01-01T00:10:00Z",
  "message": "Silahkan input OTP dari Telegram",
  "note": "OTP akan kedaluwarsa dalam 10 menit"
}
```

#### POST /api/admin/telegram-accounts/[id]/verify-otp
Verifikasi OTP yang diterima.

**Request:**
```json
{
  "sessionId": "otp_session_123",
  "otp": "12345",
  "phoneNumber": "+628987654321",
  "hasPassword": false
}
```

**Response:**
```json
{
  "message": "OTP berhasil diverifikasi!",
  "session": {
    "id": "otp_session_123",
    "status": "verified",
    "attempts": 1,
    "maxAttempts": 5
  },
  "account": {
    "id": "acc_123",
    "phoneNumber": "+62812345678",
    "status": "active",
    "hasPassword": false,
    "price": 1500
  }
}
```

#### GET /api/admin/telegram-accounts/[id]/verify-otp?sessionId=otp_session_123
Cek status OTP session.

**Response:**
```json
{
  "status": "verified",
  "isExpired": false,
  "attempts": 1,
  "maxAttempts": 5,
  "expiresAt": "2024-01-01T00:10:00Z",
  "message": "OTP berhasil diverifikasi"
}
```

---

### Password Check

#### GET /api/admin/telegram-accounts/[id]/password-check
Cek status password protection akun.

**Response:**
```json
{
  "accountId": "acc_123",
  "phoneNumber": "+62812345678",
  "hasPassword": false,
  "status": "active",
  "createdAt": "2024-01-01T00:00:00Z",
  "lastChecked": "2024-01-01T00:05:00Z",
  "message": "Akun ini tidak dilindungi dengan password"
}
```

#### PATCH /api/admin/telegram-accounts/[id]/password-check
Update status password protection.

**Request:**
```json
{
  "hasPassword": true
}
```

**Response:**
```json
{
  "message": "Status password protection berhasil diubah menjadi: Terlindungi",
  "account": {
    "id": "acc_123",
    "phoneNumber": "+62812345678",
    "hasPassword": true,
    "status": "active"
  }
}
```

---

### Pricing Management

#### GET /api/admin/telegram-pricing
Dapatkan semua informasi pricing Telegram.

**Response:**
```json
{
  "accounts": [
    {
      "id": "acc_123",
      "phoneNumber": "+62812345678",
      "country": "Indonesia",
      "label": "Main Account",
      "price": 1500,
      "hasPassword": false,
      "status": "active",
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ],
  "summary": {
    "totalAccounts": 10,
    "activeAccounts": 8,
    "inactiveAccounts": 1,
    "pendingAccounts": 1,
    "passwordProtectedAccounts": 3
  }
}
```

#### POST /api/admin/telegram-pricing/set-bulk
Set harga untuk multiple akun sekaligus.

**Request:**
```json
{
  "prices": [
    { "accountId": "acc_123", "price": 1500 },
    { "accountId": "acc_124", "price": 2000 },
    { "accountId": "acc_125", "price": 1800 }
  ]
}
```

**Response:**
```json
{
  "message": "3 akun berhasil diupdate harganya.",
  "updates": [
    {
      "accountId": "acc_123",
      "phoneNumber": "+62812345678",
      "oldPrice": 1200,
      "newPrice": 1500
    }
  ]
}
```

---

## Flow Penggunaan

### Menambah Akun Telegram Baru

1. **Dapatkan API Credentials dari Telegram**
   - Kunjungi https://my.telegram.org/
   - Login dengan akun Telegram
   - Klik "API development tools"
   - Catat `API ID` dan `API Hash`

2. **Tambah Akun melalui Admin Panel**
   ```bash
   POST /api/admin/telegram-accounts
   {
     "phoneNumber": "+62812345678",
     "apiId": "12345",
     "apiHash": "abcdef123456",
     "price": 1500,
     "hasPassword": false,
     "country": "Indonesia",
     "label": "Account 1"
   }
   ```

3. **Kirim OTP untuk Verifikasi**
   ```bash
   POST /api/admin/telegram-accounts/acc_123/send-otp
   {
     "phone": "+628987654321"
   }
   ```

4. **Input OTP yang Diterima**
   - Buka aplikasi Telegram di perangkat dengan nomor terdaftar
   - Terima OTP yang dikirim
   - Input OTP ke admin panel
   ```bash
   POST /api/admin/telegram-accounts/acc_123/verify-otp
   {
     "sessionId": "otp_session_123",
     "otp": "12345",
     "phoneNumber": "+628987654321",
     "hasPassword": false
   }
   ```

5. **Akun Siap Digunakan**
   - Status berubah menjadi "active"
   - Dapat digunakan untuk mengirim OTP ke user

---

## Keamanan

### Data yang Disembunyikan
- `apiHash` - Selalu ditampilkan sebagai "***" untuk keamanan
- `sessionString` - Selalu disembunyikan, hanya admin yang bisa update

### Validasi
- Nomor telepon harus format valid (10+ karakter)
- OTP harus 4-8 digit
- Harga tidak boleh negatif
- Maksimum 5 percobaan verifikasi OTP

### Limitations
- OTP session expired dalam 10 menit
- Hanya admin role yang bisa akses endpoints ini
- Semua aksi dicatat di system logs

---

## Troubleshooting

### "Konfigurasi API tidak lengkap"
- Pastikan API ID dan API Hash sudah benar
- Verifikasi di https://my.telegram.org/

### "OTP tidak valid"
- Pastikan OTP yang di-input sesuai dengan yang diterima
- Periksa bahwa akun Telegram sudah menerima OTP
- OTP case-sensitive

### "Akun Telegram tidak aktif"
- Pastikan akun telah di-verifikasi dengan OTP
- Cek status akun di database
- Koneksi Telegram mungkin terputus

### "Session expired"
- OTP session hanya berlaku 10 menit
- Minta OTP baru jika sudah expired
- Waktu server harus sinkron

---

## Database Schema

### telegramAccounts Collection
```javascript
{
  id: string,                    // Unique ID
  phoneNumber: string,           // Nomor Telegram (+62xxx)
  apiId: string,                 // Telegram API ID
  apiHash: string,               // Telegram API Hash (encrypted)
  price: number,                 // Harga per OTP (IDR)
  hasPassword: boolean,          // Ada 2FA password?
  country: string,               // Negara akun
  label: string,                 // Label/deskripsi akun
  status: "pending|active|inactive",
  sessionString: string|null,    // Session string dari Telegram
  sessionFile: string|null,      // Path ke session file
  createdAt: ISO8601,
  updatedAt: ISO8601,
  lastPasswordCheck: ISO8601
}
```

### telegramOtpSessions Collection
```javascript
{
  id: string,                    // Unique session ID
  accountId: string,             // Reference ke telegramAccounts.id
  targetPhone: string,           // Nomor target OTP
  accountPhone: string,          // Nomor akun Telegram yang kirim OTP
  status: "waiting_otp|verified|failed|expired",
  otpCode: string|null,          // OTP yang di-input (hanya setelah verifikasi)
  attempts: number,              // Jumlah percobaan
  maxAttempts: number,           // Maksimum percobaan (default: 5)
  createdAt: ISO8601,
  expiresAt: ISO8601,            // Waktu expire OTP
  verifiedAt: ISO8601|null
}
```

---

## Setup Telegram Library (Node.js)

### Instalasi GramJS
```bash
npm install telegram
```

### Konfigurasi di Environment
```env
TELEGRAM_API_ID=12345
TELEGRAM_API_HASH=abcdef123456
```

### Alur Admin Server 7
1. Admin masukkan nomor Telegram di panel Server 7.
2. Klik **Kirim OTP Telegram**.
3. Masukkan OTP real yang diterima oleh akun Telegram tersebut.
4. Jika akun memakai 2FA, masukkan password 2FA.
5. Sistem membuat dan menyimpan `sessionString` otomatis, jadi admin tidak perlu menjalankan `generate-session.js`.

---

## Catatan Penting

1. **Session Management**
   - Setiap akun menyimpan session Telegram
   - Session tidak boleh dibagikan antara akun
   - Session dapat expired dan perlu di-refresh

2. **Rate Limiting**
   - Telegram API memiliki rate limit
   - Jangan kirim OTP terlalu cepat
   - Implementasi cooldown antara request

3. **Monitoring**
   - Monitor akun yang sering gagal
   - Catat semua aktivitas OTP
   - Setup alert untuk anomali

4. **Backup**
   - Backup session files secara berkala
   - Jangan expose API Hash atau Session String
   - Gunakan encryption untuk data sensitif

---

**Terakhir Update:** Januari 2024
**Version:** 1.0
