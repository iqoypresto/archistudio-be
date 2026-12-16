# Cleanup upload dan cache PDF tanpa cron

Diperbarui 9 Desember 2026. Implementasi memerlukan migrasi `202612090001_upload_integrity`.

## Pemicu browser

`POST /api/v1/uploads/maintenance/cleanup` dipanggil terpisah setelah Dashboard Owner menampilkan data utama. Hanya OWNER, dengan cookie autentikasi dan CSRF yang sama dengan mutasi aplikasi lainnya. Tidak ada secret server yang dikirim ke browser. Error maintenance tidak menggagalkan Dashboard.

Lease/cooldown global disimpan di database selama 15 menit. Satu pemicu mengerjakan maksimal 5 file upload dengan deadline I/O 20 detik. Bila masih ada waktu, maksimal 2 artefak PDF kedaluwarsa dibersihkan. Lease per file/cache mencegah proses ganda lintas instance; proses yang mati dapat dipulihkan setelah lease usang.

## Aturan keselamatan

- Backend memilih kandidat dari registry, bukan ID yang diminta browser.
- Kandidat hanya file batal/kedaluwarsa/pending deletion yang tidak memiliki referensi bisnis.
- Lock sesi induk dan file, pemeriksaan ulang referensi, dan klaim DELETE_PENDING dilakukan sebelum penghapusan Drive.
- Trigger attachment/status menjaga seluruh modul: laporan SPV/SM, Drawing, Comms, dokumen, pengeluaran, dan pembayaran. Trigger penugasan berkoordinasi dengan lock finalisasi laporan.
- File ATTACHED/terikat laporan terkirim tidak dihapus meskipun sesi upload asal tua.
- Penghapusan memakai Drive file ID atau URI resumable terenkripsi dari registry, bukan nama atau penyapuan folder.
- Kegagalan Drive tetap pending untuk retry. Pembatalan eksplisit memakai service cleanup yang sama dan cakupan sesi sendiri.
- Sesi CLEANUP_PENDING baru menjadi CLEANED setelah seluruh file terkait DELETED. Metadata sesi selesai dapat dipangkas setelah 30 hari; file laporan tetap terikat dan dipertahankan.
- Cache PDF memiliki registry tersendiri dan lease. Isi cache tetap privat, dan sesi upload artefak dicatat sebelum byte dikirim agar kegagalan dapat dibersihkan.

## Jalur server-to-server lama

Route yang masih ada: `POST /api/v1/uploads/cleanup`, dengan `x-upload-cleanup-token`; bukan `/api/v1/reports/upload-sessions/cleanup`. Route lama menjalankan cleaner terbatas yang sama dan bukan alasan membuat cron baru. Browser Owner menggunakan endpoint maintenance ber-CSRF di atas.

Konfigurasi cron eksternal hosting belum diakses. Inventaris dan hentikan pemicu lama yang digantikan saat deployment. Tidak ada cron baru di repository. Tanpa kunjungan Owner/pembatalan eksplisit, cleanup dapat tertunda; ini konsekuensi desain tanpa scheduler yang disetujui sementara.

## Format dan kuota

Laporan SPV 1–15 foto JPG/JPEG/PNG/HEIC/HEIF pada pilihan baru. Maksimal sumber 5 MiB, 25 juta piksel, worker 15 detik, satu decoder aktif per instance dengan antrean maksimal 8; hasil JPEG maksimal 1 MiB dan sisi maksimum 1600 piksel, orientasi dinormalisasi dan transparansi diratakan putih. Foto historis WebP tetap ditangani oleh PDF. Aturan dokumen Comms/Word/Excel tetap terpisah.

Role Developer belum dibuat; usulan maintenance melalui role itu hanya bahan diskusi tim.
