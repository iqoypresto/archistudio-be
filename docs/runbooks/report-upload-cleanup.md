# Cleanup upload dan cache PDF tanpa cron

Diperbarui 18 Desember 2026. Implementasi memerlukan migrasi `202612090001_upload_integrity` dan `20261218120000_expense_proofs_integrity`.

## Pemicu browser

`POST /api/v1/uploads/maintenance/cleanup` dipanggil terpisah setelah Dashboard Owner menampilkan data utama. Hanya OWNER, dengan cookie autentikasi dan CSRF yang sama dengan mutasi aplikasi lainnya. Tidak ada secret server yang dikirim ke browser. Error maintenance tidak menggagalkan Dashboard.

Lease/cooldown global disimpan di database selama 15 menit. Dalam satu kali jalan, [DriveStorageCleanupService](../../src/shared/uploads/drive-storage-cleanup.service.ts) memproses kandidat secara **loop sampai habis** dalam kelompok kecil (maksimal **3 file paralel** per batch) hingga batas atas **100 file upload** atau batas waktu **20 detik** tercapai. Bila masih ada waktu, maksimal **2 artefak PDF** kedaluwarsa dibersihkan (parameter `maxPdfArtifacts` dapat diatur). Lease per file/cache mencegah proses ganda lintas instance; proses yang mati dapat dipulihkan setelah lease usang.

## Pembatalan laporan & penggantian lampiran langsung

- **Tombol Batal Supervisor & Site Manager:** `ReportUploadSessionService.cancel` menggunakan batas atas **15 foto** dan `ManagerContextService.cancel` menggunakan batas atas **20 foto** dengan batas waktu **8 detik** (`timeoutMs: 8_000`) pada cakupan sesi yang dibatalkan saja, sehingga seluruh foto sesi dibersihkan sekaligus dalam batch paralel kecil.
- **Penggantian / pelepasan lampiran Comms & bukti bayar Freelance:** `CommsService.updateEntry` dan `PaymentService.updateRecord` menandai file lama `DELETE_PENDING` secara atomik di dalam transaksi DB saat referensi diganti/dilepas, lalu setelah transaksi commit memanggil `DriveStorageCleanupService.cleanupStoredFile` dengan batas waktu **5 detik** (`timeoutMs: 5_000`).
- Jika penghapusan Drive gagal atau melewati batas waktu pada jalur yang ditunggu pengguna, permintaan pengguna tetap berhasil dan file tetap berstatus `DELETE_PENDING` untuk dibersihkan pada maintenance berikutnya.

## Aturan keselamatan

- Backend memilih kandidat dari registry, bukan ID yang diminta browser.
- Kandidat hanya file batal/kedaluwarsa/pending deletion yang tidak memiliki referensi bisnis.
- Lock sesi induk dan file, pemeriksaan ulang referensi (`hasAnyDomainReference`, termasuk `expenses.proofStoredFileId` dan `expense_proofs`), dan klaim `DELETE_PENDING` dilakukan sebelum penghapusan Drive.
- File yang sudah tidak ada di Google Drive (`404` / `410`) dianggap berhasil dibersihkan dan ditandai `DELETED`.
- Jika satu file gagal dihapus di Drive, loop tetap melanjutkan kandidat berikutnya; file yang gagal tetap `DELETE_PENDING` dan tergeser ke belakang antrean `updatedAt`.
- Trigger attachment/status menjaga seluruh modul: laporan SPV/SM, Drawing, Comms, dokumen, pengeluaran (`expenses` & `expense_proofs`), dan pembayaran. Trigger penugasan berkoordinasi dengan lock finalisasi laporan.
- File `ATTACHED`/terikat laporan terkirim tidak dihapus meskipun sesi upload asal tua.
- Penghapusan memakai Drive file ID atau URI resumable terenkripsi dari registry, bukan nama atau penyapuan folder.
- Sesi `CLEANUP_PENDING` baru menjadi `CLEANED` setelah seluruh file terkait `DELETED`. Metadata sesi selesai dapat dipangkas setelah 30 hari; file laporan tetap terikat dan dipertahankan.
- Cache PDF memiliki registry tersendiri dan lease. Isi cache tetap privat, dan sesi upload artefak dicatat sebelum byte dikirim agar kegagalan dapat dibersihkan.

## Jalur server-to-server lama

Route yang masih ada: `POST /api/v1/uploads/cleanup`, dengan `x-upload-cleanup-token`; bukan `/api/v1/reports/upload-sessions/cleanup`. Route ini menjalankan cleaner loop yang sama dan belum dipasang cron otomatis di repository selama backend belum pindah ke Railway.

## Format dan kuota

Laporan SPV 1–15 foto JPG/JPEG/PNG/HEIC/HEIF pada pilihan baru. Maksimal sumber 5 MiB, 25 juta piksel, worker 15 detik, satu decoder aktif per instance dengan antrean maksimal 8; hasil JPEG maksimal 1 MiB dan sisi maksimum 1600 piksel, orientasi dinormalisasi dan transparansi diratakan putih. Foto historis WebP tetap ditangani oleh PDF. Aturan dokumen Comms/Word/Excel tetap terpisah.
