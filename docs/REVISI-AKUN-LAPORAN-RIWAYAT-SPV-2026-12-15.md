# Revisi akun, Laporan Harian dan Riwayat SPV — 15 Desember 2026

## Perubahan

Header SPV menggunakan ikon profil yang membuka drawer dari bawah, mengikuti pola interaksi SM melalui primitive Drawer shared. Source SPV tidak mengimpor komponen SM. Isi drawer adalah identitas Supervisor, Profil Saya, Pusat Bantuan dan Keluar dari Akun. Drawer tidak mengambil daftar anggota, profil orang lain, assignment atau laporan saat dibuka; identitas memakai sesi yang sudah diperiksa.

Profil dan Bantuan menjadi route `/fields/supervisor/account` dan `/fields/supervisor/help`, tanpa navigasi bawah. Profil membaca identitas akun aktif dan memakai query/cache Home SPV existing untuk konteks penugasan. Bantuan memuat panduan laporan harian, urutan tanggal, pemulihan foto, status pengiriman dan pengeluaran SPV, tanpa mengarang kontak kantor. Halaman edit laporan/pengeluaran tidak menampilkan menu akun agar tidak melewati penjaga form; header layar utama pada lima menu navigasi memakai ikon profil baru. Navbar existing dipertahankan.

Drawer memiliki entry history sendiri. Back menutupnya tanpa meninggalkan halaman. Sebelum membuka Profil/Bantuan atau logout, entry drawer dilepas terlebih dahulu. Logout memakai mutasi auth existing: server logout, pembersihan sesi/query/draft privat, lalu kembali ke Login. Tidak membuat route logout yang mengubah sesi melalui GET.

## Laporan Harian

Judul halaman menjadi **Laporan Harian**, sedangkan label tab navigasi tetap Laporan. Toolbar menampilkan **Laporan Tertunda** dengan counter di sebelah kanan judul dan Segarkan. Counter menggunakan `meta.totalItems` dari respons paginasi yang sama, bukan panjang halaman atau hitungan browser. Error tidak ditampilkan sebagai nol palsu.

Kartu yang dapat dikerjakan memakai badge amber **Perlu Segera Dibuat**, identitas project, area, Batas Waktu dan tombol Buat Laporan. Kartu berikutnya memakai permukaan netral, ikon gembok, badge **Antrean Berikutnya · Terkunci**, Jadwal serta pesan tanggal prasyarat. Warna ini mengikuti referensi pengguna terbaru; warna metrik Belum Dikirim di Beranda tidak diubah.

Backend menambahkan `requiredReportDate` pada DTO work item: null untuk kartu yang dapat dibuat, tanggal kewajiban tertua untuk yang terkunci. Nilai berasal dari window `first_date` yang sudah dihitung query terotorisasi, sebelum LIMIT/OFFSET; tidak menambah query atau menyimpulkan tanggal dari halaman aktif. Karena itu halaman kedua tetap menyebut tanggal prasyarat yang benar. Query tetap hanya memuat kewajiban belum dibuat, tanpa riwayat SUBMITTED. Hook meneruskan AbortSignal untuk request yang tidak lagi dipakai.

## Riwayat

Kartu mengikuti referensi: strip tanggal, badge Terkirim dengan centang, nama project, area, waktu kirim dan tautan Detail. Laporan terlambat tetap diberi penanda Terlambat tersendiri; badge terkirim tidak menyatakan ketepatan waktu. Waktu berasal dari `submittedAt` server, diformat dalam zona project. Nilai hilang/invalid tidak diganti jam saat ini.

Pengelompokan tanggal tetap mengikuti hasil server yang sudah difilter/paginasi. Jumlah kelompok dihitung dari kartu yang terlihat; pada hasil lebih dari satu halaman diberi keterangan **di halaman ini**, sehingga tidak mengaku sebagai agregat seluruh riwayat. Total hasil dan pagination berasal dari metadata server, tetap di bawah daftar. Search memakai debounce dan AbortSignal existing; tidak mengambil seluruh riwayat atau menjalankan query per kartu/kelompok.

## Scope dan keamanan

- Daftar laporan tetap memaksa `supervisorId` dari sesi server. Parameter supervisor/area dari pengguna tidak dapat mengganti aktor atau memperluas hak akses.
- Query detail SPV kini memasukkan `supervisorId` ke kondisi repository sebelum mengambil record dan melakukan hidrasi. ID laporan pengguna lain menghasilkan 404 tanpa mengambil detail/foto milik aktor tersebut. Perilaku SM/Office tetap memakai scope/guard masing-masing.
- Profil menggunakan sesi sendiri dan endpoint Home SPV yang sudah terotorisasi. Tidak ada parameter ID pengguna untuk membaca profil lain.
- Tidak menambah endpoint, schema, migrasi, package, URL file publik atau cache privat global. Primitive shared dan navbar tidak diubah.

## Verifikasi

172 tes FE dan 281 tes BE lulus; typecheck FE/BE/scripts, lint terkait dan build produksi lulus. 62 pemeriksaan browser utama serta harness tambahan empty state dan pagination Riwayat lulus pada build final. Tes waktu kirim mencakup UTC → WIB, pergantian tanggal tengah malam dan timestamp hilang/invalid.

E2E menggunakan Chrome pada build produksi dan PostgreSQL disposable localhost, dengan login/cookie/CSRF nyata. Fixture terpisah memuat dua Supervisor, SM/Owner, laporan tepat waktu/terlambat, kewajiban lintas halaman, drawing dan biaya. Pemeriksaan mencakup:

- Counter total, prasyarat tanggal lintas pagination, tidak ada riwayat pada daftar kewajiban, dan transisi pengiriman → Riwayat.
- Rendering pada 360/390/448/1440 px, portal, font/target sentuh, modal filter/tanggal, profil dan bantuan.
- Drawer pada kelima halaman utama, tidak ada request tambahan saat membuka drawer, Back/dismiss, navigasi Profil/Bantuan dan pelepasan history sebelum navigasi.
- Logout server, draft privat terhapus, login akun Supervisor lain dan ketiadaan identitas, penugasan atau laporan akun lama pada layar baru.
- Manipulasi `supervisorId`, filter area aktor lain, ID detail asing, ukuran halaman di atas batas, serta endpoint yang diminta SPV tidak menuju Office/SM/members.
- Riwayat tetap berpaginasi setelah seluruh kewajiban selesai, termasuk jumlah kelompok per halaman.

Artefak workspace: `output/spv-design-e2e/{browser-results,backend-results,empty-results,privacy-results}.json`, screenshot per viewport, `360-account-drawer.png`, `360-profile.png`, `360-help.png`, dan `360-history-page-two.png`. Waktu HTTP lokal pada privacy-results adalah sampel pengujian, bukan benchmark produksi.

Harness tambahan: FE `tests/browser/spv-account-report-check.mjs`, BE `scripts/spv-report-privacy-audit.ts`. Harness utama tetap `tests/browser/spv-design-e2e.mjs` dan `scripts/verify-spv-design-e2e.ts`.

## Batas pengujian

Database dummy dibersihkan setelah selesai. Foto submit memakai metadata READY dummy; tidak menguji upload atau unduhan byte Google Drive nyata. Tidak mengklaim audit keamanan menyeluruh, pengukuran beban produksi, perangkat fisik, atau seluruh skenario offline/aksesibilitas lulus. Tidak commit/push/deploy atau mengubah database aplikasi.
