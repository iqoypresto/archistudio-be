# Splash Shared Fields — SM dan SPV, 14 Desember 2026

## Hasil refactor

Splash konstruksi putih di latar hitam dengan logo/wordmark login yang sudah dirapatkan sekarang aktif setelah login manual berhasil sebagai **SITE_MANAGER maupun SUPERVISOR**. Tidak menambah salinan per role, package, endpoint, schema atau migrasi.

Player, CSS dan komponen dipindah dari folder SM ke `src/shared/components/auth/fields-entry/`. Root layout memasang satu `FieldsEntryLayer`. Asset tunggal berpindah ke `public/animations/fields-construction.json`. `AuthBrand` tetap menjadi sumber identitas login/splash. Source shared tidak mengimpor workspace SM/SPV, dan SPV tidak mengimpor SM.

`src/core/auth/fields-entry.store.ts` menyimpan penanda satu kali dalam memori yang terikat **ID akun + role + generasi login**. Hanya dua role Fields dapat menyiapkannya. Owner/Admin, login gagal, reload, sesi aktif dan navigasi biasa tidak memutar animasi. Logout/Back menghapus penanda; callback generasi lama tidak menghapus login baru. Tidak ada route/history entry splash tambahan.

## Kesiapan Beranda tanpa request tambahan

`useFieldsEntryReadiness` berlangganan QueryCache melalui `useSyncExternalStore`, tanpa memanggil API, membuat query atau polling.

| Role | Cache yang diamati |
| --- | --- |
| SM | Query bootstrap `QUERY_KEYS.fieldBootstrap.all` |
| SPV | Query `QUERY_KEYS.supervisorHome.all` dan laporan terakhir dengan `SUPERVISOR_HOME_REPORT_QUERY` |

Nilai key SPV tetap `["supervisor-home"]`; parameter laporan terakhir tetap page 1, pageSize 3, sort submittedAt descending. Keduanya dipusatkan bersama pemakai aslinya agar tidak drift. Invalidasi setelah laporan SPV juga memakai key pusat yang sama.

SM tidak menunggu cache SPV dan sebaliknya. Sukses atau error menyelesaikan penantian; bila Home utama gagal, splash dapat membuka penanganan error halaman meskipun bagian sekunder belum selesai. Bila bagian yang ditunggu macet, deadline total 8 detik (+ fade) melepaskan overlay ke loading existing.

## Perilaku dan visual yang dipertahankan

Animasi 3 detik, jeda 600ms, fade 200ms; data halaman dimuat di belakang overlay. Konstruksi/highlight putih, background hitam, divider y=240, wordmark top 52%, caption top 62%. Player/JSON dimuat hanya ketika splash aktif. Reduced motion tidak memuat animasi/jeda. Asset gagal memakai brand statis. Area belakang inert/aria-hidden dan scroll dipulihkan saat cleanup.

Guard autentikasi dan isi Beranda tiap role tetap milik workspace masing-masing. Mekanisme intro lama sebelum form login tidak diubah; pengujian ini mengisolasi intro konstruksi setelah login.

## Verifikasi

- **139 tes frontend lulus**, termasuk perluasan role SM/SPV dan lima tes kesiapan cache baru: akun/role cocok, generasi/logout, tidak membuat request/query, cache tiap role, penantian laporan terakhir SPV dan pelepasan error.
- Typecheck, lint shared/core/app serta pemakai query SPV yang disentuh, dan production build lulus. Tidak ada source shared splash baru melebihi 200 baris.
- **23 skenario browser lulus** menggunakan API fixture dan player/asset Lottie asli: regresi SM dan skenario SPV manual, reload, sesi aktif, reduced motion, Home lambat/gagal, laporan terakhir lambat/gagal, asset gagal dan deadline kedua query.
- Skenario sukses SPV meminta Home sekali dan laporan terakhir sekali, tanpa request Home SM. Record `spv-manual` mencakup reload tambahan sehingga total hitungan di record tersebut menjadi dua, satu per pemuatan. Skenario lambat membuktikan splash menunggu cache SPV yang tepat; reload/sesi aktif tidak memuat JSON. Owner tidak memutar splash.

Hasil/screenshot: workspace `output/fields-entry-splash/`; harness `tmp/fields-entry-splash-check.cjs`. Unit berada pada `src/core/auth/__tests__/fields-entry*.test.mts`.

Batas: API/login dalam browser memakai fixture, bukan akun/backend produksi. Indikator Next.js pada screenshot dev bukan bagian dari splash produksi. Build dan unit tidak menggantikan pengujian perangkat fisik.
