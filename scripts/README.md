# Scripts development BE

Folder ini tetap disimpan di Git untuk kebutuhan development. Server tidak menjalankannya otomatis.

| Script | Fungsi | Efek jika dijalankan |
| --- | --- | --- |
| `clean-build.cjs` | Membersihkan output sebelum build | Menghapus hanya folder `be/dist`; menolak target symbolic link. |
| `check-boundaries.cjs` | Memeriksa batas impor core/shared/workspaces | Membaca source. |
| `create-drive-folder.ts` | Setup folder aplikasi Drive | Dapat membuat folder di Google Drive. |
| `cookie-smoke-client.ts` | Klien cookie/CSRF untuk pengujian | Helper; request dilakukan oleh pemanggil. |
| `remediation-api-smoke.ts` | Memeriksa login/logout/rate limit | Membuat/mencabut sesi dan memicu pencatatan rate limit. |
| `remediation-dashboard-smoke.ts` | Memeriksa dashboard lewat API | Membuat/mencabut sesi uji. |
| `remediation-db-smoke.ts` | Memeriksa query repository | Membaca DB dan memperbarui bucket rate limit uji. |
| `remediation-payment-smoke.ts` | Memeriksa idempotensi pembayaran | Membuat data pembayaran uji dan membersihkannya. |

Jalankan perintah dari direktori `be`. `npm run typecheck:scripts` dan `npm run lint` hanya memeriksa kode; tidak menjalankan skrip smoke atau mengubah DB.

Wrapper yang mengganti password akun Site Manager untuk audit telah dihapus. Pengujian SM berikutnya harus memakai akun uji yang memang disiapkan.

Sebelum production: tinjau kredensial/default pengujian, script yang menulis DB, isi deployment dan kebutuhan akses. Pembersihan source ini tidak menyatakan aplikasi siap production. Tidak ada script smoke, seed, migrasi atau setup Drive yang dijalankan selama pembersihan.

## Verifikasi konkurensi upload/laporan

`verify-upload-concurrency.ts` dengan helper `upload-concurrency-lock-check.ts` hanya untuk PostgreSQL lokal uji. Script mensyaratkan `UPLOAD_TEST_DATABASE_URL` ber-host localhost/127.0.0.1 dan nama database `upload_audit_*`; akun uji harus boleh CREATE/DROP DATABASE. Script membuat database anak acak, membentuk schema Prisma lalu menerapkan fungsi/trigger integritas dari migrasi upload, menjalankan race dan fixture historis, serta menjatuhkan database anak di finally. Tidak memuat URL operasional dari `.env` dan tidak mengakses Drive. Jika proses dimatikan paksa, operator perlu memeriksa sisa database anak pada instance uji.

Contoh PowerShell dari folder BE, setelah menyediakan PostgreSQL lokal sementara sendiri:

```powershell
$env:UPLOAD_TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/upload_audit_manual'
node --import tsx scripts/verify-upload-concurrency.ts
Remove-Item Env:UPLOAD_TEST_DATABASE_URL
```

URL ini hanya contoh instance uji. Server sementara milik agen sudah dihentikan/dihapus; script tidak memulai server PostgreSQL dan tidak menguji seluruh riwayat migrasi operasional. Jalankan hanya setelah izin operasi database uji tersedia. Hasil checkpoint: 16 reservasi menghasilkan 15 sukses, submit/cancel dan attachment/delete aman, scope lock serta query pada 999 histori terverifikasi. Bukti rinci ada pada [implementasi](../docs/archive/2026-12/IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md).

## Seed setelah audit schema — 13 Desember 2026

Seed lama yang mereset dengan TRUNCATE dan menghapus Drive telah diganti. Entry point `prisma/seed.ts` sekarang preview secara default; apply/reset terpisah dengan fingerprint dan hash snapshot. Username memakai role, password 12345678 disimpan bcrypt. Lihat [panduan dan batas persetujuan](../docs/runbooks/schema-and-seed.md). Generate/migrasi/seed belum dijalankan.
