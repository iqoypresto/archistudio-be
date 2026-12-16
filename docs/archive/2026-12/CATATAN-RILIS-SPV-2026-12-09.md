# Catatan rilis SPV — 9 Desember 2026

## Status untuk tim

Paket FE dan BE disiapkan pada branch `develop` di masing-masing repo. Gunakan pasangan versi terbaru; FE baru membutuhkan kontrak context, summary dan multi-bukti BE yang sama.

Database yang terhubung telah diverifikasi dengan SELECT pada 9 Desember 2026: tidak ada migrasi tertunda, tabel `expense_proofs` ada, 10 catatan pengeluaran memiliki 10 relasi bukti, `missingPrimary=0`, dan `overLimitExpenses=0`. Ini memverifikasi migrasi/backfill pada database tersebut, bukan semua lingkungan deployment. Tidak ada catatan pengeluaran baru yang dibuat dalam verifikasi ini.

## Perubahan yang perlu diketahui

| Area | Perilaku sekarang |
| --- | --- |
| Home SPV | Tepat Waktu, Terlambat dan Belum Dikirim dihitung BE untuk penugasan aktif; tanpa ikon metrik dan catatan penjelas tambahan. |
| Laporan harian | Daftar kewajiban tanpa filter tambahan; caption foto diedit dalam modal ber-preview; token dan viewer khusus SPV. Batas laporan harian tetap 15 foto. |
| Riwayat/project | Komponen foto bertema SPV, tombol kembali ganda di detail dihapus, skeleton per konten dan navigasi bawah tetap tersedia. |
| Keuangan | Scope project/area SPV ditetapkan BE. Pencatatan berada di halaman baru, nominal berformat ribuan, status unggah/simpan/sukses, lalu redirect ke minggu dan area catatan. |
| Tanggal | Tiga pemilih (pengeluaran, awal filter, akhir filter) menampilkan DD/MM/YYYY; nilai API tetap YYYY-MM-DD. Tanggal pengeluaran melewati hari ini WIB ditolak FE–BE. |
| Back perangkat | Menutup lapisan modal/sheet terlebih dahulu; form berisi isian/foto meminta konfirmasi sebelum keluar; proses save tidak ditinggalkan lewat Back. |
| Bukti keuangan | 1–10 foto per catatan, kompresi/status tiap foto, retry sebagian, satu transaksi idempotent, serta viewer semua bukti untuk pihak yang berhak. |
| Upload dan cleanup | Worker kompresi dilayani dari aset lokal. Semua relasi bukti melindungi file dari cleanup/unlink dan menggunakan izin expense yang sama. |
| Query | Prisma Client digunakan untuk query yang sesuai; SQL parameterized dipertahankan untuk lock/atomic operation dan kebutuhan scope/agregasi tertentu. Rincian ada pada audit query. |

## Menyiapkan checkout atau lingkungan lain

1. Ambil FE dan BE `develop` yang berpasangan; pasang dependency memakai lockfile yang ada.
2. Pada BE, jalankan `npm run prisma:migrate` untuk migrasi deployment yang belum diterapkan, lalu `npm run prisma:generate`. Gunakan environment yang memang dituju; jangan reset/seed database bersama.
3. Build/restart atau deploy BE lebih dahulu, baru FE. `npm run build` FE memakai Turbopack agar sesuai konfigurasi Tailwind.
4. Jalankan `node node_modules/tsx/dist/cli.mjs scripts/check-expense-proof-readiness.ts` dari folder BE. Target: pending kosong, proofTableExists true, missingPrimary 0, overLimitExpenses 0.
5. Lanjutkan smoke test akun SPV, SM dan Office dengan penugasan yang sesuai. Bukti lama harus tetap dapat dibaca; akun di luar scope harus ditolak.

## Bukti verifikasi dan batasnya

- FE: 98 tes pada 25 suite lulus; BE: 199 tes pada 46 file lulus. Build, lint, typecheck, schema Prisma dan typecheck script telah lulus pada implementasi paket ini.
- Browser menggunakan komponen/hook asli dalam fixture lokal dan API simulasi: 320 px, batas 10/11 foto, DD/MM/YYYY, Back bertingkat/dirty/save-unknown, tidak ada overflow horizontal, serta redirect setelah save berhasil.
- Database: hasil SELECT migrasi dan backfill dicatat di atas. Rekonsiliasi list/summary untuk akun uji SPV pada minggu 07/12/2026 lulus; detail milik SPV lain ditolak. Ini bukan pengujian unggah Google Drive sungguhan atau transaksi multi-foto baru.
- Pengujian manual perangkat/akun nyata, termasuk 15 foto Site Manager, tetap dikerjakan pengguna/tim. Jangan menandai checklist manual sebagai lulus hanya berdasarkan unit test atau fixture.

## Dokumen pendukung

- [Implementasi tanggal, Back dan 10 bukti](IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md)
- [Rangkuman perbaikan SPV](IMPLEMENTASI-PERBAIKAN-SPV-2026-12-09.md)
- [Audit query Prisma dan hybrid](AUDIT-QUERY-SPV-2026-12-09.md)
- [Checklist manual SPV](UJI-MANUAL-SPV-2026-12-09.md)

Dokumen rancangan dan laporan verifikasi sebelumnya adalah snapshot historis. Untuk status migrasi/backfill terbaru, gunakan catatan rilis ini dan readiness check pada lingkungan yang bersangkutan.
