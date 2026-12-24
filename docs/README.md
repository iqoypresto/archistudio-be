# Dokumentasi Backend — ArchiStudio (`archistudio-backend`)

## Panduan aplikasi existing terbaru — 21 Desember 2026

[Dokumentasi ArchiStudio E2E](DOKUMENTASI-APLIKASI-ARCHISTUDIO-E2E-2026-12-21.md) memuat fitur empat role, alur FE–BE, aturan bisnis, tech stack dari lockfile, database/trigger, 140 route API, 50 halaman, storage/worker, keamanan, konfigurasi, tes, dan batas verifikasi operasional. Ini ringkasan lintas aplikasi berdasarkan source `develop`, dengan 435 tes BE dan 204 tes FE yang dijalankan ulang pada tanggal tersebut.

Dokumen ini juga menjelaskan revisi terbaru: detail utama project menunggu tujuh folder READY melalui polling DB. Keterangan historis “tanpa menahan FE” di bawah mengacu keputusan sebelum revisi layar tunggu; request create tetap singkat dan worker tetap terpisah.

**Pembaruan eksekusi 18 Desember 2026:** generate dan satu migrasi pending berhasil dijalankan setelah persetujuan pengguna. Seluruh 33 folder siap, 115 file dipindahkan dan 115 di-rename; verifikasi akhir bersih, dicatat pada [laporan eksekusi database dan Drive](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Bagian gate awal di bawah merupakan riwayat sebelum persetujuan. Worker persisten hosting dan role Developer tetap belum diaktifkan.

Catatan implementasi: [hasil kode, verifikasi dan human gate](IMPLEMENTASI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md).

## Rancangan yang disetujui — 18 Desember 2026

- [Folder Drive dan penamaan file](RANCANGAN-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md): folder project + enam kategori disiapkan berurutan melalui pekerjaan background persisten, tanpa menahan FE; mencakup skema, daftar file dibuat/diubah/dikurangi, migrasi, nama file, pengujian dan rollout. **Source lokal tersedia; generate/migrate selesai, deploy aplikasi belum dilakukan.**
- [Role Developer khusus backup](RANCANGAN-ROLE-DEVELOPER-BACKUP-2026-12-18.md): scope FE/BE tahap terpisah, matriks akses dan keputusan yang masih terbuka; backup saat ini tetap Owner saja. **Belum ada role/fitur baru.**

> **Kepemilikan Dokumen (Strict Split — Opsi A):** Repositori ini adalah **Single Source of Truth** untuk konfigurasi backend, aturan bisnis/domain (`BR-*`, `US-*`, `AC-*`), arsitektur sistem, skema database Prisma, kontrak HTTP API, dan runbook operasional.  
> Dokumen UI/UX, design system, dan peta layar berada di repositori frontend (`archistudio-frontend/docs/`).

---

## Dokumen Kontrak Aktif

| Dokumen | Peran & Cakupan |
| :--- | :--- |
| [00-project-config.md](00-project-config.md) | Konfigurasi proyek, keputusan ADR, env, dan cara menjalankan backend. |
| [02-prd.md](02-prd.md) | Aturan bisnis (`BR-*`), User Stories (`US-*`), Acceptance Criteria (`AC-*`), dan matriks role. |
| [03-system-design.md](03-system-design.md) | Arsitektur FE–BE, autentikasi cookie/CSRF, RBAC, storage Google Drive, dan PDF. |
| [04-database-erd.md](04-database-erd.md) | Model Prisma, indeks database, constraint integritas, dan gerbang migrasi. |
| [05-api-contract.md](05-api-contract.md) | Kontrak endpoint `/api/v1/office/*`, `/api/v1/fields/*`, `/api/v1/auth/*`, dan katalog error `AppErrors`. |
| [ARSITEKTUR-BE.md](ARSITEKTUR-BE.md) | Peta direktori `src/core/`, `src/shared/`, dan `src/workspaces/`. |
| [change-requests.md](change-requests.md) | Log resmi Change Request (`CR-*`) lintas sprint dan keputusan delta. |

## Runbooks & Aset Referensi

| Dokumen | Kegunaan |
| :--- | :--- |
| [runbooks/schema-and-seed.md](runbooks/schema-and-seed.md) | Panduan migrasi Prisma, validasi constraint, dan prosedur aman seed preview/apply/reset. |
| [runbooks/report-upload-cleanup.md](runbooks/report-upload-cleanup.md) | Prosedur cleanup lampiran orphan tanpa cron (cooldown, batch, lease). |
| [references/site-manager/](references/site-manager/) | Template & manifest XLSX pengeluaran (`Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx`). |

## Arsip Historis (Bukan Kontrak Aktif)

- `archive/2026-12/` — Catatan audit, rancangan, dan checkpoint implementasi historis Desember 2026.
- `archive/architecture-revision/` — Salinan rancangan historis refactor arsitektur surface.
- `archive/history/` — Peta arsitektur BE sebelum refactor.

## Aturan Sumber Kebenaran

1. Jika terjadi perbedaan: **keputusan produk terbaru pengguna → source & `prisma/schema.prisma` aktual → dokumen kontrak aktif di root `docs/` ini**.
2. Dokumen di bawah `archive/` hanya berfungsi sebagai jejak audit, **bukan** acuan implementasi baru.
3. Setiap perubahan aturan bisnis, skema, atau endpoint wajib memperbarui kontrak aktif (`02`, `04`, `05`, `change-requests.md`) dalam perubahan yang sama.

## Pembaruan SPV — 15–16 Desember 2026

- [Penyelarasan desain dan kewajiban belum dibuat](PENYELARASAN-DESAIN-DAN-KEWAJIBAN-SPV-2026-12-15.md).
- [Akun, daftar laporan, dan pembatasan pemilik](REVISI-AKUN-LAPORAN-RIWAYAT-SPV-2026-12-15.md).
- Kontrak periode keuangan, metadata bukti, dan penyimpanan idempoten tersedia di [kontrak API](05-api-contract.md).
