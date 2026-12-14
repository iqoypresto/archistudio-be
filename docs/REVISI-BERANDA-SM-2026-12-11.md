# Revisi Beranda dan panel akun SM — 11 Desember 2026

Branch lokal: `feat/site-manager-home-account`. Belum commit/push/merge. BE, schema database, kontrak API tidak berubah. Dependency Drawer sudah tersedia: `@base-ui/react` 1.9.0; tidak ada package baru.

## Acuan dan hasil

Tiga gambar pengguna menjadi acuan komposisi Beranda, daftar project setelah scroll, dan panel akun dari bawah. Frame perangkat pada gambar tidak dibuat di dalam aplikasi. Angka, identitas, nama project dan Supervisor diambil dari sesi/API yang sudah tersedia, bukan contoh pada gambar.

- Header gradasi dengan avatar inisial, sapaan nama depan, jumlah project/area aktif, dan tombol Akun.
- Kartu Wilayah Kerja Aktif, tautan kewajiban minggu ini, serta akses laporan susulan apabila ada. Tanpa penugasan, tidak mengklaim laporan telah dikirim.
- Enam menu tiga kolom dengan ikon warna dan badge laporan rutin yang belum dibuat. URL menuju form mendesak, riwayat, laporan SPV, keuangan dan project dipertahankan.
- Project tetap maksimal tiga preview dari backend. Seluruh kartu membuka detail; berisi kode, jumlah area, nama, nama Supervisor yang dideduplikasi berdasarkan ID hanya dalam project terkait, serta peringatan area tanpa Supervisor.
- Tombol Akun membuka `Drawer` shadcn resmi (registry base-nova), `showSwipeHandle` dan `swipeDirection="down"`, backdrop, judul aksesibel, tombol tutup, identitas, Profil Saya, Pusat Bantuan dan logout. Fokus/ESC/backdrop memakai primitive shadcn/Base UI; tombol Kembali memakai helper history SM existing.
- Navigasi dari panel menunggu penutupan entri history overlay sebelum membuka route. Logout memakai API cookie/CSRF existing dan pembersihan sesi/cache existing. Tombol aksi dinonaktifkan saat diproses.
- Profil Saya tetap menampilkan data sebenarnya dan ditambah ringkasan penugasan aktif. Bantuan menggunakan halaman panduan existing, tanpa kontak dummy.

`AuthUserProfile` tidak memiliki email. Panel menampilkan username, dan status Aktif hanya ditampilkan bila `/auth/me` mengonfirmasinya. Tidak menambah field email atau mengarang alamat.

Komponen memakai shadcn Card, CardContent, Badge, Button, Drawer dan Skeleton. Primitive Drawer resmi ditambahkan ke shared UI karena merupakan fondasi shadcn yang dapat dipakai ulang; komponen akun tetap khusus SM. CSS baru serta komponen akun berada di workspace SM; komponen shared yang sudah ada tidak diubah. Warna baru memakai token `--sm-*`, ukuran sentuh minimum 44 px, safe area, teks panjang, fokus keyboard dan reduced motion ditangani.

## Verifikasi

| Pemeriksaan | Hasil |
| --- | --- |
| FE test suite | 106 tes / 28 suite lulus, 0 gagal |
| Typecheck | Lulus |
| ESLint | Lulus |
| Production build | Lulus, 51 halaman berhasil dibuat |
| Diff whitespace | Lulus |
| BE / migrasi | Tidak diubah / tidak diperlukan |

Skill Hallmark diterapkan dengan arah visual eksplisit dari pengguna. Preflight dan keputusan tersimpan di `.hallmark/preflight.json` serta `.hallmark/log.json`. Sweep statis setelah perbaikan menghasilkan 0 Reflex; satu temuan `54` menganggap metadata jumlah area sebelum nama project sebagai eyebrow. Metadata itu dipertahankan karena diminta pada gambar, bukan klaim audit Hallmark bersih. Warna dasar existing dan bentuk heading pendek ditinjau sebagai bagian acuan aplikasi. Render tier tidak berjalan karena tidak ada URL/server/HTML runnable; pengecekan browser tetap dihentikan sesuai instruksi pengguna sebelumnya.

Tidak menjalankan server FE/BE atau pengujian browser. Hasil otomatis tidak dihitung sebagai bukti interaksi perangkat sudah lulus.

## Pemeriksaan manual

1. Beranda: bandingkan komposisi pada layar 320–448 px, scroll sampai project terakhir, dan periksa navigasi bawah tidak menutupi konten.
2. Akun: panel muncul dari bawah; tutup lewat swipe handle ke bawah, X, backdrop, Escape dan tombol Kembali; fokus kembali ke tombol Akun.
3. Profil/Bantuan: route terbuka sesudah panel tertutup; Kembali tidak membuka panel lama atau melompati Beranda.
4. Logout: sesi dibersihkan dan masuk ke login; gunakan akun berbeda untuk memastikan data akun sebelumnya tidak tampil.
5. Data: coba akun tanpa penugasan, project tanpa Supervisor, satu Supervisor di banyak area, nama panjang, kewajiban nol dan laporan susulan.
6. Simulasikan API lambat/gagal untuk skeleton, retry dan ringkasan profil.

Sumber Drawer: https://ui.shadcn.com/r/styles/base-nova/drawer.json. Instalasi dilakukan dari registry resmi setelah CLI shadcn gagal di Windows. Class popup diekstrak ke `drawer-styles.ts` agar file komponen tetap di bawah 200 baris; `overlayClassName` ditambahkan seperti pola Sheet existing. Dukungan `body` positioned untuk overlay iOS dibatasi pada route SM.

## Lanjutan Profil Saya dan Pusat Bantuan

- Header ringkas Kembali + judul untuk kedua halaman. Kembali mengganti route ke Beranda tanpa menambahkan langkah history berulang.
- Profil mengikuti gambar: avatar besar, nama lengkap, badge status dari `/auth/me`, kartu Informasi Akun dan catatan pengelolaan oleh Admin Office. Data profil terbaru diprioritaskan atas sesi awal. Field Username digunakan karena API tidak memiliki email; telepon tetap data akun aktual.
- Ringkasan penugasan dari Home API memiliki keadaan memuat dan coba lagi; tidak menampilkan angka dummy ketika API belum tersedia.
- Bantuan memakai Accordion Basic resmi shadcn/Base UI (`multiple={false}`), satu jawaban terbuka. Pertanyaan unduhan terbuka pada awal seperti gambar. Panduan memakai Excel sesuai implementasi, bukan CSV dari contoh gambar. Informasi pemulihan jaringan tetap dimuat dalam jawaban.
- Tombol WhatsApp/telepon memakai nomor dummy `+62 812-3456-7890` sesuai instruksi pengguna dan ditandai sebagai kontak sementara pada halaman. Ganti sebelum digunakan sebagai layanan support sebenarnya. Tautan eksternal tidak menyertakan data akun atau laporan.
- Accordion ditambahkan dari registry resmi base-nova dengan ikon Lucide sesuai konfigurasi proyek. Tidak ada dependency baru.
- Scrollbar drawer disembunyikan pada popup dan konten untuk Firefox/WebKit; overflow vertikal tetap dapat digulir pada layar pendek.

Tambahan uji manual: pilih FAQ berbeda (jawaban sebelumnya menutup), tutup jawaban yang aktif, navigasi keyboard pada FAQ, kedua tautan kontak dummy, data profil/penugasan gagal dimuat, dan scroll drawer pendek tanpa scrollbar terlihat. Browser/server tetap tidak dijalankan oleh agen.

## Lanjutan header bersama dan halaman Laporan

Keputusan terbaru menggantikan header indigo dan header ringkas putih dari rancangan sebelumnya. `ManagerHeader` kini dipakai pada seluruh route SM, termasuk Profil Saya dan Pusat Bantuan. Palet header menjadi cokelat gelap mengikuti gambar terbaru, dengan brand dan tombol Akun yang sama; Home mempertahankan sapaan, halaman lain memakai judul sesuai konteks. Profil/Bantuan menempatkan judul tepat di tengah baris dengan Kembali di kiri.

- Halaman Laporan memakai Tabs shadcn existing, state tetap pada URL. Tab mengambang pada batas header; angka kewajiban berasal dari summary global, angka riwayat berasal dari metadata total backend melalui permintaan satu item, tanpa mengambil semua laporan.
- Banner Mendesak, filter project shadcn, kartu status, identitas project/area, periode Senin–Minggu dan deadline WIB disesuaikan. Status terkirim tetap dibedakan dari ketepatan waktu; laporan terkirim terlambat tidak diberi label belum dikirim.
- Tombol Buat Susulan untuk laporan terlambat yang belum dikirim; Buat Laporan untuk kewajiban berjalan; Lihat Laporan untuk hasil tersimpan. `canCreate=false` tidak menampilkan tautan pembuatan yang dapat ditekan. API, scope akses dan pagination backend tetap dipakai.
- Deadline diformat dari instant backend ke WIB, bukan waktu perangkat; rentang minggu mendukung pergantian bulan/tahun.
- Motion Accordion resmi dipulihkan: 240 ms dengan pemetaan tinggi panel Base UI ke keyframe `tw-animate-css` yang terpasang. Mode reduced motion tetap menonaktifkan animasi. Ini mengikuti permintaan eksplisit pengguna mengenai animasi Accordion.
- Verifikasi tambahan: 109 tes / 29 suite lulus; tes baru memeriksa periode lintas tahun, deadline WIB dan status laporan terkirim terlambat. Typecheck/lint lulus. Pemeriksaan browser tetap tidak dijalankan.

Tambahan uji manual: warna header Home/Laporan/Profil/Bantuan; judul Profil/Bantuan tetap di tengah pada layar sempit; Tabs dengan klik dan keyboard, URL/tab/filter/page, count riwayat ketika data kosong/gagal, Buat Susulan dan Lihat Laporan, animasi Accordion saat membuka/menutup dan reduced motion.

Koreksi header terbaru: baris brand ArchiStudio · Site Manager dan tombol/Drawer Akun hanya dirender ketika `home=true`. Semua halaman selain Home memakai header cokelat tanpa baris brand/Akun; judul, subtitle, dan navigasi Kembali tetap sesuai konteks. Profil Saya dan Pusat Bantuan tetap memiliki judul di tengah.

## Lanjutan form SM satu halaman

Keputusan terbaru menggantikan model tiga tahap pada implementasi awal. Form rutin dan mendesak kini selalu menampilkan konteks, isi dan foto dalam satu halaman vertikal. Header Home tetap melengkung 32 px; header lain hanya memiliki radius bawah 8 px. Warna contoh form tidak diambil; palet cokelat SM dipertahankan.

- Form memiliki satu header kontekstual, bukan dua header bertumpuk: Batal di kiri, Buat Laporan Rutin/Buat Laporan Mendesak dan periode/tanggal di kanan.
- Informasi kewajiban rutin terkunci: project/area, periode Senin–Minggu dan batas Sabtu 18.00 WIB. Perhitungan lintas bulan/tahun diuji. Tanggal contoh pada gambar tidak menggantikan kalender bisnis aktual.
- Area dan tanggal laporan mendesak tetap dapat dipilih sebelum sesi unggahan dimulai; konteks diverifikasi server. Sesudah sesi dimulai, konteks tetap terkunci seperti sebelumnya.
- Isi Laporan mendukung Paragraf/Poin dan Tambah Poin, dengan batas teks existing. Foto berupa grid dua kolom, thumbnail, hapus dan caption langsung di bawah foto. Format JPG/PNG/WebP, batas 5 MB dan jumlah 1–20 tetap berlaku.
- Konfirmasi memvalidasi semua isi, konteks dan foto sebelum membuka modal Ringkasan Laporan. Modal menampilkan area, periode/tanggal, semua blok isi serta foto/caption. Batal menutup modal tanpa menghapus isian. Konfirmasi di dalam modal memvalidasi ulang lalu memulai unggahan dan submit existing.
- Tombol Batal pada form memiliki konfirmasi keluar terpisah. Pembatalan unggahan, retry, pemeriksaan hasil kirim yang belum pasti, guard perubahan akun dan ID kirim stabil dipertahankan. Tombol Batal tetap tersedia saat unggahan berlangsung; hasil penyimpanan yang belum pasti diperiksa sebelum keluar.
- Isian dari format draft lama tetap dipulihkan, tetapi angka step lama tidak lagi menentukan bagian yang terlihat. Draft baru menyimpan step 0 untuk kompatibilitas format; tidak ada navigasi step pada UI.
- Penutupan modal menunggu history overlay selesai. Helper overlay melepas closer aktif sebelum callback popstate agar penutupan tidak meminta history.back kedua kali.
- Tidak ada perubahan BE, dependency atau migrasi database. Pengujian FE: 110 tes / 29 suite, typecheck, lint dan build lulus. Browser tidak dijalankan.

Tambahan uji manual: kedua jenis form menampilkan seluruh bagian; header dan periode sesuai konteks; caption inline; pilih/hapus/pilih ulang foto; Konfirmasi ditolak tanpa teks/foto/caption; Batal modal mempertahankan isian; Konfirmasi final tidak menggandakan laporan; Batal saat unggah; jaringan putus; refresh draft lama; X/Escape/Back pada ringkasan tidak membuka dialog keluar kedua atau melompati halaman.
