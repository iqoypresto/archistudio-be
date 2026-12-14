# Detail riwayat laporan SM — 12 Desember 2026

Halaman `/fields/site-manager/reports/[reportId]` mengikuti referensi pengguna dengan data laporan sebenarnya.

- Header SM berwarna cokelat memakai komponen yang sama dengan halaman SM lainnya. Header detail memuat Kembali, Unduh PDF, judul area, kode project, jenis laporan, dan deskripsi arsip. Shell tidak lagi menampilkan header kedua.
- Kembali menuju tab Riwayat. PDF memakai hook dan endpoint terproteksi yang sudah tersedia, termasuk status menyiapkan PDF serta pencegahan klik ganda selama unduhan diproses.
- Card metadata berisi jenis, status, nama area, periode mingguan atau tanggal kejadian, pengirim, tanggal kirim WIB, dan lokasi. Rutin memakai status keterlambatan dari server; Mendesak tidak diberi penilaian tenggat mingguan.
- Card Isi Laporan mempertahankan paragraf, poin, dan baris baru. Teks dirender oleh React tanpa HTML mentah.
- Card Foto Dokumentasi menampilkan jumlah foto, thumbnail, keterangan opsional, dan tombol Lihat Ukuran Penuh. Urutan foto mengikuti respons server. Kondisi tanpa foto ditampilkan dengan jelas.
- Waktu unggah tiap foto tidak ditampilkan karena DTO saat ini tidak menyediakannya. Tanggal kirim laporan tidak digunakan sebagai pengganti waktu unggah foto.
- Thumbnail dan ukuran penuh memakai mekanisme berkas terautentikasi yang sudah ada. Galeri laporan Supervisor tetap memakai variasi sebelumnya.
- Menggunakan shadcn Card, Badge, Button, dan dialog pratinjau yang sudah ada; tidak ada package, perubahan API/storage/database, atau migrasi baru.

Validasi: 116 tes frontend, typecheck, lint, production build, batas panjang source, dan diff whitespace. Browser dan server development tidak dijalankan; pemeriksaan visual/interaksi langsung tetap manual.
