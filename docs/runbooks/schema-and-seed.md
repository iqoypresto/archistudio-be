# Perbaikan schema, laporan harian, dan seed — 13 Desember 2026

## Status dan batas eksekusi

Perubahan source disiapkan pada branch `feat/site-manager-home-account` di atas perubahan lokal sebelumnya. Pengguna menyetujui implementasi dan kemudian mengganti strategi penyesuaian existing menjadi **reset seluruh tabel aplikasi dan mulai dari nol saat seed**. `prisma generate`, migrasi, dan seed **belum dijalankan** dan masing-masing menunggu persetujuan pengguna. Tidak ada commit/push atau perubahan database oleh pekerjaan ini.

Database existing dibaca lewat Prisma Client dengan transaksi READ ONLY. Snapshot pra-perubahan mencakup 32 tabel aplikasi, termasuk `report_unlocks` dan `daily_reports.location_text`, disimpan di `.local-backups/schema-audit-before-changes-2026-12-13-1797152686022.json` (diabaikan Git). SHA-256: `82dfa25a6a040c6475cf27814fd88fa413ff53987c3d17b53eadd4921c75d17b`. Snapshot berisi data privat dan hash autentikasi; jangan lampirkan ke PR atau publikasi. Snapshot data ini bukan pengganti backup PostgreSQL untuk pemulihan penuh schema/trigger/indeks.

## Perubahan produk dan schema target

- `DailyReport.locationText` dihapus dari form WORK/NO_WORK, draft tervalidasi, payload, DTO, response detail SPV/SM/Office dan template PDF harian/periodik. `Project.location` tetap menjadi lokasi proyek. Klien lama yang mengirim field tambahan akan dibersihkan oleh Zod.
- `ReportUnlock`, `User.reportUnlocks`, dan `Area.unlocks` dihapus dari schema target. Migrasi menolak penghapusan apabila tabel historis ternyata berisi data.
- `Expense.area` merujuk pasangan `(areaId, projectId)` ke `Area.(id, projectId)`, dengan composite unique/FK pada Prisma schema. Bukti utama `Expense.proofStoredFileId` tetap dipakai bersama `ExpenseProof`.
- Repository finalisasi unggah menolak status READY jika ID Drive belum ada/tidak berisi karakter selain spasi.
- Migrasi `20261213100000_report_cleanup_and_integrity` menambah CHECK `ready_needs_drive_id` dan `weekly_starts_monday` sebagai NOT VALID. CHECK tetap melindungi penulisan baru; data lama dibuang pada reset yang disetujui. Validasi seluruh isi dilakukan terpisah melalui `prisma/manual/validate-report-integrity.sql` setelah seed berhasil, dengan izin eksekusi tersendiri.
- `ReportStatus`, indeks existing, serta tabel operasional yang kosong tetap dipertahankan. Histori migrasi lama tidak diedit.

## Data existing sebagai acuan

Audit menemukan tujuh akun, empat proyek, lima area, 28 laporan SPV, lima laporan SM, sepuluh expense dan 39 metadata file. Dua belas file READY tanpa ID Drive semuanya berasal dari fixture lama. Tiga weekly bukan Senin; satu normalisasi tanggal akan bertabrakan dengan laporan yang sudah memiliki foto. Reset yang kemudian disetujui pengguna menggantikan rencana koreksi histori tersebut; tidak ada laporan lama yang digeser diam-diam.

Nama yang sudah disunting pengguna menjadi acuan dataset baru: Dayat, kode RK, Project Renovasi Kantor, Kamar Mandi Dalam, dan Villa Tropis Ubud. Dataset transaksi baru adalah isi seed, bukan klaim transaksi bisnis nyata. Nama `client_*`, label Demo Klien, dan file READY palsu tidak dibuat kembali.

## Seed baru

Entry point tetap `prisma/seed.ts`, dengan modul kecil di `prisma/seed/`. Perintah tanpa `--apply` hanya membaca data dan mencetak pratinjau. Tidak ada TRUNCATE, raw SQL pada runner seed, atau penghapusan file Drive.

| Isi | Jumlah target |
| --- | --- |
| Akun | 7: owner, admin, site_manager, supervisor, supervisor2, supervisor3, supervisor4 |
| Password | 12345678, hash bcrypt cost 12 |
| Proyek / area | 4 / 5 |
| Penugasan SPV / SM | 5 / 5, rentang lama berakhir H−1 sebelum rentang baru |
| Laporan harian / foto | 12 / 12, tidak ada laporan hari Minggu |
| Laporan SM / foto | 3 / 3: dua weekly Senin dan satu urgent bertanggal kejadian |
| Expense / bukti | 4 / 4, bukti utama = urutan 0; target file sesuai expense dan area |
| Agent / kontrak / pembayaran | 3 / 3 / 2, mencakup belum dibayar, cicilan, dan lunas |
| Freelance / catatan UNPAID | 2 / 2 |
| Catatan Owner / comms | 2 / 2 |
| Metadata file READY | 21, seluruhnya memerlukan aset dengan ID Drive yang lolos verifikasi |

Seed mengambil metadata aset READY ber-ID Drive dari DB sebelum reset atau manifest `--assets=<path>`. Dua belas foto harian, tiga foto laporan SM, empat bukti expense, dan dua bukti pembayaran dipilih tanpa menduplikasi ID file. Foto lapangan tersisa boleh dipakai untuk laporan SM; bukti keuangan tetap berasal dari kategori bukti keuangan yang sesuai. Metadata setiap aset diperiksa melalui Google Drive sebelum penghapusan data. Bukti yang kurang/duplikat/tidak dapat diverifikasi membatalkan proses sebelum reset.

Sesudah verifikasi aset, runner menyimpan snapshot seluruh 31 tabel schema target dan manifest aset di `.local-backups/seed-<timestamp>/`. Reset dilakukan dengan Prisma `deleteMany` berurutan menurut foreign key, kemudian pengisian dalam **satu transaksi Serializable**. Kegagalan transaksi membatalkan reset dan pengisian. Schema bawaan Supabase serta `_prisma_migrations` tidak disentuh. File Drive yang tidak lagi digunakan tidak dihapus oleh seed.

`--database` harus cocok fingerprint koneksi (termasuk tenant pooler), `--snapshot` harus cocok hasil baca terbaru, dan `SEED_REFERENCE_DATE` wajib ditetapkan untuk apply. Runner memeriksa ulang snapshot dalam transaksi sehingga perubahan setelah preview membatalkan reset. Hentikan writer/server aplikasi selama jendela reset; ini juga menghindari sesi lama atau request tersisa setelah akun dibuat ulang.

## Urutan yang menunggu persetujuan

1. Tinjau diff dan snapshot; minta persetujuan generate/migrasi. Perubahan nama/tipe pada client lama belum tersinkron.
2. Setelah diizinkan, jalankan dari BE: `npm run prisma:generate`, lalu `npm run prisma:migrate`. Migrasi memakai ledger existing; jangan membuat ulang atau mengedit migrasi lama. Pastikan pratinjau migrasi menunjukkan hanya migrasi 13 Desember yang baru.
3. Ulang typecheck penuh BE/FE dan tes sesudah generate. Typecheck BE sebelum generate masih melaporkan fixture tanpa `locationText` karena tipe client lama.
4. Setelah izin seed, tetapkan `SEED_REFERENCE_DATE=2026-12-13` (atau tanggal yang disepakati) dan jalankan `npm run prisma:seed` untuk preview. Ini belum menghapus data.
5. Tinjau fingerprint, hash snapshot, aset, dan jumlah target. Jalankan reset hanya dengan persetujuan pengguna untuk hasil preview tersebut:

```powershell
npm run prisma:seed -- --apply --reset --database=<fingerprint-preview> --snapshot=<hash-preview>
```

6. Sesudah seed berhasil, baca ulang integritas/jumlah record, validasi CHECK dengan SQL terpisah yang telah disiapkan setelah diizinkan, lalu uji UI dan file nyata. Jangan jalankan generate/migrate/seed/VALIDATE otomatis sebagai bagian tes.

Untuk mengulang reset dengan hasil yang sama, gunakan tanggal acuan yang sama, ambil preview baru dan hash snapshot baru. UUID logis dataset stabil. Pada database kosong, sediakan manifest aset dari backup sebelumnya; seed menolak mengarang file atau membuat metadata READY tanpa aset.

## Verifikasi source

Prisma validate lulus; pemeriksaan ini tidak melakukan generate/migrasi. BE 241/241 tes dan FE 120/120 tes lulus pada checkpoint pertama. Tes memakai DB unit terisolasi/mock dan tidak menjalankan reset pada DB operasional. Typecheck FE dan lint BE lulus. Typecheck penuh BE masih menunggu regenerasi client sesuai izin pengguna. Hasil build source/scripts, lint FE dan pemeriksaan tambahan dicatat di akhir pekerjaan.

Tes regresi mencakup pembuangan lokasi dari input/DTO/payload lama, penolakan READY tanpa ID Drive, username role, tanggal laporan yang valid dan pemilihan aset tanpa duplikasi. Uji constraint PostgreSQL, rollback reset nyata, validasi file Drive dan browser E2E tetap menunggu tahap eksekusi yang diizinkan.

Pemeriksaan tambahan: lima tes batas/reset seed lulus (Drive gagal dan snapshot berubah tidak pernah memanggil penghapusan; setiap model target tercakup dan child dihapus sebelum parent). Typecheck source BE memakai `tsconfig.build.json --noEmit`, typecheck scripts, lint BE/FE dan Prisma validate lulus. Typecheck penuh BE menunjukkan tepat sembilan lokasi error yang seluruhnya meminta `locationText` dari Prisma Client lama; tidak dilakukan generate untuk mengatasinya. Tidak ada reset database nyata atau validasi constraint yang dijalankan.

Checkpoint akhir: suite BE penuh 57 file / 246 tes lulus; sesudah penyelarasan format nomor `LH/KODEPROYEK/KODEAREA/YYYYMMDD`, delapan tes dataset lulus termasuk satu kasus tambahan (247 kasus BE telah diperiksa total). FE 120/120 lulus. Nomor seed menggunakan helper aplikasi, tidak menyusun format tersendiri. Tidak ada pengujian ulang yang menjalankan generate, migrasi atau seed operasional.
