# 02 — PRD dan status implementasi E2E

**Revisi terbaru, US-04/US-31:** seluruh folder tetap dibuat sejak awal. Sesudah project tersimpan, FE Owner/Admin menunggu seluruh tujuh folder READY sebelum halaman kerja project tampil. Status/tanggal bisnis tetap existing. [Pengukuran langsung 18,56–19,77 detik dan implementasi](UJI-WAKTU-DAN-FE-TUNGGU-FOLDER-2026-12-18.md) menggantikan keputusan lama FE tidak menunggu Drive; POST sendiri tetap hanya menunggu transaksi DB.

**Pembaruan eksekusi 18 Desember 2026:** generate dan satu migrasi pending berhasil dijalankan setelah persetujuan pengguna. Seluruh 33 folder siap, 115 file dipindahkan dan 115 di-rename; verifikasi akhir bersih, dicatat pada [laporan eksekusi database dan Drive](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Bagian gate awal di bawah merupakan riwayat sebelum persetujuan. Worker persisten hosting dan role Developer tetap belum diaktifkan.

Catatan implementasi: [hasil kode, verifikasi dan human gate](IMPLEMENTASI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md).

## Rancangan storage disetujui — 18 Desember 2026

**Implementasi lokal tersedia; generate/migrate selesai, deploy aplikasi belum dilakukan.** Pengguna menyetujui [revisi folder Drive dan penamaan file](RANCANGAN-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md): create project menyimpan project dan pekerjaan persisten secara atomik, FE tidak menunggu Drive; worker membuat folder project lalu enam subfolder berurutan dengan retry. Upload hanya membaca kesiapan/ID dari DB, tidak menyiapkan folder; belum siap ditolak sementara. Nama file baru lebih manusiawi, sedangkan migrasi lokasi dan rename historis dipisahkan. Kebutuhan merinci US-04, US-31 dan storage privat existing, tanpa nomor BR baru. Backup saat ini Owner saja; [role Developer khusus backup](RANCANGAN-ROLE-DEVELOPER-BACKUP-2026-12-18.md) adalah pekerjaan FE/BE terpisah dan belum menambah role aktif. Bagian status implementasi di bawah tetap menggambarkan baseline sampai paket dikerjakan.

## Revisi akun dan daftar SPV — 15 Desember 2026

Acuan terbaru: [drawer profil, Laporan Harian dan Riwayat](REVISI-AKUN-LAPORAN-RIWAYAT-SPV-2026-12-15.md). Drawer akun bawah membuka Profil/Bantuan khusus SPV; navbar tetap existing. Laporan Tertunda memakai total respons server, kartu aktif Perlu Segera Dibuat dan antrean terkunci. DTO kewajiban menambah `requiredReportDate` dari server. Riwayat memakai kartu bertanggal/status/waktu kirim/Detail dengan pagination. Query detail SPV memaksa pemilik pada kondisi repository; daftar/penugasan tetap dari aktor sesi. Tidak ada endpoint atau schema baru.

## Penyelarasan SPV dan kewajiban belum dibuat — 15 Desember 2026

Keputusan terbaru menggantikan daftar campuran kewajiban/riwayat pada catatan lama: halaman Laporan SPV hanya memuat tanggal wajib yang belum memiliki laporan SUBMITTED. Tepat waktu maupun terlambat yang sudah terkirim hanya tersedia pada Riwayat/detail milik akun. Count, urutan dan pagination dihitung backend setelah mengecualikan laporan terkirim; tanggal berikutnya tetap terkunci sampai kewajiban tertua selesai. Tidak mengubah cutoff, assignment, foto atau scope izin.

Standar visual SPV ditetapkan: Plus Jakarta Sans untuk judul, Inter untuk isi/kontrol/angka; lantai 14 px, area sentuh 48 px, token warna/radius/spasi, dan satu overlap panel. Belum Dikirim memakai bahaya, Terlambat memakai peringatan. Overlay sukses SPV tetap gelap dan terpisah dari SM. Implementasi/batas uji: [laporan perubahan](PENYELARASAN-DESAIN-DAN-KEWAJIBAN-SPV-2026-12-15.md).

## Kebutuhan aktif pengiriman laporan SM/SPV - 14 Desember 2026

Bagian ini memperbarui perilaku pengiriman `US-33` / `BR-46/47` dan integritas foto laporan harian SPV `BR-44/45`. Snapshot bertanggal sebelumnya tetap menjadi riwayat; aturan cutoff, assignment, dan kewajiban tidak berubah.

| Kriteria penerimaan paket | Perilaku yang harus dipertahankan |
| --- | --- |
| SM: ringkasan ke unggah | Tombol Kirim Laporan membuka layar unggah penuh tanpa kilasan form. Berlaku WEEKLY dan URGENT. |
| Progres aktual | Ukuran dari file setelah kompresi; progres dari event byte browser, diagregasi dan dibulatkan di FE. Maksimal 99 sampai server memastikan tersimpan; tidak ada polling/query DB per kenaikan persen. |
| Sukses dan navigasi | Animasi centang khusus SM, latar terang MD SM, waktu server WIB, area dan jumlah foto. Tidak menutup otomatis; selesai atau Back melepas entri history tambahan sebelum replace ke daftar. Draft selesai dihapus; laporan berikutnya memakai identitas baru. |
| Batal/gagal/pemulihan | Batal unggah memakai konfirmasi; batal dikunci saat saving, termasuk dialog batal yang telanjur terbuka. Status belum pasti harus diperiksa sebelum retry. Foto READY dipakai ulang pada retry. |
| Pesan yang sesuai keadaan | Kesalahan validasi foto hilang ketika foto kembali valid. Perubahan foto/caption tidak menghapus error server. Pesan membedakan foto terunggah dari laporan tersimpan. SPV juga tidak menahan error langkah foto setelah pilihannya valid. |
| Penamaan SM | Unggahan baru/pengganti memakai RPT-proyek-area-tanggal-Purutan-suffix. Weekly memakai weekStart, urgent memakai eventDate dari sesi server. Normalisasi akhir JPEG; foto historis/READY yang dipakai ulang tidak direname retroaktif. |
| Integritas SM/SPV | Filter kelayakan bersama: READY, pemilik/purpose/target/area sesuai alur dan tidak terikat domain. Lock tetap dipertahankan; SM 1-20 foto, SPV 1-15. Submit identik idempotent; payload berbeda konflik. |

Status verifikasi paket: 281 tes BE, 159 tes FE, typecheck dan lint terkait lulus; delapan skenario browser fixture lulus. Probe database nyata SELECT/lock saja menunjukkan validasi 15 foto 5726 ms menjadi 555 ms. Ini bukan pengukuran seluruh write/commit. Finalisasi nyata 15-20 foto melalui browser/Drive tetap perlu smoke integrasi setelah mengambil pasangan FE/BE terbaru; percobaan pengguna sebelumnya adalah reproduksi timeout sebelum perbaikan.

## Perubahan schema dan seed — 13 Desember 2026

Lihat [PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md](PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md) untuk keputusan terbaru. Lokasi per laporan harian dan ReportUnlock dikeluarkan dari source/schema target; lokasi proyek tetap ada. Seed baru melakukan reset tabel aplikasi secara eksplisit dan memakai username role. Generate, migrasi, seed, dan validasi constraint baru belum dijalankan serta menunggu persetujuan pengguna. Catatan lama di bawah bersifat historis bila bertentangan dengan perubahan ini.


## Implementasi SM — 10 Desember 2026

Paket SM telah diimplementasikan pada branch lokal `feat/site-manager-e2e` BE/FE. [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md) adalah sumber status terbaru: kode fitur, DTO/schema, tampilan berbasis prototipe dan bukti tes. Migrasi diuji pada PostgreSQL dummy lokal; belum diterapkan ke database aplikasi. Belum commit/push/deploy. Server FE/BE audit dihentikan atas permintaan pengguna.

[Rancangan awal](RANCANGAN-PERBAIKAN-SM-2026-12-10.md) dan [template XLSX dua sheet](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx) tetap tersimpan. Catatan baseline lama tentang XLSX/akses susulan yang belum diputuskan digantikan oleh delta SM ini; fakta dan gate SPV/Office lain tetap berlaku. Shared hanya disentuh untuk kebutuhan lintas modul yang disebutkan pada laporan implementasi.

Status dibandingkan dengan source BE/FE pada branch `fix/upload-report-hardening`, 9 Desember 2026. Ini adalah kebutuhan **dan** status implementasinya; `Ada di kode` tidak berarti sudah diuji di browser atau production. ID `BR-*` lama dipertahankan sebagai rujukan keputusan; katalog rinci historis berada di `be/docs/architecture-revision/02-prd.md` dan dapat memuat aturan yang kemudian dibatalkan.

| Kebutuhan / rujukan | Perilaku yang disetujui | Status kode saat audit |
| --- | --- | --- |
| Auth, `BR-04/05` | Login, logout, refresh; disable memutus akses berikutnya | Ada: cookie HttpOnly, CSRF, cek sesi+akun DB, revoke saat disable. Browser HTTPS/multi perangkat belum diuji langsung. |
| Role dan area, `BR-42/43` | SPV satu area aktif; SM beberapa; riwayat penugasan | Ada di service/repository dan pengujian mock; uji konkurensi PostgreSQL nyata belum dilakukan. |
| Harian SPV, `BR-44/45` | Cutoff 17 WIB; terlambat tetap diterima; tanggal tertua wajib dahulu | Ada. BE mengirim obligation/status, FE membantu menonaktifkan aksi yang belum boleh. Tidak ada endpoint unlock. |
| Weekly/urgent SM, `BR-46/47` | Weekly per area per minggu, Sabtu 18 WIB; susulan minggu lalu diterima; urgent mandiri | Ada di route/service dan UI. Penyimpanan/Drive E2E browser belum diuji. |
| Visibilitas laporan, `BR-48` | Owner membaca laporan; SM aktif membaca laporan SPV sebelum masa tugasnya | Ada untuk baca laporan/foto pada scope area aktif. Akses setelah penugasan berakhir belum diputuskan. |
| Revisi laporan SPV, `BR-49`, `US-37`, `AC-37.1/37.2` historis | Tim memutuskan membuang fitur revisi laporan | **Dibatalkan**, bukan gap implementasi. Tidak ada endpoint, UI, atau model revisi aktif; AC historis tidak menjadi syarat rilis. |
| Expense, `BR-50..55` | SPV mencatat pengeluaran, ringkasan mingguan; role berizin membaca/ekspor | Pencatatan, baca, agregasi dan ekspor ada. Format aktual **CSV** (`text/csv`, nama `.csv`), bisa dibuka Excel tetapi bukan workbook `.xlsx`. Tidak ada alur revisi expense aktif; kebutuhan revisinya perlu dipastikan terpisah jika masih diinginkan. |
| Office | Project/area/member, dashboard, laporan, archive, drawing, dokumen, comms, PDF, freelance/Agent payment | Route dan UI ada. Izin dan scope tetap harus diuji dengan akun nyata sebelum rilis. |
| File privat | Upload resumable, simpan metadata, baca berizin | Ada. Drive nyata dan seluruh role target belum diuji pada audit ini. |

## Kriteria penerimaan kritis yang terverifikasi di source

- `AC-44.1/44.2`: tepat 17:00:00.000 WIB tidak terlambat; +1 ms terlambat.
- `AC-45.1`: jika ada tanggal wajib lebih lama, submit tanggal lebih baru mendapat `409 PREVIOUS_REPORT_REQUIRED`.
- Weekly SM untuk minggu lampau boleh dibuat jika penugasan mencakup Sabtu minggu itu; urgent tidak mengisi kewajiban weekly.
- Auth tidak menerima Bearer; data role dari user DB terbaru. Disable mencabut sesi untuk request baru setelah transaksi selesai.

## Batas ruang lingkup

Tidak ada lock tunggakan/manual unlock aktif. Tidak ada approval SM untuk laporan SPV. `ReportUnlock` di schema adalah residu historis, bukan fitur. **Revisi laporan SPV sengaja dibuang oleh keputusan tim**; jangan memasukkannya ke backlog sebagai kekurangan. Kebutuhan revisi expense dari spesifikasi lama belum dikonfirmasi pada percakapan ini dan tidak ada di alur aktif. Lihat [audit](AUDIT-E2E-2026-12-08.md).

## Aktor, tujuan, dan cakupan

| Aktor | Tujuan dan data yang digunakan | Batas yang wajib ditegakkan BE |
| --- | --- | --- |
| Owner | Mengelola proyek, akun, pembayaran dan seluruh laporan yang berizin | Akun harus aktif; operasi sensitif tetap memakai role Owner. |
| Admin | Membantu operasi Office, proyek, area, akun, dashboard dan laporan | Tidak otomatis mendapat hak pembayaran Agent/Freelance atau dokumen keluar khusus Owner. |
| Supervisor | Melihat satu area aktif, membuat laporan harian berurutan, mencatat expense dan membaca data lapangan yang diizinkan | Tidak dapat melompati tanggal tertua, mengirim untuk area lain, atau mengekspor expense. |
| Site Manager | Memegang beberapa area, mengirim weekly/urgent, membaca laporan SPV dalam area aktif, memantau expense dalam cakupan | Baca laporan sebelum tanggal mulai assignment dibolehkan selama assignment area sekarang aktif; scope finance tetap tersendiri. |

## Aturan bisnis aktif dan contoh hasil

| ID rujukan | Aturan | Contoh penerimaan/penolakan |
| --- | --- | --- |
| `BR-42/43` | Role dan scope diputuskan BE; SPV paling banyak satu area aktif, SM beberapa | Penugasan SPV ke area kedua yang overlap ditolak; histori area pertama tetap tersimpan. |
| `BR-44/45` | Tanggal bisnis WIB, harian SPV batas 17:00:00.000; submit terlambat boleh, tanggal kewajiban tertua wajib pertama | Laporan Senin yang dikirim Selasa diterima dan terlambat bila tidak ada kewajiban lebih tua; mencoba Selasa sebelum Senin mendapat `409 PREVIOUS_REPORT_REQUIRED`. |
| `BR-46/47` | Satu weekly SM per area/minggu, Sabtu 18:00:00.000 WIB; urgent independen | Weekly Sabtu yang dikirim Senin berikutnya tetap untuk minggu itu dan terlambat; urgent Minggu tidak menutup kewajiban weekly. |
| `BR-48` | Laporan SPV/SM dapat dibaca tanpa approval SM; SM aktif melihat laporan SPV area itu termasuk yang lebih lama | SM yang baru mulai bertugas dapat membuka laporan SPV area yang dibuat sebelumnya, tetapi tidak memperoleh hak pembayaran. |
| `BR-50..53` | Expense SPV memiliki area/proyek, tanggal, kategori, nominal, keterangan dan bukti; ringkasan berdasarkan minggu Senin–Minggu | Kategori dan persentase berasal dari agregasi BE berdasar tanggal transaksi, bukan jam upload/browser. |
| `BR-54/55` | Baca expense sesuai role/scope; SPV tidak ekspor; non-SPV berizin dapat ekspor | BE mengirim CSV, bukan `.xlsx` atau PDF. Klaim revisi expense di dokumen lama belum dijadikan kontrak aktif. |

## Peta user story historis ke produk saat ini

ID mempertahankan keterlacakan ke PRD lama, tetapi deskripsi di bawah mengikuti keputusan terakhir dan source. `Aktif` berarti kebutuhan berada dalam lingkup saat ini, bukan klaim telah diuji production.

| ID lama | Lingkup saat ini | Status dan perubahan penting |
| --- | --- | --- |
| `US-01`–`US-03` | Login serta pengelolaan akun Owner/Admin | Aktif; transport auth sekarang cookie/CSRF, disable mencabut sesi. |
| `US-04`–`US-06` | Project, area, histori penugasan | Aktif; SPV satu area aktif, SM beberapa area. |
| `US-07`–`US-09` | Kewajiban dan submit harian WORK/NO_WORK | Aktif; tanggal tertua wajib, terlambat tetap boleh. |
| `US-10`, `US-11`, `US-25` | Kunci bertahap dan buka kunci manual | Dibatalkan; jangan bangun tombol/route unlock. |
| `US-12`, `US-13` | Dashboard dan baca detail laporan | Aktif; status/filter dari BE, tanpa status revisi. |
| `US-14` | Owner merevisi laporan terkirim | Dibatalkan bersama fitur revisi laporan; tidak ada edit report aktif. |
| `US-15`, `US-21`, `US-27` | Ekspor PDF laporan harian, bulanan dan rentang | Route Office aktif; hak Owner/Admin sesuai router. |
| `US-16`, `US-26` | Foto/waktu laporan dan arsip baca | Aktif pada alur laporan/Office saat ini. |
| `US-17`–`US-20`, `US-22`, `US-23` | Pembayaran, drawing, dokumen, comms, archive, navigasi | Route dan layar aktif dengan scope masing-masing. |
| `US-24` versi lama | SPV yang sama pada beberapa area | Diganti keputusan satu SPV paling banyak satu area aktif. |
| `US-28`–`US-31` | Home/riwayat SPV, splash, file privat | Ada pada FE/BE; validasi browser/file nyata tetap gate. |
| `US-32`, `US-33` | Pengalaman role, weekly/urgent SM | Aktif; weekly bisa disusulkan untuk minggu lama. |
| `US-34`, `US-35` | Expense SPV dan ringkasan mingguan | Aktif; BE menyimpan transaksi dan menghitung agregasi. |
| `US-36` | Baca/ekspor keuangan untuk role berizin | Aktif sebagai **CSV**, bukan workbook Excel `.xlsx`. |
| `US-37` | Permintaan/penyuntingan revisi laporan SPV | **Dibatalkan oleh tim**; `AC-37.1/37.2` tidak diuji sebagai syarat rilis. |

## Kebutuhan fungsional dan nonfungsional

| Kelompok | Kebutuhan kerja | Bukti/gate |
| --- | --- | --- |
| Auth dan privasi | Credential hanya ke BE; cookie HttpOnly; CSRF untuk mutasi; izin dinilai per request | Source dan tes otomatis ada; HTTPS browser/multi perangkat perlu E2E staging. |
| Integritas laporan | Satu laporan per area/tanggal; foto dan isi valid; tanggal tertua harus dipenuhi; late tetap bisa dikirim | Guard, transaksi dan constraint ada; kuota paralel, submit/cancel, dan attachment/delete sudah diuji PostgreSQL lokal. E2E staging belum dilakukan. |
| Integritas assignment | Area tidak memiliki penugasan aktif ganda; SPV tidak memegang dua area aktif; histori tidak hilang | Guard transaksi/indeks parsial ada; uji konkurensi nyata perlu dilakukan. |
| Privasi file | File Drive tidak publik; unduh dan cache bersyarat melewati otorisasi | Route dan test ada; pengujian Drive dan cache browser nyata perlu. |
| Performa | Filter, pagination, agregasi dan status ditentukan BE; pool DB tidak dibuat per request | Struktur source ada; angka latensi/query production belum diukur pada audit ini. |
| Ketahanan UI | Loading/error/empty/success, retry, draf form tab, upload dapat dipulihkan | Source/tes FE ada; pemeriksaan viewport dan aksesibilitas nyata perlu. |
| Audit operasional | Keputusan, migrasi, dan hasil E2E dicatat tanpa credential | Dokumen dan gate [07](07-development-plan.md); belum setara laporan uji staging. |

## Acceptance criteria kerja tim

| Skenario | Kondisi awal dan tindakan | Hasil yang harus terlihat |
| --- | --- | --- |
| Auth | Owner menonaktifkan akun yang punya sesi aktif | Request baru akun itu ditolak sesudah transaksi disable selesai; browser diarahkan login. Request yang sudah berjalan mungkin selesai. |
| Waktu SPV | SPV submit tepat pukul 17:00:00.000 WIB lalu contoh lain 17:00:00.001 | Pertama tepat waktu; kedua diterima dan terlambat. |
| Urutan SPV | Senin masih wajib, SPV memilih Selasa | Tombol FE boleh dibatasi; BE wajib menolak Selasa `PREVIOUS_REPORT_REQUIRED` dan tetap mengizinkan Senin. |
| Weekly SM | Sabtu terlewat, SM submit Senin untuk `weekStart` Senin sebelumnya | Tersimpan sebagai weekly minggu sebelumnya, bertanda terlambat; weekly duplikat ditolak. |
| Urgent SM | SM membuat urgent saat weekly minggu itu belum ada | Urgent tersimpan, weekly tetap menjadi kewajiban terpisah. |
| Riwayat | SM aktif membuka laporan SPV area sebelum tanggal mulai assignment | Daftar, detail dan file/foto laporan dapat dibaca; expense lama mengikuti aturan scope expense sendiri. |
| Ekspor expense | Owner/Admin/SM berizin memilih minggu | Unduhan `.csv` dengan `text/csv`; SPV ditolak bila mencoba endpoint ekspor. |
| File privat | Pengguna tanpa sesi atau di luar scope meminta isi file | BE menolak, termasuk saat browser mengirim header cache bersyarat. |

Kriteria di tabel merupakan target perilaku; keberadaan source/test mock tidak menyatakan skenario sudah dieksekusi pada browser dan database production. Rencana uji lingkungan nyata ada di [07](07-development-plan.md).

## Kriteria unggah/laporan — keputusan 9 Desember 2026

Kriteria berikut melengkapi US-07..09, US-15/16, US-28..31 dan kebutuhan integritas/privasi/performa. Label `UL-*` adalah identitas checklist perubahan ini, bukan penomoran ulang BR historis.

| ID | Kriteria penerimaan | Bukti dan batas |
| --- | --- | --- |
| UL-01 | SPV dapat mengirim 1–15 foto JPG/JPEG/PNG/HEIC/HEIF; WebP baru ditolak, WebP lama tetap dapat diekspor | Validasi FE/BE, reservasi atomik dan finalisasi; tes format/15/16/duplikat ada. SM tetap 20, dokumen memiliki policy sendiri. |
| UL-02 | Isi gambar benar-benar didekode/normalisasi sebelum READY, bukan ditunda ke PDF | Completion existing, sumber maksimal 5 MiB/25 juta piksel, JPEG hasil maksimal 1 MiB/sisi 1600; tes HEIC nyata dan MIME/korup ada. |
| UL-03 | Pembatalan sebelum commit dan cleanup tidak menghapus file yang sudah terikat bisnis | Lock/status bersyarat + trigger seluruh referensi file; tes PostgreSQL submit/cancel dan Drawing attach/delete pada dua urutan lulus. Tidak membuat laporan terkirim bisa dibatalkan. |
| UL-04 | Dua konfirmasi existing cukup; logout tidak meninggalkan draft/cache akun lama di FE | Step 3 + modal tetap; key draft per pengguna, auth generation/abort dan logout antartab; tes lifecycle ada, browser manual belum. |
| UL-05 | PDF privat dapat digunakan ulang bila sumber sama, tidak melewati otorisasi, tidak menyatakan ekspor lengkap bila foto gagal | Cache sumber+template tujuh hari; limit 128 foto/25 MiB hasil, deadline dan worker; tes cache/renderer ada, Drive staging belum. |
| UL-06 | Daftar kewajiban dan submit tidak perlu memuat semua laporan historis | SQL tanggal tujuan, kewajiban tertua, paginasi/count/filter dan kalender; fixture lokal 999 laporan terverifikasi, bukan benchmark produksi. |
| UL-07 | Maintenance Owner terpisah dari dashboard, hanya menghapus kandidat registry yang telah diperiksa ulang | POST ber-CSRF, cooldown 15 menit, batch lima upload/dua PDF, budget I/O 20 detik; tanpa cron baru, waktu cleanup tidak dijamin tanpa pemicu. |

Seluruh hasil browser/Drive dan aktivasi environment masih terbuka dalam [rencana uji manual](UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md).

## Perbaikan SPV disetujui 9 Desember 2026

US-28 dan US-34/35 diperinci pada [rancangan SPV](RANCANGAN-PERBAIKAN-SPV-2026-12-09.md). Home menampilkan Tepat Waktu/Terlambat/Belum Dikirim selama penugasan pada area/project aktif; hitungan seluruhnya BE, termasuk kewajiban hari ini dan minggu sebelumnya. Pengeluaran baru hanya untuk assignment aktif dan tanggal yang tercakup; riwayat milik sendiri tetap tersedia per project/area/minggu. Caption foto menggunakan modal; filter daftar laporan dihapus, filter Riwayat tetap. Uji manual SM ditangani pengguna.

## Delta kebutuhan SM pada branch implementasi

US-32/33: empat tab, kewajiban/susulan terpisah dari lateness, form bertahap dengan sesi dan tanggal kejadian. US-36: cakupan expense per tanggal penugasan, agregasi backend dan XLSX dua sheet pilihan pengguna. SM-00–SM-14 telah dikerjakan pada level kode/dokumentasi; validasi lingkungan nyata yang belum dilakukan tetap pending sesuai laporan implementasi, bukan dianggap lolos.

---

## Delta Kebutuhan `CR-06` — Disetujui 17 Desember 2026

Aturan berikut menggantikan bagian historis terkait Archive Project (`US-22`/`BR-39` untuk proyek) dan menyempurnakan alur Internal Office (`OWNER`/`ADMIN`) tanpa mengubah alur mobile `(fields)`:

| ID / Area | Status | Aturan Bisnis & Kriteria Penerimaan (`CR-06`) |
| :--- | :--- | :--- |
| `CR-06.1` Pembayaran HR (Agent & Freelance) | `Disepakati` | Status transaksi pembayaran berbasis kontrak hanya memiliki 2 enum: `ACTIVE` dan `CANCELLED` (menggantikan `VOIDED`). Seluruh penamaan di UI menggunakan istilah **Batal Pembayaran** / **Dibatalkan** (tanpa istilah "Void"). Pembatalan tetap bersifat non-destruktif (alasan wajib) dan menghitung ulang saldo kontrak otomatis. |
| `CR-06.2` Input Nominal Kontrak & Cicilan | `Disepakati` | Format pemisah ribuan Rupiah ditampilkan langsung di dalam input field nominal tanpa baris teks pratinjau terpisah di bawahnya; nilai yang dikirim ke API tetap berupa string digit integer bersih. |
| `CR-06.3` Penamaan Bukti Pembayaran | `Disepakati` | Setiap unggahan `PAYMENT_PROOF` diberi nama file otomatis oleh server mengikuti pola `BP-{AGT\|FRL}-{NAMA}-{YYYYMMDD}-{6HEX}.{ext}` berdasarkan tipe & nama penerima (`ExternalPayee`) serta tanggal WIB saat unggah. |
| `CR-06.4` Filter Periode Laporan Harian | `Disepakati` | Input rentang tanggal (`Dari tanggal` – `Sampai tanggal`) pada daftar Laporan Harian Office memakai konfirmasi tombol **"Terapkan"** (dan tombol `Enter`) agar permintaan pencarian tidak langsung terpicu saat mengetik. |
| `CR-06.5` Navigasi Child Project Detail | `Disepakati` | Seluruh halaman turunan di bawah Detail Project (`Drawing`, `Comms In`, `Comms Out`, `Document Out`, `Daily Report`, `Monthly Report`) menyediakan tombol kembali `← Kembali ke Overview & Area` menuju `/office/projects/[projectId]`. |
| `CR-06.6` Filter Tanggal Laporan SM | `Disepakati` | Daftar Laporan Site Manager di Office mendukung filter rentang tanggal `dateFrom`–`dateTo` berdasarkan tanggal laporan/periode (`eventDate` untuk Mendesak, `routineWeekStart` untuk Rutin Mingguan) dengan tombol konfirmasi **"Terapkan"**. `submittedAt` tetap digunakan pada tampilan detail untuk memperjelas waktu pengiriman. |
| `CR-06.7` Detail Project & `AreaCard` | `Disepakati` | Penamaan tombol header Detail Project diseragamkan ke istilah `"Project"` (`"Kembali ke Semua Project"`, `"Edit Project"`). Pada `AreaCard`, aksi `Riwayat` & `Edit` berupa tombol ikon aksesibel di kanan atas, dan 2 tombol assignment (`Ganti/Tugaskan SPV` & `Ganti/Tugaskan SM`) ditata sejajar rapi 2 kolom di footer. |
| `CR-06.8` Tanggal di Detail Laporan Harian | `Disepakati` | Di bawah judul halaman Detail Laporan Harian hanya menampilkan tanggal laporan (`reportDate`) tanpa detail jam; kartu **Paraf Pengirim** menampilkan tanggal dan jam aktual pengiriman dari `submittedAt` pada zona waktu proyek. |
| `CR-06.9` Penghapusan Archive Project | `Disepakati` | Fitur Archive Project dihapus end-to-end (menu sidebar, halaman `/office/archive`, endpoint arsip/pulihkan/complete, dan kolom `projects.archived_at`). Enum `ProjectStatus` terdiri dari 3 status: `PERSIAPAN`, `BERJALAN`, dan `SELESAI`, seluruhnya tampil di `/office/projects` dengan filter default **Semua Status** (`Semua` \| `Berjalan` \| `Persiapan` \| `Selesai`). Perubahan status dilakukan lewat form `Edit Project`; proyek berstatus `SELESAI` bersifat baca-saja untuk area/dokumen/laporan namun **Owner** tetap dapat mengubah statusnya kembali. Fitur **Arsip Drawing** (`drawings.archived_at`) tetap dipertahankan. |
