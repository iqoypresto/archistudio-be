# Rancangan perbaikan provisioning folder Drive

Status: rancangan; belum ada perubahan kode runtime, database, atau Drive. Acuan bukti: `ANALISIS-FOLDER-DRIVE.md`, termasuk pembaruan setelah reset kedua. Tidak memerlukan perubahan skema, migrasi, atau policy. Pemeriksaan Drive di rancangan dilakukan oleh worker/backend; polling FE tetap membaca DB.

## Tujuan dan hasil yang diharapkan

Owner membuat satu project → transaksi menyimpan project + antrean → worker memastikan konfigurasi global → membuat/adopsi folder aktif yang sah → root project + enam subfolder terverifikasi → status 7/7 READY → halaman project dapat digunakan.

Keberhasilan bukan hanya HTTP 201 atau DB READY: identitas folder, parent, metadata managed dan status tidak trashed harus benar. Retry/restart harus memakai identitas yang sudah direncanakan tanpa membuat duplikat. Root dari env tetap harus berupa folder nyata yang dapat diakses akun aplikasi.

## Dasar perbaikan

- Fungsi lookup existing saat audit mengembalikan `Projects` dengan `trashed:true`.
- READY registry langsung dipercaya tanpa verifikasi remote saat ensure.
- Sebelum reset kedua, dua job PENDING memiliki attempt_count=0. Ini membuktikan belum claim, bukan membuktikan worker pasti tidak terpasang.
- Sesudah reset kedua, registry global kosong. Startup saat ini tidak mengantrekan bootstrap global otomatis.
- Tujuh folder dibuat serial, masing-masing dapat membutuhkan search/generate/create/verify. Tidak ada benchmark live create setelah reset.

## Tahap 1 — benar dan dapat pulih sebelum optimasi

### T1. Pencarian existing hanya mengadopsi folder aktif

File: `src/core/storage/drive-folder.adapter.ts`, `src/shared/storage/drive-folder-ensure.service.ts`.

- Tambahkan filter tidak trashed pada query Google.
- Tetap validasi hasil yang dikembalikan: ID, mimeType folder, tidak trashed, parent sesuai, appProperties application/rootId/scopeKey sesuai.
- Satu kandidat valid boleh diadopsi; tidak ada kandidat valid boleh merencanakan ID baru. Dua kandidat aktif yang cocok harus diblokir untuk pemeriksaan pengelola, bukan memilih acak.
- Folder di Trash tidak dipulihkan, dihapus permanen, dipindah, atau diubah otomatis. Nama folder saja bukan identitas adopsi.
- Jika registry sudah menunjuk ID lama, jangan menggantinya diam-diam dengan kandidat lain. Itu jalur rekonsiliasi berbeda pada T2.

Kriteria lulus: Trash saja tidak pernah diadopsi; satu aktif + satu Trash memilih yang aktif; parent/namespace salah ditolak; dua aktif ambigu ditolak.

### T2. Verifikasi registry READY pada provisioning

File: `drive-folder-ensure.service.ts`, `src/core/storage/drive-folder.repository.ts`, helper validasi metadata bila diperlukan.

- Sebelum worker memakai folder READY sebagai parent, baca metadata remote dan validasi dengan aturan T1.
- READY yang valid tetap memakai ID asli. Folder hilang, trashed, atau parent/namespace salah diberi status/last_error_code aman yang menjelaskan perlu pemeriksaan; gunakan status BLOCKED yang sudah tersedia.
- Network timeout/429/5xx tetap transient: retry job, jangan menandai kerusakan permanen hanya dari gangguan koneksi.
- Folder yang telah terkait stored_files tidak diganti ID otomatis. Pemulihan ID asli oleh pemilik Drive menjadi langkah pertama; migrasi referensi perlu pekerjaan terpisah jika pemulihan mustahil.
- Recheck harus dapat mengembalikan folder yang dipulihkan ke jalur valid tanpa menghapus data bisnis. Gunakan mekanisme recheck existing dengan verifikasi ulang, bukan memaksakan READY.
- Pemeriksaan dilakukan per job dengan cache metadata dalam job yang sama untuk mencegah GET parent berulang; tidak menambahkan GET Drive pada polling dua detik atau setiap render.

Kriteria lulus: READY basi tidak menghasilkan sukses palsu; transient tidak menjadi BLOCKED permanen; folder yang dipulihkan dapat diverifikasi ulang dengan ID yang sama.

### T3. Bootstrap global idempotent dan dependensi job jelas

File: `src/shared/projects/project.repository.ts`, `src/shared/storage/drive-storage-job.repository.ts`, `drive-storage-job.service.ts`.

- Saat project dibuat dan global prerequisites belum lengkap/READY, antrekan GLOBAL_SYNC secara idempotent bersama PROJECT_SYNC dalam transaksi DB project yang sama.
- GLOBAL_SYNC yang masih aktif dipakai bersama beberapa project. Jangan terus mengubah versi/retry counter job global pada setiap create project sehingga pekerjaan global tidak pernah selesai atau job BLOCKED ter-reset tanpa pemeriksaan.
- Worker tetap mendahulukan global. PROJECT_SYNC memastikan parent yang dibutuhkannya sehat; bila global gagal, jangan mengklaim project siap.
- Lima global meliputi Projects, HR-Payments, Agent, Freelance, _Cache-PDF. Setelah registry benar-benar kosong, first-run dapat menyiapkan kebutuhan aplikasi tanpa mengandalkan perintah bootstrap tambahan yang terlupakan.
- Root env yang hilang/trashed/tidak dapat dipakai tetap ditolak; tidak membuat root baru atau mengganti env otomatis.

Kriteria lulus: first-run satu project dengan registry kosong menghasilkan global valid dan tujuh folder project; dua create bersamaan berbagi global yang sama; global failure tetap terlihat, tidak disembunyikan oleh PROJECT_SYNC.

## Tahap 2 — worker dan diagnosis tidak membuat UI menunggu tanpa penjelasan

### T4. Preflight, log aman, dan status antrean

File: `src/storage-worker.ts`, `drive-storage-job.service.ts`, `drive-storage-job.repository.ts`, `src/core/storage/drive-oauth.client.ts`, `src/shared/projects/project-storage.service.ts`; FE `project-storage.hooks.ts`, `ProjectStorageGate.tsx`, tipe response terkait.

- Pada startup worker, validasi keberadaan config yang memang diperlukan worker dan koneksi DB. Periksa namespace sebelum masuk loop idle, agar worker dengan root berbeda tidak hanya terlihat diam karena tidak menemukan job miliknya.
- Log kategori gagal pra-claim, tahap operasi, durasi, job/project/scope, attempt, kode HTTP/provider yang sudah disanitasi. Jangan log token, cookie, connection string, raw OAuth response, session URI, atau secret.
- `complete()`/`fail()` mengembalikan hasil conditional update; cetak completed hanya bila lease/token masih sah dan DB benar-benar diperbarui. Lease hilang bukan sukses.
- Tambahkan field status aman yang diturunkan dari kolom existing: jobStatus, attemptCount, nextRetryAt dan kategori masalah yang diperbolehkan. Jangan mengirim lock_token atau error provider mentah ke browser.
- UI membedakan antrean PENDING, RUNNING, RETRY_WAIT, dan ATTENTION. PENDING lama menampilkan arahan pengelola memeriksa worker, **tidak menyatakan worker pasti mati** karena belum ada heartbeat untuk membuktikannya.
- Tombol Cek lagi tetap pembacaan status; tidak menjalankan provisioning dari request browser. Status READY bermakna verifikasi provisioning terakhir, bukan monitoring Drive terus-menerus setelah job selesai.
- Catat prosedur deployment dua service API/worker, restart otomatis, build/version dan environment yang cocok. Tidak menambahkan heartbeat/schema baru untuk perbaikan awal ini.

Kriteria lulus: worker root berbeda menimbulkan diagnosis aman; antrean yang belum diambil tidak disajikan sebagai Drive sedang membuat folder; error OAuth/permission/metadata dapat dibedakan tanpa kebocoran secret.

## Tahap 3 — percepat setelah jalur benar dan terukur

### T5. Paralelisme terbatas dan pengurangan roundtrip

File: `drive-storage-job.service.ts`, `drive-folder.repository.ts`, adapter generate ID jika hasil pengukuran membenarkannya.

- Urutan dependensi tetap: global parent → root project → enam child. Setelah root valid, proses child dengan batas awal **dua operasi folder bersamaan**.
- Batas ini berlaku pada proses worker; jika beberapa worker berjalan, jumlah koneksi/kuota total juga harus dihitung. Jangan menganggap concurrency dua per worker adalah batas global.
- Baca registry project sekali dan gunakan hasil row dari operasi INSERT/UPDATE `RETURNING` untuk mengurangi read-back. Konflik plan harus mengambil row pemenang; hindari upsert yang mengubah ID pemenang.
- Semua cabang paralel harus selesai/berhenti sebelum job dinyatakan fail/done. Bila satu gagal, abort pekerjaan saudara lalu tunggu settle; pertahankan progres READY yang sudah benar untuk retry.
- Pertahankan fixed planned ID, unique scope, row lock/lease, dan verifikasi metadata. Status DONE hanya setelah ketujuh folder sah dan conditional completion berhasil.
- Jangan menaikkan deadline 45 detik secara spekulatif. Ukur dulu; bila perlu penyesuaian, selaraskan timeout OAuth/request dan lease 120 detik agar job tidak melampaui kepemilikan lease. Tidak memperkenalkan renewal lease pada patch awal tanpa kebutuhan yang terukur.
- Batch generate IDs dipertimbangkan hanya bila bottleneck terbukti di sana; tidak wajib pada patch awal karena menambah koordinasi concurrent planning.

Pengukuran: waktu POST project, waktu tunggu hingga claim, durasi per tahap, waktu hingga 7/7 READY, request Google, retry dan error. Bandingkan kondisi cold/warm serta jaringan hosting yang sama. Targetnya peningkatan yang terukur tanpa duplikat; belum menjanjikan angka detik atau persentase percepatan sebelum benchmark.

## Verifikasi yang disiapkan saat implementasi diizinkan

1. Unit adapter/ensure dengan mock Google: Trash, aktif, kandidat ganda, parent salah, namespace salah, READY basi, transient, 409 ID existing + metadata valid/invalid.
2. Test repository/worker dengan mock atau DB test terpisah: first bootstrap, dua project bersamaan, restart setelah sebagian folder READY, lease hilang, namespace mismatch sebelum claim, idempotent repeat, worker tidak claim, concurrency limit dan settlement kegagalan.
3. FE test status antrean/retry/attention serta data sensitif yang tidak boleh masuk DTO.
4. Test terarah, lint, typecheck, lalu pemeriksaan lebih luas jika ada perubahan kontrak/failure yang memerlukannya. Tidak mengulang coverage penuh berkali-kali tanpa alasan.
5. **E2E tulis live tetap dilakukan operator/pengguna sesuai izin terpisah:** Owner membuat satu project, pengelola mengoperasikan worker, pemeriksa mencocokkan DB + Drive + UI dan mengukur durasi. Kondisi sehat lulus, retry tidak menggandakan folder, folder Trash tidak diadopsi. Benchmark tambahan tidak meninggalkan project dummy tanpa catatan.

Tidak ada script/perintah yang menghapus, memulihkan, memindah, atau mengosongkan folder/file Drive dalam rancangan ini. Implementasi kode dan eksekusi yang memproses Drive adalah langkah berbeda dari persetujuan rancangan.

## Urutan rilis dan batas pekerjaan

1. Implementasikan T1/T2 dan test regresi terlebih dahulu; lanjut T3 untuk first-run yang utuh.
2. Tambahkan T4 agar masalah operasional dapat didiagnosis; review kontrak DTO FE/BE bersama.
3. Uji jalur sehat serta gangguan. Baru lakukan T5 dan bandingkan pengukuran sebelum/sesudah.
4. Deploy build API + worker yang cocok melalui pengelola; jangan menjalankan worker dari sesi audit baca saja. Hindari dua versi worker memproses antrean yang sama saat cutover.
5. Pemulihan folder global lama hanya oleh pemilik Drive. Folder existing dengan referensi DB harus direkonsiliasi, bukan dihapus untuk memaksa first-run.

Perubahan terbatas pada storage provisioning, status readiness FE/BE, test terkait, dan dokumentasi operasional. Tidak mengubah bisnis laporan/payment, kredensial, skema DB, atau storage root. Tidak ada implementasi yang dilakukan pada tahap rancangan ini.
