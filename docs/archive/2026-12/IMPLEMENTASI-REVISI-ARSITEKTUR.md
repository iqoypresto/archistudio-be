# Implementasi revisi arsitektur — 8 Desember 2026

Status saat catatan ditulis: implementasi telah di-merge ke `develop` (BE `a4a8328`, FE `57677bd`). Catatan ini adalah riwayat implementasi; [dokumen kerja aktif](README.md) dan [audit E2E](AUDIT-E2E-2026-12-08.md) memuat status terkini. Belum deploy atau menerapkan migrasi database.

## Branch dan struktur

- Branch implementasi asal: BE `refactor/backend-architecture-revision`, FE `refactor/frontend-api-auth-sync`; keduanya telah di-merge ke `develop`.
- BE: `core/` berisi infrastruktur murni; `shared/` berisi auth, file/upload, reporting, guards dan data bersama; `workspaces/office/`, `workspaces/fields/supervisor/`, `workspaces/fields/site-manager/` berisi use case dan router role.
- Route → Controller → Service → Repository tetap berlaku. Boundary impor diperiksa ESLint dan `npm run audit:boundaries`; tidak ada shim ke folder fitur lama.

## Perilaku yang diimplementasikan

- Kalender bisnis WIB. Harian SPV pukul 17:00:00.000 dan weekly SM Sabtu 18:00:00.000 masih tepat waktu; +1ms terlambat. Metadata timezone proyek tetap untuk EXIF.
- Harian terlambat diterima, wajib tanggal tertua dahulu. Tidak ada lock cutoff/tunggakan ataupun unlock manual. `nextAllowedReportDate`, `wouldBeLate`, `canCreate`, `blockedReason` dan ringkasan dashboard diputuskan BE. GET tidak melakukan mutasi arsip.
- Weekly minggu terdahulu dapat disusulkan; urgent terpisah. Kewajiban weekly historis ditampilkan dari BE.
- SM dengan penugasan aktif boleh membaca laporan SPV sebelum mulai tugas, termasuk file/foto. Hak pengeluaran dan pembayaran tidak diperluas.
- Penugasan SPV dicek overlap dalam transaksi dengan advisory lock dan recheck penugasan area. SM tetap dapat beberapa area. Riwayat tidak dihapus.
- Filter/pencarian/urutan dashboard, galeri drawing, komunikasi lapangan, arsip proyek dan kategori dokumen ditangani BE. KPI dan ringkasan kedisiplinan berasal dari BE, terpisah dari daftar yang difilter.
- DTO expense hanya mengeluarkan atribut publik yang diperlukan.

## Kontrak HTTP dan cookie

Base `/api/v1`:

| Path | Kegunaan |
| --- | --- |
| `/auth/csrf` GET | Token CSRF dalam JSON; cookie pembanding HttpOnly. |
| `/auth/login` POST | Cookie access/refresh; JSON hanya profil dan csrfToken. |
| `/auth/refresh` POST | Rotasi hash refresh, ID sesi tetap; JSON refreshed dan csrfToken. |
| `/auth/logout` POST | Cabut sesi refresh dan hapus cookie; tidak membutuhkan access aktif. |
| `/auth/me` GET | Profil dari sesi/account terbaru; no-store. |
| `/office/*` | Operasi kantor sesuai role. |
| `/fields/supervisor/*` | Proyek/area baca, laporan harian, obligations, home dan finance SPV. |
| `/fields/site-manager/*` | Proyek/area baca, reports weekly/urgent, supervisor-reports, home dan finance SM. |
| `/uploads/sessions/*` | Upload bersama dengan otorisasi target pada BE. |
| `/files/*` | Konten privat, diotorisasi kembali. |
| `/uploads/cleanup` POST | Job internal memakai secret cleanup; dikecualikan dari CSRF browser. |

Path fitur lapangan lama yang tidak dimount lagi mengembalikan 404. Tidak ada fallback Bearer.

Cookie produksi: `__Host-as-access`, `__Host-as-refresh`, `__Host-as-csrf`, HttpOnly, Secure, SameSite=Lax, Path=/, tanpa Domain. Development HTTP memakai nama tanpa prefix dan Secure=false. Setiap mutasi browser membutuhkan Origin dalam CORS_ORIGIN dan X-CSRF-Token sah, termasuk login. CSRF ditandatangani HMAC dan diikat ke refresh cookie.

Setiap request terautentikasi memeriksa satu sesi beserta akun di DB. Disable akun mencabut semua sesi; request baru setelah commit ditolak. Request yang sudah berjalan tidak dapat ditarik kembali. JWT role tidak menjadi sumber izin terbaru. Refresh dan disable diserialkan melalui row lock akun. DB hanya menyimpan hash refresh, bukan token mentah. Tidak ada riwayat keluarga token untuk pencabutan otomatis saat reuse; token hash lama ditolak.

FE tidak menyimpan credential di localStorage. Profil disimpan di memori, sesi dipulihkan lewat /me. CSRF di memori, refresh dibagi per halaman dan diserialkan antar-tab memakai Web Locks bila tersedia. Cache privat dibersihkan saat logout/pergantian pengguna. Cookie HttpOnly mengurangi pencurian token lewat JavaScript; XSS masih dapat menjalankan aksi selama sesi aktif. CSP FE masih Report-Only, belum proteksi CSP enforcement.

## Konfigurasi dan cutover

- Utamakan satu origin publik: FE `NEXT_PUBLIC_API_URL=/api/v1`, `API_PROXY_TARGET` menunjuk BE dan hanya tersedia di server Next.js. BE CORS_ORIGIN harus sama dengan origin publik FE. Aktifkan HTTPS dan NODE_ENV=production.
- Endpoint scheduler berubah ke POST `/api/v1/uploads/cleanup`; gunakan UPLOAD_CLEANUP_TOKEN sesuai middleware yang ada. Perbarui scheduler eksternal saat cutover.
- Semua user harus login ulang setelah cutover; sesi/token lama tidak kompatibel dengan kontrak baru. Deploy BE dan FE terkoordinasi.
- Sesi stabil memakai `refresh_tokens.id`; tidak ada kolom auth tambahan. Reset password/perubahan role tetap mencabut sesi.

## Database: belum diterapkan

Migrasi `20261208090000_standardize_utc_instants` mengubah 41 kolom timestamp tanpa timezone menjadi TIMESTAMPTZ(3), menggunakan `AT TIME ZONE 'UTC'`. Kolom DATE dan 21 kolom timestamptz yang sudah ada tidak dikonversi ulang. Metadata DB telah dibaca; data historis belum dibuktikan seluruhnya UTC. Prisma Client berhasil digenerate.

Sebelum menerapkan: backup/snapshot database, buktikan interpretasi timestamp historis, uji migrasi pada salinan staging beserta epoch/null/default/index. Jangan menerapkan migrasi hanya berdasarkan lolosnya unit test. Perintah deploy `npm run prisma:migrate` harus dijalankan dari BE setelah gate migrasi dipenuhi.

## Verifikasi dan batasnya

- BE: 146 test lulus; typecheck, lint, build, boundary, circular dan Knip diperiksa.
- FE: 73 test lulus; typecheck, lint dan production build diperiksa.
- Cache HTTP file privat memakai `private, no-cache, must-revalidate` dan `Vary: Cookie`; validasi akses tetap berjalan sebelum 304. Script smoke cookie/CSRF telah dimigrasikan; hanya diperiksa sintaks, belum dijalankan dengan akun uji.
- HTTP smoke lokal: health 200; legacy /projects 404; protected SPV tanpa sesi 401; csrf 200 dan cookie HttpOnly; logout tanpa CSRF 403, CSRF sah 200; halaman login dan proxy CSRF FE 200.
- Pengujian transaksi auth/assignment menggunakan mock, bukan bukti konkurensi PostgreSQL nyata. Login browser HTTPS, refresh multi-tab, disable lintas perangkat, alur upload Drive dan migrasi staging belum diuji end-to-end. Jangan menganggapnya sudah diverifikasi di produksi.

## Keputusan bisnis yang masih terbuka

1. Hak SM membaca area lama setelah penugasannya berakhir: belum diperluas; baca riwayat mensyaratkan penugasan aktif.
2. Penyelesaian backlog SPV area lama setelah pindah: belum ditentukan. Jangan memindahkan SPV dengan backlog tanpa keputusan operasional; implementasi tidak memindahkan atau menghapus kewajiban historis otomatis.

## Pembersihan setelah revisi arsitektur

Pembersihan yang disetujui pengguna telah dilakukan tanpa menggabungkan kontrak tipe atau controller antar-workspace. Folder scripts tetap tersedia. Output build lama, jalur auth tidak terpakai, hook/API salinan yang tidak dipakai, parameter upload yang diabaikan, dan dependency yatim di lockfile telah dirapikan.

Verifikasi pembersihan: BE 146 tes, FE 76 tes; typecheck, lint, build dan audit terkait lulus. Verifikasi dilakukan sebelum izin commit/push, tanpa perubahan DB. Lihat [laporan pembersihan](HASIL-PEMBERSIHAN-REFACTOR.md) untuk rincian dan batas verifikasi.
