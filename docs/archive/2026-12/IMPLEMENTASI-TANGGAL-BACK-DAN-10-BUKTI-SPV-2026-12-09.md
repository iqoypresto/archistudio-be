# Tanggal, Back perangkat dan 10 bukti pengeluaran SPV — 9 Desember 2026

## Implementasi

- Inventaris pemilih tanggal SPV: 3 kolom, yaitu tanggal pengeluaran, tanggal mulai filter riwayat dan tanggal akhir filter riwayat. Ketiganya memakai SupervisorDatePicker yang sama (shadcn Dialog/Button), dengan label hasil DD/MM/YYYY dan kalender berbahasa Indonesia. Nilai internal/API tetap YYYY-MM-DD. Tanggal kewajiban laporan harian tetap ditentukan backend; tanggal konteks editor dan ringkasan filter juga memakai DD/MM/YYYY.
- Kalender pengeluaran menonaktifkan tanggal di luar penugasan dan setelah hari ini WIB. Schema FE, pengecekan sebelum upload, schema BE, service dan transaksi tetap menolak tanggal mendatang. Kalender tidak mengikuti format input date bawaan locale perangkat.
- Form pengeluaran: Back perangkat menutup lapisan dialog terlebih dahulu. Tanpa dialog, jika ada isian/foto, tampil konfirmasi keluar; memilih lanjut mempertahankan seluruh isian dan file. Selama upload/save, Back tidak meninggalkan transaksi. Link Batal/menu juga dilindungi. Refresh/menutup tab memakai beforeunload jika didukung browser; ini bukan penyimpanan draft lintas reload.
- Dialog/sheet SPV lain mendapat history layer sementara. Back menutup kalender di atas sheet terlebih dahulu, kemudian sheet; tutup manual membersihkan entri tersebut. Form pengeluaran memakai guard tersendiri untuk menghindari dua guard bertabrakan.
- Penyebab overflow horizontal ditemukan pada input file tersembunyi: sr-only masih bercampur dengan width/height default Input. Input kini benar-benar display none dan dibuka oleh tombol berlabel. Fieldset/form/shell diberi minimum lebar nol; grid dan nama file panjang dapat menyusut/membungkus.
- Bukti pengeluaran: 1–10 foto, tambah/hapus, hitungan jumlah, status persiapan per foto, kompresi berurutan dan viewer beberapa foto. Semua foto harus siap sebelum review. Foto ke-11 ditolak; kegagalan satu foto harus diperbaiki/dihapus sebelum submit.
- Satu batch memakai satu expense ID. Upload berurutan; hasil upload sukses disimpan untuk retry sehingga hanya file yang gagal/belum diunggah yang diulang. Catatan dibuat setelah semua file READY. Retry simpan dengan ID/payload identik tidak menggandakan expense.
- API menyimpan/menampilkan seluruh proofPhotos secara berurutan. Viewer SPV memakai gallery; Site Manager/Office dapat membuka semua bukti. Field bukti utama lama tetap dipertahankan agar klien/data lama kompatibel.
- Izin baca, validasi pemilik/area/target/READY, proteksi unlink dan cleanup meliputi setiap foto, bukan hanya bukti pertama. Catatan lama tetap memiliki satu bukti.

## Database dan aktivasi

Migrasi: `be/prisma/migrations/20261209150000_expense_multiple_proofs/migration.sql`.

Migrasi dibungkus BEGIN/COMMIT agar DDL dan backfill atomik. Migrasi menambah tabel expense_proofs, FK ke expense/stored_file, satu file hanya untuk satu relasi, urutan unik per expense dan CHECK urutan 0–9 (maksimal 10). Kolom bukti utama lama dipertahankan. Backfill menautkan bukti utama masing-masing expense lama ke urutan nol tanpa mengubah nominal, tanggal, keterangan atau kepemilikan.

Prisma Client sudah digenerate. DLL engine yang sedang dipakai dev server tidak ditimpa: generator dijalankan di direktori sementara, checksum engine identik diverifikasi, lalu file client disalin tanpa mengganti engine yang terkunci. Direktori generator sementara sudah dibersihkan.

SELECT-only readiness terbaru pada database terhubung: pending kosong; tabel expense_proofs sudah ada; 10 expense memiliki 10 relasi bukti; missingPrimary=0 dan overLimitExpenses=0. **Migrasi dan backfill pada database ini sudah terverifikasi.** Pengujian transaksi multi-foto sungguhan masih termasuk checklist manual.

Untuk checkout atau database lain, jalankan migrasi deployment yang belum diterapkan dari folder be:

```powershell
npm run prisma:migrate
```

Restart backend sesudah migrasi. Verifikasi ulang menggunakan:

```powershell
node node_modules/tsx/dist/cli.mjs scripts/check-expense-proof-readiness.ts
```

Target: pending kosong, proofTableExists true, missingPrimary=0 dan overLimitExpenses=0. Pada database terhubung, target tersebut telah terverifikasi untuk 10 catatan lama. List/detail dan transaksi baru tetap perlu smoke test pada lingkungan deployment. Jangan reset atau seed database untuk perubahan ini.

## Verifikasi kode dan browser

- Unit FE: 98 tes / 25 suite lulus, termasuk format tanggal, kalender kabisat, pergantian tahun, retry sebagian dari batch 10 dan penolakan 11 sebelum I/O.
- Unit/integrasi BE: 199 tes / 46 file lulus, termasuk atomic 10 relasi, pemilik/area/READY, batas/duplikasi, idempotency, read access dan proteksi cleanup. Schema Prisma valid. Build, lint, typecheck dan typecheck script juga lulus.
- Browser Chrome, komponen/hook asli dengan API simulasi: tanggal 09/12/2026; tanggal besok nonaktif; Back menutup kalender/help/review; dirty Back membuka konfirmasi; Back berikutnya menutup konfirmasi tanpa kehilangan isian.
- Browser: 10 foto disiapkan, ke-11 ditolak, page/form/fieldset tidak overflow horizontal pada 320 px; commit simulasi membawa tepat 10 ID, 10 upload, satu catatan bernominal numerik; Back selama save tidak keluar; redirect hanya setelah success ke minggu/area yang sesuai.
- Browser: Back pada respons save terputus menutup dialog tanpa kehilangan isian dan seluruh foto.
- Browser generic modal: buka/tutup manual dan Back berulang tidak meninggalkan entri history tambahan. Kalender di sheet filter riwayat ditutup lebih dulu oleh Back, kemudian sheet; halaman riwayat tetap terbuka.
- Seluruh pengujian browser memakai fixture lokal; tidak membuat expense sungguhan di database/Drive. Migrasi/backfill telah terverifikasi lewat SELECT; transaksi nyata dan uji perangkat tetap belum dijalankan agen.

## Checklist manual tim

1. Periksa ketiga picker pada Android/iOS dengan locale US dan Indonesia; hasil tetap DD/MM/YYYY. Uji awal/akhir filter, hapus tanggal dan rentang min/max.
2. Isi form lalu tekan Back perangkat, tombol back header, Batal dan menu navigasi. Lanjut mengisi harus mempertahankan data/foto; keluar hanya setelah konfirmasi.
3. Buka kalender, info foto, viewer, review dan filter bertingkat; Back harus menutup satu lapisan. Ulangi saat upload/save tanpa meninggalkan proses.
4. Uji foto 1/10/11, foto rusak, hapus saat kompresi, tambah setelah hapus, unggah gagal di tengah lalu retry dan respons simpan terputus.
5. Setelah migrasi, buat satu catatan berisi 10 bukti di lingkungan uji yang disetujui, lihat dari SPV/SM/Office; akun di luar scope tidak boleh membaca foto tambahan. Verifikasi transaksi lama tetap menampilkan satu bukti.
6. Uji 320/375/430 px, nama file/project panjang, keyboard, landscape, zoom dan reduced motion. Catatan dan total harus terlihat setelah redirect.
