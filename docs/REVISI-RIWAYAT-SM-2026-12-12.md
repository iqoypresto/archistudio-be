# Revisi halaman Laporan SM — 12 Desember 2026

Referensi pengguna diterapkan pada header/tab dan daftar Riwayat. Isi dan mekanisme daftar Kewajiban dipertahankan. Navigasi bawah tetap Beranda, Laporan, Laporan SPV, Keuangan.

- Tabs shadcn berada di dalam area header cokelat; tab aktif putih. Header tetap sedikit rounded sesuai keputusan sebelumnya.
- Riwayat memiliki filter Project dan Jenis dalam satu baris. Tombol ikon mereset kedua filter, dan nonaktif ketika tidak ada filter aktif. Pergantian filter mengembalikan pagination ke halaman pertama.
- Setiap laporan menggunakan Card, Badge, dan tombol detail berukuran penuh dari shadcn. Isinya jenis/tanggal, status, kode project dan nama area, jumlah foto, serta cuplikan laporan.
- Rutin memakai tanggal awal periode dan status ketepatan waktu dari server. Mendesak memakai tanggal kejadian dan badge Mendesak, tanpa status tenggat mingguan. Tanggal diformat dalam zona Asia/Jakarta.
- Preview dan jumlah foto memakai DTO list yang sudah tersedia. Tidak mengambil isi penuh atau berkas foto untuk menampilkan kartu. Otorisasi, API, storage, database, PDF, dan proses pengiriman tidak berubah.
- Loading, error/retry, empty state, pagination server, dan tautan detail tetap tersedia. Label aksesibilitas tombol detail membedakan area dan tanggal.

Pemeriksaan: 116 pengujian frontend lulus, typecheck, lint, production build, diff whitespace, dan batas panjang source diperiksa. Tidak menjalankan browser atau server development. Pemeriksaan visual dan interaksi langsung masih perlu dilakukan manual.
