# Penyelarasan mekanisme laporan SM dan SPV — 12 Desember 2026

Status: kode pada branch lokal `feat/site-manager-home-account` di BE dan FE. Belum commit/push/merge/deploy. Tidak ada instalasi package atau migrasi database aplikasi. Dokumen ini menggantikan keputusan editor string/SmartTextarea pada revisi sebelumnya.

## Permintaan dan hasil UI

- Isi Laporan kembali memakai editor Paragraf/Poin dan Tambah Poin, dengan kontrak bodyBlocks sebelumnya. SmartTextarea, Smart Enter serta tes fiturnya dihapus karena fitur dibatalkan pengguna; tidak membuang perubahan UI lain yang telah disetujui.
- SM rutin dan mendesak tetap satu halaman, dengan modal ringkasan sebelum pengiriman. SPV tetap tiga stepper.
- Judul/subjudul kedua form SM berada di tengah. Header Home tetap curve; header halaman lain hanya radius kecil.
- Kartu rutin hanya memuat Nama Project, Nama Area, dan Periode Pengerjaan. Batas waktu dihapus dari kartu ini; kebijakan deadline server dan informasi deadline pada daftar kewajiban tidak diubah.
- Keterangan foto opsional di UI dan API. Kosong/null/omitted dinormalisasi ke string kosong pada relasi foto SM; foto tetap wajib 1–20 dan caption yang diisi maksimum 500 karakter.
- Status foto membedakan Menyiapkan, Siap dikirim, Menunggu/Mengunggah, Terunggah, Gagal, dan Perlu dipilih ulang. Siap dikirim adalah file lokal yang selesai dipersiapkan; Terunggah memerlukan receipt penyelesaian dari server.
- Tombol Batal/Konfirmasi sama ukuran, di akhir form dan tidak sticky. Batal di header tetap dihapus. Ekspor PDF rutin/mendesak yang diminta sebelumnya tetap tersedia.

## Perbandingan mekanisme yang diperiksa

Sebelum penyelarasan, core uploader, storage dan validasi backend sudah dipakai bersama. Namun SM belum melakukan persiapan foto lokal seperti SPV, belum merekam ID sesi foto sampai upload selesai, belum menggunakan batch uploader yang sama, dan pembatalan sesi SM baru menandai DELETE_PENDING tanpa mencoba cleanup storage langsung.

Setelah penyelarasan, jalur berikut benar-benar memakai fungsi bersama:

| Tahap | Implementasi bersama |
| --- | --- |
| Baca metadata dan persiapan foto | `shared/lib/prepare-report-photo.ts`, `report-photo-exif.ts` |
| Kompresi, worker, deadline dan batas hasil | `shared/lib/prepare-report-image.ts`; opsi yang sama dengan SPV, tanpa library baru |
| Upload satu foto dan penggantian attempt | `shared/lib/report-photo-upload.ts::uploadReportPhotoFile`: batalkan attempt lama, catat receipt, kirim chunk, tunggu penyelesaian |
| Antrean dua worker, urutan foto, menunggu semua berhasil | `shared/lib/report-photo-upload.ts::uploadPhotoBatch` |
| API chunk/resume/complete/cancel | `core/api/upload.api.ts` yang sudah ada |
| Reservasi metadata file/sesi di DB | `UploadReservationRepository`, `UploadSessionRepository` |
| Drive session URI, chunk/offset, integritas file | service upload dan adapter storage existing |
| Normalisasi gambar dan penetapan READY | `UploadCompleteService`, `UploadImageRepository`, normalizer worker |
| Guard file saat finalisasi | fungsi lock/assertReadyFiles existing, pemeriksaan owner/target/assignment pada masing-masing konteks laporan |
| Cleanup setelah pembatalan | `DriveStorageCleanupService`, `UploadCleanerRepository`, dengan scope sesi/report yang telah diotorisasi |
| Animasi sukses | `shared/components/reports/ReportSuccessOverlay.tsx` dan konfigurasi APP_MOTION yang sama |

File lama SPV menjadi wrapper/re-export bila perlu; tidak membuat salinan mesin yang nantinya bisa berbeda sendiri. Workspace SM tetap memiliki komponen UI dan adapter domainnya sendiri. Konteks harian SPV, mingguan/mendesak SM, kebijakan penugasan, batas foto yang sudah disetujui, dan tabel relasi laporan masing-masing tetap berlaku. Penyamaan mekanisme tidak mengubah field bisnis SPV menjadi field bisnis SM.

## Urutan storage dan DB

1. Pilih foto: baca metadata, persiapkan/kompres secara lokal. Belum membuat laporan DB atau mengunggah bytes.
2. Konfirmasi final: validasi konteks dan buat/pulihkan sesi laporan, lalu reservasi StoredFile/DriveUploadSession.
3. Receipt sesi foto dicatat segera sebelum bytes dikirim, termasuk pada SM. Retry/pilih ulang dapat membatalkan attempt sebelumnya; ID tetap tersedia meskipun pengiriman gagal.
4. Kirim chunk dengan rekonsiliasi offset existing. Backend memeriksa metadata/signature, menormalisasi gambar di storage dan baru menetapkan READY.
5. Hanya file dengan receipt server yang menjadi Terunggah. Caption opsional tidak mengubah kesiapan bytes atau izin file.
6. Setelah semua foto selesai, submit metadata laporan dan relasi foto dalam transaksi DB. Worker tidak menjalankan I/O Drive di dalam transaksi penyimpanan laporan. Pengiriman ulang memakai sesi/ID stabil; kegagalan tidak boleh meninggalkan laporan dengan sebagian relasi foto.
7. Animasi sukses baru ditampilkan setelah penyimpanan dikonfirmasi; SM kemudian membuka detail laporan. Error/hasil tidak pasti memakai pemeriksaan status sebelum retry.
8. Pembatalan mengubah sesi/status file terlebih dahulu, lalu mencoba cleanup storage scoped seperti SPV. Jika storage gagal/batch belum selesai, file tetap pending untuk proses cleanup berikutnya; tidak mengklaim semua file sudah dihapus. File attached/FINALIZING/terkirim dilindungi guard cleaner.

Tambahan: masa sesi SM diperpanjang pada reservasi foto yang sah, sama seperti renewal sesi SPV. Callback, kompresi, upload dan navigasi sukses dibatasi generasi akun; logout/pergantian akun membatalkan pekerjaan lama.

## Kompatibilitas

API aktif kembali menerima bodyBlocks array. Detail/history Office dan SM mengikuti kontrak blok. Record/draft scalar yang mungkin dibuat saat mencoba editor yang dibatalkan tetap dibaca sebagai paragraf agar isinya tidak hilang. PDF mengubah blok menjadi teks hanya untuk rendering dokumen; tidak mengubah penyimpanan laporan menjadi string lagi.

## Hasil verifikasi

- FE: 114 tes / 30 suite lulus, termasuk tes SPV existing, receipt sebelum bytes, status siap/terunggah, retry attempt, draft, dan isolasi akun.
- BE: 223 tes / 51 file lulus, termasuk caption opsional rutin/mendesak, scope cleanup, perlindungan laporan terkirim, PDF dan kompatibilitas blok.
- Typecheck, typecheck scripts BE, lint, audit boundaries BE, build BE/FE lulus pada pemeriksaan akhir.
- PostgreSQL dummy terpisah: reservasi paralel maksimal 20, submit identik bersamaan hanya satu laporan, payload berbeda ditolak, cancel/submit race, cleaner tidak menghapus attached file, dan kandidat cleanup dibatasi report terkait.
- HTTP nyata dengan cookie/CSRF: submit caption omitted/null berhasil dan idempotent; cancel scoped tanpa foto selesai; PDF dan scope role/file tetap lulus.

Tes memakai database localhost disposable dan HTTP port acak yang ditutup kembali. Storage adapter diuji melalui tes existing dan fixture; bukan klaim upload/delete pada Google Drive operasional sudah dijalankan. Server FE/BE development tetap tidak dijalankan. Browser tetap tidak dipakai sesuai instruksi pengguna.

Uji manual: kompresi/preparasi pada perangkat, foto gagal/pilih ulang/retry satu foto, batal saat upload, koneksi putus, Drive aktual dan cleanup pending, animasi sukses/reduced motion, caption kosong tersimpan, serta SPV tetap tiga tahap dan SM satu halaman.
