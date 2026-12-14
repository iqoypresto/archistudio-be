# Revisi Loading SM — 14 Desember 2026

## Perubahan

Skeleton generik gelap pada pemeriksaan sesi SM diganti preview route dengan tema charcoal/kanvas hangat/kartu putih sesuai standar SM. Frame shell dan metadata route/navigasi dibagi bersama dengan halaman aktif. `ManagerPageLoading`/`ManagerLoadingContent` menyediakan pola sederhana yang digunakan ulang pada fallback auth, Suspense/route, dan pemuatan data.

`ManagerAsyncStateView` tetap membungkus `AsyncStateView` existing. Tidak melakukan request, membuat cache atau menambah package. Loading awal menggunakan pola halaman, sedangkan refetch data query yang sama mempertahankan konten. Gangguan jaringan/server sementara memberi notice + retry; penolakan izin/record hilang tidak mempertahankan konten lama. Isian form tetap dipertahankan selama pemeriksaan konteks; skeleton pemulihan hanya berlaku saat draft awal belum siap.

Perubahan khusus SM. Backend, SPV, izin server, query key, staleTime/gcTime, endpoint, database dan dependency tidak diubah. Komponen yang juga dipakai Office menonaktifkan adapter khusus SM saat surface Office. Tidak melakukan mutasi Git.

## Efisiensi dan aksesibilitas

- Satu vocabulary pola CSS, bukan satu implementasi skeleton penuh untuk setiap URL. Kartu/thumbnail terbatas; tidak mengunduh foto atau menjalankan chart saat loading.
- Tidak menambah request atau menunda mounting query daftar demi menunggu query lain; pembatasan akses sebelum sesi diverifikasi tetap berlaku.
- Preview auth statis tanpa kontrol yang dapat ditekan atau informasi pribadi. Batas Suspense diperlukan Next.js untuk pathname/query runtime; fallback awalnya frame bertema SM, tanpa kembali ke skeleton generik gelap.
- CSS menunda tampaknya bentuk auth 180ms, tanpa minimum durasi loading dan tanpa timer JS. Reduced motion mematikan animasi. Pembaca layar menerima status, bukan seluruh placeholder dekoratif.
- Indikator refresh tidak mengganti seluruh konten; warning kegagalan membedakan data cache dari data yang berhasil diperbarui.

## Verifikasi

- **129 tes frontend lulus**, termasuk pemilihan keluarga route/tab/area dan klasifikasi initial/refetch/error/izin.
- Typecheck frontend, lint workspace SM + fallback auth + AsyncStateView, dan production build lulus. Source skeleton/adapter/frame baru tidak melebihi 200 baris per file.
- Browser Chrome headless dengan API fixture: 16 tujuan/state route pada lebar 360/390px (32 pemeriksaan), ditambah satu integrasi komponen React + TanStack Query nyata untuk refetch/error/403. Memeriksa tema yang sama, keluarga skeleton konten, satu header, tidak ada kontrol aktif saat auth, tidak ada request data sebelum otorisasi, reduced motion dan overflow horizontal.
- Integrasi komponen membuktikan konten dipertahankan saat refetch/gangguan jaringan, dan dihapus ketika 403. Tidak mengubah cache aplikasi untuk memicu pengujian.
- Smoke Keuangan menguji kembali ringkasan/detail/viewer, filter, sort, periode, empty/error dan viewport 360/390/448/1440px memakai fixture.

Screenshot/hasil pengujian berada di workspace `output/sm-loading/` dan `output/sm-finance-revision/`. Harness browser di `tmp/sm-loading-check.cjs`, dengan komponen uji `tmp/manager-state-harness.tsx`.

Batas: browser menggunakan respons uji; bukan login/backend produksi, pengukuran bandwidth dunia nyata, atau audit performa perangkat fisik. Tidak ada klaim semua tinggi placeholder identik piksel dengan konten akhir yang dinamis. Bagian 18 `fe/DESIGN-SITE-MANAGER.md` mencatat perilaku implementasi terbaru.
