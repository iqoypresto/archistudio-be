# Serah terima tim — Fields SM/SPV dan auth — 14 Desember 2026

## Paket laporan terbaru untuk tim

Ambil develop FE/BE sebagai pasangan. Perubahan mencakup layar unggah/sukses khusus SM, pola nama foto RPT dengan photoOrder, validasi batch shared SM/SPV, pembacaan respons sesudah commit dan pemulihan error foto. Tidak ada migrasi, seed/reset, dependency baru atau kenaikan timeout global.

Rujukan utama: [PRD](02-prd.md), [arsitektur](03-system-design.md), [integritas data](04-database-erd.md), [kontrak API](05-api-contract.md), [UI](06-ui-design.md), [status pekerjaan](07-development-plan.md) dan [checklist unggah](UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md). Catatan teknis paket ini disatukan di dokumen existing tersebut.

Verifikasi terbaru: 281 tes BE, 159 FE, typecheck aplikasi/scripts dan lint terkait lulus; delapan skenario browser fixture serta Back/success berurutan lulus. Pengukuran fase validasi database nyata 15 foto turun 5726->555 ms tanpa menulis laporan/foto. Bukan bukti waktu total submit; smoke write/commit 15-20 foto dan build production paket ini masih perlu dijalankan oleh tim pada lingkungan integrasi.

Paket ini mencakup frontend dan backend. Keduanya dikirim melalui branch `feat/site-manager-home-account` dan digabungkan ke `develop`. Gunakan panduan ini sebagai titik masuk terbaru; laporan tanggal sebelumnya tetap menjadi jejak keputusan dan hasil pengujian pada checkpoint masing-masing.

## Mengambil perubahan

Pastikan pekerjaan lokal sudah disimpan pada branch/commit masing-masing sebelum berpindah branch. Jalankan di checkout FE dan BE yang bersih:

```powershell
git switch develop
git pull --ff-only origin develop
```

FE memiliki tambahan dependency `lottie-web` yang sudah tercatat pada `package.json` dan lockfile. Setelah pull, jalankan `npm ci` pada FE bila dependency lokal belum sesuai. Jangan menyalin `.env`, cookie, backup database atau kredensial dari pengembang lain; gunakan konfigurasi lokal tim sendiri.

## Ringkasan perubahan produk

| Area | Perubahan yang sudah diimplementasikan |
|---|---|
| Workspace SM | Standar visual, Beranda, akun/profil/bantuan, drawer akun, filter dan navigasi perangkat mengikuti desain SM. |
| Laporan SM | Kewajiban/riwayat, laporan rutin/mendesak, editor teks terstruktur, konfirmasi, pemulihan draft, foto, detail dan unduh PDF. |
| Laporan SPV untuk SM | Daftar per tanggal, filter area/tanggal, detail pengirim/narasi/foto, pagination dan ekspor PDF mengikuti data berizin. |
| Keuangan SM | Ringkasan project per minggu, kategori, rekap area, transaksi/filter/sort/pagination, detail area, viewer bukti dan XLSX sesuai cakupan. Status dicek/klarifikasi/approval pada referensi gambar tidak ditambahkan. |
| Foto/upload | Utilitas foto dipakai bersama, pemeriksaan ID Drive sebelum READY, penanganan antrean dan cleanup lampiran yang dibatalkan diperkuat. |
| Lokasi laporan harian | `locationText` dihapus dari editor, validasi, payload, DTO dan PDF. `Project.location` tetap menjadi lokasi project. |
| Loading Fields | Frame/skeleton awal sesuai role/route. Header, tab dan kontrol tetap mounted saat filter berubah; loading mengikuti hasil yang berubah. |
| Filter | Data sebelumnya hanya dipertahankan untuk page/sort/search dalam scope yang diperbolehkan, diberi status pembaruan dan aksi sementara dinonaktifkan. Pergantian project/area/minggu memakai data scope baru atau skeleton lokal. |
| Splash setelah login | SM/SPV memakai konstruksi putih di latar hitam dengan logo asli dan brand login. Hanya setelah login manual; sesi aktif/reload tidak memutar ulang. |
| Entry `/` dan `/login` | Komponen auth shared menampilkan logo, wordmark dan tagline tanpa skeleton/titik/spinner. Tidak ada durasi animasi minimum. Intro lama sebelum form Login dihapus. |
| Pemulihan sesi | Observer auth tidak ikut dihapus saat cache privat dibersihkan. Tanpa kedua cookie sesi, `/auth/me` langsung memberi `AUTH_SESSION_MISSING`, tanpa CSRF/refresh tambahan. Refresh-only tetap dapat dipulihkan. |
| Batas macet | Pending entry menampilkan retry setelah 5 detik. Redirect SPA yang sudah diputuskan tetapi tertahan memakai navigasi penuh ke target canonical yang sama setelah 1,5 detik. Hasil yang diterima lebih cepat langsung diproses. |
| Encoding | Label proses ekspor dan pemisah informasi bukti diperbaiki menjadi UTF-8 yang benar. |

## Komponen dan sumber kebenaran

- `fe/DESIGN-SITE-MANAGER.md`: desain dan perilaku UI SM yang berlaku.
- `fe/src/shared/components/auth/SessionCheckView.tsx`, `AuthBrand.tsx`, `session-check.css`: entry sesi lintas role.
- `fe/src/shared/components/auth/fields-entry/`: splash sesudah login Fields.
- `fe/src/shared/components/ui/CachedAsyncStateView.tsx`, `shared/lib/scoped-placeholder.ts`: mekanik async/filter bersama; adapter visual SM/SPV tetap terpisah.
- `fe/src/core/auth/query-session-cleanup.ts`, `use-session-recovery.ts`: cleanup privat serta pemulihan pending/redirect.
- `be/src/shared/auth/auth.middleware.ts`: keputusan cepat untuk cookie sesi yang tidak ada; guard JWT/session/account tetap berlaku.
- Dokumen `02`, `04`, `05`, `06` menyertakan addendum perubahan kontrak/schema/UI.

## Schema dan operasi database

Tersedia migrasi `20261213100000_report_cleanup_and_integrity`: menghapus field lokasi laporan dan tabel unlock historis yang sudah tidak dipakai, memasang relasi expense–area–project, serta constraint integritas file READY dan awal minggu. Migrasi menolak penghapusan unlock jika masih terdapat histori. Jangan mengedit migrasi lama atau memaksa melewati guard tersebut.

Status penerapan migrasi pada database masing-masing anggota/deployment **tidak diverifikasi oleh pengiriman Git ini**. Sebelum menjalankan BE dengan schema baru, operator wajib meninjau backup dan status ledger migrasi untuk database target. Sesuai prosedur tim, generate client dan penerapan migrasi dilakukan manual setelah review:

```powershell
# Dari be, pada konfigurasi target yang sudah ditinjau:
npm run prisma:generate
npm run prisma:migrate
```

Script `prisma/manual/validate-report-integrity.sql` terpisah dari migrasi dan tidak dijalankan otomatis. Tinjau data sebelum memvalidasi constraint historis.

**Jangan menjalankan seed apply/reset sebagai bagian pull atau deploy.** Seed baru memiliki preview default dan reset terpisah yang memerlukan persetujuan, fingerprint database, hash snapshot, tanggal acuan dan aset Drive valid. Dataset seed adalah data uji dengan akun/password pengujian, bukan konfigurasi akun produksi. Baca [panduan schema dan seed](PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md) sebelum operasi tersebut. Tidak ada reset DB atau penghapusan Drive yang dilakukan selama pengiriman ini.

## Verifikasi source paket

| Pemeriksaan | Hasil terbaru |
|---|---|
| Suite frontend | 151 tes lulus |
| Suite backend penuh | 60 file, 261 tes lulus |
| Lint FE dan BE penuh | Lulus |
| Typecheck FE/BE | Lulus pada checkpoint source terbaru |
| Build produksi FE | 51 route lulus |
| Boundary BE | Core/shared/Office/SM/SPV lulus |
| Browser entry terbaru | 14 alur sesi/responsif dan 2 pemulihan macet lulus, memakai API fixture |
| Browser filter | 18 alur filter dan 12 regresi keuangan lulus, memakai API fixture |

Pengujian browser fixture membuktikan perilaku UI pada respons yang dikendalikan, bukan login/Drive/backend produksi. Bukti PostgreSQL lokal pada laporan keuangan adalah checkpoint terpisah yang dijelaskan di dokumen revisi keuangan. Pull/merge tidak membuktikan migrasi target, smoke backend nyata atau UAT perangkat tim sudah selesai.

Perintah verifikasi lokal:

```powershell
# FE
npm test
npm run typecheck
npm run lint
npm run build

# BE
npm test
npm run typecheck
npm run typecheck:scripts
npm run lint
npm run audit:boundaries
```

## Smoke check setelah sinkronisasi lokal

1. Akses `/` tanpa sesi: menuju Login; tidak ada request refresh jika kedua cookie sesi tidak ada.
2. Akses `/` dengan sesi aktif: menuju Office/SM/SPV sesuai role; tidak memutar splash login manual.
3. Login manual SM/SPV, reload, Back, logout dan masuk lagi. Uji reduced motion dan layar mobile/desktop.
4. Ganti filter/page/sort pada laporan, keuangan, project, Drawing dan Comms: header/tab/input tidak hilang, hasil lama tidak dianggap scope baru, dan empty/error muncul sesuai respons terbaru.
5. Uji kewajiban, submit rutin/mendesak/SPV, upload/finalisasi/cancel foto, detail dan PDF; pastikan tidak ada input lokasi harian.
6. Uji ringkasan keuangan, transaksi, bukti, perubahan minggu/project/area dan XLSX pada backend lokal dengan data berizin.
7. Uji offline/gangguan server: pending sesi menawarkan retry sekitar 5 detik; tidak menganggap timeout sebagai bukti logout.

## Bacaan lanjutan

- [Revisi keuangan SM](REVISI-KEUANGAN-SM-2026-12-13.md)
- [Perbaikan filter SM/SPV](PERBAIKAN-FILTER-SM-SPV-2026-12-14.md)
- [Splash shared Fields](SPLASH-FIELDS-SM-SPV-2026-12-14.md)
- [Pemeriksaan sesi global](PEMERIKSAAN-SESI-GLOBAL-2026-12-14.md)
- [Pemulihan sesi macet](PERBAIKAN-SESI-ROOT-MACET-2026-12-14.md)
- [Percepatan sesi awal](PERCEPATAN-SESI-AWAL-2026-12-14.md)
- [Penyelarasan upload](PENYELARASAN-UPLOAD-SM-SPV-2026-12-12.md)

Log `.hallmark`, screenshot/hasil harness lokal, `.local-backups`, `.env`, `node_modules` dan output build tidak termasuk paket source yang dikirim. Dokumentasi induk workspace berada di luar Git; salinan dalam `fe/docs` dan `be/docs` ikut repo agar dapat diambil tim.
