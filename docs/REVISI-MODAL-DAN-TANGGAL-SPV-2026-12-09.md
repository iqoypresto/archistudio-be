# Revisi modal dan tanggal pengeluaran SPV — 9 Desember 2026

## Perbaikan

1. Modal konfirmasi memakai flex dengan lebar viewport dikurangi gutter, batas tinggi dinamis dan safe-area, serta minimum ukuran konten nol. Header dan tombol tidak ikut menyusut; rincian di tengah menjadi satu area scroll. Track tombol menggunakan minmax(0, ...), dan teks tanpa spasi tetap dapat dipatahkan. Status proses juga bisa digulir pada layar pendek. Dialog tidak memaksa device melebar.
2. Tanggal pengeluaran boleh hari ini atau sebelumnya dalam penugasan yang sah, dengan acuan Asia/Jakarta (WIB). Tanggal mendatang ditolak di Zod form, pemeriksaan ulang sebelum unggah, body create BE dan body sesi unggah bukti. Pemeriksaan service dan transaksi tetap dilakukan; BE tidak mempercayai jam atau validasi client. Batas dihitung saat validasi, bukan saat modul/schema pertama dimuat.
3. Bantuan picker cukup “Foto struk atau nota (JPG/PNG).” Rincian format, kompresi, batas hasil dan status siap dipindahkan ke dialog shadcn “Ketentuan foto” bertema SPV.
4. Kalimat bantuan pemisah ribuan dihapus, termasuk referensi aria-describedby yang sudah tidak ada. Fitur format nominal tetap aktif; API menerima integer tanpa pemisah.

## Kontrak dan keamanan data

- Body tanggal mendatang: HTTP 422 VALIDATION_ERROR pada POST `/api/v1/fields/supervisor/expenses` dan POST `/api/v1/uploads/sessions` untuk purpose `expense-proof`, sebelum query/penulisan/upload dimulai.
- Jika layer input dilewati oleh pemanggil internal, service/guard transaksi tetap menolak melalui REPORT_DATE_IN_FUTURE.
- Tidak ada perubahan schema Prisma, migrasi, dependency, atau akses lintas area. Batas penugasan tetap berlaku.

## Verifikasi

- Frontend: 95 tes lulus pada 24 suite. Build, lint dan typecheck FE–BE lulus. Backend: seluruh 193 tes pada 45 file lulus, termasuk 5 tes khusus tanggal/API.

- Tes schema FE mencakup tanggal besok, tanggal kalender tidak valid, tanggal sebelumnya, hari ini, dan pergantian hari WIB pada pukul 17:00 UTC.
- Tes BE mencakup schema create/upload, service, guard transaksi, dan POST ke dua endpoint melalui aplikasi Express pengujian; tanggal mendatang ditolak sebelum query/create.
- Browser fixture memakai komponen asli, compiler Tailwind existing dan font Inter terverifikasi. Keterangan 2.000 karakter serta nama project/area panjang tanpa spasi diuji pada 320×568, 375×667, 360×480, 667×320 dan 1440×900. Semua: tidak overflow horizontal, modal berada di viewport, tombol simpan terlihat, rincian dapat digulir hingga akhir. Dialog bantuan juga diuji pada 320×480.
- Fixture tidak membuat transaksi nyata atau mengakses akun/Drive/DB produksi. Pengujian perangkat nyata tetap diperlukan untuk keyboard/zoom dan pengaturan aksesibilitas masing-masing perangkat.

## Uji manual pengguna

1. Gunakan layar kecil/landscape, isi keterangan panjang dan buka konfirmasi. Geser rincian sampai akhir; tombol Batal/Unggah & Simpan harus tetap terlihat.
2. Isi besok lewat keyboard/picker. Tinjau/simpan harus ditolak. Isi hari ini atau tanggal sebelumnya yang masih dalam penugasan: dapat dilanjutkan.
3. Buka Ketentuan foto; periksa semua informasi dan tombol tutup dapat diakses, termasuk pada layar pendek.
4. Ketik 1500000 pada nominal: tampil 1.500.000 tanpa kalimat bantuan. Periksa nominal review dan hasil catatan tetap benar.
