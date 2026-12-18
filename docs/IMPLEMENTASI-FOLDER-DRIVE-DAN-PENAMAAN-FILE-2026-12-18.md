# Implementasi lokal folder Drive dan penamaan file

**Pembaruan eksekusi 18 Desember 2026:** generate dan satu migrasi pending berhasil dijalankan setelah persetujuan pengguna. Seluruh 33 folder siap, 115 file dipindahkan dan 115 di-rename; verifikasi akhir bersih, dicatat pada [laporan eksekusi database dan Drive](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Bagian gate awal di bawah merupakan riwayat sebelum persetujuan. Worker persisten hosting dan role Developer tetap belum diaktifkan.

Tanggal: 18 Desember 2026. Branch BE: `feat/storage-drive-folders-naming`, dari `develop`. Perubahan dokumentasi rancangan dari sesi sebelumnya dibawa ke branch ini. FE tetap pada develop dan tidak diubah.

## Hasil kode

- Create project menyimpan Project dan job storage dalam satu transaksi DB; tidak memanggil Drive dan tidak menunggu penyiapan folder sebelum mengembalikan respons.
- Worker Node terpisah mengklaim job, menyiapkan Projects/folder project, kemudian enam kategori secara berurutan. Checkpoint registry, lease job, token dan versi permintaan melindungi pemulihan dan permintaan sync baru.
- Registry memakai ID Drive tetap. Saat registry hilang, pencarian hanya pada penanda aplikasi+root+scope; kandidat unik masih diverifikasi, termasuk trash/parent/versi. Nama kembar saja tidak diadopsi.
- Upload baru hanya membaca registry tujuh folder READY; tidak melakukan provisioning atau fallback root. Reuse requestId memakai record/nama/folder sesi yang sudah ada; init selalu meneruskan driveFolderId record pemenang.
- Nama file baru memakai label manusiawi, tanggal bisnis atau penanda Unggah, ekstensi MIME dan suffix belakang. Nama PDF dan header unduhan mendukung label baru secara aman.
- Completion ulang READY non-gambar mengembalikan receipt tersimpan, sehingga perpindahan parent tidak memicu penolakan/cleanup pada retry. Verifikasi penuh sebelum READY, auth/expiry, normalisasi dan cleaner existing tetap ada.
- Cache PDF ke _Cache-PDF yang telah disiapkan; kegagalan penulisan cache tidak menggagalkan PDF yang berhasil dibuat.
- CLI bootstrap/backfill/sync/status, migrasi lokasi, verifikasi metadata, dan rename historis terpisah. Apply memerlukan root eksplisit; mutasi file memerlukan NDJSON intent durable sebelum perubahan.

Role DEVELOPER, akun Developer, fitur backup, endpoint backup, dan UI backup tidak diimplementasikan. Dokumen role dari tahap perancangan tetap referensi tahap berikutnya.

## Skema yang ditulis, belum diterapkan

[SQL additive](../prisma/migrations/20261218180000_drive_folder_and_job/migration.sql) menambah DriveFolder/DriveStorageJob, enum teknis, constraint/index dan FK Project. Tidak ada tabel jurnal migrasi file. Schema Prisma diselaraskan, tetapi Prisma client belum di-generate.

Repository tabel baru memakai SQL berparameter dan tipe lokal, mengikuti pola runtime lease/PDF existing. Ini memungkinkan typecheck dan unit test memakai client existing tanpa melewati human gate generate. Bukan pengganti verifikasi SQL pada PostgreSQL.

Seed reset source mengenali dua tabel baru agar reset eksplisit di masa depan tetap mengikuti urutan FK. **Seed/reset tidak dijalankan.** Upgrade paket ini tidak memakai seed/reset; hentikan worker sebelum operasi reset yang memang disetujui terpisah.

## File dan modul utama

| Area | Source |
| --- | --- |
| Registry/status/read DB | `src/core/storage/drive-folder.repository.ts`, `drive-folder-read.service.ts`, `drive-folder.constants.ts` |
| ID, metadata, parent, error | `drive-folder.adapter.ts`, `drive-parent.adapter.ts`, `drive-error.ts`, `drive-folder-failure.service.ts` pada core/storage |
| Ensure dan worker | `src/shared/storage/drive-folder-ensure.service.ts`, `drive-storage-job.repository.ts`, `drive-storage-job.service.ts`, `src/storage-worker.ts` |
| Atomic project enqueue | `src/shared/projects/project.repository.ts` |
| Upload/retry/nama | `src/shared/uploads/upload.service.ts`, `upload-init.service.ts`, `upload-target.service.ts`, `upload-file-name.helper.ts` dan resolver/repository terkait |
| PDF | `src/core/pdf/pdf-artifact.service.ts`, helper/service/controller pada `src/workspaces/office/pdf-export`, `src/core/http/content-disposition.ts` |
| Migrasi historis | Repository/context/move/rename pada `src/shared/storage` dan `scripts/drive-migration` |
| CLI | `scripts/drive-folders.ts`, `migrate-drive-folders.ts`, `verify-drive-folders.ts`, `rename-drive-files.ts` |

Folder read repository berada di core agar PDF cache dapat memakainya tanpa core mengimpor shared. Orkestrasi project/job tetap shared. Tidak menambah dependency eksternal atau env frontend.

## Pengujian dan batas bukti

Hasil final pemeriksaan dicatat setelah verifikasi akhir pada akhir dokumen ini. Tes mencakup identitas folder paralel/crash, recovery registry, parent/trash mismatch, urutan worker, kesiapan upload, reuse sesi, receipt READY, pemetaan setiap relasi bisnis, move/rename rerun, perubahan status, NDJSON serial, dan nama/header baru.

`scripts/verify-drive-storage-concurrency.ts` disiapkan untuk PostgreSQL localhost disposable, menguji constraint winner, claim serentak, token usang, requestedVersion dan rollback. Script **belum dijalankan** karena membuat DB/DDL fixture, sesuai human gate. E2E staging Drive dan penetapan host worker juga belum dilakukan.

## Hal yang menunggu persetujuan/aktivasi

1. Prisma generate dan migrasi DB, sesuai instruksi pengguna. Jangan menjalankan API baru terhadap skema lama.
2. Pemeriksaan seluruh migration pending dan DB target sebelum migrate deploy. Perintah deploy menerapkan seluruh pending, bukan hanya migration baru.
3. Penetapan proses worker dengan restart otomatis atau scheduler drain yang andal. Entry point tersedia, hosting belum diaktifkan.
4. Bootstrap global + backfill project existing, lalu worker sampai folder siap sebelum cutover upload.
5. Smoke staging Drive, preview migrasi data nyata, dan persetujuan apply lokasi/rename terpisah.

Tidak melakukan git add/commit/push/deploy, generate/migrate/seed, aktivasi worker, atau mutasi Drive dalam pengerjaan kode ini.

Panduan lengkap: [runbook operator](runbooks/drive-folders-and-naming.md). Rancangan: [folder dan penamaan](RANCANGAN-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md).

## Hasil verifikasi lokal

- Seluruh suite Vitest: **86 file, 426 tes lulus**, tanpa kegagalan pada run akhir.
- Typecheck source/tests dan typecheck scripts: lulus dengan Prisma client existing, tanpa generate.
- ESLint, audit boundaries core/shared/workspaces, dan build web/worker: lulus setelah koreksi temuan lint.
- `prisma validate`: schema valid. Perintah ini tidak melakukan generate atau migrate.
- `git diff --check`, batas file kode <=200 baris, dan tautan dokumen baru: diperiksa.
- FE tidak diubah; belum melakukan smoke browser/Drive nyata, belum menjalankan verifikasi PostgreSQL disposable, belum menerapkan SQL ke DB aplikasi.

Build menghasilkan entrypoint `dist/src/storage-worker.js`; menjalankan build tidak mengaktifkan worker. Persetujuan yang diminta berikutnya tetap generate/migrate dan pemeriksaan target/pending, bukan otomatis izin apply file Drive atau fitur backup.

## Gate dan operasi lanjutan telah disetujui

Generate/migrate dan pemindahan/rename Drive telah dijalankan dengan hasil bersih. Riwayat gate awal di atas dipertahankan; hasil terbaru terdapat pada [laporan eksekusi](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Worker persisten hosting belum diaktifkan dan deployment aplikasi bukan bagian eksekusi ini.
