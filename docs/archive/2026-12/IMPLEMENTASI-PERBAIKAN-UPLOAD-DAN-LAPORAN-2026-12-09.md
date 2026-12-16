# Implementasi perbaikan unggah foto dan laporan

Checkpoint: **9 Desember 2026, Asia/Jakarta**. Sumber keputusan: [rancangan yang disetujui](RANCANGAN-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md).

Status: kode di BE dan FE diimplementasikan, pengujian lokal selesai. Agen tidak menjalankan deployment, migrasi database operasional, atau perubahan konfigurasi hosting. Catatan ini menyertai commit perbaikan pada branch fitur; commit bukan aktivasi produksi. Perubahan dipindahkan dari `develop` ke branch `fix/upload-report-hardening` masing-masing repository sebelum commit. Dokumen ini mencatat implementasi dalam pasangan commit BE/FE; tidak menyatakan sudah merge atau deploy.

## Realisasi sembilan kelompok perbaikan

| No. | Keputusan dan realisasi | Lokasi utama |
| --- | --- | --- |
| 1 | Pembatalan hanya sebelum laporan tersimpan. Klaim finalisasi dan pembatalan memakai status bersyarat. File laporan terkirim dilindungi dari pembatalan/penghapusan. Ringkasan langkah 3 dan modal kirim tetap digunakan; tidak ditambahkan revisi atau modal baru. | `be/src/shared/reporting/report-upload-session.repository.ts`, `report-finalize.repository.ts`, `be/src/shared/uploads/upload-session.repository.ts`, editor formulir SPV di FE |
| 2 | Pilihan foto SPV baru menerima JPG/JPEG/PNG/HEIC/HEIF. HEIC tidak dipaksa melalui kompresor browser yang tidak mendukungnya; backend mengonversinya. WebP historis tetap dapat diekspor. | `be/src/shared/uploads/upload-file.policy.ts`, `be/src/core/storage/file-signature.helper.ts`, `image-normalizer.ts`, antrean foto SPV FE |
| 3 | Decoder memeriksa gambar pada penyelesaian upload sebelum READY, melalui request penyelesaian yang sudah ada. MIME tidak cukup dijadikan bukti isi. Hasil dinormalisasi ke JPEG; tidak ada endpoint tambahan untuk validasi setiap langkah formulir. | `upload-complete.service.ts`, `upload-image.repository.ts`, `image-normalizer.ts` |
| 4 | Maksimal 15 foto SPV ditegakkan pada FE, skema request BE, reservasi slot atomik, dan finalisasi. ID/order duplikat ditolak. Reservasi dilakukan sebelum membuat sesi Drive sehingga unggahan paralel tidak melewati kuota. | `upload-reservation.repository.ts`, `report.validation.ts`, `report-finalize.repository.ts`, helper/validasi foto SPV FE |
| 5 | Logout membersihkan isian sementara privat, request aktif, cache, dan URL lokal. Penyimpanan sementara dibedakan per akun; generation guard membuang hasil async dari sesi lama. Sinyal logout juga diteruskan antartab. | `fe/src/core/auth/auth-lifecycle.ts`, `auth.store.ts`, `AppProviders`, penyimpanan dan antrean foto laporan SPV |
| 6 | Finalisasi memakai ReadCommitted dengan urutan row lock bersama, constraint unik yang sudah ada, trigger integritas file, dan conditional update. Retry transaksi terbatas tetap tersedia untuk deadlock/serialization failure. Tidak memakai advisory lock level sesi. | `report-scope-lock.repository.ts`, `report-finalize.repository.ts`, `upload-lock.repository.ts`, `transaction-retry.ts`, migrasi integritas |
| 7 | PDF tetap dibuat backend, dengan cache privat persisten, deadline, batas sumber/hasil, unduhan global terbatas, normalisasi gambar dan worker renderer. Cache browser untuk preview tidak dijadikan sumber terpercaya backend. | `be/src/core/pdf/pdf-artifact.*`, `pdf-renderer.ts`, `be/src/workspaces/office/pdf-export/*` |
| 8 | Submit mengambil konteks tanggal tujuan dan menghitung kewajiban tertua di SQL. Daftar kewajiban memakai filter, urutan, count, dan paginasi database. Kalender menghitung tanggal tertunda tanpa memuat semua laporan historis. Relasi respons dibaca sesudah commit. | `report-schedule.repository.ts`, `report-work-item.repository.ts`, `report-area-status.repository.ts`, `report.prisma.ts` |
| 9 | Dashboard Owner memicu POST maintenance terpisah setelah data utama tampil. Cleanup memakai registry, lock, pemeriksaan ulang referensi, lease, batas batch dan cooldown. Tidak ada cron baru. Role Developer hanya catatan rencana tim. | `owner-maintenance.*`, `drive-storage-cleanup.service.ts`, `upload-cleaner.repository.ts`, hook maintenance Owner FE |

Nama file BE tanpa awalan pada tabel berada di `be/src/shared/reporting`, `be/src/shared/uploads`, atau `be/src/core/storage` sesuai tanggung jawabnya. Lihat juga [panduan cleanup backend](report-upload-cleanup.md).

## Alur dan pemulihan kegagalan

1. FE membuat/menggunakan sesi laporan aktif milik SPV, area, dan tanggal yang sama. Maksimal tiga sesi induk aktif per akun.
2. Request init lolos autentikasi, otorisasi target, format, ukuran, serta kuota. Lock akun dan sesi induk mengamankan perhitungan. StoredFile, sesi upload, dan slot foto dicatat sebelum panggilan Drive. `requestId` UUID membantu pengulangan init tidak membuat reservasi ganda.
3. Inisialisasi Drive dilakukan di luar transaksi database. URI resumable dienkripsi; binding URI bersyarat. Kegagalan init membatalkan reservasi dan melepaskan slot. Lease init mencegah pekerjaan ganda.
4. Byte dikirim dalam chunk dengan batas body dan offset. Middleware membatasi request sebelum raw body dibaca. Penyelesaian memeriksa metadata Drive dan isi file, menormalisasi, lalu mengubah file Drive yang sama; tidak membuat salinan gambar tanpa registry.
5. Metadata hasil normalisasi termasuk MD5 disimpan sebagai intent sebelum PATCH Drive. Jika PATCH berhasil tetapi pengakuan database gagal, percobaan berikutnya mengenali metadata/checksum hasil dan menyelesaikan READY tanpa konversi ulang. Hasil yang tidak cocok ditolak, bukan dianggap selesai.
6. READY hanya diterbitkan jika file dan sesi induk masih layak. Lock per file juga digunakan cleaner sehingga file tidak dihapus saat sedang dinormalisasi. READY berulang idempoten.
7. Finalisasi mengunci scope proyek/area, sesi induk dan file; memeriksa ulang penugasan, tanggal kewajiban, kepemilikan, purpose/target, kesiapan dan jumlah foto. Insert laporan, attachment foto dan COMMITTED berada dalam satu transaksi. Jumlah row conditional update harus sesuai.
8. Pembatalan mengklaim CLEANUP_PENDING terlebih dahulu. Cleaner menandai file DELETE_PENDING dan melepas slot sebelum I/O penghapusan. Kegagalan Drive tetap pending; CLEANED hanya ketika semua file terkait DELETED. Pembatalan eksplisit membatasi cleaner ke sesi sendiri.

Penyimpanan Drive dan PostgreSQL tidak memiliki transaksi bersama. Registry, intent dan retry memberi jalur pemulihan; keberhasilan jaringan tidak diasumsikan sama dengan keberhasilan commit database. Sesi FINALIZING usang dapat diklaim ulang setelah 10 menit memakai timestamp lease yang sama untuk conditional commit/release.

## Batas aktual

| Bagian | Nilai / perilaku |
| --- | --- |
| Foto SPV | 1–15; sumber maksimal 5 MiB per file. SM tetap maksimal 20; aturan Drawing/Comms tidak disamakan dengan foto SPV. |
| Normalisasi | Maksimal 25 juta piksel; JPEG maksimal 1 MiB, sisi maksimal 1600; orientasi diterapkan, transparansi diratakan putih, metadata sumber tidak disalin. |
| Worker decoder | Satu aktif per instance, maksimal delapan menunggu; deadline worker 15 detik; heap JS worker 256 MiB. Heap ini bukan batas absolut seluruh memori native/WASM. |
| Penyelesaian foto | Budget I/O 45 detik, lease 120 detik. FE completion timeout 60 detik dan retry terbatas untuk error sementara. |
| Upload | Maksimal 30 sesi file aktif per akun; chunk maksimal 4 MiB; maksimal tiga request chunk per akun dan 16 per instance; limiter chunk 600/jam. FE antrean upload dua worker. |
| Transaksi finalisasi | ReadCommitted; maxWait dua detik; timeout transaksi 10 detik; retry maksimal tiga percobaan dengan jeda bertambah dan jitter hanya pada transaksi yang dibatalkan. Tidak mengulang I/O eksternal. |
| Query | PostgreSQL statement timeout 10 detik per statement. Tidak sama dengan deadline menyeluruh seluruh request. |
| PDF | Maksimal 128 foto; setiap sumber maksimal 5 MiB; total batas sumber 640 MiB. Ini batas transfer kumulatif, bukan alokasi simultan. |
| Gambar PDF | JPEG maksimal 192 KiB/foto, sisi maksimal 1000, penurunan bertahap bila diperlukan. Dua pekerjaan foto global per instance; decoder tetap satu. |
| Renderer PDF | Satu aktif per instance; worker heap JS 256 MiB; hasil maksimal 25 MiB. Request bersaing dapat menerima RATE_LIMITED/CONFLICT. |
| Cache PDF | Key SHA-256 dari sumber cetak dan versi template `upload-v2`; umur tujuh hari; registry privat dan URI terenkripsi. Otorisasi serta query sumber dilakukan sebelum akses cache. |
| Deadline PDF | 60 detik untuk cache/unduhan/normalisasi/render/penyimpanan setelah query sumber; source query mendahuluinya. FE timeout 75 detik. |
| Maintenance | OWNER + CSRF; cooldown global 15 menit; maksimal lima file upload dan dua cache PDF per pemicu; budget I/O 20 detik; lease file/cache 120 detik. |

Cache PDF gagal ditulis tidak menggagalkan PDF yang sudah selesai dirender. Registry upload cache dicatat sebelum transfer byte; artefak belum lengkap langsung memenuhi expiry untuk cleanup berikutnya. Cache hit tidak merender ulang, tetapi tetap mengunduh PDF privat melalui backend. Cache bukan URL publik permanen.

Melihat gambar di FE tidak menghilangkan kebutuhan backend mengambil sumber pada ekspor pertama: preview browser dan proses PDF berjalan di tempat berbeda. Ekspor berikutnya dengan sumber sama memakai cache PDF. Data historis yang belum pernah dinormalisasi tetap diperiksa saat ekspor, sehingga file lama rusak masih dapat membuat ekspor gagal; penjagaan saat upload berlaku pada unggahan baru.

## Integritas dan keamanan database

Migrasi `be/prisma/migrations/202612090001_upload_integrity/migration.sql` membuat `runtime_leases`, `upload_image_results`, `pdf_artifacts`, indeks expiry, serta trigger attachment/status dan penugasan. Tidak ada penghapusan data di migrasi.

Trigger attachment mengunci StoredFile, mensyaratkan READY dan belum digunakan pada referensi bisnis lain. Trigger status mencegah file terikat menjadi status yang dapat dihapus. Referensi mencakup laporan SPV/SM, Drawing, project documents, Comms, expenses, payment records dan agent payments. Pemeriksaan dilakukan lagi setelah lock; bukan mengandalkan kandidat cleanup yang dibaca sebelumnya. Trigger penugasan mengunci area agar perubahan assignment berkoordinasi dengan finalisasi. Error guard PostgreSQL diterjemahkan menjadi INVALID_FILE_REFERENCE, termasuk bentuk UnknownRequestError dari Prisma v6 yang dibuktikan dalam tes database.

Urutan lock finalisasi: proyek FOR SHARE → area FOR UPDATE → sesi laporan → file berurutan. Lock akun reservasi memakai FOR NO KEY UPDATE agar tidak menghalangi foreign-key KEY SHARE saat submit. Lease memakai row tabel dan waktu database, sehingga tidak bergantung pada koneksi sesi yang tetap; kompatibilitas operasional Supabase Transaction Pooler tetap perlu smoke test di staging.

## Bukti verifikasi lokal

- Backend: 38 file tes, **164 tes lulus**, termasuk decoder JPEG/PNG/WebP, HEIC nyata, MIME palsu/korup, kuota/duplikat, retry transaksi, cache PDF, dan pemulihan intent completion.
- Frontend: **78 tes lulus**, termasuk lifecycle logout, cache privat dan alur upload.
- Pemeriksaan TypeScript, lint dan build kedua aplikasi **lulus**; pemeriksaan TypeScript scripts backend juga lulus. Build FE menghasilkan 46 halaman statis.
- PostgreSQL lokal sementara, port 55439: 16 reservasi paralel menghasilkan 15 berhasil dan satu INVALID_PHOTO_COUNT; submit 15 foto berhasil sementara cancellation bersaing ditolak; attachment Drawing melawan DELETE_PENDING aman pada kedua urutan.
- Pengujian row lock membuktikan perubahan assignment/proyek menunggu scope finalisasi. Fixture 999 laporan historis menghasilkan dua kewajiban, paginasi satu baris tetap memiliki total dua; query tanggal memakai Index Scan dengan execution 0,026 ms pada fixture lokal. Angka ini bukan tolok ukur produksi.
- Script reproduksi: `be/scripts/verify-upload-concurrency.ts` dan `upload-concurrency-lock-check.ts`. Wajib URL eksplisit localhost dengan database bernama `upload_audit_*`; script membuat dan menjatuhkan database anak acak, bukan memakai database operasional.
- Database uji dihentikan setelah tes; data sementara dibersihkan. Unit test BE dipaksa menggunakan URL database lokal tidak aktif agar tidak mewarisi URL operasional dari `.env`.
- Fixture HEIC publik, sumber dan checksum tercatat di `be/tests/fixtures/README.md`. Tidak memakai foto pengguna. Tidak ada pengujian E2E terhadap Drive operasional atau benchmark beban produksi.

## Aktivasi dan pemeriksaan berikutnya

1. Tinjau diff BE/FE dan migrasi; pastikan backup dan target environment benar. Jalankan di staging dahulu, tanpa mencetak kredensial ke log.
2. Dari folder `be`, jalankan `npm run prisma:generate`, lalu `npm run prisma:migrate` (script terakhir menjalankan `prisma migrate deploy`). Periksa seluruh migrasi tertunda terlebih dahulu, termasuk migrasi UTC lama: migrate deploy menerapkan semuanya, bukan hanya migrasi upload. Terapkan migrasi sebelum proses aplikasi baru melayani request yang mengakses tabel/trigger baru. Jangan menjalankan seed sebagai bagian perubahan ini.
3. Deploy BE dengan dukungan worker_threads serta binary sharp yang sesuai sistem operasi; deploy FE yang sepasang. Smoke test JPG/PNG/HEIC, kuota 15, submit/pembatalan, logout/ganti akun, PDF cold/cache hit, dan maintenance OWNER/penolakan role lain di staging dengan Drive uji.
4. Pantau durasi completion/PDF, error decoder, RATE_LIMITED, timeout query, backlog DELETE_PENDING, jumlah cache dan retry/deadlock. Sesuaikan kapasitas berdasarkan RAM/CPU serta beban nyata, bukan angka fixture lokal.
5. Inventaris cron hosting lama secara manual. Repository tidak membuat cron baru; endpoint secret server-to-server lama masih ada dan menggunakan cleaner yang sama. Tidak ada akses konfigurasi hosting untuk memastikan cron eksternal sudah dihentikan.

Migrasi operasional belum dijalankan: izin pengguna hanya mencakup database uji sementara. Skill workspace `.agents/skills/code-development/SKILL.md` juga menyatakan: “Agent **DILARANG KERAS** menjalankan ... migrasi database yang mengubah state ... secara otomatis.” Instalasi `sharp` dan `heic-decode` sudah dilakukan setelah izin eksplisit pengguna.

Tanpa kunjungan Owner atau pembatalan eksplisit, cleanup tidak memiliki jaminan waktu eksekusi. Batch dapat memerlukan beberapa kunjungan/cooldown untuk menghabiskan backlog. Role Developer dengan layar maintenance tetap hanya catatan diskusi tim; belum dibuat.

Audit dependency terpisah menemukan empat advisory HIGH pada rantai tooling Prisma (`prisma`, `@prisma/config`, `deepmerge-ts`, `effect`) dengan versi yang sama seperti lockfile sebelum perubahan ini. Tidak terkait dependency gambar baru. Tidak dijalankan `npm audit fix` atau upgrade mayor otomatis; evaluasi pembaruan Prisma dan kompatibilitas adapter dalam pekerjaan tersendiri.

## Serah terima dokumentasi tim

Dokumen aktif `00–07`, rancangan, catatan implementasi dan [checklist manual](UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md) disalin ke `be/docs` serta `fe/docs` agar ikut Git. Source perbaikan tetap seperti yang telah diuji; pembaruan serah terima tidak mengubah logika runtime. Pengujian manual ditunda atas keputusan pengguna dan belum diklaim lulus. Status migrasi pada target operasional harus dicatat tim berdasarkan hasil aktual; belum diverifikasi oleh agen.
