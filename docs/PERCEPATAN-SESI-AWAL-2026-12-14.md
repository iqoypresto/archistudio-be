# Percepatan keputusan sesi awal — 14 Desember 2026

Pemeriksaan sesi tidak memiliki durasi animasi minimum. Respons auth yang diterima langsung menentukan Login atau workspace role. Batas pengaman sebelumnya 20 detik adalah batas kondisi macet, bukan waktu proses normal; kini diperkecil menjadi 5 detik. Fallback navigasi penuh untuk redirect SPA yang tertahan dipercepat dari 4 detik menjadi 1,5 detik setelah hasil sesi diketahui.

## Jalur pengguna tanpa sesi

Sebelumnya `/auth/me` tanpa access cookie menghasilkan `AUTHENTICATION_REQUIRED`. Frontend mencoba CSRF dan refresh, walaupun browser mungkin tidak memiliki refresh cookie juga. Sekarang middleware khusus entry `/auth/me` mengembalikan `401 AUTH_SESSION_MISSING` jika **kedua** cookie access dan refresh tidak ada. Pemeriksaan cookie ini tidak memverifikasi JWT atau mengakses database. Frontend langsung memproses hasil tanpa-sesi dan menuju Login melalui interceptor existing, tanpa CSRF/refresh tambahan.

Jika refresh cookie ada tetapi access cookie tidak ada, hasil tetap `AUTHENTICATION_REQUIRED`, sehingga pemulihan sesi tetap berlangsung. Kehadiran cookie tidak mengotorisasi user: authenticate tetap memverifikasi JWT, sesi dan akun. Endpoint privat lainnya tetap mengikuti guard dan kode error existing.

## Kontrak tambahan

`GET /api/v1/auth/me`: HTTP 401 dengan envelope `{ success: false, error: { code: "AUTH_SESSION_MISSING", message: "Belum ada sesi login. Silakan masuk." } }` ketika tidak ada cookie access/refresh yang dapat digunakan. Kondisi ini terminal untuk pemeriksaan anonim dan tidak perlu refresh. Tidak ada perubahan format sukses atau schema/database.

## Verifikasi

151 tes frontend dan 8 tes auth backend lulus. Tes baru membuktikan satu request `/auth/me` tanpa CSRF/refresh untuk hasil tanpa-sesi, sementara refresh-only masih dapat dipulihkan. Backend menguji no-cookie, refresh-only, dan access cookie invalid. Typecheck backend, ESLint terkait, dan build frontend diverifikasi. Batas 5 detik menampilkan retry saat hasil belum diketahui; tidak memutus sesi atau mengarahkan ke Login hanya berdasarkan lamanya menunggu.

Harness browser lanjutan berada di `tmp/session-fast-browser.cjs` dan `tmp/session-fast-recovery.cjs`, memakai fixture untuk alur normal, responsif, error/retry dan kondisi macet. Pengujian fixture bukan pengukuran latency backend/jaringan produksi; tidak ada janji pemeriksaan selalu selesai dalam jumlah milidetik tertentu.

Hasil akhir browser: 14 regresi sesi/responsif dan 2 kondisi macet lulus pada build terbaru. Jalur tanpa sesi hanya meminta `/auth/me`; retry kondisi refresh tertahan tampil sekitar 5 detik. Hasil di `output/session-fast-check/results.json` dan `output/session-fast-recovery/results.json`.
