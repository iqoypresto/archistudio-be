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
