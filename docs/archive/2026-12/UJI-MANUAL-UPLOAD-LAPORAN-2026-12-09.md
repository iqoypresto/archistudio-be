# Rencana uji manual unggah foto dan laporan

## Checklist terbaru laporan SM/SPV - 14 Desember 2026

1. Gunakan pasangan FE/BE develop terbaru; tidak perlu migrasi, seed atau instalasi baru untuk paket ini.
2. SM Rutin dan Mendesak: coba 1, 15 dan 20 foto; ringkasan langsung beralih ke layar penuh. Pastikan ukuran mengikuti file setelah kompresi dan sukses hanya sesudah respons server, bukan ketika progres byte selesai.
3. Periksa nama file akhir: RPT-kodeProyek-kodeArea-YYYYMMDD-PNN-suffix.jpg. Rutin memakai weekStart, Mendesak eventDate. Urutan mengikuti form/retry; foto pengganti mendapat suffix baru, foto lama/READY tidak diubah retroaktif.
4. Batal/Back ketika upload meminta konfirmasi; ketika saving pembatalan terkunci. Sukses memakai tema terang/animasi SM khusus; tombol selesai atau Back menuju daftar melalui replace. Back berikutnya tidak membuka form selesai. Buat laporan kedua dan periksa ID/draft tidak bercampur.
5. Coba Konfirmasi tanpa foto, lalu tambahkan foto valid: pesan validasi lama hilang. Bila server gagal menyimpan, ubah caption/foto dan pastikan error server tidak diam-diam hilang.
6. Putuskan koneksi saat finalisasi pada lingkungan uji. Aplikasi memeriksa hasil sebelum retry; OPEN mempertahankan foto READY, FINALIZING ditunggu, SUBMITTED menampilkan sukses. Jangan mengirim ulang sebelum status diketahui.
7. SPV: uji 1 dan 15 foto, status PENDING->ATTACHED/COMMITTED dan hasil respons normal; foto salah scope, belum READY, duplikat atau sudah dipakai ditolak. Error langkah foto hilang setelah pilihan valid. Sukses SPV tidak ikut direstyle.
8. Di lingkungan uji, gagalkan attachment sebelum commit dan pastikan laporan/status tidak tersimpan sebagian. Retry identik tidak membuat duplikat; payload berbeda dengan sesi yang selesai ditolak.

Bukti otomatis: 281 BE dan 159 FE lulus; uji browser memakai fixture, termasuk viewport 360/390/1440, reduced motion dan Lottie gagal. Backend full suite lulus dengan maxWorkers=4 tanpa melonggarkan timeout tes PDF.

Probe database nyata hanya SELECT dan lock sementara, tanpa INSERT/UPDATE/DELETE: validasi 1 foto 1079->544 ms dan 15 foto 5726->555 ms. Scope pemilik/target/area salah, status bukan READY dan kondisi sudah terkait menghasilkan nol foto eligible. Pengukuran hanya fase validasi; finalisasi penuh dengan penulisan masih memerlukan langkah manual di atas. Untuk mengulang probe dari repo BE gunakan `npx tsx scripts/measure-report-photo-validation.ts <reportId-sesi-OPEN>`; probe tidak membuat data uji baru dan mengambil maksimum 20 foto READY yang sudah ada. Timeout 15 detik hanya milik probe agar versi lama dapat diukur, bukan timeout aplikasi.

Tanggal: 9 Desember 2026. **Status semua skenario: belum dijalankan; pengguna akan menguji kemudian.** Tes otomatis tidak menggantikan daftar ini. Gunakan akun, proyek, area, database dan folder Drive uji. Jangan melakukan percobaan penghapusan pada file operasional.

## Prasyarat dan aktivasi

- Checkout pasangan BE/FE `fix/upload-report-hardening`. Install dari lockfile menggunakan `npm ci` pada masing-masing repo bila baru menarik perubahan.
- BE memerlukan worker_threads, sharp dan heic-decode sesuai platform deployment. Kredensial Drive dan kunci enkripsi hanya di BE; gunakan `.env.example` sebagai daftar konfigurasi, bukan kredensial produksi.
- Periksa `npm exec prisma migrate status` pada target yang dimaksud; bila ada migrasi tertunda, tinjau **semuanya**, termasuk migrasi UTC lama, sebelum `npm run prisma:generate` dan `npm run prisma:migrate`. `migrate deploy` menerapkan seluruh migrasi tertunda, bukan hanya migrasi upload terbaru. Jangan seed/reset database yang sudah dipakai.
- Deploy/jalankan BE dan FE sepasang setelah migrasi. Produksi memakai build terbaru: `npm run build`, lalu `npm run start` di masing-masing repo; lokal dapat memakai `npm run dev`.
- Siapkan Owner, Admin, SPV A/B dan SM; penugasan serta tanggal laporan harus sah. Catat versi/commit kedua repo dan status migrasi aktual. Penerapan migrasi operasional belum diverifikasi oleh agen.

## Skenario dan hasil yang diharapkan

| ID | Langkah | Hasil yang harus dibuktikan |
| --- | --- | --- |
| UM-01 | SPV unggah JPG/JPEG, PNG transparan, HEIC/HEIF iPhone yang valid | Completion berhasil dan file READY berupa JPEG; orientasi benar, transparansi putih, hasil maksimal 1 MiB/sisi 1600. HEIC sebelum konversi boleh memakai placeholder preview. |
| UM-02 | Pilih WebP baru, file non-gambar yang diubah ekstensi, MIME palsu, sumber >5 MiB, dan gambar >25 juta piksel | Format baru tidak sah ditolak. Request langsung tetap ditolak BE. File yang gagal tidak menjadi READY; pesan error terlihat dan pengguna dapat memilih ulang. PNG/JPEG dapat dikompresi FE lebih dahulu; untuk uji batas sumber BE gunakan request langsung pada lingkungan uji. |
| UM-03 | Pilih tepat 15 foto; coba foto ke-16 dan request upload/submit langsung yang berlebih atau ID/order duplikat | FE menjaga kuota; BE tidak membuat slot ke-16 dan menolak payload tidak sah. Submit sah menyimpan 15 foto dengan urutan benar. |
| UM-04 | Dua tab mengunggah ke sesi laporan sama; ulangi request init dengan requestId sama selama masih aktif | Kuota dihitung atomik. Reservasi request yang masih memenuhi syarat digunakan ulang; tidak menciptakan slot/file ganda. RequestId lama yang sudah selesai tidak dijamin menjadi init baru. |
| UM-05 | Putus jaringan saat chunk/complete; coba lanjutkan atau ulangi setelah koneksi pulih | Offset/status dapat direkonsiliasi; file tidak diterbitkan sebelum validasi selesai. READY berulang tidak menormalisasi ulang. Simulasi kegagalan DB sesudah PATCH Drive hanya di lingkungan uji terkontrol. |
| UM-06 | Hapus pilihan foto atau batalkan formulir sebelum kirim; coba submit/pembatalan bersaing | File terikat laporan terkirim tetap utuh; pembatalan sebelum commit melepaskan slot dan mengantrekan penghapusan. FINALIZING tidak dapat dibatalkan secara paksa. Cleanup dapat memerlukan batch berikutnya. |
| UM-07 | Selesaikan langkah 3, batalkan modal kirim, lalu kirim melalui modal | Tetap dua konfirmasi yang sudah ada. Batal modal tidak membuat laporan; kirim sah menghasilkan satu SUBMITTED. Tidak muncul revisi/approval/pembatalan laporan terkirim. |
| UM-08 | Buat isian dan upload, logout saat request berjalan, login akun lain; ulangi dengan dua tab | Isian/cache/URL privat dibersihkan, request upload lama dibatalkan, hasil async lama tidak mengisi akun baru; tab lain menerima logout. Request BE yang sudah terlanjur berjalan mungkin selesai, tetapi tidak boleh memulihkan data ke FE sesi baru. |
| UM-09 | SPV mencoba tanggal lebih baru sebelum kewajiban lama, lalu kirim yang tertua; periksa daftar dengan filter/paginasi | Urutan tertua ditegakkan BE, terlambat tetap boleh; count/halaman/filter dan kalender cocok dengan fixture data. Ubah assignment/proyek selama submit hanya pada staging terkontrol. |
| UM-10 | Role berizin membuka foto, ekspor pertama, ulangi ekspor sumber sama, lalu ekspor sumber/rentang berbeda | PDF lengkap, urutan/caption benar; ekspor berulang memakai artefak sumber sama. Preview FE tidak dianggap cache PDF backend. Tidak ada foto yang diam-diam dilewati ketika sumber gagal. |
| UM-11 | Ekspor histori WebP; uji file lama hilang/korup, rentang >128 foto dan beberapa ekspor bersamaan | WebP lama yang valid tetap diproses. File hilang/korup menghasilkan kegagalan jelas; batas ekspor ditolak dan beban bersaing dapat mendapat RATE_LIMITED/CONFLICT. Tidak ada hasil parsial yang dinyatakan lengkap. |
| UM-12 | Panggil file/PDF di luar scope dan endpoint maintenance sebagai Admin/SPV/SM atau tanpa CSRF | Izin ditolak sebelum file/cache dibuka. Maintenance hanya Owner dengan autentikasi + CSRF; browser tidak memakai secret cleanup server. |
| UM-13 | Buka Dashboard Owner dengan file batal/kedaluwarsa uji dan satu file terikat laporan, Drawing/Comms/dokumen/bukti pembayaran/expense | Data dashboard tampil tanpa menunggu maintenance. Maksimal lima upload dibersihkan, file terikat tetap ada. Panggilan dalam 15 menit dapat `skipped:true`. Pastikan ID tepat, bukan nama/folder. |
| UM-14 | Simulasikan Drive delete gagal, lalu pulihkan dan panggil maintenance sesudah cooldown | File tetap DELETE_PENDING dan bisa dicoba ulang; tidak menjadi CLEANED sebelum file terkait DELETED. Cache PDF kedaluwarsa dibersihkan maksimal dua per pemicu. |
| UM-15 | Coba alur SM 20 foto, Drawing, lampiran Comms PDF/Word/Excel dan dokumen lain | Kebijakan purpose terpisah tetap berlaku. Pembatasan format/15 foto SPV tidak diterapkan ke dokumen atau kuota SM. Gambar purpose lain juga melewati normalisasi bersama; cek kualitas sesuai kebutuhan modul. |

## Bukti dan tindak lanjut

Untuk setiap UM, catat: hasil lulus/gagal/belum diuji, waktu WIB, versi BE/FE, role, data uji, respons yang sudah disunting dari token, screenshot bila relevan, serta ID issue bila gagal. Jangan menyimpan cookie, OAuth token, URI resumable mentah atau kredensial.

Gate yang masih terbuka: seluruh UM di atas, smoke test Supabase Transaction Pooler/staging, kompatibilitas binary gambar pada host target, migrasi pada target aktual, serta inventaris cron eksternal. Tidak ada cron baru atau role Developer dalam implementasi ini. Cleanup tanpa scheduler dapat tertunda ketika Owner tidak membuka Dashboard. Hasil PostgreSQL lokal dan tes otomatis tersedia di [catatan implementasi](IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md).
