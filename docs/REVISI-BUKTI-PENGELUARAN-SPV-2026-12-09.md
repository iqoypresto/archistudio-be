# Revisi bukti pengeluaran SPV — 9 Desember 2026

## Perilaku yang diimplementasikan

- Bukti pengeluaran menggunakan persiapan gambar yang sama dengan laporan harian melalui `supervisor/lib/prepare-supervisor-image.ts`: target 0,8 MiB, sisi maksimum 1600 px, worker, dan pemeriksaan hasil maksimal 5 MiB. Target kompresi adalah upaya optimalisasi; hasil tetap dapat lebih besar dari target, selama memenuhi batas unggah.
- Format bukti tetap JPG/PNG sesuai kontrak `EXPENSE_PROOF` BE. HEIC/HEIF pada laporan harian mempertahankan jalur existing; revisi ini tidak memperluas format bukti pengeluaran.
- JPG/PNG sumber >5 MiB boleh dipilih untuk dikompresi. Berkas kosong, format tidak sesuai, gagal decode/kompresi, atau hasil >5 MiB tidak dapat ditinjau/disimpan.
- Status persiapan: kosong, menyiapkan, siap diunggah, gagal. Tampilkan ukuran sebelum/sesudah, preview foto, dan kontrol ganti/periksa. Memilih ulang membatalkan pekerjaan lama; hasil lama tidak dapat menggantikan foto terbaru. Object URL dibersihkan saat ganti/unmount.
- Kompresi dibatasi 30 detik dan dapat dibatalkan. Worker memakai aset lokal `/vendor/browser-image-compression.js`, bukan CDN. Aset adalah salinan identik dependency 2.0.2, dengan lisensi MIT. Saat dependency diperbarui, salin ulang dist dan LICENSE; tes byte parity mencegah versi worker tertinggal.
- Konfirmasi memakai nominal sebagai fokus, project/area terpisah, tanggal/kategori dua kolom, keterangan dapat dibaca/di-scroll, dan tombol dengan ruang yang cukup pada layar kecil.
- Status unggah/simpan memakai teks rata tengah dan motif buku/pensil kecil; hanya transform/opacity yang dianimasikan. Reduced motion tetap menunjukkan status tanpa gerak berulang. Inspirasi HTML tidak membawa font/aset eksternal.
- Unggah 100% belum dianggap selesai: tunggu pemeriksaan gambar BE, kemudian simpan catatan. Success hanya sesudah respons simpan berhasil. Setelah 1,4 detik, `router.replace` membuka finance dengan `week` dari tanggal catatan dan `area` penugasan; timer dibersihkan saat unmount dan dilindungi lifecycle autentikasi.
- Jika respons save terputus atau server 5xx, tampilkan bahwa penyimpanan belum dapat dipastikan. Retry memakai bukti READY dan expense ID yang sama, sesuai idempotency BE. Penolakan yang jelas tidak ditampilkan sebagai sukses.

## Pemeriksaan kontrak BE

Tidak ada perubahan endpoint, schema Prisma, query, atau migrasi untuk revisi ini. BE tetap memvalidasi purpose/ownership/project/area/tanggal, format/ukuran, isi gambar melalui normalizer, dan status READY sebelum bukti dipakai. Normalisasi server tetap diperlukan walaupun FE sudah melakukan kompresi.

## Build dan pemeliharaan

`npm run build` FE sekarang menggunakan `next build` (Turbopack), sesuai loader Tailwind pada konfigurasi dev. Build webpack sebelumnya selesai tetapi tidak menghasilkan utility CSS; hasil Turbopack sudah diperiksa memuat utility CSS. Tidak ada dependency baru. Bundle vendor pihak ketiga dikecualikan secara spesifik dari ESLint; source aplikasi tetap diperiksa dan aset vendor diuji identik dengan package terpasang.

## Verifikasi revisi ini

- FE: 93 tes pada 23 suite lulus; typecheck, lint (tanpa warning), dan production build lulus.
- BE: 15 tes pada 5 file lulus untuk gambar/retry, recovery completion, scope target, scope write pengeluaran, dan idempotency create.
- Browser Chrome headless: komponen modal asli dalam fixture lokal, font Inter terverifikasi, lima status (review/upload/save/failed/success) pada 375 dan 1440 px tanpa overflow horizontal. Reduced motion juga diperiksa melalui fixture.
- Kompresi browser nyata: JPEG acak sekitar 12 MiB menjadi sekitar 805 KiB, status siap; tombol review tidak aktif sebelum persiapan.
- Form dan hook asli dengan API simulasi lokal: tidak redirect sebelum save selesai; setelah resolve sukses, satu upload dan nominal numerik 60000, redirect ke finance `week=2026-12-07&area=preview-area`.
- Hallmark static sweep: 0 FAIL/REFLEX/WARN dengan stylesheet SPV. Finish review menemukan satu pesan save yang terlalu pasti pada network failure; pesan diperbaiki dan pengelompokan outcome diberi tes.
- Ini bukan transaksi nyata ke staging/Drive/DB. Uji akun/perangkat nyata serta 15 foto Site Manager tetap dikerjakan pengguna sesuai kesepakatan. Fixture tidak membuktikan performa semua perangkat atau integrasi jaringan produksi.

## Checklist manual pengguna

1. Pilih JPG dan PNG dari perangkat; pastikan menyiapkan → siap, ukuran sebelum/sesudah, dan preview sesuai. Foto sumber >5 MiB harus dapat dipersiapkan jika hasilnya memenuhi batas.
2. Coba berkas kosong, format salah, foto rusak, ganti foto saat proses berjalan, dan foto berat. Review tetap tidak aktif sebelum siap; error menawarkan memilih foto lain.
3. Isi nominal/keterangan, buka review, periksa project/area/nominal/tanggal/kategori pada 320/375/430 px. Batal tidak mengunggah bukti.
4. Konfirmasi, periksa progres unggah, pemeriksaan server, tahap simpan, success, lalu otomatis kembali ke finance pada minggu/area yang benar. Pastikan catatan dan total tampil terbaru.
5. Putus jaringan saat upload dan saat respons save: tidak boleh sukses palsu; retry save memakai transaksi yang sama dan tidak menggandakan catatan. Tutup tab/logout saat proses; tidak boleh redirect setelah sesi berganti.
6. Aktifkan reduced motion, gunakan keyboard/focus trap, dan periksa struk tetap terbaca setelah kompresi.

Penyempurnaan berikutnya: [REVISI-MODAL-DAN-TANGGAL-SPV-2026-12-09.md](REVISI-MODAL-DAN-TANGGAL-SPV-2026-12-09.md) memperbaiki modal pada konten ekstrem/layar pendek serta memperketat tanggal FE–BE.
