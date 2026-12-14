# Laporan Supervisor untuk SM — 12 Desember 2026

## Tampilan dan alur

Halaman `/fields/site-manager/supervisor-reports` mengikuti referensi pengguna, memakai header SM cokelat dengan filter area dan tanggal di dalamnya. Daftar dikelompokkan menurut tanggal laporan (bukan waktu unggah), urut terbaru dahulu.

Setiap Card memuat kode project dan nama area, Badge ketepatan waktu dari server, nama Supervisor, ringkasan maksimal dua baris, jumlah foto, serta tombol Lihat Detail. Tidak menampilkan contoh identitas/data dari screenshot.

Filter area berasal dari bootstrap SM yang terotorisasi. Filter tanggal menggunakan dialog shadcn dan Input tanggal. Filter diproses server sebelum pagination. Pilihan disimpan di URL, pergantian filter kembali ke halaman pertama, dan tombol Semua Tanggal menghapus filter tanggal.

Pagination shadcn menampilkan rentang hasil, total laporan, maksimal tiga nomor halaman berdekatan, tombol sebelumnya/berikutnya, dan posisi halaman. Ukuran sentuh minimum 44 px. Filter tetap terbawa saat berpindah halaman; nomor aktif diberi kontras cokelat. Kondisi kosong pada halaman di luar hasil menyediakan tombol ke halaman pertama. Loading/error/retry/empty tetap tersedia.

## Keamanan dan cakupan

Aturan yang dipertahankan: SM boleh membaca laporan SPV pada area dengan penugasan SM yang aktif saat ini. Ini berbeda dari aturan arsip laporan SM sendiri. Identitas SM ditentukan sesi server; parameter area/tanggal tidak memperluas hak akses.

List, count, dan preview dibatasi server. Detail dan foto memeriksa cakupan penugasan. Area/project yang dihapus tidak dapat dibaca. File tetap melalui endpoint berkas terautentikasi; tidak menambahkan URL Drive publik atau menyimpan token/data laporan pada URL. Parameter URL hanya filter/pagination.

Perubahan backend runtime hanya menambahkan ID sebagai pengurutan kedua agar laporan bertanggal sama memiliki urutan pagination konsisten. Detail area/project terhapus sudah ditolak repository; tidak menambahkan guard duplikat. Tidak ada package, skema database, atau migrasi baru.

## Validasi

- 116 tes frontend dan 227 tes backend lulus.
- Typecheck frontend/backend, typecheck scripts backend, lint, build kedua aplikasi, audit boundaries backend, diff whitespace, dan batas panjang source diperiksa.
- Uji HTTP nyata pada PostgreSQL lokal sementara dengan akun/data dummy: pagination tanggal sama, filter tanggal/area, total hasil, preview, tanggal/page tidak valid, penolakan role SPV pada endpoint SM, serta detail lintas SM.
- Uji list/detail/foto ketika penugasan berakhir, belum dimulai, area dihapus, dan project dihapus. Uji thumbnail/full lintas SM dan validasi otorisasi sebelum respons cache 304.
- Database dummy dihapus dan proses pengujian lokal dihentikan setelah selesai. Tidak menggunakan database produksi, browser, atau server development FE/BE. Akses byte Google Drive secara langsung tidak diuji; jalur foto diuji melalui metadata dan conditional request tanpa menyentuh Drive.
- Pemeriksaan visual dan interaksi langsung tetap perlu dilakukan manual.

## Penyempurnaan badge dan dropdown area

Badge list menggunakan label tetap Tepat Waktu / Terlambat berdasarkan isLate dari server. Teks lateLabel yang lebih panjang tidak lagi dipakai di kartu list. Kontras latar, garis tepi, bobot tulisan, dan indikator titik diperkuat.

Dropdown area tetap shadcn Select, dengan lebar maksimum 320 px dibatasi viewport, rata kiri terhadap trigger, jarak bukaan 8 px, serta daftar yang dapat digulir sesuai ruang layar. Pilihan memisahkan kode project dan nama area menjadi dua baris; nama panjang membungkus agar tidak terpotong. Label pilihan disediakan untuk pencarian dengan keyboard. Warna pilihan/fokus mengikuti tema cokelat dan perubahan dibatasi khusus dropdown Laporan SPV.

Tidak mengubah API, pagination, scope penugasan, atau akses berkas. Revisi ini diperiksa dengan typecheck, lint komponen terkait, diff whitespace, dan production build; tanpa browser/server development.
