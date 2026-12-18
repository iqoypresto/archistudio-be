# Eksekusi database dan penataan Google Drive — 18 Desember 2026

Status: **selesai**. Generate, migrasi database, penyiapan folder, pemindahan 115 file dan rename 115 file berhasil. Verifikasi Drive dan audit akhir bersih.

## Otorisasi dan target

Pengguna menyetujui generate/migrate setelah pemeriksaan target/pending, serta pemindahan dan rename file Drive. Persetujuan tersebut menggantikan gate tunggu dari tahap implementasi; tidak mencakup role DEVELOPER atau fitur backup aplikasi.

- Branch: `feat/storage-drive-folders-naming`.
- Supabase: `aws-0-ap-southeast-1.pooler.supabase.com`, database `postgres`, schema `public`.
- Runtime memakai port 6543; migrasi memakai port 5432. Host, database dan identitas user runtime/direct cocok, tanpa mempublikasikan credential.
- Root: [ArchiStudio Private Files](https://drive.google.com/drive/folders/1hKoiqLc3p2pWnEhnOiL45c0UEeS9Cple), dapat diakses dan memiliki kemampuan membuat anak folder; root tidak trashed.

## Pemeriksaan dan perubahan database

- 25 migrasi lokal; sebelum eksekusi 24 sudah terpasang, hanya `20261218180000_drive_folder_and_job` pending.
- Tidak ada migrasi gagal atau perubahan isi SQL migrasi terpasang. Dua puluh checksum berbeda hanya karena CRLF/LF dan cocok setelah normalisasi; file migrasi lama tidak diubah.
- Prisma Client 6.19.3 berhasil di-generate.
- `prisma migrate deploy` berhasil menerapkan satu migrasi additive: registry `drive_folders`, antrean `drive_storage_jobs`, enum, indeks dan FK.
- Tidak melakukan seed/reset/drop database, perubahan role, commit/push atau deployment aplikasi.

Snapshot metadata sebelum perubahan: 150 StoredFile, terdiri dari 115 READY dan 35 DELETED. Snapshot metadata dan riwayat migration disimpan lokal di `.local-backups/drive-rollout-2026-12-18T12-03-03-391Z/`, yang diabaikan Git. Snapshot ini bukan dump database penuh.

## Folder dan pemindahan

- Preview menemukan empat project.
- Bootstrap dan backfill menghasilkan lima job DONE, tanpa job tersisa pada akhir drain.
- 33 folder READY: lima global dan empat struktur project x tujuh folder.
- Preview pemindahan: 115 remainingToMove, tanpa UNMAPPED/CONFLICT.
- Apply pemindahan: **115 moved**, tanpa kegagalan pada ringkasan.
- Kategori: 69 REPORT_PHOTO, 34 SITE_MANAGER_REPORT_PHOTO, 8 EXPENSE_PROOF, 4 PAYMENT_PROOF.
- 35 record DELETED tidak disentuh. Cache PDF lama tidak dipindah; mengikuti TTL/cleaner existing.
- Metadata lokasi asal/tujuan dicatat durable pada `move-journal.ndjson`; hasil per file pada `move-results.ndjson` dalam direktori privat yang sama.

## Penamaan historis

Preview menghasilkan 115 nama baru yang dapat dibentuk dari metadata bisnis. Koreksi sebelum apply: posisi foto SPV/SM di DB dimulai dari nol, sehingga nama pengguna memakai posisi + 1; laporan SM urgent memakai eventDate laporan yang tersimpan, tidak bergantung pada keberadaan sesi upload lama. Dua skenario regresi ditambahkan dan tes terkait lulus.

Contoh preview:

```text
RPT-RK-A-20261210-P03-D64800.jpg
→ 10 Des 2026 - RK - Area A - Laporan SPV - Foto 03 - 04827F.jpg

1000165028.jpg
→ Minggu 19 Okt 2026 - RUK26 - Area A - Laporan SM - Foto 03 - 1285E1.jpg
```

Apply memakai `rename-journal.ndjson` terpisah. Hasil: **115 renamed**, tanpa kegagalan. Nama dan lokasi berubah melalui metadata Drive; ID file dipertahankan, tanpa pengubahan media.

## Batas aktivasi

Worker backfill dijalankan terbatas hingga antrean selesai. Proses worker persisten pada hosting aplikasi belum dikonfigurasi/dideploy dalam eksekusi ini. Untuk project baru di kemudian hari, host harus menjalankan `storage:worker:start` dengan restart otomatis atau scheduler drain yang andal. Browser tidak menjadi pemicu provisioning.

Source FE tidak diubah. Hak akses Drive tidak ditambah/dibagikan. Role DEVELOPER dan fitur backup tetap terpisah.

## Verifikasi akhir

| Pemeriksaan | Hasil aktual |
| --- | --- |
| Prisma migrate status | 25 migrasi; database up to date, tanpa pending |
| Folder registry | 33 READY |
| Pekerjaan backfill | 5 DONE, tidak ada job tersisa |
| Apply pemindahan | 115 moved, tanpa gagal/konflik |
| Apply rename | 115 renamed, tanpa gagal |
| Drive setelah pemindahan | issues kosong |
| Drive setelah rename | issues kosong: nama/parent aktual dan registry sesuai |
| StoredFile sebelum/sesudah | 150 / 150; tidak ada record tambahan atau hilang |
| Perubahan lokasi/nama | Masing-masing 115 record |
| Field stabil | Tidak ada perubahan ID Drive, purpose, target bisnis, MIME, ukuran, status, uploadedAt atau createdAt |
| Record DELETED | Seluruh 35 tetap tidak tersentuh |
| READY masih di root | 0 |
| Sampel unduhan | 4 kategori; ukuran, MD5, nama dan parent semuanya cocok |
| Regresi setelah generate dan koreksi historis | 426 tes lulus pada 86 file |
| Statis | Typecheck source/scripts, lint dan build lulus |

Sampel download melalui adapter storage backend: REPORT_PHOTO 120438 byte, SITE_MANAGER_REPORT_PHOTO 79246 byte, EXPENSE_PROOF 105946 byte, PAYMENT_PROOF 148971 byte. Ini bukti akses/ukuran/checksum sampel, bukan klaim E2E browser atau verifikasi hash seluruh 115 media.

Artefak privat pada direktori snapshot yang disebutkan di atas: `preflight.json`, `stored-files-before.json`, `migration-history-before.json`, `folders-preview.ndjson`, `folders-enqueued.ndjson`, `folders-worker.log`, `move-preview.ndjson`, `move-journal.ndjson`, `move-results.ndjson`, `verify-after-move.ndjson`, `rename-preview.ndjson`, `rename-journal.ndjson`, `rename-results.ndjson`, `verify-final.ndjson`, `stored-files-after.json`, dan `final-audit.json`. Jurnal mencatat intent sebelum PATCH dan hasil sesudahnya. Data mentah ini diabaikan Git dan tidak dipublikasikan sebagai dokumen bersama.

Utilitas operasional tambahan: `scripts/inspect-storage-target.ts` untuk identitas/checksum dan snapshot awal; `scripts/process-storage-queue.ts` untuk drain terbatas; `scripts/audit-drive-rollout.ts` untuk audit read-only dan sampel download. Tidak ada proses task yang dibiarkan berjalan setelah selesai.
