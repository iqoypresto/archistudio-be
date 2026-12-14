# Detail laporan SPV untuk SM — Hallmark, 12 Desember 2026

## Pilihan desain

Scope app screen, genre modern-minimal, memakai tema cokelat SM yang sudah dipilih pengguna. Materi berasal dari DTO laporan dan foto terautentikasi; tidak memakai foto stock atau data dummy pada antarmuka. Sasaran: SM dapat membaca keadaan lapangan dan dokumentasi tanpa header/tombol kembali berulang.

Sumber desain: `src/workspaces/fields/site-manager/home-account.css` (token warna/font), `shell/ManagerHeader.tsx` (header lintas halaman), dan `features/supervisor-reports/types/sm-supervisor-report.types.ts` (data yang benar-benar tersedia).

## Perubahan

- Satu header SM dengan Detail Laporan SPV, identitas project/area, dan Kembali.
- Informasi utama: status Tepat Waktu/Terlambat berdasarkan isLate server, jenis pekerjaan, nama area dan tanggal laporan. Rincian project/area, Supervisor, nomor laporan, tanggal kirim sesuai zona project, serta lokasi jika tersedia.
- Cuaca dan jumlah pekerja tetap memakai data asli; jumlah nol tetap ditampilkan.
- Isi laporan dipisahkan menjadi pekerjaan hari ini atau alasan tidak ada pekerjaan, kendala, dan rencana berikutnya. Baris baru dipertahankan; teks tidak dirender sebagai HTML. Field kosong tidak disimpulkan sebagai tidak ada kendala.
- Dokumentasi memakai satu foto pertama yang lebih besar, dilanjutkan grid foto. Caption opsional, kondisi tanpa foto jelas, dan setiap foto dapat dibuka ukuran penuh lewat pratinjau private yang sama. Urutan mengikuti server.
- Komponen tetap shadcn Card/Badge/Button dan viewer yang sudah tersedia, khusus workspace SM. Shell mencegah header ganda hanya pada route detail Supervisor.
- API detail menerima AbortSignal dari query agar permintaan dapat dibatalkan ketika tidak digunakan. Tidak mengubah endpoint, skema, atau cakupan otorisasi.

## Pemeriksaan

Sloplint Hallmark statis pada CSS dan empat komponen detail: 0 FAIL, 0 REFLEX, 0 WARN. Spasi mengikuti kelipatan 4 px, warna/font memakai token yang sudah ada, fokus terlihat, area sentuh minimal 44 px, grid foto memakai minmax(0, 1fr), teks panjang membungkus, dan reduced motion tersedia. Tidak menambahkan animasi/reveal atau status dekoratif.

119 tes frontend, typecheck, lint, production build, diff whitespace, dan batas panjang source diperiksa. Uji HTTP nyata dengan data dummy lokal mempertahankan penolakan akses lintas SM, penugasan berakhir/belum dimulai, area/project terhapus, dan foto private termasuk conditional request cache.

Render/browser Hallmark tidak dijalankan karena pengguna sebelumnya meminta penghentian pengecekan browser dan server development. Review desain dilakukan dari source; tidak mengklaim screenshot atau review visual telah lulus. Akses byte Google Drive tidak diuji langsung. Pemeriksaan visual serta interaksi pada perangkat tetap manual.
