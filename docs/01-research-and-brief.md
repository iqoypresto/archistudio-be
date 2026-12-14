# 01 — Brief dan keputusan produk aktif

## Keputusan pengguna: pengiriman SM dan finalisasi SM/SPV - 14 Desember 2026

Pengguna meminta ringkasan laporan SM Rutin/Mendesak yang sudah sesuai dipertahankan, proses kirim beralih langsung ke layar penuh dengan Lottie konstruksi yang disediakan, lalu sukses dalam tema terang MD SM. Animasi sukses dibuat khusus SM agar komponen Supervisor tidak berubah. Navigasi selesai harus memakai `router.replace` dan melepas history modal/form agar Back tidak membuka form pengiriman yang baru selesai.

Persentase dan ukuran harus berasal dari progres byte/file aktual, tanpa polling database tambahan untuk menggambar angka. Pengguna juga menyetujui pola nama foto laporan untuk SM serta perbaikan validasi batch yang dapat dipakai bersama SPV bila aman.

Uji manual pengguna memperlihatkan 15 foto berhasil terunggah tetapi finalisasi SM gagal karena transaksi Prisma 5 detik kedaluwarsa saat pemeriksaan file satu per satu. Ini dibedakan dari kegagalan upload. Keputusan: validasi SQL batch, detail respons sesudah commit, pertahankan keamanan/idempotensi dan timeout global. Scope perubahan tidak mencakup redesain sukses SPV, revisi aturan cutoff, atau perubahan schema.

## Implementasi SM — 10 Desember 2026

Paket SM telah diimplementasikan pada branch lokal `feat/site-manager-e2e` BE/FE. [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md) adalah sumber status terbaru: kode fitur, DTO/schema, tampilan berbasis prototipe dan bukti tes. Migrasi diuji pada PostgreSQL dummy lokal; belum diterapkan ke database aplikasi. Belum commit/push/deploy. Server FE/BE audit dihentikan atas permintaan pengguna.

[Rancangan awal](RANCANGAN-PERBAIKAN-SM-2026-12-10.md) dan [template XLSX dua sheet](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx) tetap tersimpan. Catatan baseline lama tentang XLSX/akses susulan yang belum diputuskan digantikan oleh delta SM ini; fakta dan gate SPV/Office lain tetap berlaku. Shared hanya disentuh untuk kebutuhan lintas modul yang disebutkan pada laporan implementasi.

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

Dokumen rancangan lama dalam `be/docs/architecture-revision/` menunjukkan evolusi keputusan, termasuk ide yang dibatalkan. Status kode dan keputusan aktif ada pada [02](02-prd.md) dan [audit](AUDIT-E2E-2026-12-08.md).

## Pengguna dan alur kerjanya

| Peran | Kegiatan utama | Layar/API yang dipakai |
| --- | --- | --- |
| Owner | Menyiapkan project/area, menugaskan petugas, membaca laporan, memantau dashboard, mengelola akun dan pembayaran | Office dashboard, projects, members, reports, finance, HR/Agent payment. |
| Admin | Membantu administrasi project, area, akun dan laporan sesuai izin | Office, tanpa otomatis mendapat kemampuan khusus Owner. |
| Supervisor | Melihat area/proyek yang ditugaskan, mengirim laporan harian tertua, unggah foto, mencatat pengeluaran, melihat riwayat | Field Supervisor home, reports, projects, history, finance. |
| Site Manager | Mengelola kewajiban weekly per area, membuat laporan urgent, membaca laporan SPV, memantau pengeluaran dalam scope | Field Site Manager home, reports, supervisor-reports, projects, finance. |

Contoh perjalanan kerja: Owner membuat proyek dan area, menugaskan SPV dan SM, kemudian SPV mengirim harian. Jika Senin belum terkirim, FE menampilkan kewajiban Senin dan BE menolak upaya mengirim Selasa lebih dahulu. SM dapat membaca laporan area yang mendahului penugasannya selama ia aktif di area itu, mengirim weekly untuk Sabtu yang baru lewat pada Senin berikutnya dengan label terlambat, serta mengirim urgent terpisah. Owner memantau semua melalui API Office.

## Catatan keputusan dan penggantian aturan lama

| Keputusan | Dampak pada produk | Status dokumen lama |
| --- | --- | --- |
| Tidak ada lock cutoff/tunggakan | Aksi kirim tidak ditutup hanya karena melewati jam/tanggal; urutan tertua tetap wajib | Rancangan unlock dan kunci bertahap menjadi riwayat. |
| Semua deadline laporan dalam WIB | Petugas tidak perlu memahami timezone proyek untuk menentukan tepat waktu | Aturan cutoff per timezone proyek diganti. |
| Cookie HttpOnly dan pemeriksaan DB | Akun yang dinonaktifkan tidak terus mengakses hanya karena JWT belum habis | Rancangan Bearer/localStorage diganti. |
| Revisi laporan SPV dibuang | Tidak ada permintaan revisi, edit versi, approval, atau riwayat revisi laporan pada scope aktif | `US-37`, `BR-49`, `AC-37.1/37.2` dalam salinan PRD lama dibatalkan. Migrasi penghapusan model revisi ada di BE. |
| Ekspor expense saat ini CSV | File `.csv` dapat dibuka Excel, tetapi bukan format workbook `.xlsx` | Label “Excel” pada kebutuhan lama tidak boleh ditafsirkan sebagai bukti `.xlsx`. |

## Kebutuhan yang masih memerlukan keputusan

1. Apakah SM tetap boleh membuka laporan area lama setelah assignment berakhir? Implementasi sekarang meminta assignment aktif.
2. Bila SPV pindah area dengan tunggakan area lama, siapa yang menyelesaikannya dan bagaimana urutannya? Jangan memindahkan/meniadakan tunggakan otomatis tanpa keputusan.
3. Spesifikasi lama pernah menyebut revisi expense. Percakapan ini hanya memastikan pembatalan **revisi laporan**. Karena alur expense aktif tidak memiliki endpoint revisi, kebutuhan revisi expense perlu keputusan tersendiri bila ingin kembali dibahas.

Keputusan yang belum ada tidak boleh disulap menjadi aturan hanya untuk menutup checklist. Perubahan berikutnya perlu dicatat bersama alasan, dampak FE/BE, dan kriteria penerimaan.

## Keputusan unggah/laporan disetujui 9 Desember 2026

- Laporan foto harian yang dibahas milik SPV; laporan SM dan upload Drawing/Comms memiliki purpose dan aturan tersendiri.
- SPV maksimal 15 foto baru JPG/JPEG/PNG/HEIC/HEIF. Validasi isi dan konversi dilakukan sebelum READY melalui completion yang sudah ada. WebP historis tetap didukung saat ekspor.
- Laporan SUBMITTED tidak direvisi/dibatalkan. Pembatalan hanya pada foto/upload/form sebelum tersimpan. Dua konfirmasi existing dipertahankan.
- Isian sementara dan cache privat dibersihkan saat logout/ganti akun; draft lokal bukan penyimpanan permanen lintas akun.
- Transaksi singkat dengan row lock, constraint dan conditional update menggantikan Serializable pada finalisasi setelah tes konkurensi lokal. Tidak menggunakan advisory lock level sesi; retry transaksi yang dibatalkan tetap terbatas.
- PDF tetap di backend, dengan cache privat, worker dan batas sumber/waktu. Optimasi query meliputi baris, rentang, agregasi dan paginasi DB.
- Cleanup sementara tanpa cron baru: POST terpisah setelah Dashboard Owner tampil, cooldown/batch/lease dan pemeriksaan referensi. Role Developer/layar maintenance hanya catatan diskusi tim, belum menjadi fitur.

Rincian keputusan D-01–D-11 ada pada [rancangan](RANCANGAN-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md). [Catatan implementasi](IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md) menyatakan batas aktual dan hasil pengujian; pengujian manual masih belum dilakukan.
