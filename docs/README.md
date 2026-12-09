# Dokumentasi kerja tim — ArchiStudio

Status source 9 Desember 2026: perbaikan unggah/laporan berada di branch `fix/upload-report-hardening` pada BE dan FE, di atas baseline dokumentasi yang telah digabung ke develop. Kedua repo berdiri sendiri; kontrak `00–07` dan dokumen perbaikan disalin identik agar seluruh tim memperoleh keputusan yang sama. Belum merge/deploy; uji manual ditunda dan status migrasi operasional belum diverifikasi.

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

Koreksi setelah peninjauan pengguna: revisi laporan SPV yang muncul pada PRD lama **dibatalkan oleh tim**, bukan fitur tertinggal. Ekspor expense saat ini CSV. Dokumen aktif memuat aktor, aturan dan acceptance criteria, matriks role, model/constraint, route, layar serta rencana uji E2E yang lebih rinci daripada ringkasan audit awal.

Sumber kebenaran saat konflik: keputusan produk terbaru pengguna → source dan schema saat ini untuk fakta implementasi → dokumen aktif ini. Dokumen tidak membuat fitur yang belum ada menjadi tersedia. Perubahan bisnis harus memperbarui kode, test, kontrak dan kedua salinan docs dalam perubahan yang sama. File rahasia `.env` dan laporan audit mentah tidak dimasukkan ke docs.

## Paket perbaikan unggah/laporan aktif

| Dokumen | Isi |
| --- | --- |
| [Rancangan keputusan](RANCANGAN-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md) | Seluruh keputusan D-01–D-11 dan sembilan kelompok perbaikan. |
| [Implementasi dan bukti](IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md) | File/protokol, batas aktual, 164 tes BE/78 FE, tes PostgreSQL lokal, migrasi, kapasitas dan batas verifikasi. |
| [Uji manual tim](UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md) | UM-01–UM-15, semua belum dijalankan; persiapan, hasil yang diharapkan dan bukti yang perlu dicatat. |
| [Runbook cleanup](report-upload-cleanup.md) | POST Owner, cooldown/batch/lease, perlindungan referensi dan konsekuensi tanpa cron. |

Audit 8 Desember dan catatan implementasi arsitektur sebelumnya adalah snapshot historis. Untuk unggah/laporan, keputusan 9 Desember dan kontrak `00–07` yang diperbarui menggantikan kuota 10/cleanup terjadwal pada dokumen lama. Role Developer tetap hanya catatan diskusi tim.
