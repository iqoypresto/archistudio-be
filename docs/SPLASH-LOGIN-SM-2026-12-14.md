# Splash setelah Login Manual SM — 14 Desember 2026

**Catatan riwayat:** implementasi SM-only pada dokumen ini kemudian dipindahkan menjadi shared Fields dan diaktifkan untuk SPV. Acuan source/path/perilaku terbaru: `SPLASH-FIELDS-SM-SPV-2026-12-14.md`. Hasil uji SPV tidak memutar intro pada catatan awal telah digantikan keputusan pengguna untuk mengaktifkannya pada kedua role Fields.

## Implementasi

Animasi konstruksi dari `untuk cek hallmark/Geometric_Emblem_and_Typography_Intro_v3.lottie` diadaptasi ke web Next.js existing. JSON turunan lokal mempertahankan konstruksi/divider, menghapus emblem serta teks/font referensi. Durasi asli 3 detik (90 frame, 30fps, 500×500) dipertahankan. File `.lottie` sumber tidak diubah.

Brand mengambil logo asli `/brand/archistudio-logo.webp`, wordmark `a r c h i s t u d i o` dan caption `architecture studio & construction` melalui komponen `AuthBrand` bersama login. Login tetap nomor HP/username + kata sandi. Contoh platform lain pada brief tidak digunakan sebagai kode aplikasi.

Splash hitam tampil hanya setelah login manual berhasil sebagai SM. Penanda satu kali berada dalam memori dan diperiksa terhadap ID akun/role. Tidak ada storage, cookie atau route splash baru. Layer root menjaga overlay tetap hidup ketika redirect ke Beranda; Back membatalkannya, logout menghapus penanda, dan callback lama tidak menghapus login generasi baru. Intro lama sebelum form login tidak diubah.

Beranda dimuat di belakang overlay; observer query disabled hanya membaca status existing sehingga tidak membuat request tambahan. Setelah animasi 3 detik, jeda 600ms dan fade 200ms; bila data belum selesai, tunggu hingga settled atau batas total 8 detik. Setelah batas, skeleton/error SM existing tetap tersedia. Player/asset gagal menggunakan brand statis. Reduced motion melewati player/asset dan durasi animasi/jeda.

Player `lottie-web` dipasang oleh pengguna, bukan oleh agent. Dynamic import membatasi pemuatan player pada splash aktif. Tidak menggunakan CDN runtime; JSON lokal 37.325 byte, tanpa font/gambar eksternal. Tidak mengubah backend, database, izin, query key atau kebijakan cache. Tidak melakukan mutasi Git.

## Verifikasi

- **134 tes frontend lulus**, termasuk lima tes baru penanda role/akun/generasi/logout dan integritas asset turunan.
- Typecheck frontend melalui pemeriksaan mandiri/build, lint source yang disentuh, dan production build lulus. File source baru tidak melebihi 200 baris.
- Browser Chrome headless menggunakan **login/API fixture**, tetapi memutar player dan asset Lottie lokal asli: login manual SM, reload, sesi aktif pada tab baru, Back sesudah selesai, login gagal, role SPV, reduced motion, Beranda lambat/gagal, asset gagal, deadline dan Back saat animasi aktif.
- Playback normal terukur sekitar **3,8 detik** dari mulai animasi sampai overlay hilang; request Beranda satu kali dan asset satu kali. Reload/sesi aktif/reduced motion tidak meminta JSON animasi. Deadline sekitar 8,2 detik termasuk fade.
- Regresi pola loading SM: **33 pemeriksaan browser** kembali lulus setelah integrasi layer root, termasuk batas akses sebelum sesi siap, tema, keluarga skeleton, reduced motion dan refetch/error.

Screenshot/hasil: `output/sm-entry-splash/` dan `output/sm-loading/` pada workspace. Harness: `tmp/sm-entry-splash-check.cjs`; unit: `src/core/auth/__tests__/site-manager-entry.test.mts` pada FE.

Batas: uji memakai respons autentikasi/beranda buatan, bukan kredensial/backend produksi. Screenshot dev dapat menampilkan indikator Next.js yang tidak merupakan bagian splash produksi. Tidak ada benchmark perangkat fisik atau klaim login backend nyata telah diuji.

## File utama

- `src/core/auth/site-manager-entry.store.ts`: penanda login satu kali; hook login dan clearSession mengatur lifecycle.
- `src/workspaces/fields/site-manager/splash/`: layer/controller, loader Lottie dan CSS.
- `src/shared/components/auth/AuthBrand.tsx`: identitas bersama login dan splash.
- `public/animations/site-manager-construction.json`: vector intro turunan.
- `src/app/layout.tsx`: komposisi root di dalam provider Query, tanpa ketergantungan shared provider ke workspace.
- `DESIGN-SITE-MANAGER.md` bagian 19 dan addendum UI: spesifikasi aktif.


## Penyesuaian putih dan jarak — 14 Desember 2026

Atas revisi pengguna, semua warna konstruksi dan highlight divider diubah menjadi putih pada latar hitam. Gradient alpha/fade dipertahankan. Posisi divider menjadi y=240, wordmark top 52%, caption top 62%; logo dan identitas login tetap sama. Perubahan hanya pada JSON turunan dan CSS splash, tanpa mengubah timing, izin atau penanda login.

Lima tes terkait kembali lulus; playback browser dengan API fixture memverifikasi warna putih, susunan lebih rapat dan durasi sekitar 3,8 detik. Preview terbaru: `output/sm-entry-splash-white/construction-390.png` dan `brand-390.png` pada workspace. Suite/build sebelumnya tercatat di atas; revisi visual ini diverifikasi dengan tes terarah dan browser.
