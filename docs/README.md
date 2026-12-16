# Dokumentasi kerja tim — ArchiStudio

## Paket tim terbaru — 14 Desember 2026

Mulai dari [Serah terima Fields SM/SPV dan auth](SERAH-TERIMA-TIM-2026-12-14.md): ringkasan perubahan, cara mengambil `develop` FE/BE, migrasi/client Prisma, batas seed dan checklist smoke tim. Paket laporan terbaru: 159 tes FE, 281 tes BE (maxWorkers=4), typecheck dan lint terkait lulus. Build production paket laporan terbaru belum diulang. Rujukan perilaku aktif ada di PRD, desain sistem, kontrak API, UI dan development plan; bukti/checklist ada di panduan uji unggah existing. Catatan tanggal sebelumnya adalah checkpoint historis.


## Perubahan schema dan seed — 13 Desember 2026

Lihat [PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md](PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md) untuk keputusan terbaru. Lokasi per laporan harian dan ReportUnlock dikeluarkan dari source/schema target; lokasi proyek tetap ada. Seed baru melakukan reset tabel aplikasi secara eksplisit dan memakai username role. Generate, migrasi, seed, dan validasi constraint baru belum dijalankan serta menunggu persetujuan pengguna. Catatan lama di bawah bersifat historis bila bertentangan dengan perubahan ini.


## Implementasi SM — 10 Desember 2026

Paket SM telah diimplementasikan pada branch lokal `feat/site-manager-e2e` BE/FE. [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md) adalah sumber status terbaru: kode fitur, DTO/schema, tampilan berbasis prototipe dan bukti tes. Migrasi diuji pada PostgreSQL dummy lokal; belum diterapkan ke database aplikasi. Belum commit/push/deploy. Server FE/BE audit dihentikan atas permintaan pengguna.

[Rancangan awal](RANCANGAN-PERBAIKAN-SM-2026-12-10.md) dan [template XLSX dua sheet](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx) tetap tersimpan. Catatan baseline lama tentang XLSX/akses susulan yang belum diputuskan digantikan oleh delta SM ini; fakta dan gate SPV/Office lain tetap berlaku. Shared hanya disentuh untuk kebutuhan lintas modul yang disebutkan pada laporan implementasi.

Status terbaru 9 Desember 2026: paket perbaikan SPV telah diimplementasikan pada working tree `develop` BE dan FE, tanpa commit/push/deploy oleh agen. Kedua repo menyimpan kontrak, rancangan, hasil verifikasi, dan panduan manual di docs masing-masing. Uji manual SPV/SM akan dijalankan pengguna; hasil otomatis dan DB baca saja dipisahkan dari hasil browser.

| Dokumen aktif | Kegunaan |
| --- | --- |
| [00-project-config.md](00-project-config.md) | Cara menjalankan, batas repositori, dan keputusan teknis aktif. |
| [01-research-and-brief.md](01-research-and-brief.md) | Tujuan, aktor, keputusan pengguna, dan pertanyaan terbuka. |
| [02-prd.md](02-prd.md) | Kebutuhan serta status implementasi, termasuk gap. |
| [03-system-design.md](03-system-design.md) | Alur FE–BE, auth, RBAC, data, dan file. |
| [04-database-erd.md](04-database-erd.md) | Model Prisma, relasi utama, dan gate migrasi. |
| [05-api-contract.md](05-api-contract.md) | Namespace dan endpoint yang benar-benar dimount. |
| [06-ui-design.md](06-ui-design.md) | Route, layar, serta batas keputusan FE. |
| [07-development-plan.md](07-development-plan.md) | Status, backlog, dan gate verifikasi/rilis. |
| [AUDIT-E2E-2026-12-08.md](AUDIT-E2E-2026-12-08.md) | Bukti audit dan gap spesifikasi–kode. |
| [ARSITEKTUR-BE.md](ARSITEKTUR-BE.md) | Peta source BE saat ini. |

`architecture-revision/` berisi **rancangan dan salinan spesifikasi historis** saat perubahan disetujui. Dokumen itu mempertahankan jejak keputusan, tetapi bukan kontrak aktif bila bertentangan dengan `00`–`07` ini. Catatan implementasi dan hasil pembersihan juga merupakan laporan pada tanggal masing-masing, bukan pengganti kontrak aktif.

Koreksi setelah peninjauan pengguna: revisi laporan SPV yang muncul pada PRD lama **dibatalkan oleh tim**, bukan fitur tertinggal. Ekspor expense SPV tetap CSV; pengeluaran SM mendukung XLSX sesuai cakupan periode/filter. Lihat panduan serah terima terbaru. Dokumen aktif memuat aktor, aturan dan acceptance criteria, matriks role, model/constraint, route, layar serta rencana uji E2E yang lebih rinci daripada ringkasan audit awal.

Sumber kebenaran saat konflik: keputusan produk terbaru pengguna → source dan schema saat ini untuk fakta implementasi → dokumen aktif ini. Dokumen tidak membuat fitur yang belum ada menjadi tersedia. Perubahan bisnis harus memperbarui kode, test, kontrak dan kedua salinan docs dalam perubahan yang sama. File rahasia `.env` dan laporan audit mentah tidak dimasukkan ke docs.

## Paket perbaikan unggah/laporan aktif

| Dokumen | Isi |
| --- | --- |
| [Rancangan keputusan](RANCANGAN-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md) | Seluruh keputusan D-01–D-11 dan sembilan kelompok perbaikan. |
| [Implementasi dan bukti](IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md) | File/protokol, batas aktual, 164 tes BE/78 FE, tes PostgreSQL lokal, migrasi, kapasitas dan batas verifikasi. |
| [Uji manual tim](UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md) | UM-01–UM-15, semua belum dijalankan; persiapan, hasil yang diharapkan dan bukti yang perlu dicatat. |
| [Runbook cleanup](report-upload-cleanup.md) | POST Owner, cooldown/batch/lease, perlindungan referensi dan konsekuensi tanpa cron. |

Audit 8 Desember dan catatan implementasi arsitektur sebelumnya adalah snapshot historis. Untuk unggah/laporan, keputusan 9 Desember dan kontrak `00–07` yang diperbarui menggantikan kuota 10/cleanup terjadwal pada dokumen lama. Role Developer tetap hanya catatan diskusi tim.

## Paket SPV terbaru — 9 Desember 2026

Paket perubahan SPV pada branch `develop` mengikuti persetujuan terbaru. Baca [rancangan](RANCANGAN-PERBAIKAN-SPV-2026-12-09.md), [hasil implementasi/verifikasi](IMPLEMENTASI-PERBAIKAN-SPV-2026-12-09.md), dan [uji manual pengguna](UJI-MANUAL-SPV-2026-12-09.md). Bagian historis di atas mencatat branch/status pada saat ditulis.

Audit lanjutan: [Query SPV E2E dan keputusan Prisma/hybrid](AUDIT-QUERY-SPV-2026-12-09.md).

Revisi terbaru: [Persiapan bukti pengeluaran, modal dan redirect SPV](REVISI-BUKTI-PENGELUARAN-SPV-2026-12-09.md).

Revisi lanjutan: [Modal responsif dan validasi tanggal pengeluaran](REVISI-MODAL-DAN-TANGGAL-SPV-2026-12-09.md).

Terbaru: [Tanggal DD/MM/YYYY, Back perangkat dan 10 bukti SPV](IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md) — migrasi/backfill database terhubung sudah terverifikasi; uji manual tetap terpisah.

Status tim dan langkah deployment: [Catatan rilis SPV 9 Desember 2026](CATATAN-RILIS-SPV-2026-12-09.md).


SPV Keuangan 15 Desember 2026: endpoint periode berizin, detail dengan metadata bukti dan pengujian nama file sama dijelaskan pada [laporan FE/BE](../../fe/docs/REVISI-KEUANGAN-PAGINATION-LOADING-SPV-2026-12-15.md) dan kontrak API revisi terbaru. Tidak memerlukan migrasi database.


Perbaikan SPV terbaru: [timeout simpan pengeluaran dan batch dua worker](../../fe/docs/PERBAIKAN-TIMEOUT-SIMPAN-DAN-BATCH-KEUANGAN-SPV-2026-12-15.md). Bukti regresi mencakup commit lebih dari 5 detik, idempotensi 10 foto dan perubahan assignment selama lock. Tidak ada migrasi.
