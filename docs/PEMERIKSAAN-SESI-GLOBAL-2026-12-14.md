# Pemeriksaan sesi global ArchiStudio — 14 Desember 2026

## Implementasi

`SessionCheckView` berada di `fe/src/shared/components/auth/`, karena pemeriksaan sesi awal belum dimiliki role/workspace tertentu. `AuthBootstrapFallback` menggunakannya untuk scope `root` (`/`) dan `guest` (`/login` serta route grup auth). Kedua route menunggu hidrasi/pemeriksaan sesi sebelum menampilkan tujuan. Skeleton workspace Office, SM dan SPV tetap memiliki batas sendiri setelah masuk ke route workspace.

Brand tetap satu sumber `AuthBrand`, dengan varian `login`, `entry`, dan `session`. Logo `/brand/archistudio-logo.webp`, wordmark `a r c h i s t u d i o`, dan tagline `architecture studio & construction` dipakai ulang. Tidak membuat salinan komponen atau aset per workspace.

Layar sesi memakai charcoal `#161719`, komposisi ringkas di tengah, logo 64px pada mobile dan 80px pada desktop, dengan penyesuaian 48px untuk layar pendek. Font/padding responsif dan safe-area menjaga seluruh brand terlihat pada mobile/landscape. Animasi hanya fade CSS 220ms saat muncul, tanpa titik/spinner, loop, timer durasi minimum, atau menunggu animasi selesai sebelum redirect. Reduced motion menonaktifkan animasi. Pembaca layar mendapat status pemeriksaan sesi.

Intro logo lama sebelum form Login dihapus beserta layer, overlay, logo SVG khusus intro dan script guard-nya. Pengguna langsung melihat form setelah status tanpa sesi dipastikan. Splash konstruksi setelah login manual SM/SPV tetap terpisah dan menggunakan varian brand `entry` yang sama seperti sebelumnya. Tidak ada package tambahan.

## Sesi dan error

- Sesi aktif pada `/` atau `/login` diarahkan ke tujuan canonical role menggunakan pemeriksaan sesi yang sudah ada.
- Tanpa sesi/401 atau akun nonaktif diarahkan ke Login. Observer root/guest tidak mengulang request gagal saat route berikutnya mount (`retryOnMount: false` hanya pada observer entry), sehingga perpindahan `/` → `/login` tidak mengulang pemeriksaan 401.
- Gangguan transport/server tidak dianggap bukti logout. Brand tetap tampil bersama penjelasan dan tombol Coba lagi; retry memanggil `meQuery.refetch()` yang sudah ada. Tidak menambahkan query atau request khusus animasi.
- Setelah logout, pembersihan sesi/cache tetap mengikuti mekanisme existing. Jika route Login perlu memeriksa sesi, tampilan shared yang sama digunakan. Tidak ada intro sebelum form yang diputar ulang.

## Verifikasi

- 147 tes frontend lulus, termasuk klasifikasi 401/nonaktif vs network/timeout/server/403 tak terduga.
- Typecheck, ESLint auth terkait dan production build 51 route lulus.
- 14 pemeriksaan browser pada hasil build memakai API fixture: `/` → Login di 320×568, 360×800, 390×844, 768×1024, 1440×900 dan 844×390; sesi aktif Owner/SM/SPV; reduced motion pada `/` dan `/login`; server/network failure + retry; akun nonaktif. Memeriksa logo/aset benar, teks tepat, posisi tengah, tidak ada overflow/skeleton/form/intro lama selama sesi pending, dan satu request sesi selama root → Login.
- Empat regresi login manual SM/SPV (normal dan reduced motion) lulus; asset konstruksi hanya diminta pada animasi normal. Tidak ada intro login lama yang diputar.
- React/Next mempertahankan sebagian fallback route lama sebagai DOM `display:none`; pemeriksaan setelah redirect memverifikasi tampilan yang terlihat, bukan keberadaan node tersembunyi.

Hasil/screenshots: `output/session-check/` dan `output/session-check-entry-regression/`. Harness: `tmp/session-check-browser.cjs`, `tmp/session-entry-regression.cjs`. Browser memakai fixture; bukan pengujian backend produksi atau perangkat fisik.

Pembaruan: observer query auth kini dipertahankan saat cache privat dibersihkan, pending entry memiliki batas pemulihan 20 detik, dan redirect SPA yang macet memiliki fallback 4 detik. Lihat [PERBAIKAN-SESI-ROOT-MACET-2026-12-14.md](./PERBAIKAN-SESI-ROOT-MACET-2026-12-14.md). Batas tersebut tidak memaksa durasi tunggu animasi.

Pembaruan performa: batas pemulihan pending kini 5 detik dan redirect SPA 1,5 detik. Pengguna tanpa kedua cookie sesi mendapat hasil terminal tanpa refresh tambahan. Lihat [PERCEPATAN-SESI-AWAL-2026-12-14.md](./PERCEPATAN-SESI-AWAL-2026-12-14.md). Ini tetap batas kondisi macet, bukan waktu tunggu minimum.
