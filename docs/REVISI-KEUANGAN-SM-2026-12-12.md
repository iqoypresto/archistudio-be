# Revisi Keuangan SM — 12 Desember 2026

## Tampilan dan perilaku

Halaman Keuangan mengikuti referensi pengguna dengan header SM cokelat, tombol Ekspor, navigasi minggu Senin–Minggu, baris filter horizontal, dan kartu total pengeluaran sesuai cakupan.

Filter memakai shadcn Swipe Handle Drawer. Project, area berizin dan kategori disimpan sementara dalam drawer; Terapkan Filter menutup overlay sebelum navigasi dan menerapkan pilihan ke URL. Mengganti project mengosongkan area sebelumnya. Reset di drawer mereset pilihan sementara; Reset Filter di kondisi kosong menerapkan cakupan awal tanpa mengganti minggu.

Kartu total memakai agregat server seluruh transaksi terfilter, termasuk jumlah transaksi dan foto bukti. Tab Transaksi menampilkan uraian, nominal rupiah, kategori/area, tanggal, pengirim, dan Lihat Bukti. Viewer bukti terproteksi mendukung beberapa foto lewat tombol Sebelumnya/Berikutnya. Tab Ringkasan berisi diagram kategori, rincian nominal/persentase, dan rekap area; klik area membuka tab Transaksi dengan filter area tersebut.

Kondisi kosong menampilkan Rp 0, jumlah nol, Cek Minggu Lalu, serta Reset Filter. Kegagalan request memakai error/retry, bukan total nol palsu. Pagination shadcn mempertahankan filter dan menampilkan rentang transaksi; halaman di luar hasil menyediakan tombol halaman pertama. Nilai uang memakai BigInt agar integer besar tidak kehilangan presisi.

Ekspor tetap .xlsx mengikuti model client yang sudah disepakati, melalui konfirmasi cakupan. Tombol nonaktif bila tidak ada transaksi atau data/cakupan bermasalah. File memuat seluruh transaksi sesuai filter, bukan hanya halaman aktif. Tidak ada CSV baru.

## Cakupan dan keamanan

Aturan keuangan dipertahankan: transaksi dan bukti hanya dapat dibaca jika SM ditugaskan pada area tersebut pada tanggal transaksi. Penugasan yang berakhir setelah transaksi sah tidak menghapus hak membaca riwayat yang berizin. Area/project terhapus dikecualikan oleh cakupan server.

Project, area, kategori, dan minggu yang sama dipakai daftar, ringkasan, dan ekspor. Context filter berasal dari endpoint SM, bukan daftar global. Project/area yang tidak tersedia tidak memicu request data di frontend; server tetap memeriksa hak akses untuk URL yang dimanipulasi. Minggu URL yang tidak sah atau bukan Senin ditolak sebagai pilihan, dengan aksi mengatur ulang periode/cakupan.

Bukti memakai endpoint berkas autentikasi yang sudah ada. Tidak menambahkan URL Drive publik, token di URL, atau penyimpanan data keuangan baru. Unduhan Excel mempertahankan pembatalan sesi/logout dan pemeriksaan generasi autentikasi. Perubahan frontend tidak mengubah scope database maupun API runtime.

## Verifikasi

119 tes frontend, 227 tes backend, typecheck, lint, build frontend, typecheck scripts backend, pemeriksaan diff whitespace dan batas panjang source. Tes helper tambahan meliputi minggu lintas tahun/tanggal tidak sah, uang besar, dan foto legacy/multiple.

Uji HTTP nyata dengan PostgreSQL lokal sementara: list/total/count/kategori/area konsisten; filter area lain menghasilkan daftar kosong dan summary/export ditolak; detail serta bukti lintas SM ditolak; isi XLSX tidak memuat transaksi area lain dan mengikuti kategori; transaksi historis pada masa penugasan tetap dapat dibaca, sementara penugasan mulai setelah transaksi ditolak di list/detail/summary/export/bukti. Uji cache membuktikan otorisasi berlangsung sebelum 304.

Database dummy dibuang dan proses pengujian dihentikan. Tidak mengakses database produksi, browser, atau menjalankan server development FE/BE. Byte bukti dari Google Drive tidak diuji langsung; uji berkas memakai metadata/conditional request tanpa menyentuh Drive. Tampilan dan interaksi langsung masih perlu diuji manual.
