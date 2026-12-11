# PRG BOT — WhatsApp OTP Bot (zapo-js)

Bot WhatsApp **PRG BOT** berbasis [`zapo-js`](https://github.com/vinikjkkj/zapo) untuk mengirim kode OTP dengan **tombol Salin Kode (`cta_copy`)** yang dapat langsung menyalin kode ke clipboard pengguna saat diklik.

## Fitur Utama

- **Tombol Salin Kode OTP (`cta_copy`)**: Menggunakan `interactiveMessage` + `nativeFlowMessage` sehingga penerima cukup klik tombol **Salin Kode OTP** tanpa perlu copy manual.
- **Pilihan Login Interaktif (QR Code / Pairing Code)**: Saat menjalankan `npm start` untuk pertama kali (belum ada sesi), terminal akan menanyakan pilihan:
  - `[1] QR Code` — Menampilkan QR code di terminal & Dashboard Web
  - `[2] Pairing Code` — Meminta input nomor WhatsApp dan custom pairing code 8 karakter (default `PRGB8TWA`; catatan: WhatsApp tidak mengizinkan karakter `0`, `I`, `O`, `U`, sehingga `PRGBOTWA` diganti `PRGB8TWA`)
- **Dashboard Web**: Tersedia di `http://localhost:3000` untuk melihat status koneksi, scan QR / request pairing code, dan uji coba kirim OTP langsung dari browser.
- **REST API Pengganti OpenWA**: Endpoint `POST /api/send-otp` dan endpoint kompatibel `POST /api/sendText` agar mudah dihubungkan dengan sistem seperti PRG Spin / backend PHP / Node.js / Apps Script.
- **Perintah Chat WhatsApp**:
  - `!menu` — Menampilkan daftar perintah
  - `!otp` / `!otp 482910` — Menguji kirim OTP dengan tombol salin langsung di chat
  - `!ping` — Cek status bot
  - `!info` — Informasi nomor bot & uptime

## Cara Menjalankan

1. Salin konfigurasi contoh (opsional):
   ```powershell
   Copy-Item .env.example .env
   ```
2. Jalankan bot:
   ```powershell
   npm start
   ```
   (Atau mode development auto-reload: `npm run dev`)
3. Pilih `[1] QR Code` atau `[2] Pairing Code` di terminal, atau buka `http://localhost:3000`.

## Database & Deploy ke VPS Ubuntu

Untuk VPS Ubuntu (single server), **`@zapo-js/store-sqlite` (SQLite)** adalah pilihan paling cocok karena:
- Tidak perlu instalasi server database terpisah (cukup 1 file `.auth/prg-bot.sqlite` dengan mode WAL).
- Pada Node.js **22.13+ / 24**, driver `auto` otomatis memakai modul bawaan `node:sqlite` tanpa kompilasi C++.
- Jika VPS memakai **Node 20**, install driver opsional `npm i better-sqlite3` atau upgrade Node ke v22/v24.
- Jika suatu saat butuh multi-server / horizontal scaling, Anda dapat mengganti provider store ke `@zapo-js/store-redis` atau `@zapo-js/store-postgres`.

Saat deploy di VPS memakai PM2/systemd setelah pairing selesai (atau dengan `PAIRING_MODE=qr`/`pairing` di `.env`), sesi tersimpan di `.auth/prg-bot.sqlite` sehingga restart tidak memerlukan pairing ulang.

## Contoh Integrasi API (`POST /api/send-otp`)

```bash
curl -X POST http://localhost:3000/api/send-otp \
  -H "Content-Type: application/json" \
  -d '{
    "phone": "081234567890",
    "code": "482910",
    "buttonText": "Salin Kode OTP",
    "header": "PRG BOT • Verifikasi OTP"
  }'
```

Jika `code` dikosongkan, **PRG BOT** otomatis membuat kode OTP acak 6 digit dan mengembalikannya di field `code` pada JSON response.

### Endpoint Lainnya

- `GET /api/status` — Status koneksi, nomor bot, dan QR/Pairing Code
- `POST /api/otp/request` — Membuat + mengirim OTP dan menyimpannya dengan TTL (default 5 menit)
- `POST /api/otp/verify` — Memverifikasi OTP (`{ "phone": "...", "code": "..." }`)
- `POST /api/sendText` — Kompatibel dengan payload OpenWA (`{ "args": { "to": "628xxx@c.us", "content": "...", "otp": "123456" } }`)
- `POST /api/pairing-code` — Meminta kode pairing 8 digit (`{ "phone": "628xxx", "customCode": "PRGB8TWA" }`)
- `POST /api/logout` — Logout sesi WhatsApp
