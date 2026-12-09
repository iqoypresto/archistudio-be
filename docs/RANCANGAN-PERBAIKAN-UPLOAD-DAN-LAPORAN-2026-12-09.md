# Rancangan Perbaikan Upload Foto dan Laporan

Tanggal checkpoint: **9 Desember 2026, Asia/Jakarta**.

Status: **rancangan disetujui; implementasi kode dan pengujian lokal selesai. Aktivasi operasional memerlukan migrasi database**.

Dokumen ini menyimpan keputusan dan rincian rancangan asli. Hasil implementasi, batas teknis aktual, bukti pengujian, dan langkah aktivasi dicatat dalam [catatan implementasi](IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md). Pernyataan rencana di bagian berikut dipertahankan sebagai jejak keputusan; catatan implementasi menjelaskan realisasinya. Perubahan belum di-deploy ke aplikasi operasional.

## 1. Ringkasan keputusan yang sudah disetujui

| ID | Keputusan final pembahasan |
| --- | --- |
| D-01 | Laporan harian SPV yang terkirim tidak dapat direvisi atau dibatalkan. Pertahankan dua konfirmasi yang sudah dirancang: ringkasan langkah 3 dan modal konfirmasi pengiriman. Tidak menambah konfirmasi baru. |
| D-02 | Pembatalan berlaku untuk pilihan foto/upload/formulir sebelum laporan tersimpan. Finalisasi, pembatalan, dan cleanup harus berkoordinasi secara atomik. |
| D-03 | Format pilihan foto baru: JPG/JPEG, PNG, HEIC/HEIF. WebP tidak diterima sebagai pilihan baru. HEIC/HEIF dinormalisasi menjadi JPEG. Foto WebP historis tetap perlu kompatibilitas. |
| D-04 | Kesiapan gambar diperiksa sebelum file menjadi READY, memakai penyelesaian upload yang sudah ada; tidak menambah request validasi pada setiap langkah formulir. |
| D-05 | Batas laporan harian SPV naik dari 10 menjadi **15 foto**. Penegakan FE, BE, kuota atomik, pengujian, dokumentasi, dan PDF harus konsisten. |
| D-06 | Logout membersihkan isian sementara, cache privat, URL gambar lokal, request aktif, dan state pengguna melalui mekanisme terpusat. Pembersihan juga berlaku ketika sesi diketahui tidak valid dan disampaikan ke tab lain. |
| D-07 | Target transaksi: transaksi DB singkat dengan row lock, unique constraint, conditional update, serta urutan lock bersama. Jangan menurunkan isolasi sebelum invariant dan uji konkurensi terbukti. Selama Serializable masih dipakai, tambahkan retry terbatas P2034. |
| D-08 | PDF tetap dibuat backend; gunakan gambar ternormalisasi, antrean unduhan global terbatas, deadline menyeluruh, dan cache hasil PDF dengan identitas sumber/template yang benar. |
| D-09 | Optimasi query mencakup kolom, jumlah baris, rentang tanggal, filter, paginasi database, pengurangan pembacaan berulang, dan indeks berbasis pengukuran. |
| D-10 | Cleanup tanpa cron untuk sementara: request POST terpisah dipicu setelah Dashboard Owner tampil, dibatasi cooldown, lease, batch, dan waktu. Kegagalan cleanup tidak menghambat Dashboard. |
| D-11 | Gagasan role Developer dengan fitur maintenance/cleanup hanya **catatan diskusi tim**, bukan scope implementasi yang disetujui. Jangan membuat role atau memperluas hak akses tersebut sekarang. |

## 2. Cakupan dan pemilik fitur

### 2.1 Pemisahan modul berdasarkan kode saat audit

| Modul | Pembuat/pengunggah | Format saat audit | Keterangan |
| --- | --- | --- | --- |
| Laporan harian SPV | SUPERVISOR sesuai penugasan area | JPEG, PNG, WebP; 1–10 foto | Fokus utama audit dan rancangan; target baru 1–15 foto dan format D-03. |
| Laporan SM | SITE_MANAGER sesuai penugasan | JPEG, PNG, WebP; 1–20 foto | Mingguan atau urgent; data dan transaksi tersendiri. Batas 20 tidak otomatis diubah menjadi 15. |
| Drawing In/Out | OWNER | JPEG, PNG, WebP | Kode saat audit memperlakukan Drawing sebagai gambar; tidak menerima PDF atau CAD. |
| Comms In/Out | OWNER/ADMIN | PDF, Word, Excel | Lampiran komunikasi proyek. Aturan dokumen tidak diganti menjadi aturan foto. |
| Dokumen Keluar | OWNER | PDF, Word, Excel | Dokumen berdasarkan kategori proyek. |
| Bukti pengeluaran | SUPERVISOR sesuai penugasan | JPEG, PNG | Purpose tersendiri. |
| Bukti pembayaran | OWNER melalui target upload terkait | JPEG, PNG | Purpose tersendiri. |

Semua modul menggunakan mesin transfer bersama: sesi file, chunk melalui BE, Google Drive, completion, StoredFile, dan API akses file. Purpose/target membedakan aturan bisnis serta pemiliknya: REPORT_PHOTO, SITE_MANAGER_REPORT_PHOTO, DRAWING, COMMS_ATTACHMENT, PROJECT_DOCUMENT, EXPENSE_PROOF, dan PAYMENT_PROOF.

Owner/Admin merupakan pembaca dan pengekspor laporan harian SPV pada alur PDF yang diperiksa; bukan pembuat laporan melalui endpoint submit SPV. SM mempunyai laporan mingguan/urgent tersendiri, bukan laporan harian SPV.

### 2.2 Batas penerapan

- Audit menyeluruh berfokus pada laporan harian SPV, ekspor Office atas data tersebut, dan bagian mesin upload bersama yang dilalui.
- Mesin upload bersama harus tetap menjaga kompatibilitas purpose lain ketika diubah.
- Perubahan angka menjadi 15 khusus laporan harian SPV.
- Kebijakan format baru adalah kebijakan **foto**. Jangan memperluasnya ke lampiran Comms/Word/Excel/PDF.
- Pada implementasi, petakan semua pemakai komponen/policy bersama. Perubahan dukungan foto di SM, Drawing, atau bukti transaksi harus dinyatakan jelas per purpose; jangan diam-diam menyamaratakan kuota atau aturan laporan SPV.
- Jalur validasi dokumen tetap tersendiri dan tidak wajib melalui decoder gambar.
- Tidak ada perubahan akun, role Developer, instalasi package, migrasi, commit, deployment, atau penghapusan Drive yang dilakukan pada checkpoint ini.

## 3. Kondisi kode dan alur yang ditemukan

### 3.1 Alur saat audit

1. FE memeriksa format dan jumlah pilihan foto, membaca waktu EXIF, lalu mengompresi dengan target 0,8 MB dan sisi terpanjang 1.600 piksel menggunakan worker.
2. BE membuat ReportUploadSession setelah memeriksa area, penugasan, status proyek, tanggal, serta kewajiban tanggal tertua. Masa aktif awal 24 jam.
3. BE membuat sesi resumable per file. Nama foto laporan dibuat server. URI sesi Drive disimpan terenkripsi AES-256-GCM dan tidak diberikan kepada browser.
4. Browser mengirim chunk mentah maksimal 4 MiB melalui API terautentikasi. BE memeriksa range/offset dan signature awal, meneruskan ke Drive, lalu mencatat progres. FE dapat merekonsiliasi offset setelah kegagalan request.
5. Completion mencocokkan metadata Drive dan metadata DB lalu menandai file READY. Pemeriksaan isi penuh yang terlihat berlaku untuk tipe dokumen OOXML tertentu, bukan decoding penuh foto.
6. Submit mengklaim sesi FINALIZING. Transaksi Serializable membuat DailyReport SUBMITTED, mengaitkan foto ATTACHED, dan menandai sesi COMMITTED.
7. Kegagalan berusaha melepas klaim finalisasi. P2034 diubah menjadi CONFLICT dan meminta pengguna mencoba lagi; belum ada retry transaksi otomatis.
8. Foto dibaca melalui API BE yang memeriksa akses. FE mempunyai cache Blob/object URL. Galeri Office awal memakai thumbnail; pembukaan foto memakai versi penuh.
9. PDF dibuat BE dengan mengambil foto dari Drive kembali. Cache foto di browser tidak digunakan oleh pembuat PDF BE.
10. PDF gabungan harian memeriksa seluruh area wajib sudah melapor. Rentang maksimal tujuh hari mempunyai perilaku berbeda: dapat menandai area/tanggal kosong sesuai spesifikasi yang ada. Jangan menyamakan aturan keduanya.

### 3.2 Kontrol yang sudah ada dan harus dipertahankan

- Autentikasi cookie dan pemeriksaan sesi/akun serta CSRF pada mutasi.
- Pemeriksaan pemilik sesi, purpose, target, area, penugasan, serta hak akses konten.
- Batas ukuran file berdasarkan purpose; batas foto laporan saat audit 5 MiB/file.
- Pembatasan request pembuatan sesi yang sudah ada; jangan menghapusnya saat menambah kuota lain.
- Sanitasi/pembuatan nama file di server, tanpa menggunakan nama sebagai identitas otorisasi atau dasar penghapusan.
- Offset upload yang diperiksa dan mekanisme rekonsiliasi saat respons upload tidak pasti.
- Constraint unik laporan per area/tanggal dan relasi file.
- Batas byte/piksel PDF sebagai pengaman sumber daya, sambil menyelaraskannya dengan penerimaan upload.
- Pemisahan metadata file aplikasi dari ID/URI provider.
- Waktu pengambilan foto dan waktu upload tetap terpisah; normalisasi gambar tidak boleh menghilangkan metadata waktu yang dipakai laporan. Cutoff harian mengikuti WIB sesuai ketentuan proyek yang sudah berlaku.

## 4. Daftar sembilan temuan dan cakupannya

| No. | Prioritas audit | Temuan | Cakupan yang terbukti diperiksa |
| --- | --- | --- | --- |
| 1 | Tinggi | Pemeriksaan referensi sebelum cancel terpisah dari mutasi; foto dapat terikat laporan sebelum pembatalan menghapusnya. | Skenario SPV; fungsi pembatalan dipakai bersama sehingga pemakai lain perlu regresi. |
| 2 | Tinggi | Upload menerima WebP, tetapi renderer PDF terpasang tidak mendukungnya dan data diteruskan tanpa konversi. | PDF laporan harian SPV satu laporan/gabungan/rentang. |
| 3 | Sedang | Guard upload belum memverifikasi decoding penuh gambar; batas piksel baru diperiksa pada PDF. | Mesin upload gambar bersama dan jalur PDF yang diperiksa. |
| 4 | Sedang | Count foto di luar transaksi penambahan dapat dilampaui request paralel. | Kuota sesi laporan SPV, bukan bukti payload laporan dapat melampaui batas. |
| 5 | Sedang | Isian sessionStorage tidak memakai userId dan belum dibersihkan oleh logout. | Formulir laporan SPV yang diperiksa. |
| 6 | Sedang | Serializable tanpa retry transaksi otomatis P2034. | Finalisasi laporan harian SPV. |
| 7 | Sedang | Unduhan antararea/laporan berurutan dan deadline ekspor belum menyeluruh. | Ekspor PDF laporan SPV. |
| 8 | Sedang | Konteks submit/finalisasi dan kewajiban memuat histori berlebih, lalu sebagian dipaginasi di aplikasi. | Laporan/kewajiban SPV. |
| 9 | Rendah | Dokumentasi cleanup menunjuk endpoint berbeda dari route aktif. | Maintenance file bersama. |

Penilaian prioritas adalah hasil audit, bukan pengukuran frekuensi kegagalan produksi. Temuan race berasal dari urutan kode; belum diuji dengan database konkuren nyata.

## 5. Rancangan 1 — Pembatalan dan laporan yang tidak dapat diubah

### 5.1 Batas UX

Pengguna sudah menghapus kebutuhan revisi. Ringkasan langkah 3 dan modal konfirmasi akhir dianggap cukup untuk awareness SPV. Jangan menambah dialog persetujuan baru sebagai pengganti pengamanan BE.

| Keadaan | Perilaku yang dituju |
| --- | --- |
| Masih mengisi | Boleh memilih, mengganti, menghapus foto lokal, atau meninggalkan formulir. |
| Upload berlangsung | Dapat menghentikan upload dan keluar lewat konfirmasi keluar yang sudah ada. |
| Penyimpanan final berlangsung | Permintaan pembatalan tidak boleh menghapus file; pastikan hasil penyimpanan. |
| Respons submit tidak pasti | Masuk keadaan belum pasti, periksa laporan di server sebelum menawarkan retry; jangan menampilkan sukses atau menghapus foto secara spekulatif. |
| SUBMITTED/COMMITTED | Tidak ada revisi/pembatalan laporan; file terkait dilindungi. |
| Upload gagal sebelum submit | Foto sukses dan isian tetap tersedia; hanya item gagal yang dicoba ulang. |

Pembatalan berarti pembuangan upload/file sementara sebelum laporan final, bukan fitur menarik kembali laporan terkirim.

### 5.2 Koordinasi DB dan Drive

- Finalisasi, pembatalan sesi, pembatalan file, completion, dan cleanup mengikuti protokol lock/status bersama.
- Periksa ownership, status induk, status foto, dan ketiadaan referensi domain di transaksi yang sama dengan klaim pembatalan.
- Conditional update harus memeriksa jumlah baris yang berubah. Jangan menganggap klaim berhasil ketika count nol.
- Setelah klaim penghapusan tercatat, seluruh jalur attach wajib menolak file tersebut.
- Penghapusan Drive berlangsung di luar transaksi DB, hanya setelah klaim DB berhasil.
- Kegagalan Drive meninggalkan pekerjaan DELETE_PENDING yang dapat dicoba ulang. Jangan menggagalkan integritas laporan atau menganggap file sudah hilang bila penghapusan belum pasti.
- Request terlambat dari browser, retry, atau pagehide tidak boleh menghapus foto yang sudah terikat.
- Batalkan hanya permintaan/jalur yang memang masih dapat dibatalkan; tidak memperlakukan AbortController FE sebagai rollback transaksi server.
- Keadaan sesi expired, finalisasi terputus, dan klaim usang harus dapat dipulihkan tanpa membuang file yang masih dipakai.

## 6. Rancangan 2–3 — Format dan pemeriksaan kesiapan foto

### 6.1 Kebijakan format

- Pilihan baru menerima JPG/JPEG, PNG, HEIC/HEIF sesuai decoder yang akan diverifikasi.
- JPG dan JPEG adalah representasi ekstensi dari format JPEG yang sama.
- MIME/ekstensi hanya petunjuk awal; verifikasi isi file di BE.
- WebP ditolak untuk pilihan foto baru pada scope yang menerapkan kebijakan baru, tetapi file historis tetap dapat dibaca/diekspor melalui jalur kompatibilitas.
- HEIC/HEIF dinormalisasi menjadi JPEG. Jangan mengganti ekstensi tanpa konversi isi.
- FE mengompresi saat mampu membaca formatnya. Ketika browser tidak mampu membaca HEIC, sediakan jalur BE yang dibatasi; jangan memaksa file melewati kompresor browser yang tidak mendukungnya.
- Foto siap pakai menjadi sumber konsisten untuk tampilan dan PDF; pemrosesan EXIF waktu dilakukan sebelum metadata tersebut hilang akibat konversi.
- Penanganan transparansi PNG, orientasi gambar, metadata yang dibuang/disimpan, dan fidelity konversi harus diverifikasi pada fixture nyata sebelum menetapkan implementasi final.

### 6.2 Definisi foto bermasalah

| Kondisi | Tindakan |
| --- | --- |
| File rusak, terpotong, gagal dibaca decoder, atau isi tidak sesuai format yang diizinkan | Tolak item sebelum READY; berikan pesan jelas dan opsi pilih ulang. |
| Gambar valid, tetapi perlu diperkecil/dikompresi | Sesuaikan otomatis dalam batas pemrosesan yang aman. |
| HEIC/HEIF valid | Konversi menjadi JPEG sebelum READY. |
| Melampaui batas sumber/piksel/waktu aman pemroses | Tolak secara terkontrol; jangan memaksa decoder memproses tanpa batas. |

Penolakan berlaku pada item foto tersebut; tidak mereset formulir atau membuang foto lain yang sukses.

### 6.3 Posisi pemeriksaan

Alur target:

```text
Pilih foto → baca metadata/persiapan FE → kompres bila didukung
          → upload chunk → complete yang sudah ada
          → BE memverifikasi isi, dimensi, orientasi dan batas sumber daya
          → normalisasi bila perlu → simpan hasil/metadata → READY
          → submit hanya memakai file READY yang sah
```

- Jangan menunggu ekspor PDF untuk pertama kali memeriksa kemampuan membaca gambar.
- Guard FE yang sudah ada menurunkan risiko pada jalur normal; tidak menggantikan guard isi BE karena API dapat dipanggil langsung.
- Guard awal/signature dan metadata Drive dipertahankan sebagai pemeriksaan murah; bukan pengganti decoding.
- PDF tetap mempunyai pengaman defensif untuk file historis, kegagalan storage, dan batas sumber daya ekspor.

### 6.4 Efisiensi request dan idempotensi

- Tidak menambah endpoint validasi terpisah dan tidak melakukan validasi BE pada setiap perpindahan langkah form.
- Gunakan request complete yang sudah ada.
- Pemeriksaan isi menambah pengambilan byte dari Drive di BE. Konversi dapat menambah penulisan hasil ke storage. Biaya ini harus diakui dan diukur, bukan dinyatakan gratis.
- Ambil byte sekali untuk pemeriksaan/normalisasi yang sama; hindari pengunduhan berulang untuk tiap jenis guard.
- Simpan hasil pemeriksaan, metadata hasil, identitas file hasil, dan versi pemroses yang diperlukan. Retry complete terhadap hasil sukses tidak mengulang konversi yang sama.
- Claim pemrosesan harus aman terhadap complete paralel; file tidak dinyatakan READY sebelum hasil permanen valid tersedia.
- Identitas StoredFile yang dipakai domain harus tetap konsisten. Tentukan strategi penyimpanan sumber/hasil, rollback bila penulisan hasil gagal, dan cleanup file antara tanpa meninggalkan referensi ke objek yang belum tersedia.
- Submit cukup memeriksa status, ownership, purpose, target, serta keterikatan sesi; tidak mendecode semua foto lagi.
- Batasi ukuran sumber, piksel, waktu, memori, dan konkurensi pemroses. Converter juga memproses input tidak tepercaya.
- Angka batas sumber HEIC, batas hasil, timeout, jumlah worker, dan package converter belum dipilih. Pertahankan batas saat ini sampai perubahan eksplisit ditetapkan dan diuji; jangan diam-diam membuka upload besar tanpa batas.
- Jika runtime hosting tidak mampu menyelesaikan konversi aman dalam budget complete, desain status pemrosesan/worker perlu diselesaikan dahulu. Jangan menggunakan pekerjaan tanpa await setelah response pada serverless sebagai jaminan pemrosesan.

## 7. Rancangan 4 — Kuota atomik 15 foto dan pembatasan sumber daya

### 7.1 Perubahan menyeluruh

- FE: pilihan foto, indikator jumlah, pesan error, kesiapan kirim, pemulihan metadata sementara, ringkasan, galeri, dan urutan foto mendukung 1–15.
- BE: validasi photoOrder, array submit, kuota sesi, validasi ID/urutan duplikat, dan metadata mendukung angka yang sama.
- Audit seluruh literal 10 terkait foto SPV di tipe, schema, helper, test, dokumentasi, dan kontrak; jangan mengubah angka 10 yang tidak terkait.
- Maksimal 15 bukan perubahan otomatis untuk batas 20 foto SM.
- Sesuaikan layout dan pengujian PDF dengan 15 foto per laporan.

### 7.2 Reservasi slot

Contoh bug lama: sesi berisi sembilan foto; dua request membaca sembilan, keduanya menambah, sesi menjadi sebelas. Pemeriksaan di luar transaksi tidak cukup.

Alur baru:

1. Autentikasi dan validasi target/purpose/ukuran/format awal.
2. Di transaksi singkat, kunci induk sesi, periksa status/masa berlaku/pemilik, hitung atau klaim slot aktif.
3. Jika slot sudah 15, tolak tanpa membuat sesi Drive.
4. Reservasi slot secara atomik dan catat identitas operasi/idempotensi.
5. Buat sesi Drive di luar transaksi DB.
6. Kaitkan hasil ke reservasi secara conditional. Jika pembuatan Drive gagal, lepaskan reservasi secara aman; kegagalan tidak pasti dapat direkonsiliasi/di-cleanup.

Foto aktif termasuk yang sedang upload, sedang diproses, atau READY belum dibuang. Pembatalan melepaskan slot setelah perubahan status aman tercatat. File batal tidak dapat dipakai kembali untuk submit.

Retry operasi yang sama tidak menggandakan reservasi. Reconcile reservasi yang tertinggal akibat crash/timeout harus dirancang bersama cleanup.

### 7.3 Perlindungan tambahan

- Pertahankan rate limit pembuatan sesi yang sudah tersedia.
- Tambahkan batas sesi aktif dan upload bersamaan per akun sesuai pengukuran.
- Batasi byte/file dan jumlah proses gambar; kuota jumlah saja belum membatasi pemakaian sumber daya.
- Jangan membuat endpoint lengkap mengandalkan guard FE.
- Payload submit memeriksa 1–15 ID unik yang seluruhnya READY dan berasal dari sesi/pemilik/target yang benar.
- Uji hitungan 14, 15, 16; request bersamaan mendekati batas; retry, cancel, dan pelepasan slot gagal.

### 7.4 Penyelarasan PDF

Batas saat audit: hingga 5 MiB/file foto laporan, tetapi total foto PDF dibatasi 25 MiB. Bahkan sebelum kenaikan menjadi 15, kombinasi file yang sah dapat melampaui budget PDF. Target kompresi FE bukan jaminan pembatasan semua klien.

- Normalisasi menghasilkan foto yang layak untuk PDF, bukan hanya lolos upload.
- Evaluasi total byte, jumlah foto, piksel, dan memori untuk satu laporan, gabungan area, dan rentang tujuh hari.
- Jangan sekadar menaikkan limit 25 MiB tanpa pengukuran.
- Jika perlu versi khusus PDF yang lebih kecil, definisikan relasinya terhadap foto ternormalisasi, kualitas, dan cleanup/cache-nya secara eksplisit.
- Perilaku ketika gabungan melampaui budget tetap harus aman, jelas, dan tidak meminta pengguna menghapus foto laporan terkirim.

## 8. Rancangan 5 — Pembersihan sesi pengguna terpusat

### 8.1 Yang dibersihkan

- Isian sementara formulir SPV di sessionStorage.
- Metadata sesi/foto sementara yang tidak boleh dipulihkan akun berikutnya.
- Query/cache data privat pengguna.
- Cache Blob foto dan object URL; revoke URL lokal yang tidak lagi dipakai.
- Request upload/kompresi/pemrosesan FE yang masih aktif dan state pengguna.
- Cookie autentikasi/sesi backend tetap dibersihkan/dicabut oleh alur logout yang sudah ada.

Menghapus cookie/token tidak otomatis menghapus sessionStorage. Pengguna memang mewajibkan logout sebelum pergantian akun; isian tab masih perlu dibersihkan.

### 8.2 Mekanisme

- Perluas mekanisme cleanup listener terpusat yang sudah ada, bukan menulis pembersihan parsial terpisah di setiap halaman.
- Jalankan ketika logout dan ketika aplikasi mengetahui sesi tidak valid; pertahankan perilaku lokal aman jika koneksi logout gagal tanpa mengklaim sesi server pasti sudah dicabut.
- Beri tahu tab lain agar state/cache/form akun lama ikut ditutup/dibersihkan. Pilih mekanisme komunikasi antartab yang sesuai saat implementasi.
- Key dan payload isian sementara menyertakan userId; restore wajib memverifikasi pemiliknya.
- Hapus key lama tanpa userId agar tidak menjadi jalur kebocoran setelah upgrade.
- Cegah autosave/request terlambat menulis ulang data setelah logout, misalnya dengan identitas/generasi sesi yang diperiksa sebelum menyimpan hasil.
- Tetap pulihkan form pada reload tab ketika akun sama, sesi valid, dan upload session masih berlaku.
- Bila file lokal belum diunggah hilang saat reload, tampilkan kebutuhan pilih ulang per item; jangan membuat draft server.
- Preferensi umum seperti tema tidak perlu dihapus. Jangan memakai sessionStorage.clear() atau pembersihan origin menyeluruh tanpa mempertimbangkan data lain.
- Clear-Site-Data adalah opsi pertahanan tambahan yang perlu evaluasi dukungan dan cakupan origin; bukan pengganti cleanup aplikasi dan bukan keputusan wajib pada checkpoint ini.

## 9. Rancangan 6 — Transaksi dan konkurensi

### 9.1 Fakta penting

- finalisasi saat audit memakai Serializable, maxWait 5 detik, timeout 30 detik.
- Claim FINALIZING adalah conditional update sebelum transaksi finalisasi. Lock update tersebut tidak bertahan melewati batas transaksi/statement-nya.
- P2034 saat audit diubah menjadi CONFLICT setelah usaha release claim; bukan retry otomatis.
- Retry request setelah commit yang mengembalikan laporan eksisting merupakan idempotensi, bukan retry transaksi yang gagal karena serialization failure.
- Klaim finalisasi usang dapat diambil kembali setelah 10 menit menurut kode saat audit. Jika release gagal, pemulihan bisa tertunda.
- Adapter runtime memakai PrismaPg dan DATABASE_URL dengan pool terbatas. Dokumentasi merencanakan Supabase Transaction Pooler, tetapi konfigurasi produksi belum dibuktikan.
- Tidak ditemukan advisory lock level sesi di sumber BE yang dicari. Ada pg_advisory_xact_lock pada modul penugasan; itu level transaksi, bukan pg_advisory_lock level sesi.

### 9.2 Target akhir

- Transaksi singkat berbasis row lock, constraint unik, dan conditional state transition.
- Kunci sesi induk untuk koordinasi slot/finalisasi/pembatalan.
- Sesi berbeda dapat menunjuk area yang sama. Unique(areaId, reportDate) mencegah laporan ganda, tetapi lock sesi saja tidak otomatis melindungi urutan tanggal, status proyek, dan perubahan penugasan.
- Definisikan lock untuk area/proyek/data terkait sesuai invariant dan terapkan urutan yang sama di semua penulisnya.
- Jangan menurunkan Serializable menjadi ReadCommitted hanya dengan menghapus konfigurasi; buktikan dahulu proteksi penggantinya.
- Gunakan lock dalam transaksi, bukan advisory lock level sesi yang bergantung pada koneksi tetap.
- Jangan melakukan I/O Drive, konversi gambar, atau rendering PDF sambil menahan transaksi DB.
- Periksa claim/lease pemilik request secara conditional agar request lama tidak melepas atau menyelesaikan lease baru.
- Setelah transaksi commit, kegagalan memuat respons ditangani dengan rekonsiliasi/idempotensi, bukan mengulang transaksi secara buta atau menghapus foto.

### 9.3 Perbaikan selama Serializable masih digunakan

- Retry otomatis seluruh transaksi yang benar-benar gagal P2034.
- Gunakan jumlah percobaan terbatas, backoff dengan jitter, dan deadline total yang sesuai hosting/pool.
- Buka transaksi baru pada tiap percobaan; baca ulang kondisi yang berubah.
- Pertahankan lease sepanjang percobaan yang masih sah, lepaskan hanya saat kegagalan terminal dengan guard pemilik lease.
- Jangan retry semua CONFLICT/P2002 secara buta; bedakan laporan sudah ada, kegagalan validasi, deadlock/serialization, dan keadaan commit tidak pasti.
- Retry tidak mengulang upload, konversi yang sudah sukses, penghapusan Drive, atau read respons setelah commit.
- Setelah retry habis, tampilkan error jelas, pertahankan isian/foto, dan jangan menampilkan sukses palsu.
- Uji P2034 sekali lalu sukses, semua retry gagal, lease hilang/usang, dua submit, dan respons hilang setelah commit.

## 10. Rancangan 7 — Ekspor PDF backend dan cache hasil

### 10.1 Mengapa unduhan terjadi lagi

```text
Melihat halaman: browser → BE → Drive → thumbnail/full → cache browser → tampil
Ekspor saat ini: browser minta PDF → BE → Drive ambil foto → render → browser unduh PDF
```

Cache browser berada di perangkat pengguna dan tidak dibaca oleh pembuat PDF BE. Galeri awal juga bisa hanya memuat thumbnail. Pengambilan kembali bukan otomatis kesalahan arsitektur; yang perlu dikurangi adalah pekerjaan berulang yang tidak perlu.

### 10.2 Target

- Tetap render di BE agar tidak bergantung pada HP pengguna, gambar yang sudah dibuka, atau upload ulang seluruh foto dari browser.
- Gunakan file gambar yang sudah dinormalisasi dan dinyatakan siap.
- Ekspor pertama mengambil foto dengan antrean global terbatas untuk seluruh dokumen, bukan hanya tiga worker per laporan sementara laporan/area ditunggu berurutan.
- Batas waktu mencakup query, antrean, pengambilan foto, dan render. Teruskan sinyal pembatalan ke I/O; Promise timeout saja tidak menghentikan pekerjaan.
- Jika renderer tidak dapat dibatalkan langsung, pilih mekanisme isolasi/budget yang sesuai; jangan menjanjikan pembatalan CPU hanya dengan Promise.race.
- Batasi total byte, piksel, jumlah foto, konkurensi, serta memori base64 dan buffer PDF.
- Simpan PDF hanya setelah berhasil dibuat; file PDF setengah jadi tidak dipublikasikan sebagai cache valid.
- Ekspor ulang mengambil hasil tersimpan ketika sumber dan versi template masih cocok.
- Cache tetap privat; otorisasi diperiksa pada setiap akses, tidak membuat URL Drive publik.

### 10.3 Identitas cache dan freshness

- Cache satu laporan minimal membedakan ID laporan, versi data/sumber foto yang relevan, versi template/pemroses, dan opsi ekspor yang memengaruhi isi.
- Laporan SPV tidak direvisi sehingga sumber narasinya stabil. Metadata proyek/area yang dicetak bisa berubah; pilih apakah memakai snapshot atau memasukkannya ke versi sumber agar PDF tidak stale.
- PDF gabungan: key mencakup proyek, tanggal, kumpulan laporan, dan versi template/sumber terkait.
- PDF rentang: key mencakup proyek, rentang, kumpulan laporan terkini, dan versi template. Bila tanggal yang dulu kosong kemudian dilaporkan, hasil lama tidak boleh dipakai.
- PDF bulanan: bila ikut dicache, hitungan dan daftar sumber harus ikut menentukan freshness; tidak otomatis memakai aturan cache satu laporan.
- Dua ekspor bersamaan atas key sama tidak boleh membuat pekerjaan duplikat tanpa batas; koordinasikan klaim pembuatan dengan lease yang dapat pulih.
- Timestamp waktu ekspor pada PDF cache perlu semantik jelas: waktu pembuatan artefak, bukan klaim bahwa file dirender ulang setiap unduhan.
- Kegagalan unduh/render tidak mengubah status laporan atau menghapus foto.

## 11. Rancangan 8 — Optimasi query yang efektif

### 11.1 Target per kebutuhan

| Kebutuhan | Rancangan |
| --- | --- |
| Laporan tanggal target sudah ada? | Query langsung dengan pasangan unik areaId + reportDate; ambil identitas/pemilik/status yang diperlukan. |
| Hak kirim tanggal target | Query konfigurasi proyek dan penugasan yang relevan terhadap tanggal; hindari include seluruh histori. |
| Tanggal kewajiban tertua | Hitung pada batas proyek/penugasan yang relevan, kecualikan hari libur rutin dan tanggal yang sudah SUBMITTED; cari tanggal pertama yang belum terpenuhi. |
| Daftar kewajiban | Filter/sort/paginasi di database. Jangan membentuk semua item lalu slice di service. |
| Finalisasi | Ambil sesi dan maksimal 15 file yang diajukan dengan select minimal; revalidasi aturan yang dapat berubah di dalam transaksi. |
| Detail | Ambil laporan, foto, dan metadata penampilan; keluarkan relasi histori area yang tidak dipakai respons. |
| PDF | Batasi laporan menurut cakupan tanggal dan kolom render; manfaatkan cache hasil yang valid. |

### 11.2 Prinsip perancangan

- Pisahkan repository query untuk pemeriksaan eksistensi, konteks otorisasi, jadwal, daftar, detail, dan render; jangan satu query konteks besar untuk semua fungsi.
- Batasi **baris dan kolom**. Select kecil tetapi ribuan baris tetap dapat mahal.
- Filter status/proyek/area/penugasan/tanggal sedekat mungkin di DB.
- Untuk kewajiban, evaluasi query kalender terbatas/anti-join atau pendekatan setara menggunakan tanggal dan indeks yang relevan. Pilih berdasarkan rencana eksekusi; belum ada SQL final yang disetujui.
- Pertahankan urutan tertua, hari libur, periode penugasan, kalender proyek, cutoff WIB, laporan terlambat, serta akses historis sesuai aturan yang berlaku.
- Jangan memfilter laporan pemenuh kewajiban berdasarkan pemilik secara keliru jika kewajiban sebenarnya per area/tanggal.
- Filter pencarian/status dan total paginasi harus sesuai data hasil; gunakan urutan stabil dengan tie-breaker.
- Kurangi pembacaan berulang; data response-only dimuat setelah commit.
- Pemeriksaan status proyek, penugasan, sesi, foto, dan aturan lain yang berubah tetap berada pada batas transaksi/lock yang benar.
- Tinjau indeks berdasarkan query aktual dan constraint yang sudah ada; jangan menambah indeks duplikat atau semua kombinasi filter.
- Bandingkan query plan dan pengukuran histori pendek/panjang: baris dibaca, ukuran hasil, waktu respons, serta durasi transaksi.
- Tidak langsung menambah tabel penghitung kewajiban/materialized counter; itu menambah sinkronisasi. Optimasi query/indeks dibuktikan terlebih dahulu.
- Hindari mengklaim N+1 jika belum ada bukti; temuan awal adalah pemuatan histori berlebih dan pengulangan pembacaan.

## 12. Rancangan 9 — Cleanup tanpa cron

### 12.1 Pemicu yang disetujui sementara

1. Dashboard Owner memuat konten utamanya seperti biasa.
2. Setelah tampil, FE mengirim request POST maintenance terpisah.
3. Endpoint memeriksa OWNER dan CSRF; browser tidak menerima secret cleanup server-to-server.
4. BE memeriksa cooldown dan lease proses di database, bukan hanya variabel memori satu instance.
5. Bila masih cooldown/ada proses aktif, kembalikan hasil dilewati yang terkontrol.
6. Bila boleh jalan, proses batch kecil dengan deadline terbatas; catat hasil dan pekerjaan tersisa.
7. Kegagalan ditangani tanpa menggagalkan Dashboard atau menghambat navigasi Owner.

Jangan melakukan penghapusan sebagai efek samping GET Dashboard. Jangan fire-and-forget lalu menganggap pekerjaan pasti selesai setelah request serverless berakhir. Endpoint maintenance sendiri melakukan pekerjaan terbatas yang ditunggu dengan benar.

Nama/path endpoint baru, cooldown, batas batch, lease, dan deadline belum ditetapkan sebagai kontrak final. Pilih nilai berdasarkan runtime dan tes; jangan menganggap contoh desain sebagai endpoint yang sudah ada.

### 12.2 Kandidat dan pengaman penghapusan

- Kandidat dipilih BE dari registry DB, bukan ID file atau URL yang disodorkan browser Owner.
- Hanya file batal/kedaluwarsa/pending deletion yang memenuhi syarat dan tidak terkait data bisnis.
- Semua relasi harus diperiksa: foto laporan SPV, foto SM, Drawing, Comms, dokumen, bukti pengeluaran, pembayaran, serta referensi lain pada registry.
- Foto ATTACHED/laporan terkirim tidak menjadi kandidat meskipun sesi upload asal sudah tua.
- Periksa dan klaim atomik dalam transaksi. Jangan hanya mengambil kandidat dengan filter tanpa referensi lalu mengubah status berdasarkan id/status saja.
- Seluruh penulis relasi domain, bukan hanya SPV, harus mematuhi lock/status yang sama sehingga file yang diklaim DELETE_PENDING tidak bisa terikat setelah pemeriksaan.
- Tangani photo pending yang tersisa pada sesi COMMITTED secara terpisah dari foto ATTACHED; hanya sisa yang benar-benar tidak dipakai yang boleh dibersihkan.
- File hasil konversi/sumber/reservasi sesi yang terputus harus mempunyai catatan dan kepemilikan jelas sebelum dapat dibersihkan.
- Penghapusan selalu memakai Drive file ID tepat dari registry; jangan menyapu folder atau mencocokkan nama file.
- Drive 404 untuk objek yang sudah hilang diperlakukan sesuai idempotensi penghapusan; kegagalan lain tidak dianggap berhasil.
- Setelah hasil Drive diketahui, update status DB. Jika DB gagal setelah Drive berhasil, retry harus dapat menyelesaikan catatan tanpa merusak referensi.
- Gunakan lease per batch/item yang mencegah klaim ganda dan dapat pulih setelah proses mati. Lease saja tidak menggantikan pemeriksaan relasi/status.
- Bedakan pembatalan resumable session yang belum selesai dengan penghapusan file yang sudah selesai; rekonsiliasi respons akhir yang terlambat agar tidak meninggalkan objek tak terlacak.
- Kegagalan sementara disimpan dengan informasi retry yang aman. Log ID internal/status/count/durasi, bukan token, kredensial, atau URI resumable.

### 12.3 Jalur langsung dan batas tanpa cron

- Pembatalan eksplisit tetap mencoba pembersihan langsung. Dashboard menjadi jalur pemulihan untuk perangkat mati, browser tertutup, jaringan putus, atau kegagalan Drive.
- Tanpa aktivitas Owner, pekerjaan dapat tertunda; tidak ada jaminan waktu cleanup ketika aplikasi tidak dipakai.
- Batas ini sudah dijelaskan dan diterima sementara sebagai konsekuensi menghindari cron.
- Tombol manual/pemicu aktivitas lain merupakan alternatif yang pernah dibahas, tetapi pemicu yang disetujui sekarang adalah Dashboard Owner.
- Cleanup tetap service maintenance terpisah agar pemicunya dapat dipindah nanti tanpa menulis ulang aturan penghapusan.

### 12.4 Dokumentasi dan cron lama

- Dokumentasi lama menunjuk POST /api/v1/reports/upload-sessions/cleanup.
- Route aktif saat audit adalah POST /api/v1/uploads/cleanup dengan secret server-to-server; pengecualian CSRF hanya untuk route itu.
- Koreksi dokumentasi agar sesuai desain baru; jangan mengubah endpoint lama menjadi OWNER tanpa memikirkan jalur otorisasi/CSRF yang berbeda.
- Tidak ditemukan konfigurasi cron dalam file proyek yang diperiksa. Cron eksternal pada hosting belum diverifikasi; pengguna mengingat mungkin ada cron.
- Saat implementasi/deployment, inventaris cron eksternal dan hentikan yang digantikan melalui tindakan yang diotorisasi. Jangan mengklaim cron sudah tidak ada hanya karena repository tidak memuat konfigurasinya.

### 12.5 Catatan tim — bukan scope implementasi

Pengguna akan berdiskusi dengan tim tentang **role Developer** yang memiliki fitur maintenance/cleanup agar tidak bergantung pada aktivitas Owner.

- Hanya catatan, belum disetujui untuk dibangun.
- Jangan menambah enum role, menu, akun, permission, atau akses data Developer pada pekerjaan sembilan temuan ini.
- Rancangan izin, logging, cakupan akses, dan penggunaan role tersebut dibahas terpisah bersama tim.

## 13. Lokasi kode utama untuk implementasi

Path berikut relatif terhadap root workspace. Periksa ulang isi/diff sebelum mengedit karena pekerjaan tim dapat berubah setelah checkpoint.

| Area | File/fungsi |
| --- | --- |
| Router upload dan cleanup | be/src/shared/uploads/upload.route.ts; upload-cleanup.controller.ts; upload-cleanup.middleware.ts |
| Resolusi purpose/ownership | be/src/shared/uploads/upload-target.service.ts; upload-field-attachment.service.ts |
| Policy/validation | be/src/shared/uploads/upload-file.policy.ts; upload.validation.ts; report-photo-file-name.ts |
| Chunk, complete, cancel | be/src/shared/uploads/upload.service.ts |
| Registry/reservasi/status file | be/src/shared/uploads/upload-session.repository.ts; upload-session.helper.ts; upload.repository.ts |
| Cleanup Drive | be/src/shared/uploads/drive-storage-cleanup.service.ts; be/src/core/storage/drive-cleanup.adapter.ts |
| Drive I/O/signature | be/src/core/storage/drive-upload.adapter.ts; drive-file.adapter.ts; drive-api.client.ts; file-signature.helper.ts |
| Sesi laporan SPV | be/src/shared/reporting/report-upload-session.service.ts; report-upload-session.repository.ts |
| Finalisasi/submit | be/src/shared/reporting/report-finalize.repository.ts; be/src/workspaces/fields/supervisor/reports/report-direct.service.ts |
| Aturan laporan | be/src/shared/reporting/report.validation.ts; report-submission.policy.ts; report.guard.ts; report.helper.ts |
| Query laporan/kewajiban | be/src/shared/reporting/report.repository.ts; report.prisma.ts; be/src/workspaces/fields/supervisor/reports/report-obligation.repository.ts; report-obligation.service.ts |
| Metadata foto | be/src/shared/reporting/report.metadata.ts; report.photo-time.ts |
| PDF | be/src/workspaces/office/pdf-export/pdf-photo.helper.ts; single-report-pdf.service.ts; pdf-export.service.ts; pdf-export-period.service.ts; pdf-export.repository.ts; template terkait |
| Pool/constraint | be/src/core/config/prisma.client.ts; be/prisma/schema.prisma |
| FE upload | fe/src/core/api/upload.api.ts; upload.types.ts |
| FE queue/form | fe/src/workspaces/fields/supervisor/features/reports/hooks/use-photo-upload-queue.ts; hooks/use-report-draft.ts; hooks/use-report-exit-protection.ts; lib/report-photo-queue.ts; lib/supervisor-report-session.ts; schemas/photo-queue.schema.ts; components/editor/SupervisorDailyReportEditor.tsx |
| Logout/cache | fe/src/core/auth/auth.store.ts; auth.hooks.ts; fe/src/shared/providers/AppProviders.tsx; fe/src/core/api/file-cache.ts |
| Galeri Office | fe/src/workspaces/office/features/daily-reports/components/ReportPhotoGallery.tsx |
| Referensi SM | be/src/shared/site-manager-reports/site-manager-report.validation.ts; site-manager-report.repository.ts; be/src/workspaces/fields/site-manager/reports/site-manager-report.service.ts |
| Dokumen operasional lama | be/docs/report-upload-cleanup.md |

## 14. Urutan pekerjaan yang disarankan

1. Baca checkpoint ini, periksa perubahan tim, dan petakan seluruh penulis relasi StoredFile.
2. Definisikan invariant, urutan lock, state transition, dan idempotensi bersama untuk finalisasi/cancel/cleanup/attach.
3. Perbaiki koordinasi data dan tambahkan retry P2034 selama Serializable masih dipakai.
4. Terapkan reservasi atomik dan batas 15 di FE/BE, tanpa I/O Drive dalam transaksi DB.
5. Implementasikan format baru dan pemeriksaan/normalisasi sebelum READY, termasuk rollback/cleanup hasil antara dan kompatibilitas historis.
6. Terapkan cleanup sesi logout terpusat dan perlindungan data lintas akun/tab.
7. Optimalkan query dan indeks berdasarkan pengukuran; evaluasi penurunan isolation level hanya setelah proteksi konkurensi terbukti.
8. Optimalkan ekspor dan cache PDF, termasuk penyelarasan budget untuk 15 foto dan ekspor gabungan.
9. Implementasikan pemicu maintenance Owner tanpa cron serta pembatasan/observabilitasnya; koreksi dokumentasi dan inventaris scheduler eksternal.
10. Jalankan pengujian terarah, regresi pemakai upload bersama, typecheck/lint/build sesuai perubahan, lalu sinkronkan dokumen resmi.

Pengurutan dapat dipecah menjadi perubahan kecil yang reviewable. Jangan mengubah tes untuk memaksa implementasi salah menjadi lulus.

## 15. Kriteria penerimaan dan pengujian

### 15.1 Integritas dan konkurensi

- [ ] Tidak ada fitur revisi/pembatalan laporan SUBMITTED; dua konfirmasi UX dipertahankan.
- [ ] Cancel bersamaan dengan submit tidak menghapus foto laporan yang berhasil tersimpan.
- [ ] Cleanup bersamaan dengan attach/complete/submit tidak menyebabkan referensi file hilang.
- [ ] Satu area/tanggal tidak menghasilkan dua laporan meskipun memakai sesi berbeda.
- [ ] Request lama tidak dapat melepas/menyelesaikan lease baru.
- [ ] Respons submit hilang setelah commit dapat direkonsiliasi tanpa laporan ganda atau sukses palsu.
- [ ] Crash setelah klaim/operasi Drive dapat dipulihkan; retry bersifat idempoten.

### 15.2 Foto dan kuota

- [ ] JPG/JPEG, PNG, HEIC/HEIF nyata diproses sesuai kebijakan; WebP baru ditolak dan historis tetap ditangani.
- [ ] File palsu/rusak/terpotong tidak menjadi READY atau masuk laporan.
- [ ] Gambar valid yang perlu penyesuaian dinormalisasi dalam batas aman; kegagalan hanya memengaruhi item itu.
- [ ] Orientasi, caption, urutan, waktu pengambilan, serta waktu upload tetap benar.
- [ ] Retry complete sukses tidak mendecode/mengonversi berulang tanpa kebutuhan.
- [ ] Maksimal 15 foto aktif tetap benar pada request paralel, retry, pembatalan, reservasi gagal, dan sesi kedaluwarsa.
- [ ] Payload 14/15 valid sesuai kelengkapan; 16 ditolak; ID/urutan duplikat ditangani jelas.
- [ ] Batas rate/sesi aktif/konkurensi/byte tidak hanya bergantung pada FE.
- [ ] Dokumen Comms/Word/Excel/PDF tidak ikut diproses sebagai foto.

### 15.3 Sesi pengguna

- [ ] Logout menghapus isian laporan/cache privat/object URL dan menghentikan request terkait.
- [ ] Tab lain menerima logout; autosave/request terlambat tidak menghidupkan data akun lama.
- [ ] Key lama tanpa userId tidak dapat dipulihkan sebagai data akun berikutnya.
- [ ] Reload akun sama tetap memulihkan isian yang sah tanpa record draft server.
- [ ] Preferensi umum tetap terjaga.

### 15.4 Transaksi, query, dan PDF

- [ ] P2034 sementara dicoba ulang otomatis dan sukses; retry habis mengembalikan error yang jelas.
- [ ] I/O Drive/konversi/render berada di luar transaksi DB.
- [ ] Strategi lock terbukti dengan database konkuren nyata, tidak hanya mocks.
- [ ] Histori panjang tidak selalu dipindahkan seluruhnya untuk submit atau satu halaman kewajiban.
- [ ] Hasil daftar/filter/count/urutan tanggal sama benar sebelum dan setelah optimasi.
- [ ] Query plan dan metrik sebelum/sesudah dicatat; indeks sesuai query yang dipakai.
- [ ] PDF 15 foto, beberapa area, dan rentang tujuh hari diuji terhadap byte/piksel/memori/deadline.
- [ ] Ekspor pertama membuat artefak lengkap; ekspor ulang memakai cache valid.
- [ ] Laporan baru/template/metadata sumber yang berubah tidak menghasilkan PDF stale.
- [ ] Cache privat tetap memeriksa akses dan tidak memublikasikan URL Drive.
- [ ] Kegagalan unduh/render tidak mengubah laporan atau menghapus foto.

### 15.5 Cleanup

- [ ] Dashboard memicu POST terpisah; GET tetap bebas penghapusan.
- [ ] Hanya OWNER yang berhak pada endpoint sementara; CSRF aktif dan secret tidak diberikan ke browser.
- [ ] Cooldown/lease berlaku lintas instance; batch/deadline benar-benar membatasi pekerjaan.
- [ ] Semua file terikat pada seluruh modul dilindungi; penghapusan menggunakan Drive file ID registry yang tepat.
- [ ] File pending yang layak dibersihkan dapat selesai melalui retry tanpa cron.
- [ ] Kegagalan cleanup tidak menggagalkan Dashboard; hasil/durasi/failure tercatat tanpa rahasia.
- [ ] Scheduler eksternal diinventaris sebelum mengklaim migrasi tanpa cron selesai.
- [ ] Role Developer tidak ditambahkan.

## 16. Validasi audit yang sudah dilakukan dan batas buktinya

- Dalam sesi audit, tujuh file tes BE terkait dijalankan: **29 tes lulus**.
- Empat file tes FE terkait dijalankan: **13 tes lulus**.
- Probe langsung renderer pdfmake/PDFKit yang terpasang terhadap WebP menghasilkan error Unknown image format.
- Tes transaksi yang diperiksa memastikan opsi Serializable/commit, tetapi belum menguji P2034 retry atau konkurensi DB nyata.
- Lulus tes tersebut tidak berarti rancangan baru sudah diimplementasikan atau race condition telah dibuktikan aman.
- Tidak dilakukan load test produksi, pengujian Drive operasional, verifikasi scheduler hosting, atau pembuktian koneksi pooler produksi.
- Runtime guards yang ditemukan merupakan bukti kode; frekuensi kegagalan/performa produksi belum diukur.

Referensi tes utama:

- be/tests/report-upload-and-obligations.test.ts
- be/tests/daily-report-submission.test.ts
- be/tests/report-finalization-transaction.test.ts
- be/tests/report-photo-metadata.test.ts
- be/tests/report-detail-access.test.ts
- be/tests/paket-b-office-reports-and-pdf.test.ts
- be/tests/pdf-export-period.test.ts
- fe/src/core/api/__tests__/upload-client.test.mts
- fe/src/workspaces/fields/supervisor/features/reports/__tests__/photo-upload-queue.test.mts
- fe/src/workspaces/fields/supervisor/features/reports/__tests__/daily-report-submission.test.mts
- fe/src/workspaces/fields/supervisor/features/reports/__tests__/report-photo-exif.test.mts

## 17. Detail yang harus dituntaskan saat implementasi

Bagian berikut adalah parameter/keputusan teknis yang belum dipastikan, bukan pembukaan kembali keputusan produk yang sudah disetujui:

- Package/decoder JPEG/PNG/HEIC/HEIF, dukungan runtime hosting, dan kebutuhan instalasinya.
- Batas sumber HEIC, hasil normalisasi, piksel, memori, timeout, serta jumlah worker.
- Strategi file sumber/hasil konversi, identitas StoredFile, cleanup file antara, dan versi pipeline.
- Protokol lock lengkap untuk area/proyek/sesi/file serta seluruh penulis domain; titik aman penurunan Serializable.
- Jumlah retry, backoff/jitter, deadline total, dan pemetaan error yang benar pada adapter terpasang.
- SQL final kewajiban tertua/paginasi, indeks final, dan bukti query plan.
- Storage/registry cache PDF, identitas sumber, invalidasi, koordinasi build, masa simpan dan lifecycle artefaknya.
- Path/DTO endpoint maintenance Owner, cooldown, lease, batch, deadline, dan observabilitas.
- Keberadaan cron pada layanan hosting di luar repository.
- Pemetaan kebijakan foto baru pada pemakai mesin bersama agar SM/Drawing/bukti transaksi tidak berubah tanpa sengaja.
- Sinkronisasi PRD, kontrak API, UI, development plan, dan dokumen operasional setelah implementasi yang relevan benar-benar tersedia.

Jangan menyatakan salah satu parameter tersebut sudah ada di kode hanya karena tertulis sebagai rancangan.

## 18. Referensi resmi yang digunakan dalam pembahasan

- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html): pemeriksaan berlapis, signature bukan satu-satunya kontrol, serta pengolahan gambar dengan batas aman. Mengikuti panduan bukan jaminan otomatis keamanan/performa.
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html): pencabutan sesi dan pembersihan data klien saat sesi berakhir.
- [Prisma ORM v6 — Transactions](https://www.prisma.io/docs/orm/v6/prisma-client/queries/transactions): opsi transaksi dan retry P2034 oleh aplikasi.
- [Supabase — Database connections](https://supabase.com/docs/guides/database/connecting-to-postgres): karakteristik transaction pooling dan batas ketergantungan state level sesi.

## 19. Checkpoint kelanjutan

### 19.1 Status workspace saat dokumen dibuat

- Workspace memakai repository terpisah be/ dan fe/; root dokumen bukan repository Git tersendiri yang terdeteksi pada audit.
- BE: branch develop, HEAD f17d763, working tree bersih pada pemeriksaan checkpoint sebelum penulisan dokumen.
- FE: branch develop, HEAD 5f54bf2, working tree bersih pada pemeriksaan checkpoint sebelum penulisan dokumen.
- File ini disimpan pada docs/ bersama sebagai rancangan. Jangan menganggap file di root docs otomatis tercakup commit be/ atau fe/.
- Tidak ada perubahan implementasi, package, schema/migrasi, data operasional, atau konfigurasi deployment dari pekerjaan penyimpanan ini.
- Dokumen SESSION-HANDOFF.md lama memiliki konteks pekerjaan terdahulu; untuk rancangan upload/laporan terbaru gunakan file ini dan verifikasi ulang Git sebelum melanjutkan.

### 19.2 Prompt untuk melanjutkan

```text
Lanjutkan rancangan yang sudah saya setujui dalam docs/RANCANGAN-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md. Baca seluruh dokumen dahulu dan periksa kondisi terbaru repo be/ serta fe/ sebelum mengubah apa pun. Rancangan belum diimplementasikan.

Pertahankan: laporan harian SPV terkirim tidak bisa direvisi/dibatalkan; dua konfirmasi UX yang ada; format JPG/JPEG/PNG/HEIC/HEIF dengan normalisasi; kuota atomik maksimal 15 foto SPV; logout cleanup terpusat; koordinasi row lock/constraint/conditional update dengan retry P2034 selama Serializable masih dipakai; query terbatas dan paginasi DB; PDF backend dengan cache; cleanup tanpa cron dipicu POST terpisah setelah Dashboard Owner tampil. Role Developer hanya catatan diskusi tim, jangan dibuat.

Mulai dari pemetaan invariant dan seluruh jalur attach/finalisasi/cancel/cleanup, lalu kerjakan perubahan kecil sesuai urutan dan pengujian dalam dokumen. Jangan menganggap parameter teknis yang belum ditentukan sebagai fitur yang sudah ada. Jangan membuka ulang keputusan produk yang sudah disetujui tanpa menemukan konflik nyata. Ikuti instruksi repository/skill yang berlaku dan jangan gunakan data atau Drive operasional untuk pengujian tanpa otorisasi.
```
