# Operasional folder Drive, worker, migrasi lokasi dan nama file

**Eksekusi pada database/Drive terkonfigurasi telah diizinkan dan dijalankan 18 Desember 2026.** Lihat [hasil aktual](../EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Gate pada panduan di bawah tetap berlaku untuk target/eksekusi baru.

Status: source tersedia pada `feat/storage-drive-folders-naming`. Generate, migration, aktivasi worker dan perubahan Drive belum dilakukan oleh agen. Perintah berikut adalah panduan operator setelah gate terkait disetujui.

## 1. Human gate yang belum dijalankan

Pengguna meminta Prisma generate dan migrate menunggu persetujuan di akhir implementasi. Jangan menjalankan worker/backend folder-aware pada DB lama: create project kini menulis job dalam transaksi dan upload baru membaca registry.

Setelah persetujuan, periksa seluruh migrasi pending pada target yang benar sebelum deploy; `migrate deploy` menerapkan semua migrasi pending, bukan hanya satu file baru. Jangan seed/reset sebagai langkah upgrade. SQL baru: `prisma/migrations/20261218180000_drive_folder_and_job/migration.sql`, berisi dua tabel dan enum teknis additive.

```powershell
# HANYA setelah persetujuan generate/migrate dan pemeriksaan target.
npm run prisma:generate
npm exec prisma migrate status
npm run prisma:migrate
```

Persetujuan schema tidak sekaligus mengizinkan pemindahan/rename file production. Preview dan jadwal apply ditinjau tersendiri.

## 2. Worker terpisah dari web API

```powershell
# Development/operator, setelah schema tersedia:
npm run storage:worker
# Sekali jalan: memproses maksimal satu job yang jatuh tempo.
npm run storage:drain

# Production: build lalu proses tersendiri di host yang mendukung Node persisten.
npm run build
npm run storage:worker:start
```

`storage:worker:start` menjalankan `node dist/src/storage-worker.js`. Jangan memasukkan worker ke request Express atau browser. Gunakan process supervisor/worker service dengan restart otomatis, environment BE yang sama, dan koneksi DB terbatas. Web dan worker memiliki pool terpisah; hitung kapasitas gabungannya sebelum memperbesar replica.

Default: satu job aktif per worker, kategori berurutan, budget job 45 detik, lease 120 detik, polling idle lima detik. Retry 5 detik/30 detik/2 menit/10 menit/maksimal 30 menit ditambah jitter. Delapan kegagalan sementara berturut-turut menjadi BLOCKED; konflik folder yang terkonfirmasi dapat langsung BLOCKED. SIGTERM/SIGINT membatalkan I/O, menyimpan retry dan menutup koneksi.

Jika API di hosting serverless, tempatkan worker di layanan proses persisten atau gunakan scheduler server-to-server yang menjalankan drain secara berkala. Penetapan host/restart/pemicu otomatis adalah gate deploy yang belum terverifikasi. Dashboard Owner tidak menjadi satu-satunya pemicu provisioning. Drain sekali jalan bukan daemon dan tidak menjanjikan seluruh antrean selesai dalam satu eksekusi.

## 3. Bootstrap sebelum menerima upload baru

Root kanonik harus khusus aplikasi dan dapat diakses akun OAuth Owner. Jangan memakai alias `root`. Tidak perlu folder ID tambahan di .env. Seluruh turunan di registry.

```powershell
npm run drive:folders -- --dry-run
npm run drive:folders -- --apply --root ROOT_ID_YANG_SUDAH_DIVERIFIKASI
npm run storage:worker
# Di terminal lain:
npm run drive:folders -- --status
```

Folder apply melakukan enqueue global/project; worker yang melakukan I/O Drive. Project aktif dan project historis yang terpetakan dari file READY ikut disiapkan. Global mencakup Projects, HR-Payments/Agent/Freelance, dan _Cache-PDF. Worker membuat folder project sebelum enam kategori. Jangan menerima upload project existing sampai foldernya lengkap.

API create project mengembalikan respons setelah transaksi project+job. Jika enqueue gagal, project ikut rollback. Bila Drive down setelah commit, project tetap ada dan worker mencoba kembali.

## 4. Status dan pemulihan

| Keadaan | Tindakan |
| --- | --- |
| PENDING/RETRY_WAIT | Pastikan worker aktif dan next_run_at akan diproses |
| RUNNING lama | Lease kedaluwarsa dapat diklaim worker baru; jangan mengubah token manual |
| BLOCKED | Periksa last_error_code, akses akun, root, duplikasi penanda, trash dan parent aktual |
| Nama project basi | `drive:folders --apply --sync-names --root ROOT_ID` lalu worker; command menyinkronkan struktur juga, bukan rename file massal |
| Registry hilang | Worker hanya mengadopsi folder berpenanda aplikasi+root+scope yang unik dan lolos metadata; tidak mengadopsi berdasarkan nama |
| Penanda sama lebih dari satu folder | Pekerjaan diblokir; operator memilih pemulihan berdasarkan arsip/DB, jangan hapus otomatis |
| Namespace root berbeda | Hentikan mutasi; koreksi konfigurasi atau rencanakan migrasi root eksplisit |

Sesudah akses/restore diperbaiki dan ditinjau operator:

```powershell
npm run drive:folders -- --apply --recheck-blocked --root ROOT_ID
```

Perintah ini mengembalikan registry BLOCKED menjadi PLANNED dan enqueue ulang. Worker tetap memakai ID yang sama serta memverifikasi ulang; tidak membuat pengganti ID secara diam-diam. Gunakan setelah pemeriksaan, bukan sebagai retry otomatis rutin. Folder trashed juga terdeteksi pada pemulihan registry.

## 5. Preview dan pemindahan file historis

```powershell
npm run drive:migrate-folders -- --dry-run
# Setelah preview diperiksa dan apply diizinkan:
npm run drive:migrate-folders -- --apply --root ROOT_ID --log C:\PATH\TERKONTROL\move-run.ndjson
npm run drive:verify-folders
```

- Dry-run hanya membaca dan menampilkan scope simbolis jika folder belum tersedia. `remainingToMove=0` bukan verifikasi parent aktual; selalu jalankan verify.
- Apply memerlukan registry tujuan READY; tidak membuat folder baru dari jalur migrasi file. Jalankan bootstrap/worker terlebih dahulu.
- Kandidat READY dengan driveFileId; UPLOADING/DELETE_PENDING/DELETED dan cache PDF lama tidak dipindah.
- UNMAPPED, CONFLICT, unexpectedLocation, trashed dan missingOrInaccessible dilaporkan untuk pemeriksaan. 404 bukan bukti pasti file terhapus.
- Satu maintenance apply per root dikunci lease yang diperpanjang. Maksimal tiga file paralel; tiap operasi dibatasi budget. Move tidak diulang dengan parent snapshot lama setelah timeout: rerun membaca metadata aktual.
- Intent NDJSON di-flush/fsync sebelum mutasi, lalu hasil dicatat. File log memuat nama/ID bisnis, simpan dengan akses terbatas dan backup terkontrol. Jangan memasukkan kredensial/session URI.
- Rerun memakai DB dan Drive aktual; file yang sudah pindah cukup sinkron DB. Update bersyarat yang kalah oleh cleaner/status baru tidak dipaksa.
- Exit 0 berarti hasil yang diterima pada mode tersebut; exit 2 berarti ada pekerjaan/temuan yang perlu ditinjau; exit 1 berarti command gagal. Preview dengan sisa pekerjaan bisa exit 2 secara normal.

## 6. Rename historis dipisahkan dari move

```powershell
npm run drive:rename-files -- --dry-run
# Setelah daftar nama lama -> baru disetujui:
npm run drive:rename-files -- --apply --root ROOT_ID --log C:\PATH\TERKONTROL\rename-run.ndjson
```

Rerun apply rename menggunakan log yang sama untuk memulihkan PATCH sukses sebelum acknowledgement DB. Nama manusiawi bersuffix yang sudah ada dilewati. Nama file historis tidak berubah otomatis ketika project/payee diedit. Metadata kurang lengkap dilewati; jangan mengarang tanggal/urutan.

UploadedAt/createdAt pada pembayaran diberi label Unggah. File di trash tidak direname. DB dan image intent diselaraskan dalam transaksi pendek sesudah PATCH; log mencatat sumber/tujuan. Jika baris terakhir NDJSON terpotong, inspeksi/pulihkan salinan log terlebih dahulu; parser sengaja gagal daripada mengabaikan intent.

## 7. Verifikasi setelah persetujuan

Unit/type/lint/boundaries/build dapat berjalan tanpa generate/migration; repo operasional baru memakai SQL berparameter dan tipe lokal. Validasi schema hanya membaca schema. Ini tidak membuktikan SQL concurrency di PostgreSQL atau akses Drive nyata.

`npm run test:storage-concurrency` disiapkan, tetapi **belum dijalankan karena membuat DB lokal dan menerapkan DDL fixture**. Setelah gate mengizinkan, set DRIVE_STORAGE_TEST_DATABASE_URL secara lokal ke DB khusus localhost bernama drive_storage_audit_...; jangan menyimpan kredensial di dokumen. Script menolak host/nama lain, membuat DB acak terpisah, menguji unique winner/claim/token/versi/rollback dan menghapus DB fixture miliknya.

Smoke Drive staging: generateIds, create ber-ID tetap, create ulang 409, metadata penanda/parent, pemindahan, retry, file trash, create project lalu tutup FE, worker selesai membuat tujuh folder, upload semua purpose, PDF dan cleaner. Gunakan akun/root staging terotorisasi, tidak menyalin token production untuk tes ini.

## 8. Rollback

Jangan rollback ke init yang selalu memakai root jika masih ada sesi subfolder yang belum diinisialisasi. Target rollback harus memahami StoredFile.driveFolderId dan retry READY yang aman. Hentikan worker bila diperlukan; job tetap tersimpan. Jangan drop schema/seed/reset atau pindahkan file balik otomatis. Pemulihan nama/parent menggunakan intent log setelah memeriksa status dan lokasi aktual; file yang sudah deleted/pending tidak dihidupkan kembali.

Backup sekarang hanya Owner melalui akun Google/email Owner. Role DEVELOPER, UI backup dan endpoint backup tidak dibuat dalam paket ini.
