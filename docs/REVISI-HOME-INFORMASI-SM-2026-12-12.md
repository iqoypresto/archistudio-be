# Revisi Home, navigasi dan informasi project SM — 12 Desember 2026

Branch BE/FE: `feat/site-manager-home-account`. Belum commit/push/merge/deploy. Tidak mengubah schema database atau menginstal package.

## Home dan navigasi

- Badge angka pada pintasan Laporan Rutin dan navigasi bawah dihapus dari JSX, props dan CSS. Navigasi tidak lagi mengambil Home API hanya untuk menghitung badge.
- Sapaan header Home hanya menampilkan role Site Manager; query yang digunakan untuk jumlah project/area di header dihapus.
- Teks jumlah kewajiban minggu ini dan baris jumlah laporan susulan dihapus. Keduanya digantikan satu tautan informasi: Ada Laporan yang harus dibuat, jika memang ada kewajiban. Jika tidak ada, tampil Tidak ada laporan yang harus dibuat.
- Home API menggunakan `summary.hasPendingReports: boolean` yang mencakup kewajiban berjalan maupun susulan. `summary.currentWeekMissing` dan `summary.overdueMissing` tidak lagi dikirim pada respons Home.
- Statistik area kelolaan, informasi area pada kartu project dan ringkasan penugasan profil tetap berfungsi. Angka hasil pada tab Kewajiban/Riwayat bukan badge Home/navigasi dan tidak termasuk penghapusan ini.

## Kartu informasi form

- Kedua form memakai Card/CardHeader/CardContent shadcn dengan judul Informasi Proyek. Header kartu cokelat sedang dengan tulisan putih, berbeda jelas dari body putih dan background halaman.
- Rutin: Project, Area, Periode; masing-masing dengan ikon dan pemisah baris. Nilai berasal dari konteks kewajiban terotorisasi dan tetap terkunci. Tidak menampilkan Batas pada kartu.
- Mendesak: Project, Area dan Tanggal dalam struktur yang sama. Project dan Area memakai Select shadcn, Tanggal memakai Input date shadcn.
- Pilihan project dibentuk hanya dari area aktif yang boleh dikelola akun. Area difilter berdasarkan project; mengganti project mengosongkan area sebelumnya. Draft dengan area valid memulihkan project melalui hubungan area tersebut.
- API tetap memakai areaId sebagai sumber hubungan project yang otoritatif; tidak menambahkan projectId yang bisa bertentangan ke payload laporan.
- Setelah sesi unggah dimulai, project/area/tanggal dikunci seperti mekanisme sebelumnya. Scope penugasan dan larangan tanggal masa depan tetap diperiksa backend.
- Layout menyusut dengan pembungkusan teks dan susunan label/value pada layar sempit. Perubahan tidak mengubah editor, foto, PDF atau animasi sukses.

## Verifikasi

| Pemeriksaan | Hasil |
| --- | --- |
| FE | 116 tes / 31 suite lulus; typecheck, lint dan build lulus |
| BE | 227 tes / 52 file lulus; typecheck, typecheck scripts, lint, audit boundaries dan build lulus |
| Home notice | Tidak ada/current-only/backlog-only/keduanya menghasilkan boolean yang sesuai, tanpa counter lama |
| Project/area | Project dideduplikasi; area project lain/unknown/project belum dipilih tidak ditawarkan |
| HTTP/PostgreSQL dummy | Respons Home tanpa field counter lama; konteks area sendiri 200, area milik SM lain 403; pengujian auth, transaksi, file, PDF dan cleanup existing tetap lulus |
| Pembersihan | Props badge, CSS badge/backlog dan query header/navigasi yang tidak diperlukan sudah dihapus; diff check lulus |

Database aplikasi tidak disentuh. Server HTTP tes memakai port acak dan ditutup; cluster dummy dihentikan. Server development FE/BE tidak dijalankan. Pemeriksaan browser tetap tidak dilakukan sesuai instruksi sebelumnya; tampilan pada perangkat serta pilihan project/area/tanggal tetap perlu uji manual.
