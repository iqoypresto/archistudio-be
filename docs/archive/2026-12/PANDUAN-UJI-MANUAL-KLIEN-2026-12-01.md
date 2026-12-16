> **Dokumen historis.** Periksa `docs/README.md` dan spesifikasi aktif `00`–`07` sebelum menggunakannya untuk implementasi; path, auth, alur laporan dan status dapat berubah sesudah dokumen ini dibuat.

# Panduan Uji Manual ArchiStudio — 1 Desember 2026

Panduan ini untuk sesi mencoba aplikasi bersama klien. Centang langkah yang berhasil. Jika hasil berbeda, catat langkah, akun, waktu, dan tangkapan layar; lanjutkan ke langkah berikutnya bila masih memungkinkan.

## Persiapan fasilitator

- [ ] Isi `CLIENT_DEMO_PASSWORD` di `.env` BE (8–100 karakter). Untuk mulai dari data awal, jalankan `npm run prisma:seed` di folder BE **sekali sebelum sesi pertama**. Perintah ini menghapus seluruh data uji aplikasi dan file uji Drive yang tercatat, lalu mengisi fixture demo lagi. Jangan jalankan di antara sesi Owner dan Supervisor: laporan dan unggahan dari sesi Owner akan ikut terhapus.
- [ ] Seed menggunakan tanggal uji 1 Desember 2026 secara default. Bila sesi dipindah ke hari lain, isi `CLIENT_DEMO_REPORT_DATE=YYYY-MM-DD` pada `.env`, jalankan seed, lalu gunakan tanggal baru itu pada langkah-langkah di bawah.
- [ ] Buka aplikasi dari alamat yang diberikan fasilitator. Gunakan browser/HP yang tersambung internet.
- [ ] Siapkan satu foto JPG/PNG dari HP, satu gambar JPG/PNG/WebP untuk Drawing, satu PDF, satu dokumen Word/Excel, dan satu file `.txt` untuk mencoba penolakan tipe file. Siapkan juga file yang melebihi batas ukuran bila ingin menguji batas upload.
- [ ] Berikan kata sandi akun demo secara pribadi; kata sandi sengaja tidak ditulis di panduan ini. Tiap role sebaiknya memakai browser/profil terpisah, atau keluar sebelum berganti akun.
- [ ] Gunakan data proyek `CLIENT26` untuk laporan tanggal **1 Desember 2026**. Area A milik `client_supervisor`, Area B milik `client_manager`, Area C milik `client_supervisor2`.
- [ ] Gunakan `CLIENT26-LATE` untuk mencoba tunggakan dan buka kunci. `CLIENT26-ARSIP` adalah contoh proyek selesai. Contoh Comms dan pembayaran sudah ada; Drawing, Dokumen Keluar, bukti pembayaran, dan foto laporan perlu diunggah melalui aplikasi.
- [ ] Bila membuat proyek/anggota baru saat mencoba, awali kode atau nama dengan `UJI-` agar mudah dikenali. Jangan mengubah penugasan `CLIENT26` sebelum ketiga laporan tanggal 1 Desember dikirim.

| Role | Username demo | Fokus utama |
| --- | --- | --- |
| Owner | `client_owner` | Semua fungsi Office, pembayaran, dokumen, revisi, arsip |
| Admin | `client_admin` | Anggota lapangan, proyek, dashboard, Comms, PDF |
| Site Manager | `client_manager` | Laporan Area B dan akses proyek yang dipimpin |
| Supervisor A | `client_supervisor` | Laporan kerja Area A |
| Supervisor B | `client_supervisor2` | Laporan tanpa kerja Area C dan proyek tertunggak |

**Urutan yang disarankan:** Owner/Admin melihat kondisi awal dan mencoba PDF harian yang belum lengkap → Supervisor A mengirim Area A → Site Manager mengirim Area B → Supervisor B mengirim Area C → Owner/Admin mencoba PDF yang sudah lengkap, revisi, dan arsip.

## 1. Owner — alur berhasil

- [ ] **Masuk dan navigasi.** Login sebagai `client_owner`. Halaman Office terbuka. Menu Dashboard, Anggota, Proyek, Laporan, Arsip, dan HR/Pembayaran dapat diakses.
- [ ] **Dashboard.** Lihat jumlah proyek, area, anggota, aktivitas, dan pembayaran. Pilih proyek `CLIENT26`, ubah tanggal/filter, lalu pastikan angka dan daftar area ikut berubah. Proyek `CLIENT26-LATE` menampilkan tunggakan yang memerlukan perhatian.
- [ ] **Anggota.** Buat satu akun Supervisor sementara bernama `UJI-Supervisor`, ubah nama/jabatannya, lalu reset kata sandinya. Akun baru muncul di daftar dan dapat masuk menggunakan kata sandi barunya. Uji juga pembuatan/pengelolaan akun Admin sementara bila diperlukan; hanya Owner yang boleh melakukannya.
- [ ] **Proyek dan area.** Buat proyek sementara `UJI-...` dengan tanggal selesai kosong, zona waktu dan hari libur rutin. Tambahkan area dan pilih Supervisor aktif. Ubah detail area serta penugasannya; riwayat penugasan memperlihatkan pengawas dan tanggal efektif sebelumnya.
- [ ] **Project Switcher.** Buka `CLIENT26` dari daftar atau pemilih proyek. Detail proyek menampilkan Area A/B/C dan menu project yang sesuai.
- [ ] **Drawing In/Out.** Unggah gambar JPG/PNG/WebP pada proyek sementara. Gambar tampil di galeri dan dapat dibuka. Arsipkan gambar tersebut; galeri aktif menyesuaikan.
- [ ] **Dokumen Keluar.** Unggah satu PDF/Word/Excel pada kategori Quotation, BAST, atau Invoice di proyek sementara. Nama file dan tanggal unggah tampil; file dapat dibuka lalu dihapus melalui aksi Owner.
- [ ] **Comms.** Pada `CLIENT26`, lihat contoh pesan masuk dan keluar. Buat catatan baru dengan subjek dan tanggal; tambahkan lampiran PDF/Word/Excel bila tersedia. Ubah catatan itu dan pastikan perubahan tampil.
- [ ] **Pembayaran.** Buka HR → Freelance/Agent → Payment. Lihat dua contoh penerima dan catatan berstatus sudah/belum dibayar. Tambah penerima `UJI-...`, buat catatan nominal dan tanggal, ubah status/nominal, lalu tambahkan bukti JPG/PNG bila tersedia.
- [ ] **Laporan.** Pada awal sesi daftar laporan masih kosong. Setelah Area A/B/C dikirim, uji daftar aktif, pencarian, filter proyek/area, dan detail beserta foto. Buka salah satu laporan `CLIENT26` dan ubah isinya sebagai Owner; tanda “direvisi” dan riwayat perubahan tampil.
- [ ] **PDF.** Setelah ketiga area `CLIENT26` mengirim untuk 1 Desember, ekspor PDF harian proyek tersebut. Buka juga PDF bulanan Desember (ringkasan per area tanpa foto) dan PDF rentang tanggal maksimal 7 hari (laporan lengkap beserta foto); periksa nama proyek/area dan tanggal.
- [ ] **Arsip proyek.** Buka `CLIENT26-ARSIP` dan pastikan bersifat baca saja. Pada proyek sementara `UJI-...`, coba tandai selesai atau arsipkan manual, lihat di Arsip, lalu pulihkan ke Persiapan/Berjalan. Proyek kembali muncul di daftar aktif.
- [ ] **Keluar.** Logout. Halaman yang memerlukan login tidak lagi dapat dibuka dengan sesi lama.

### Owner — alur gagal yang diharapkan

- [ ] Login dengan kata sandi salah → muncul pesan gagal, tidak masuk ke aplikasi.
- [ ] Nonaktifkan akun Supervisor sementara `UJI-Supervisor`, lalu coba login dengan akun itu → ditolak. Aktifkan kembali bila masih dibutuhkan; riwayat laporan yang sudah ada tetap tersimpan.
- [ ] Buat proyek dengan kode yang sudah dipakai (`CLIENT26`) atau tanggal akhir sebelum tanggal mulai → formulir menolak dan tidak membuat proyek baru.
- [ ] Tambah area dengan kode yang sudah ada di proyek yang sama → ditolak, area lama tetap utuh.
- [ ] Unggah `.txt` sebagai Drawing/Dokumen/Comms, atau file melebihi batas modul → ditolak. Batasnya: Drawing 4 MB, Dokumen/Comms 5 MB, bukti pembayaran 2 MB.
- [ ] Buat pembayaran dengan nominal nol/negatif atau nama penerima kosong → ditolak, tidak ada catatan baru.
- [ ] Ekspor PDF harian `CLIENT26` **sebelum** semua Area A/B/C mengirim → ditolak karena laporan belum lengkap; tidak ada PDF kosong.
- [ ] Pilih rentang ekspor PDF lebih dari 7 hari → ditolak atau pilihan dicegah.
- [ ] Coba buka kunci area yang belum melewati 3 hari kerja tertunggak → ditolak dan status area tidak berubah.

## 2. Admin — alur berhasil

- [ ] **Masuk.** Login sebagai `client_admin`. Halaman Office terbuka, termasuk Dashboard, Anggota, Proyek, Laporan, Arsip, dan Comms.
- [ ] **Anggota lapangan.** Buat/ubah akun Supervisor sementara `UJI-...`, reset kata sandinya, lalu nonaktifkan akun itu. Pastikan akun nonaktif tidak dapat login. Aktifkan kembali jika masih dibutuhkan.
- [ ] **Proyek dan area.** Buat proyek sementara, isi zona waktu/hari libur, tambah area dan pengawas, lalu ganti pengawas dengan tanggal efektif. Pastikan riwayat penugasan tercatat.
- [ ] **Dashboard dan buka kunci.** Pada `CLIENT26-LATE`, lihat area yang tertunggak lebih dari 3 hari kerja. Gunakan Buka Kunci Manual dan isi alasan; Supervisor B kemudian dapat melanjutkan pelaporan dari tanggal yang dibuka.
- [ ] **Laporan dan Comms.** Cari dan filter laporan, buka detail, lihat arsip harian. Baca contoh Comms `CLIENT26`, tambah catatan baru, lalu ubah catatan tersebut.
- [ ] **PDF.** Setelah Area A/B/C selesai, ekspor PDF harian, bulanan, dan rentang tanggal untuk `CLIENT26`.
- [ ] **Arsip.** Lihat proyek selesai `CLIENT26-ARSIP` dalam mode baca. Arsip Harian mula-mula kosong; setelah Supervisor B mengirim laporan tanggal lampau di `CLIENT26-LATE`, laporan itu muncul di Arsip Harian.

### Admin — alur gagal yang diharapkan

- [ ] Coba mengelola akun Owner/Admin → pilihan tidak tersedia atau akses ditolak.
- [ ] Coba merevisi laporan terkirim → pilihan tidak tersedia atau akses ditolak; isi dan riwayat tidak berubah.
- [ ] Coba membuka Pembayaran, Dokumen Keluar, atau mengunggah/mengarsipkan Drawing → akses ditolak sesuai role.
- [ ] Coba menandai proyek selesai, mengarsipkan manual, atau memulihkan proyek → aksi tidak tersedia atau ditolak.
- [ ] Coba buka kunci area yang belum melewati 3 hari kerja tertunggak → ditolak.

## 3. Site Manager — alur berhasil

- [ ] **Masuk di HP.** Login sebagai `client_manager`. Navigasi lapangan muncul: Home, Laporan, Riwayat, dan Project.
- [ ] **Proyek.** Buka `CLIENT26`. Lihat area yang diizinkan, galeri Drawing, dan Comms. Contoh Comms dapat dibaca, tetapi tidak diedit.
- [ ] **Tugas Area B.** Pada 1 Desember, buka Laporan/Tugas, pilih `CLIENT26` → Area B → tanggal 1 Desember. Isi laporan kerja atau tanpa kerja, unggah minimal satu foto, tinjau, lalu kirim. Muncul konfirmasi terkirim, nomor laporan, dan paraf otomatis dari akun Site Manager.
- [ ] **Riwayat.** Buka laporan yang baru dikirim. Detail dan foto tampil; laporan tetap dapat dibaca setelah dikirim.
- [ ] **Logout.** Keluar dari akun sebelum berganti role.

### Site Manager — alur gagal yang diharapkan

- [ ] Coba membuat/mengubah Comms atau mengunggah lampiran Comms → aksi tidak tersedia atau ditolak.
- [ ] Coba mengirim laporan untuk Area A/C atau proyek di luar penugasan → area tidak ditawarkan atau akses ditolak.
- [ ] Coba mengubah laporan yang sudah terkirim, membuka kunci area, mengakses Pembayaran/Dokumen Keluar/PDF → aksi tidak tersedia atau ditolak.
- [ ] Pilih tanggal laporan di masa depan atau tanpa foto → pengiriman ditolak; isian form tetap dapat diperbaiki.

## 4. Supervisor A — alur berhasil

- [ ] **Masuk di HP.** Login sebagai `client_supervisor`. Home menampilkan ringkasan tugas; navigasi memiliki Home, Laporan, Riwayat, dan Project.
- [ ] **Tugas dan proyek.** Pada 1 Desember, `CLIENT26` Area A terlihat sebagai tugas sendiri. Area B/C tidak tercantum sebagai tugas yang dapat dikirim. Drawing dan Comms proyek dapat dibaca.
- [ ] **Isi laporan kerja.** Buka tanggal 1 Desember pada Area A. Isi progres, hambatan/rencana, cuaca, jumlah pekerja, dan minimal satu foto dengan keterangan. Periksa ringkasan, lalu kirim satu kali. Laporan langsung berstatus Terkirim dengan nomor `LH/CLIENT26/A/20261201` dan paraf otomatis.
- [ ] **Pemulihan form.** Sebelum mengirim, ubah isian lalu muat ulang tab yang sama; isian sementara tetap ada. Foto lokal yang belum selesai diunggah mungkin perlu dipilih ulang.
- [ ] **Riwayat.** Setelah kirim, buka Riwayat dan detail laporan. Foto, keterangan, waktu kirim, dan status keterlambatan bila relevan tampil. Tautan dari Home menuju riwayat bekerja.

### Supervisor A — alur gagal yang diharapkan

- [ ] Coba kirim laporan tanpa foto, tanpa isian wajib, atau jumlah pekerja negatif → pengiriman ditolak dan isian tidak hilang.
- [ ] Coba tanggal setelah 1 Desember sebelum tanggal wajib sebelumnya selesai, atau tanggal di masa depan → tertahan; sistem mengarahkan ke tanggal yang boleh diisi.
- [ ] Coba kirim lagi untuk Area A tanggal 1 Desember → ditolak sebagai duplikat.
- [ ] Coba mengubah laporan yang sudah terkirim → tidak bisa; revisi hanya oleh Owner.
- [ ] Coba membuka laporan milik Supervisor B, membuat Comms, mengubah proyek/penugasan, atau mengekspor PDF → akses tidak tersedia atau ditolak.

## 5. Supervisor B — alur berhasil

- [ ] Login sebagai `client_supervisor2`; Home dan Tugas menampilkan `CLIENT26` Area C dan area pada `CLIENT26-LATE`.
- [ ] Pada Area C tanggal 1 Desember, pilih **Hari Tanpa Pekerjaan**, isi alasan, unggah minimal satu foto bukti, lalu kirim. Laporan langsung Terkirim dan kewajiban tanggal itu selesai.
- [ ] Pada `CLIENT26-LATE`, perhatikan tanggal tertunggak yang paling awal. Isi satu laporan untuk tanggal lampau yang diizinkan dengan foto nyata; laporan itu langsung masuk Arsip Harian. Setelah Admin membuka kunci sesuai ambang, coba lanjutkan pelaporan pada tanggal yang dibuka.
- [ ] Buka Riwayat dan pastikan hanya laporan yang dibuat akun ini yang tampil.

### Supervisor B — alur gagal yang diharapkan

- [ ] Coba kirim Hari Tanpa Pekerjaan tanpa alasan atau foto → ditolak; data form tidak hilang.
- [ ] Coba melewati tanggal tertunggak paling awal di `CLIENT26-LATE` sebelum kunci dibuka → tanggal berikutnya tetap terkunci.
- [ ] Coba mengirim untuk Area A/B atau melihat laporan milik akun lain → akses ditolak.

## Catatan hasil bersama

| ID langkah | Berhasil / gagal | Yang terlihat di layar | Perangkat & waktu | Tangkapan layar |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |
|  |  |  |  |  |
|  |  |  |  |  |

**Catatan:** Laporan tanggal 1 Desember baru masuk Arsip Harian setelah tanggal lokal proyek tersebut berlalu. Untuk menguji arsip pada hari yang sama, kirim satu laporan tanggal lampau di `CLIENT26-LATE`. File di Google Drive hanya akan muncul setelah diunggah melalui aplikasi; seed tidak membuat file tiruan.
