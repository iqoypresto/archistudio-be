# 01 — Brief dan keputusan produk aktif

ArchiStudio dipakai Owner/Admin di Office, Supervisor (SPV) dan Site Manager (SM) di lapangan untuk proyek, area, laporan, file, komunikasi dan keuangan. Masalah utama yang diputuskan pengguna adalah terlambat lapor harus tetap mungkin, urutan tunggakan harus jelas, keamanan akun harus kuat, dan aturan data harus berasal dari BE.

## Keputusan yang dikonfirmasi

1. Satu SPV boleh memegang paling banyak satu area aktif; satu SM dapat memegang beberapa area. Riwayat penugasan disimpan saat diganti.
2. Batas laporan harian SPV adalah 17.00 WIB dan weekly SM Sabtu 18.00 WIB, terlepas dari lokasi orang atau timezone proyek. Tepat pada batas masih tepat waktu; sesudahnya terlambat.
3. SPV dapat membuat laporan terlambat, tetapi wajib mengirim tanggal kewajiban tertua dahulu. Tidak ada lock karena cutoff/tunggakan ataupun unlock manual.
4. Laporan weekly SM minggu sebelumnya boleh dikirim terlambat, termasuk Senin berikutnya. Laporan urgent dapat dibuat kapan saja dan tidak menggantikan weekly.
5. SM dengan penugasan area aktif dapat membaca laporan SPV area itu yang dibuat sebelum penugasannya, termasuk foto. Izin keuangan/pembayaran tidak ikut meluas.
6. Akun yang dinonaktifkan harus kehilangan akses untuk request berikutnya. Akses dan refresh menggunakan cookie HttpOnly; BE memeriksa sesi serta akun di DB pada request terautentikasi.
7. FE menampilkan data dan membantu UX; BE adalah otoritas business rules, filtering, sorting, status dan RBAC.
8. Kontrak tipe FE serta controller baca BE antar-workspace tidak digabung hanya karena terlihat sama. Folder `scripts` boleh tetap selama development dan harus diaudit sebelum production.

## Keputusan yang belum ada

- Hak baca SM terhadap area lama setelah penugasan berakhir.
- Cara menyelesaikan backlog SPV di area lama sesudah pemindahan.

Dokumen rancangan lama dalam `architecture-revision/` menunjukkan evolusi keputusan, termasuk ide yang dibatalkan. Status kode dan gap ada pada [02](02-prd.md) dan [audit](AUDIT-E2E-2026-12-08.md).
