# Pemulihan pemeriksaan sesi root yang macet — 14 Desember 2026

## Diagnosis dan perbaikan

Pada pembersihan identitas pengguna, `AppProviders` sebelumnya menjalankan `queryClient.cancelQueries()` dan `queryClient.clear()`. `useLogoutMutation` juga menghapus seluruh cache. Penghapusan tersebut mencakup query `auth/me` yang masih diamati guard auth. Reproduksi dengan QueryObserver menunjukkan observer dapat tertinggal di `pending/fetching` walaupun cache sudah kosong dan promise request lama selesai/gagal. Layar brand bergantung pada observer tersebut, sehingga tidak memperoleh keputusan untuk redirect. Ini merupakan jalur macet yang berhasil direproduksi; screenshot pengguna sendiri tidak menyertakan network trace untuk memastikan seluruh kejadian berasal dari jalur yang sama.

`query-session-cleanup.ts` sekarang menghapus query privat workspace dan mutation cache tanpa melepas observer auth. Ketika identitas berubah, query sesi di-reset menggunakan `resetQueries`, sehingga observer tetap terhubung dan pemeriksaan aktif dapat menyelesaikan hasil terbaru. Request `getMe` menerima AbortSignal query untuk mendukung pembatalan request lama. Logout tidak lagi menghapus query sesi yang baru dipulihkan. Respons request lama tidak dapat memulihkan user lama setelah pemeriksaan baru selesai.

## Pemulihan tambahan pada entry global

- Pending/hidrasi pada `/` dan `/login` dibatasi 20 detik sebelum brand menampilkan error dan Coba lagi. Batas ini juga mencakup query paused/offline atau interceptor refresh yang tertahan; bukan durasi minimum splash.
- Retry membatalkan query sesi yang masih berjalan, memastikan hidrasi, lalu memanggil refetch. Perubahan attempt memasang ulang batas tunggu. Tidak menganggap gangguan jaringan sebagai bukti pengguna sudah logout.
- Redirect biasa tetap memakai `router.replace`. Jika hasil sesi sudah diketahui tetapi pathname belum mencapai tujuan setelah 4 detik, navigasi penuh `window.location.replace` ke tujuan canonical yang sama menjadi fallback. Timer dibersihkan ketika guard berpindah/tersembunyi; tidak menambah history entry atau mengulang animasi konstruksi.
- Target pemulihan berasal dari keputusan role/route existing, bukan input URL pengguna. Tidak menambahkan izin, mengubah kontrak backend, atau mengarahkan pengguna ke Login berdasarkan timer saja.

## Verifikasi

- Reproduksi sebelum perbaikan: observer auth tetap `pending/fetching`, cache query 0 setelah `client.clear()`.
- 149 tes frontend lulus. Dua tes baru memastikan pembersihan data privat tidak memutus observer auth, reset memulai pemeriksaan baru, 401 dapat selesai, dan hasil lama yang terlambat tidak memulihkan user sebelumnya.
- Typecheck, ESLint auth/provider terkait, production build 51 route, dan diff whitespace check lulus.
- Dua browser fixture kasus macet lulus: lock `archistudio-auth-refresh` sengaja ditahan sampai batas 20 detik, kemudian retry menuju Login; request RSC navigasi ke `/login` sengaja ditahan dan fallback navigasi penuh mencapai form Login.
- Empat belas regresi sesi global/responsif lulus: enam viewport, sesi aktif Owner/SM/SPV, reduced motion, error network/server + retry, akun nonaktif.
- Dua regresi logout melalui handler menu SM/SPV lulus sampai form Login, dengan API fixture dan data privat terisolasi. Pemeriksaan ini memanggil aksi menu melalui DOM; bukan audit target sentuh/pointer menu.

Hasil di `output/session-stall-recovery/results.json`, `output/session-check/results.json`, dan `output/session-check-entry-regression/logout-results.json`. Harness di `tmp/session-stall-recovery.cjs`, `tmp/session-check-browser.cjs`, dan `tmp/session-logout-recovery.cjs`. Pengujian memakai hasil build dan API fixture, bukan sesi/backend produksi.

Pembaruan performa: batas pemulihan pending kini 5 detik dan redirect SPA 1,5 detik. Pengguna tanpa kedua cookie sesi mendapat hasil terminal tanpa refresh tambahan. Lihat [PERCEPATAN-SESI-AWAL-2026-12-14.md](./PERCEPATAN-SESI-AWAL-2026-12-14.md). Ini tetap batas kondisi macet, bukan waktu tunggu minimum.
