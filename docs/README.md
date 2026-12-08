# Dokumentasi kerja tim — ArchiStudio

Status: disinkronkan dengan checkout `develop` BE `a4a8328` dan FE `57677bd` pada 8 Desember 2026. Kedua repositori berdiri sendiri; salinan `00`–`07` tersedia di masing-masing `docs/` agar tim yang hanya menarik satu repo tetap memperoleh konteks lintas sistem.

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
