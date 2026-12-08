# 03 — Desain sistem E2E saat ini

```mermaid
flowchart LR
  Browser[Next.js FE: UI, form, cache] -->|/api/v1, cookie + CSRF| API[Express BE]
  API --> Auth[Auth: sesi + akun DB]
  API --> Role[Router Office / Supervisor / Site Manager]
  Role --> Policy[Service / policy / guard]
  Policy --> DB[(PostgreSQL via Prisma pg adapter)]
  Policy --> Drive[Google Drive privat]
```

## Batas modul

BE `src/app.ts` memasang Helmet, CORS allowlist, parser JSON, logger, CSRF dan `workspaces/router.ts`. Route memvalidasi/menentukan role, controller memanggil service, service menerapkan business rules dan repository membaca/menulis DB. `core/` tidak bergantung pada workspace; `shared/` dipakai bersama; `workspaces/` memisahkan Office dan dua role lapangan. FE `app/` memetakan route, `core/` mengelola HTTP/auth, `shared/` UI, dan `workspaces/` menyimpan komponen, hook, API serta kontrak per role. FE tidak mengakses DB.

## Auth dan keamanan

Login menghasilkan access JWT dan refresh JWT di cookie HttpOnly. Nama produksi memakai prefix `__Host-`, `Secure`, `SameSite=Lax`, `Path=/`, tanpa Domain. Cookie dev HTTP tanpa prefix/Secure. CSRF signed double-submit dikirim FE dalam `X-CSRF-Token` untuk mutasi, dengan pemeriksaan Origin; `/uploads/cleanup` memakai secret server tersendiri. BE memeriksa session ID JWT terhadap `refresh_tokens.id`, lalu akun aktif/role terbaru dari DB pada tiap request terautentikasi. Refresh mengganti hash pada baris sesi yang sama. Logout/revoke/disable memutus request berikutnya; request yang telanjur berjalan tidak ditarik kembali.

FE menyimpan profil dan CSRF di memori, memakai `withCredentials`, mencoba refresh bersama saat access expired, dan Web Locks antar-tab bila tersedia. Credential lama di `localStorage` dibersihkan; draf formulir bukan credential dan dapat memakai penyimpanan browser. CSP FE sekarang `Content-Security-Policy-Report-Only`, belum enforcement. Cookie HttpOnly tidak mencegah XSS menjalankan aksi dalam sesi aktif. Proteksi file memeriksa auth sebelum respons `304`.

## Data dan aturan

- Semua keputusan deadline memakai `Asia/Jakarta`: SPV harian 17.00, SM weekly Sabtu 18.00. Metadata timezone project tetap dipakai dalam konteks lain seperti foto; tidak menentukan cutoff laporan.
- BE menghitung kewajiban SPV dan menegakkan tanggal tertua lagi saat transaksi submit. Late tidak memblokir. FE memakai status yang dikirim BE.
- Weekly SM disimpan per area/minggu, urgent terpisah. Baca laporan SPV historis untuk SM bergantung pada penugasan aktif pada area itu.
- BE memfilter, mengurutkan dan mengagregasi dashboard, archive, drawing, comms, expense; FE menampilkan DTO.
- Upload bersama memakai sesi/chunk/finalize, validasi target di BE dan file privat berizin; route cleanup internal terpisah.

## Batas verifikasi

Unit/integration test menggunakan mock untuk sebagian auth, assignment dan transaksi. Belum ada bukti browser HTTPS lintas perangkat, pengujian PostgreSQL konkurensi nyata, cutover FE–BE production, atau upload Google Drive nyata pada audit ini. Lihat [07](07-development-plan.md).
