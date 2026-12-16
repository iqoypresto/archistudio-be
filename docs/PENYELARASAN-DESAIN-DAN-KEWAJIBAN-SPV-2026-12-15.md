# Penyelarasan desain dan daftar kewajiban SPV — 15 Desember 2026

## Hasil implementasi

SPV menggunakan standar visual dari revisi Design MD pengguna: judul Plus Jakarta Sans, isi/kontrol/angka Inter, lantai teks 14 px, kontrol minimum 48 × 48 px, radius 12/16/32 px, spasi kelipatan 4 px, serta satu token overlap panel. Nilai visual berada di `fe/src/workspaces/fields/supervisor/supervisor-tokens.css`; pemetaan semantic primitive ada di `supervisor-ui.css`, penerapan role/layout/portal ada di `supervisor-standards.css`.

Shell memasang `.supervisor-mobile.supervisor-ui`; portal menggunakan `.supervisor-ui`. Primitive di `src/shared/components/ui/` tidak diubah dan tetap membaca `--primary`, `--background`, `--ring`, dll. Tema SM memakai `--sm-*` dan Office memakai tema existing. Font/bobot global tidak dikurangi karena dipakai role lain.

Warna status ditetapkan: Belum Dikirim = bahaya, Terlambat = peringatan, Tepat Waktu = sukses; status project persiapan/berjalan/selesai menjadi alias netral/sukses/info. Warna kategori biaya digunakan untuk diagram/garis/ikon, bukan teks kategori.

Overlay sukses SPV tetap gelap dan auto-close 2.800 ms. Resep warna existing dipindahkan ke token semantic `--report-success-*`; wrapper SPV menambahkan scope tipografi. SM memakai `ManagerReportSuccessOverlay` tersendiri, terang dan tidak auto-close. Tidak mengganti overlay SM.

Target sentuh kalender tujuh kolom memerlukan lebar 384 px (7 × 48 + 6 × 8). Di modal sempit, kalender menggulir horizontal dalam region berlabel dengan petunjuk. Halaman tetap tidak overflow. Nama akun panjang pada header membungkus dan padding bawah header mengikuti overlap.

Aturan ESLint lokal mencegah hex, ukuran teks/radius arbitrer, `font-mono` dan nama font literal di komponen TSX SPV. Aturan tersebut bukan penegak seluruh sintaks CSS; stylesheet tetap perlu review. Komponen menggunakan utility semantik `spv-text-*`, `spv-radius-*` dan `spv-touch`.

## Perbaikan daftar Laporan

Akar masalah berada di `be/src/workspaces/fields/supervisor/reports/report-work-item.repository.ts`: CTE `items` memakai `UNION ALL` untuk memasukkan laporan SUBMITTED yang `is_late` bersama tanggal kewajiban yang belum dibuat.

Gabungan laporan terkirim dihapus sebelum filter/count/pagination. Endpoint `GET /api/v1/fields/supervisor/reports/my-obligations` sekarang hanya mengembalikan kewajiban yang belum memiliki laporan SUBMITTED. Item bertipe `reportId: null`, `action: CREATE_REPORT`, status MISSING/READY. Hanya tanggal tertua yang dapat dibuat; tanggal berikutnya tetap terkunci. Hari libur, cutoff, assignment, ownership dan scope proyek tetap mengikuti aturan backend existing.

Teks halaman berubah menjadi “Kewajiban laporan yang belum dibuat”. Kartu tidak lagi menyediakan Lihat laporan. Setelah submit berhasil, invalidasi existing memperbarui Home/kewajiban/Riwayat; laporan selesai tidak muncul lagi pada daftar kewajiban. Riwayat tetap memakai endpoint daftar laporan `scope=own`, termasuk laporan tepat waktu dan terlambat. Tidak menyaring hasil sesudah pagination di FE.

Parameter legacy `status=LATE` tetap diterima oleh validator API untuk kompatibilitas, tetapi menghasilkan daftar kosong pada endpoint kewajiban. `ALL` hanya mencakup kewajiban MISSING/READY; nama status legacy bukan izin untuk mencampur riwayat. Kontrak daftar Riwayat/detail tidak berubah.

## Verifikasi dan bukti

- 169 tes frontend dan 281 tes backend lulus. Typecheck FE/BE/scripts, lint terkait, pemeriksaan whitespace dan build produksi lulus. Artefak E2E terpisah dari unit test.
- E2E menggunakan database PostgreSQL baru dengan nama acak `spv_design_*`, dibatasi localhost port 15449. Schema dummy dibentuk dari DDL hasil `prisma migrate diff --script`; tidak menjalankan migrasi/seed/reset database aplikasi.
- Login/cookie/CSRF, router/controller/service/repository dan query SQL sungguhan digunakan. Fixture berisi 13 tanggal belum dibuat, satu laporan tepat waktu, satu laporan terlambat dan laporan milik supervisor lain.
- Pemeriksaan membuktikan 10 + 3 hasil pada dua halaman, total 13, satu tanggal actionable, tidak ada reportId pada kewajiban, riwayat milik sendiri tetap tersedia, dan filter legacy LATE kosong.
- 48 skenario browser lulus: 47 pemeriksaan layout/interaksi/regresi dan satu kondisi seluruh kewajiban selesai. Browser memeriksa Home, Laporan, Riwayat, Project/detail/Drawing/Comms, Keuangan/form baru dan detail laporan pada 360/390/448/1440 px: tidak ada page overflow, teks terlihat minimum 14 px, kontrol minimum 48 px, serta font judul/isi sesuai peran.
- Data biaya dan Drawing terisi ikut dirender, termasuk metadata kartu file shared dan rincian kategori biaya.
- Browser mengirim laporan melalui form review → konfirmasi → endpoint submit → sukses → daftar. Hasil simpan diverifikasi di PostgreSQL: jumlah kewajiban berkurang menjadi 12, tanggal itu hilang dari daftar dan laporan muncul di Riwayat/detail.
- Setelah semua tanggal diisi di database dummy, endpoint dan browser memperlihatkan empty state kewajiban tanpa kartu laporan terkirim.
- Regresi representatif memastikan primary SM tetap `#6f4e37`, Office tetap `#363b47`, SPV `#9c471d`. Ini bukan klaim seluruh layar SM/Office telah diuji ulang.
- Perhitungan kontras solid: lima pasangan status 5,18–7,13:1; putih pada aksi 6,30:1; ujung terang header 4,68:1; awal nav aktif 4,82:1. Opacity, keseluruhan gradasi dan kondisi fisik tetap memerlukan penilaian terpisah.

Harness FE: `tests/browser/spv-design-e2e.mjs`, `tests/browser/spv-empty-list-check.mjs`. Harness BE: `scripts/verify-spv-design-e2e.ts`, `scripts/spv-design-e2e-fixture.ts`. Launcher lokal workspace: `tmp/run-spv-design-e2e.cjs`. Artefak: `output/spv-design-e2e/{browser-results,backend-results,empty-results}.json` dan screenshot per viewport. Database dummy dibersihkan setelah tes.

## Batas

Foto pengiriman menggunakan metadata READY dummy. E2E menguji finalisasi dan perpindahan Laporan → Riwayat, bukan upload byte atau pembacaan foto Google Drive nyata. Tidak mengklaim pengujian HP fisik, HEIC nyata, semua kondisi offline/wake lock, semua kombinasi filter, semua pasangan kontras atau seluruh aksesibilitas telah lulus.

Tidak ada package baru, perubahan schema/migrasi aplikasi, mutasi data produksi, commit/push/deploy. Detail standar dan pekerjaan terbuka ada di `fe/DESIGN-SUPERVISOR.md`. Ekspor biaya dan peningkatan viewer tidak ditambahkan.
