# 06 — Spesifikasi UI yang terpasang

## Revisi akun dan daftar SPV — 15 Desember 2026

Acuan terbaru: [drawer profil, Laporan Harian dan Riwayat](REVISI-AKUN-LAPORAN-RIWAYAT-SPV-2026-12-15.md). Drawer akun bawah membuka Profil/Bantuan khusus SPV; navbar tetap existing. Laporan Tertunda memakai total respons server, kartu aktif Perlu Segera Dibuat dan antrean terkunci. DTO kewajiban menambah `requiredReportDate` dari server. Riwayat memakai kartu bertanggal/status/waktu kirim/Detail dengan pagination. Query detail SPV memaksa pemilik pada kondisi repository; daftar/penugasan tetap dari aktor sesi. Tidak ada endpoint atau schema baru.

## Standar visual dan daftar Laporan SPV — 15 Desember 2026

Laporan hanya menampilkan kewajiban yang belum dibuat, tanpa kartu Lihat laporan atau riwayat SUBMITTED. Riwayat/detail tetap menampilkan laporan terkirim milik SPV. Empty state kewajiban menjelaskan bahwa seluruh kewajiban telah dipenuhi dan laporan tersedia di Riwayat.

Tema SPV memetakan token khusus ke variabel umum primitive shared melalui `.supervisor-ui` pada shell/portal. Judul Plus Jakarta Sans, isi/kontrol/angka Inter, lantai teks 14 px, target sentuh 48 px, radius 12/16/32 px dan satu overlap panel. Warna Belum Dikirim = bahaya, Terlambat = peringatan. Overlay sukses SPV tetap gelap; overlay SM tetap miliknya sendiri. Kalender menjaga target 48 px melalui scroll lokal pada modal sempit. Rincian implementasi dan verifikasi: [laporan perubahan](PENYELARASAN-DESAIN-DAN-KEWAJIBAN-SPV-2026-12-15.md).

## Alur aktif SM Rutin/Mendesak dan validasi foto Fields - 14 Desember 2026

| Tahap | Tampilan dan perilaku |
| --- | --- |
| Ringkasan SM | Modal existing berisi konteks, isi dan foto. Tombol Kirim Laporan; Batal kembali mengedit. |
| Unggah SM | Langsung layar penuh tema terang MD SM, Lottie konstruksi lokal, persentase, jumlah foto READY, byte terkirim/total file yang diketahui dan petunjuk tetap membuka aplikasi. Tidak ada kilasan form. |
| Saving SM | Tahan di bawah 100 persen sampai server memastikan tersimpan. Label menyimpan/memastikan; tombol batal dinonaktifkan, termasuk pada dialog batal yang sudah terbuka. |
| Belum pasti | Tampilkan Periksa hasil pengiriman; blok submit ulang sampai status dipastikan. Bila OPEN, tampilkan error belum tersimpan dan pertahankan foto READY untuk retry. |
| Sukses SM | ManagerReportSuccessOverlay khusus SM: animasi centang, latar terang, waktu server Asia/Jakarta, area dan jumlah foto. Tidak memakai/mengubah overlay sukses bersama Supervisor dan tidak auto-close. |
| Selesai/Back | Lepas history modal dan penjaga form, lalu Next router.replace('/fields/site-manager/reports'). Draft selesai dihapus; Back tidak membuka kembali form dengan ID pengiriman yang selesai. |

Ukuran berasal dari File.size sesudah persiapan/kompresi. Persentase berbasis event upload byte browser, berbobot ukuran file dan dibulatkan; bukan persentase transaksi DB/Drive final. Foto hasil pemulihan tanpa File lokal dihitung READY bila ada receipt, tetapi ukuran yang tidak diketahui tidak direkayasa. UI ini tidak menambah query API/DB untuk progres.

Visual unggah dan sukses terpisah dari splash login Fields. Lottie dimuat dinamis; reduced motion memakai ikon statis tanpa memuat player/asset, kegagalan animasi memakai fallback dan tidak menghalangi pengiriman. Dialog menangani fokus dan akses modal; form di belakang inert. CSS dibatasi kelas layar transfer SM.

Error validasi foto lokal diperiksa terhadap pilihan terkini, sehingga pesan Sertakan 1-20 foto tidak tertinggal setelah foto valid. Error server tidak dihapus hanya karena foto/caption berubah. SPV juga menghentikan pesan error langkah foto setelah semua foto valid. Tampilan sukses SPV dan alur edit langkah SPV lainnya tetap existing.

## Perubahan schema dan seed — 13 Desember 2026

Lihat [PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md](PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md) untuk keputusan terbaru. Lokasi per laporan harian dan ReportUnlock dikeluarkan dari source/schema target; lokasi proyek tetap ada. Seed baru melakukan reset tabel aplikasi secara eksplisit dan memakai username role. Generate, migrasi, seed, dan validasi constraint baru belum dijalankan serta menunggu persetujuan pengguna. Catatan lama di bawah bersifat historis bila bertentangan dengan perubahan ini.


## Implementasi SM — 10 Desember 2026

Paket SM telah diimplementasikan pada branch lokal `feat/site-manager-e2e` BE/FE. [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md) adalah sumber status terbaru: kode fitur, DTO/schema, tampilan berbasis prototipe dan bukti tes. Migrasi diuji pada PostgreSQL dummy lokal; belum diterapkan ke database aplikasi. Belum commit/push/deploy. Server FE/BE audit dihentikan atas permintaan pengguna.

[Rancangan awal](RANCANGAN-PERBAIKAN-SM-2026-12-10.md) dan [template XLSX dua sheet](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx) tetap tersimpan. Catatan baseline lama tentang XLSX/akses susulan yang belum diputuskan digantikan oleh delta SM ini; fakta dan gate SPV/Office lain tetap berlaku. Shared hanya disentuh untuk kebutuhan lintas modul yang disebutkan pada laporan implementasi.

Sumber route adalah `fe/src/app`; route group `(auth)`, `(office)`, `(fields)` tidak menjadi bagian URL. FE memakai shell Office, Supervisor, dan Site Manager terpisah. Respons BE menentukan isi daftar, filter, urutan, status, jumlah dan kewajiban; FE hanya menampilkan, mengumpulkan input dan mencegah aksi yang jelas belum boleh sebagai bantuan UX. Seluruh larangan diulangi BE.

| Surface | URL utama | Isi saat ini |
| --- | --- | --- |
| Umum | `/login` | Form login, CSRF/cookie; bootstrap profil `/auth/me`. |
| Office | `/office/dashboard`, `/office/projects`, `/office/projects/[projectId]`, `/office/archive`, `/office/members` | Ringkasan BE, daftar/detail proyek dan area, arsip, manajemen akun. |
| Office | `/office/reports`, `/office/reports/[reportId]`, `/office/site-manager-reports` | Baca laporan dan ekspor PDF sesuai izin. |
| Office | `/office/projects/[projectId]/drawings`, `document-out`, `document-in/reports/{daily,monthly}`, `comms/{in,out}` | Dokumen, drawing, komunikasi dan konteks proyek. |
| Office | `/office/finance`, `/office/hr/freelance/payment`, `/office/hr/agent/payment` | Expense dan pembayaran sesuai role. Ekspor expense berupa CSV. |
| Supervisor | `/fields/supervisor/home`, `projects`, `reports`, `reports/new`, `reports/[reportId]`, `history`, `finance` | Home/daftar berbasis BE, form laporan, foto, riwayat, expense. Form memandu tanggal tertua dari obligation BE. |
| Site Manager | `/fields/site-manager/home`, `projects`, `reports`, `reports/new`, `reports/[reportId]`, `history`, `supervisor-reports`, `finance` | Kewajiban weekly, laporan urgent, baca laporan SPV dalam area aktif, expense. |

Halaman `page.tsx` menghubungkan URL ke komponen workspace. Hook React Query mengambil data lewat API client `src/core/api/http-client.ts` dan modul API fitur. Draf laporan SPV dapat tersimpan di `sessionStorage` agar formulir pulih; itu bukan token auth. `AuthBootstrap` mengarahkan role ke shell yang sesuai. UI tidak boleh menyimpulkan keterlambatan dari jam browser sebagai keputusan akhir.

Dokumen desain layar lama seperti `supervisor-mobile-redesign-plan.md` dan `login-splash-motion.md` mencatat keputusan visual pada masanya. Gunakan route dan alur pada dokumen ini bila path lama seperti `/field/*` muncul di catatan lama. Audit visual responsif/aksesibilitas melalui browser nyata belum dilakukan pada pekerjaan sinkronisasi dokumen ini.

## Shell, navigasi, dan state umum

`app/layout.tsx` memuat style/provider; `(auth)` memakai tampilan login; `(office)` memakai shell navigasi Office; `(fields)` membagi layout Supervisor dan Site Manager. `AuthBootstrap` menahan konten saat `/auth/me` masih berjalan, lalu mengarahkan pengguna ke home role yang sesuai. URL Office utama `/office/*`, SPV `/fields/supervisor/*`, SM `/fields/site-manager/*`; route group dalam tanda kurung bukan URL.

Layar data sebaiknya mengomunikasikan empat keadaan: memuat, gagal (dengan retry), kosong, dan berisi. Banyak komponen saat ini memakai `AsyncStateView` atau fallback khusus. Itu adalah panduan presentasi, bukan alasan FE mengganti filter/status BE. Pengguna yang menerima `401` terminal keluar dari shell setelah cache privat dibersihkan. Akses `403` harus terlihat sebagai penolakan, bukan daftar kosong palsu.

## Rincian halaman Office

| URL/kelompok | Data dan tindakan | Keputusan BE yang dipakai UI |
| --- | --- | --- |
| `/office/dashboard` | Ringkasan proyek/area, status laporan, kedisiplinan SPV; pilihan filter/search | KPI, statusFilter, tier dan hasil urut/filter dari endpoint dashboard. |
| `/office/projects`, `/office/projects/[projectId]` | Daftar/detail, area, assignment, lifecycle project | Role mutasi, assignment aktif dan riwayat, eligibility proyek dari BE. |
| `/office/archive` | Kelompok project arsip dan jumlah | Status arsip, tahun/kelompok dan total dari BE; FE tidak membangun ulang hitungan. |
| `/office/projects/[projectId]/drawings` | Daftar, cari, arsip drawing | Hasil pencarian/status arsip dari BE, aksi mutasi Owner. |
| `/office/projects/[projectId]/document-out` | Daftar dan unggah Quotation/BAST/Invoice | Otorisasi Owner dan validasi file di BE. |
| `/office/projects/[projectId]/comms/in`, `/comms/out` | Komunikasi masuk/keluar, lampiran dan filter | Direction, pencarian, urutan dan scope dari BE. |
| `/office/projects/[projectId]/document-in/reports/daily`, `/monthly` | Akses laporan dalam konteks proyek | Filter laporan dan PDF di BE. |
| `/office/reports`, `/office/reports/[reportId]` | Daftar/detail, foto, export PDF laporan/rentang | Data laporan, late/status, halaman dan hak baca dari BE. Tidak ada tombol revisi laporan aktif. |
| `/office/site-manager-reports`, detail | Daftar dan detail laporan weekly/urgent SM | Isi dan foto dari BE tanpa approval tambahan. |
| `/office/finance` | Daftar/rekap expense, ekspor | Ringkasan dan izin dari BE; tombol menyimpan `.csv`, bukan `.xlsx`. |
| `/office/members` | Pengelolaan akun dan status aktif | Disable/reset/role dilakukan BE; UI tidak menentukan apakah sesi lain masih sah. |
| `/office/hr/freelance/payment`, `/office/hr/agent/payment` | Pembayaran/cicilan/catatan | Endpoint Owner saja; admin tidak boleh diberi akses lewat UI. |

## Rincian halaman Supervisor

| URL/kelompok | Perilaku UI | Kontrak akhir |
| --- | --- | --- |
| `/fields/supervisor/home` | Ringkasan tugas/area dan tautan tindakan | Data home dari BE, bukan hitungan kewajiban FE. |
| `/fields/supervisor/projects`, detail, drawing, comms | Baca proyek/area dan lampiran dalam scope | BE menolak area di luar assignment. |
| `/fields/supervisor/reports` | Daftar kewajiban dan riwayat, filter/status | BE menyediakan `my-obligations`, status, paginasi dan tanggal tertua. |
| `/fields/supervisor/reports/new` | Form laporan WORK/NO_WORK, foto, review dan konfirmasi; tombol untuk tanggal berikutnya dapat nonaktif | Submit selalu dicek BE: satu area aktif, tanggal sah, foto, urutan tertua, late 17 WIB. Draf `sessionStorage` hanya membantu pulih form. |
| `/fields/supervisor/reports/[reportId]`, `/history` | Detail, galeri foto, daftar laporan lampau | BE memverifikasi scope file/detail. Tidak ada edit/revisi laporan. |
| `/fields/supervisor/finance` | Catat pengeluaran dengan bukti, lihat daftar dan ringkasan mingguan | BE memvalidasi nominal/kategori/area; SPV tidak mengekspor. |

Jika tanggal tertua melewati cutoff, label UI harus mengatakan **terlambat tetapi tetap dapat dikirim**. Jika user mencoba tanggal berikutnya, FE dapat menonaktifkan tombol namun BE tetap wajib mengembalikan `PREVIOUS_REPORT_REQUIRED` pada request langsung. Jam browser tidak menjadi sumber kebenaran status.

## Rincian halaman Site Manager

| URL/kelompok | Perilaku UI | Kontrak akhir |
| --- | --- | --- |
| `/fields/site-manager/home`, `/projects`, detail | Ringkasan dan beberapa area penugasan | Scope area dari BE. |
| `/fields/site-manager/reports`, `/history` | Kewajiban weekly, riwayat weekly/urgent, label deadline WIB | BE menghitung kewajiban mingguan termasuk minggu lampau. |
| `/fields/site-manager/reports/new`, detail | Pilih weekly atau urgent, blok teks/poin dan foto berketerangan | Weekly menerima `weekStart`, satu per area/minggu; urgent bebas waktu, tidak memenuhi weekly. |
| `/fields/site-manager/supervisor-reports`, detail | Baca laporan harian SPV termasuk foto terdahulu di area yang masih aktif | BE memeriksa assignment aktif pada area; tidak menunggu approval. |
| `/fields/site-manager/finance` | Lihat expense area berizin, ringkasan dan ekspor | BE memakai scope expense tersendiri; unduhan `.csv`. |

Contoh label: weekly untuk Sabtu 5 Desember yang dikirim Senin 7 Desember tetap berada pada minggu yang mulai Senin 30 November dan tampil terlambat. UI boleh menunjukkan tanggal jatuh tempo, tetapi nilai `late` dan kewajiban tetap berasal dari BE.

## Batas desain dan verifikasi visual

Dokumen ini mendeskripsikan route/alur yang ada di source. Ukuran target sentuh, kontras, safe area, responsivitas nyata, pembaca layar dan perilaku offline perlu diperiksa pada browser/perangkat. Hasil test Node dan build halaman tidak mengukur kualitas visual. Perubahan visual baru sebaiknya dicatat dengan screenshot, route, viewport dan hasil uji manual.

## Penyesuaian unggah dan sesi privat — 9 Desember 2026

Form SPV mempertahankan summary langkah 3 dan satu modal kirim. Tidak menambah revisi/approval/konfirmasi lain. Pilihan baru maksimal 15 foto JPG/JPEG/PNG/HEIC/HEIF; input accept eksplisit. JPEG/PNG memakai kompresor browser existing, HEIC dikirim untuk konversi BE dan dapat menampilkan placeholder sebelum tersedia JPEG. HEIC sumber >5 MiB ditolak awal. Dua worker upload membatasi request; completion menunggu validasi/normalisasi sebelum foto dianggap siap.

Draft sessionStorage memakai userId+area+tanggal serta payload userId. Key lama tidak dipulihkan lintas akun. Logout/auth terminal/pergantian user memusatkan penghapusan draft/cache/URL lokal dan abort upload; generation guard mengabaikan hasil async sesi lama. Event storage menyiarkan logout ke tab lain. Menghapus access/refresh cookie saja tidak cukup untuk membersihkan state formulir privat.

Dashboard Owner menjalankan `useOwnerMaintenance` sesudah data utama siap, pada requestAnimationFrame terpisah. Request POST memakai CSRF; error diabaikan untuk menjaga dashboard. Admin tidak memicu maintenance. Tidak dibuat halaman/role Developer; gagasan itu hanya catatan tim.

Ekspor PDF tetap backend: gambar preview browser tidak menjadi sumber langsung PDF. FE menunggu Blob (timeout 75 detik), memperlihatkan error ekspor ketika sumber gagal dan memberi pengguna kesempatan memperkecil rentang atau mencoba kembali. Cache PDF sumber sama berada privat di backend. Skenario browser masih **belum dijalankan**, lihat [UM-01–UM-15](UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md).

## Delta layar SPV — 9 Desember 2026

- Home: Ringkasan Laporan selama penugasan aktif; label Tepat Waktu/Terlambat/Belum Dikirim, angka dari BE.
- Reports list: tanpa filter, refresh/pagination tetap. Riwayat mempertahankan filter dan memakai AsyncStateView.
- Reports new: status selebar thumbnail, caption pada PhotoCaptionDialog (foto utuh, textarea, simpan/batal). Viewer SPV juga dipakai bukti keuangan dan gambar project.
- Detail riwayat: tombol kembali konten dihapus; header back tetap.
- Finance: SupervisorPageLayout; chart/total tengah, rincian kiri, kartu kategori, info dan bukti bertema SPV. Area/minggu/page berada dalam URL.
- Route baru `/fields/supervisor/finance/new`: form satu halaman, project/area readonly, kategori/tanggal/nominal/keterangan/bukti; sukses kembali ke minggu transaksi. Tanpa stepper.
- AsyncStateView memakai skeleton per konten, termasuk finance/form/project/detail/files/history. Auth bootstrap tidak membuat skeleton navigasi bawah; shell mempertahankan navigasi saat loading data.
- Token portal pada `supervisor-ui.css`; Dialog/Select/Sheet SPV memakai tema tersebut. RadioGroup/Progress menggunakan Base UI dalam direktori shadcn existing.

Lihat [uji manual](UJI-MANUAL-SPV-2026-12-09.md); pemeriksaan visual/browser dan SM 15 foto belum dijalankan agen.

## Perapian lanjutan SPV

Home tanpa catatan penjelas dan ikon metrik. Foto tanpa placeholder caption kosong; caption ada maksimal dua baris. Finance memakai kartu project/area, tanpa judul/info tambahan. Form baru memiliki padding ekstra, input rupiah dengan separator tampilan, picker foto yang jelas, serta modal konfirmasi dan animasi uploading/saving/success/failed. Nilai uang tetap digit integer pada RHF/API. Success hanya setelah save BE; navigasi manual melalui Lihat Riwayat Pengeluaran. Reduced motion aktif.

## SPV — tanggal dan navigasi form

Tiga picker memakai SupervisorDatePicker DD/MM/YYYY (API ISO). Back menutup overlay atau meminta konfirmasi meninggalkan form berisi data. Bukti pengeluaran 1–10 dengan status per foto. Input file hidden tidak mengambil lebar halaman. Lihat [IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md](IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md).

## Delta UI SM sesuai prototipe pengguna

Empat tab; Beranda dengan header indigo–ungu, kartu ringkasan dan menu 3×2; Laporan dengan pil Kewajiban/Riwayat dan filter; form Keterangan → Foto → Konfirmasi; Keuangan dengan donut/agregasi server; Project/Drawing/Comms/Akun/Bantuan khusus workspace SM. Primitive shadcn dan portal bertema lokal SM; Office/SPV tidak diubah temanya. Tampilan terakhir disesuaikan dari source HTML; pengecekan browser dihentikan sesuai permintaan pengguna.


## Addendum — Revisi Keuangan SM, 13 Desember 2026

Route `/fields/site-manager/finance` mengikuti desain SM bagian 17 dengan tab default Ringkasan. Ringkasan proyek seluruh area berizin terpisah dari filter Transaksi. Detail area memakai `detailAreaId` pada URL, header fokus dan tanpa navigasi bawah. Viewer bukti mendukung panah/swipe/zoom serta navigasi transaksi dalam halaman aktif dengan batas dinyatakan eksplisit.

State URL: `projectId,weekStart,tab,detailAreaId,areaId,category,sortBy,page`. Ganti project/minggu mereset detail/filter/sort/page; filter/sort mereset pagination. Context dan summary memakai minggu Senin–Minggu yang sama. Total/count/persentase/kontribusi memakai agregat server termasuk area nol. Nama SPV mengikuti pembuat transaksi; area nol tidak diklaim belum melapor.

Ekspor Ringkasan = seluruh area berizin project/minggu; Transaksi = scope filter; Detail = area/minggu. Konfirmasi menunjukkan scope dan jumlah lintas halaman. Modul membaca dan ekspor tanpa status pemeriksaan/klarifikasi. Loading/error/empty/success dipisah; kegagalan tidak disamarkan sebagai Rp 0.

Spesifikasi lengkap: FE `DESIGN-SITE-MANAGER.md` bagian 10. Verifikasi: `docs/REVISI-KEUANGAN-SM-2026-12-13.md`.


## Addendum — Loading SM, 14 Desember 2026

Loading SM menggunakan frame shell/navigasi/metadata route bersama dari auth sampai halaman aktif. Preview awal mengikuti tema SM; pola konten dipakai ulang pada fallback route/Suspense dan adapter `ManagerAsyncStateView` yang tetap memakai `AsyncStateView` global. Route/query tab dan detail area menentukan keluarga skeleton; header shell tidak digandakan.

Tidak ada data halaman atau kontrol aktif sebelum sesi diizinkan. Pembacaan pathname/query runtime memakai batas Suspense; fallback awal berupa frame SM sederhana. Bentuk loading menggunakan CSS tanpa gambar/API/timer baru, serta mengikuti reduced motion. Form tidak direset selama pengecekan konteks.

Refetch pada query yang sama mempertahankan data disertai indikator. Kegagalan sementara menampilkan notice/retry; penolakan izin, akun nonaktif, record hilang atau request 4xx nonsementara mengganti konten dengan error. Tidak mengambil placeholder dari filter/scope sebelumnya atau mengubah query key/cache existing.

Spesifikasi rinci: `fe/DESIGN-SITE-MANAGER.md` bagian 18. Hasil verifikasi: `docs/REVISI-LOADING-SM-2026-12-14.md`. Implementasi ini khusus SM; tidak mengubah kontrak backend atau alur SPV.


## Addendum — Splash setelah login manual SM, 14 Desember 2026

Alur manual SM: login sukses → overlay hitam konstruksi 3 detik + brand login asli → tahan 600ms → fade 200ms ke Beranda yang dimuat di belakang. Jika Beranda belum selesai, tunggu sampai settled atau deadline 8 detik. Player gagal memakai brand statis; deadline melepas overlay ke skeleton/error existing. Reduced motion tidak memuat player/asset atau menunggu durasi animasi/jeda.

Penanda hanya dalam memori, terikat role SITE_MANAGER/ID akun/generasi login; tidak ada route/history entry tambahan. Reload, sesi aktif, login gagal, login role lain dan navigasi biasa tidak memainkan intro konstruksi. Back/logout menghapus penanda. Splash tidak mengganti guard autentikasi atau menambah request Beranda.

Logo `/brand/archistudio-logo.webp`, wordmark dan caption dari login berbagi komponen AuthBrand. Emblem/teks bawaan `.lottie` diganti; form login tetap nomor HP/username. Player lottie-web dipasang pengguna dan dimuat dinamis, asset JSON lokal. Acuan detail: FE `DESIGN-SITE-MANAGER.md` bagian 19; verifikasi: `docs/SPLASH-LOGIN-SM-2026-12-14.md`.


## Addendum — Splash shared Fields SM/SPV, 14 Desember 2026

Perluasan keputusan pengguna: splash konstruksi setelah login manual kini berlaku untuk **SM dan SPV**, menggunakan satu komponen/player/CSS di shared, satu asset `/animations/fields-construction.json` dan satu store penanda core yang terikat ID akun/role/generasi. Tidak ada dependensi SPV ke SM atau shared ke workspace.

Kesiapan dibaca dari cache tanpa query/request baru: SM memakai bootstrap SM; SPV memakai Home SPV dan laporan terakhir. Query key/parameter SPV existing dipusatkan tanpa perubahan nilainya. Kegagalan membuka penanganan error halaman, dengan deadline 8 detik untuk request yang tidak selesai.

Visual putih/hitam, jarak brand, durasi 3 detik + jeda/fade, reduced motion dan fallback dipertahankan. Reload/sesi aktif/login gagal/role Office tidak memutar intro; Back/logout membersihkan penanda. Ketentuan SM-only/pengecualian SPV dalam addendum sebelumnya menjadi catatan historis. Acuan terbaru: `docs/SPLASH-FIELDS-SM-SPV-2026-12-14.md`.


### Perbaikan filter Fields SM/SPV — 14 Desember 2026

Header, navigasi, tab dan input/filter tetap mounted saat hasil query berubah. Pagination/search pada scope sama memakai hasil sebelumnya dengan status pembaruan dan aksi hasil sementara dinonaktifkan. Pergantian project/area/minggu membatasi skeleton pada data terkait. Scope dibandingkan eksplisit di hook, tanpa placeholder global atau perubahan izin server. Keuangan SM memisahkan context/summary/list; SPV mempertahankan kontrol periode tanpa remount area/minggu. Lihat `PERBAIKAN-FILTER-SM-SPV-2026-12-14.md` pada docs root/frontend untuk rincian dan verifikasi.


### Pemeriksaan sesi global — 14 Desember 2026

Scope root dan guest menggunakan `SessionCheckView` shared: logo asli, wordmark dan tagline ArchiStudio di tengah latar charcoal, responsif dan reduced-motion. Tidak memakai skeleton/titik/spinner pada entry global atau durasi animasi wajib. Intro sebelum form Login digabungkan ke pemeriksaan sesi ini; splash konstruksi setelah login Fields tetap terpisah. Sesi aktif menuju workspace role, 401 menuju Login, kegagalan jaringan/server menampilkan retry. Rincian dan verifikasi: `docs/PEMERIKSAAN-SESI-GLOBAL-2026-12-14.md` pada root/frontend.
