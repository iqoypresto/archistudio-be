> **Arsip rancangan, bukan kontrak kerja aktif.** Cocokkan dengan `be/docs/README.md`, `02-prd.md` dan `AUDIT-E2E-2026-12-08.md`; fitur revisi laporan telah dibatalkan oleh keputusan tim dan tidak ada pada route aktif.

# Rancangan Perbaikan Arsitektur BE dan Sinkronisasi FE — Revisi 2

> **Tanggal:** 8 Desember 2026  
> **Status:** Implementasi kode disetujui dan dikerjakan pada branch terpisah; migrasi database belum diterapkan.  
> **Lingkup:** Backend, integrasi frontend, kontrak API, keamanan sesi, dan dokumentasi.  
> **Perubahan tahap ini:** Kode BE/FE, pengujian, dan dokumentasi; belum commit, push, migrasi database, atau deployment.

Dokumen ini menggantikan versi sebelumnya. Keputusan pengguna dibedakan dari usulan teknis. Implementasi mengikuti izin pengguna untuk mulai bekerja. Lihat [catatan implementasi](IMPLEMENTASI-REVISI-ARSITEKTUR.md) untuk bukti verifikasi dan pekerjaan yang belum selesai.

## 1. Perubahan dari rancangan sebelumnya

| Versi sebelumnya | Revisi ini |
| --- | --- |
| Weekly hanya minggu berjalan. | Minggu sebelumnya boleh disusulkan; terlambat dihitung dari Sabtu minggu target. |
| SM hanya membaca laporan bertanggal dalam masa tugas. | SM boleh membaca laporan SPV terdahulu di area tugasnya, termasuk sebelum mulai bertugas. |
| Tidak ada urutan wajib harian. | SPV menyelesaikan tanggal wajib lapor tertua terlebih dahulu; terlambat tetap diterima. |
| Sebagian keputusan waktu/status di FE. | Seluruh keputusan bisnis, filtering, pagination, urutan, dan izin dari BE. |
| Token Bearer di localStorage. | Token dalam cookie HttpOnly; sesi tetap diperiksa setiap request terautentikasi. |
| Auth middleware ditempatkan di core. | Middleware berbasis sesi di shared/auth; JWT/hash murni di core. |
| Migrasi caller per workspace saja. | Termasuk shared upload, hooks, auth bootstrap, file privat, scheduler cleanup. |

## 2. Keputusan pengguna yang disetujui

### 2.1 BE menjadi sumber keputusan

- BE menentukan validasi final, kalender bisnis, waktu kirim, status, urutan, filtering, pencarian, pagination, dan otorisasi.
- FE menampilkan hasil BE, mengelola input/draft/loading dan membantu UX. FE tidak mengambil seluruh data untuk memutuskan ulang hasil bisnis secara mandiri.
- Tombol disabled/menu tersembunyi/validasi awal hanya membantu pengguna. BE memvalidasi ulang setiap request.
- Actor, role, status terlambat, dan hak kirim tidak dipercaya dari input FE.
- FE boleh memformat tanggal/nominal dan mengelola draft non-kredensial; tidak menyimpan token auth.

### 2.2 Penugasan dan riwayat

- SPV maksimal satu area aktif pada waktu yang sama. SPV yang belum ditugaskan boleh memiliki nol area aktif.
- SM boleh beberapa area aktif; batas SPV tidak diterapkan pada SM.
- Riwayat penugasan tidak dihapus. Pindah Area A ke B mengakhiri tugas A dan memulai tugas B; laporan lama tetap terkait pembuatnya.
- Hak membuat laporan mengikuti kewajiban dan penugasan pada tanggal target; dibedakan dari hak baca riwayat SM.
- Constraint satu petugas aktif per area yang sudah ada tetap dipertahankan.

### 2.3 Kalender dan cutoff WIB

| Jenis | Deadline | Sesudah deadline |
| --- | --- | --- |
| Harian SPV | Tanggal laporan 17:00:00.000 WIB | Tetap diterima sesuai urutan; dicatat terlambat. |
| Weekly SM | Sabtu minggu target 18:00:00.000 WIB | Tetap diterima, termasuk setelah minggu berganti; dicatat terlambat. |
| Urgent SM | Tidak memiliki cutoff weekly | Dapat dibuat sewaktu-waktu sesuai izin. |

- Tepat pada deadline masih tepat waktu; +1 milidetik sudah terlambat.
- BUSINESS_TIMEZONE = Asia/Jakarta berlaku untuk hari bisnis, cutoff, assignment aktif, dan kelayakan arsip.
- Lokasi pengguna/proyek dan timezone server/browser tidak mengubah batas tersebut.
- Ambil waktu server satu kali per evaluasi. Hitung deadline/epoch di kode BE, tanpa query DB per tanggal atau timezone untuk mengecek jam.
- Instant disimpan UTC; tanggal kalender tetap DATE.
- Project.timezone dipertahankan untuk metadata/EXIF tanpa offset; tidak menentukan batas waktu bisnis.

### 2.4 Harian SPV: terlambat boleh, urutan wajib

Contoh: tanggal 1, 2, 3 belum dilaporkan. Pada tanggal 4, SPV mengirim laporan 1 dahulu, lalu 2, 3, 4. Laporan 1–3 diterima dan dicatat terlambat.

- BE menentukan tanggal wajib tertua yang belum terkirim dalam lingkup kewajiban penugasan yang sah.
- Libur rutin dan tanggal di luar kewajiban proyek/penugasan dilewati sesuai kalender.
- Melewati cutoff tidak mengunci akun/area atau menghilangkan hak kirim. Tidak ada ambang tunggakan yang membutuhkan buka kunci.
- Tanggal berikutnya tidak boleh dikirim sebelum kewajiban sebelumnya tersimpan. SPV tetap bisa mengerjakan tanggal tertua.
- BE mengirim tanggal yang boleh dikerjakan, status, dan alasan pembatasan; FE mengikuti hasil tersebut.
- Tidak ada aksi manual unlock untuk melewati urutan.
- Pengaman duplikasi, transaksi, finalisasi upload, dan request bersamaan tetap diperlukan.

### 2.5 Weekly dan urgent SM

- Weekly satu laporan per area per minggu target, deadline Sabtu 18.00 WIB.
- Minggu sebelumnya boleh disusulkan pada Senin berikutnya atau lebih lambat. Kiriman tetap milik minggu target, bukan minggu pengiriman.
- Urgent dapat dibuat kapan saja, berulang, dan tidak menggantikan kewajiban weekly.
- Urutan wajib SPV tidak otomatis diterapkan pada weekly SM.
- **Usulan teknis:** weekStart memakai Senin; minggu mendatang ditolak, minggu berjalan/sebelumnya diterima jika kewajiban sah. Pertahankan perilaku kirim lebih awal dalam minggu berjalan yang sudah ada; jangan menambah larangan sebelum Sabtu tanpa keputusan bisnis.
- BE menentukan periode, deadline, kewajiban, dan keterlambatan; FE menampilkan.

### 2.6 SM membaca laporan SPV terdahulu

- SM boleh membaca laporan sebelum tanggal mulai tugasnya di area yang ditugaskan kepadanya.
- List, count, detail, foto, thumbnail, dan ekspor yang diizinkan memakai kebijakan akses laporan yang konsisten.
- Jangan mensyaratkan tanggal laporan berada setelah awal penugasan SM untuk pembacaan tersebut.
- Area lain tetap ditolak; hak baca tidak memberikan hak edit/mengirim atas nama SPV.
- Persetujuan ini tidak otomatis memperluas akses expense, pembayaran, atau dokumen khusus Owner.
- **Perlu keputusan bila kasusnya muncul:** hak SM setelah tugasnya berakhir. Default teknis konservatif adalah area yang saat ini ditugaskan; jangan otomatis memberi akses permanen ke area lama. Selama bertugas, isi laporan sebelum awal tugas tetap boleh dibaca.

### 2.7 Auth dan penonaktifan akun

- Access/refresh token dalam cookie HttpOnly; tidak di localStorage/sessionStorage/IndexedDB atau JSON yang dapat dibaca FE.
- BE memeriksa sesi dan akun setiap request terautentikasi, termasuk file, thumbnail, upload.
- Owner menonaktifkan akun: semua sesi seluruh perangkat dicabut. Sesudah transaksi selesai, request baru dan refresh ditolak walaupun token belum expired.
- Login ditolak selama akun nonaktif. Pengaktifan kembali tidak menghidupkan sesi lama.
- Logout normal mencabut sesi perangkat/browser tersebut. Pencabutan pada reset password/perubahan role dipertahankan.
- UI perangkat target mendeteksi logout saat berkomunikasi lagi dengan BE. Data yang sudah tampil/diunduh tidak dapat ditarik kembali; push logout seketika belum menjadi lingkup rancangan.

## 3. Kondisi kode dan baseline audit

Temuan berasal dari pemeriksaan pada percakapan ini; verifikasi ulang saat implementasi diizinkan.

| Area | Kondisi saat ditinjau | Tindakan |
| --- | --- | --- |
| report-submission.policy.ts | Tanggal lama kosong tidak membatasi submit. | Terapkan urutan terbaru BE. |
| report-lock.* | Menghitung kewajiban; nama lock tersisa. | Ganti menjadi report-obligation; pertahankan fungsi kewajiban. |
| date.helper.ts | Cutoff belum presisi milidetik. | Perbandingan epoch deadline WIB. |
| FE editor/schema | Preview memakai timezone proyek. | Status/deadline dari BE. |
| report.guard.ts | List memeriksa pernah bertugas; detail memakai tanggal dalam masa tugas. | Selaraskan hak baca riwayat baru, bukan menambahkan pembatasan tanggal isi laporan. |
| Weekly | Memeriksa Senin dan assignment Sabtu target. | Pertahankan susulan; lengkapi kewajiban lama dan status konsisten. |
| Expense DTO | Spread meneruskan siteManagerAssignments. | Presenter eksplisit. |
| Assignment | Pemeriksaan service sebelum transaksi. | Re-check atomik, verifikasi constraint aktual. |
| Migrasi assignment | Mendefinisikan unique Supervisor terbuka: uq_active_supervisor_assignment WHERE end_date IS NULL. | Jangan mengklaim DB pasti menerima dua assignment terbuka. Penerapan index di DB aktif belum diverifikasi. |
| Auth | Token localStorage; hash refresh, rotasi transaksional, sesi diperiksa BE. | Ubah transport; pertahankan pengaman sesi. |
| FE CSP | Report-only. | Audit kompatibilitas sebelum enforcement; HttpOnly tidak menggantikan pencegahan XSS. |

### 3.1 Hasil pemeriksaan sebelumnya

| Pemeriksaan | BE | FE |
| --- | --- | --- |
| Typecheck | Gagal: fixture tidak cocok dengan Prisma client, termasuk field revisi. | Lulus, tanpa incremental. |
| Lint | Gagal: unused import area.service.ts dan site-manager-flow.test.ts. | Lulus. |
| Test | 127 lulus pada 28 file. | 73 lulus. |
| Circular | Lulus. | Tidak dijalankan. |
| Knip | Gagal: unused files/dependencies/exports dan unlisted binaries. | Tidak dijalankan. |
| Build, DB aktif, browser smoke | Belum diverifikasi pada audit ini. | Belum diverifikasi pada audit ini. |

Baseline tidak membuktikan aturan terbaru sudah dipenuhi. Periksa schema/generated client/fixture sebelum menentukan penyebab typecheck; jangan mengembalikan fitur revisi yang sudah dihapus demi memenuhi tipe lama.

## 4. Rancangan laporan dan waktu

### 4.1 Kontrak kewajiban SPV — usulan teknis

Endpoint my-obligations/my-areas-status tetap menjadi sumber keputusan UI. Payload mengikuti envelope/pagination yang ada dan memuat:

| Field | Makna dari BE |
| --- | --- |
| businessDate | Tanggal bisnis WIB pada evaluasi. |
| nextAllowedReportDate | Tanggal tertua yang boleh dikerjakan; null bila tidak ada kewajiban sah. |
| reportDate, deadlineAt | Tanggal laporan dan instant deadline WIB. |
| status | Belum dibuat/sudah dikirim dan status lain sesuai kontrak. |
| wouldBeLate | Preview BE jika laporan belum ada; isLate final ditetapkan saat submit. |
| canCreate | Izin membuat laporan tanggal ini. |
| blockedReason | Alasan BE, misalnya PREVIOUS_REPORT_REQUIRED. |

- Tentukan kandidat tertua sebelum filtering/pagination agar pindah halaman/filter tidak membuka tanggal lain.
- Policy urutan dipakai pada create upload session dan submit. Sesi terbuka tetap diperiksa ulang saat submit.
- Baca kalender/tanggal laporan secara terkelompok; tidak satu query per tanggal kosong.
- Finalisasi menserialisasikan mutasi pada scope area/kewajiban; re-check kandidat tertua di transaksi yang sama sebelum insert. Urutan lock konsisten.
- Pertahankan unique area+tanggal, kepemilikan foto, klaim finalisasi, transaksi, idempotensi dan retry.
- Idempotensi tidak boleh bypass actor/scope. Duplikat operasi yang sudah berhasil hanya mengembalikan hasil setelah otorisasi.
- Usulan error katalog PREVIOUS_REPORT_REQUIRED, HTTP 409, membawa tanggal yang harus dikerjakan. Tidak menghidupkan kembali status tunggakan/unlock.
- FE menampilkan canCreate/alasan BE dan refetch setelah sukses. Deep link/request langsung tetap ditolak BE bila urutan tidak sah.

### 4.2 WIB dan arsip

- core/time/business-date.ts menangani DATE, kalender WIB, Senin/Sabtu target, dan deadline ms.
- Cakupan: project, area, dashboard, dashboard-overview, user/member, report, bootstrap, expense, upload, guard.
- Hapus loop findTimezones dan AT TIME ZONE p.timezone pada kalender bisnis; SQL terparameterisasi.
- Arsip tidak menghilangkan hak mengirim laporan susulan yang sah.
- GET tidak melakukan mutasi bisnis. Eligibility arsip dihitung BE pada read; bila archivedAt perlu backfill, gunakan proses mutasi terotorisasi.
- Filter/count arsip memakai eligibility sama. Jangan mengarang timestamp pengarsipan; bedakan status turunan dari archivedAt tersimpan.
- Hapus helper FE pemutus cutoff sebagai sumber keputusan; FE hanya memformat hasil BE.

### 4.3 Weekly/urgent dan baca SM

- Jangan mewajibkan weekStart sama dengan minggu berjalan. Validasi Senin dan scope kewajiban/penugasan pada minggu target.
- BE mengembalikan kewajiban lama yang belum dikirim, tidak hanya minggu berjalan.
- Hak baca riwayat SPV tidak memberi hak membuat weekly untuk periode yang bukan tanggung jawab SM.
- Pertahankan unique area+minggu weekly dan transaksi file READY/purpose/target/uploader.
- Urgent memakai periode weekly null dan tidak menutup weekly.
- Status terlambat konsisten pada create/list/detail/obligations.
- Akses area SM sesuai §2.6 identik pada list/count/detail/file/thumbnail/ekspor. Setelah area lolos, laporan sebelum awal tugas juga dapat dibaca.
- Selaraskan file.service.ts agar foto tidak berbeda izin dari laporan. Expense/pembayaran tetap memakai kebijakannya sendiri.

## 5. Rancangan auth cookie dan sesi

### 5.1 Transport — usulan teknis

- Target satu origin HTTPS untuk FE dan /api/v1 melalui reverse proxy; titik awal tersedia di fe/next.config.ts.
- Cookie access/refresh: HttpOnly, Secure pada production, SameSite=Lax eksplisit, host-only tanpa Domain, Path=/.
- Usulan nama production: __Host-as-access dan __Host-as-refresh. Prefix __Host- mensyaratkan Secure dan Path=/; development HTTP dibedakan tanpa melemahkan production.
- Pertahankan default konfigurasi awal access 15 menit, refresh 30 hari sebagai parameter teknis. Expiry bukan jeda pencabutan; sesi revoked langsung ditolak.
- Endpoint bisnis memakai access token; refresh hanya untuk alur perpanjangan/pencabutan yang tepat.
- Login/refresh memakai Set-Cookie, tanpa token JSON. Respons auth Cache-Control: no-store.
- Hapus adapter Bearer dari localStorage. Inventarisasi konsumen non-browser jika ada; jangan mempertahankan auth lama sebagai bypass permanen.
- Jika deployment lintas origin diperlukan, tinjau domain aktual/CORS/credentials/CSRF; jangan otomatis mengaktifkan wildcard credentialed CORS atau SameSite=None.

### 5.2 Alur

| Aksi | BE | FE |
| --- | --- | --- |
| Login | Validasi kredensial/akun, simpan hash refresh/session, set cookie, kembalikan profil/capability. | Kirim form, tampilkan hasil tanpa membaca token. |
| Request | Verifikasi JWT, cek sesi/akun, gunakan role terbaru, otorisasi resource. | Klien bersama mengirim request dan menampilkan hasil. |
| Access expired | Tolak sebagai expired. | Refresh bersama sekali, ulangi request yang aman diulang. |
| Refresh | Verifikasi refresh/akun/sesi, rotasi atomik, set cookie baru. | Cookie otomatis + header CSRF, tanpa refreshToken body. |
| Refresh invalid | Tolak, clear cookie, jangan membuat sesi baru. | Clear state/cache, arahkan login; tidak loop. |
| Logout | Revoke sesi saat ini, clear cookie dengan atribut tepat. | Clear state/cache privat, arahkan login. |
| Disable | Status akun dan semua sesi diubah dalam transaksi. | Target membersihkan UI saat menerima penolakan. |
| Enable | Login baru diperbolehkan; sesi revoked tetap tidak valid. | Login ulang. |

- Logout tetap mencabut sesi ketika access expired melalui refresh/session tervalidasi dan CSRF; jangan selalu mensyaratkan access hidup.
- Pemeriksaan sesi sekali per request diteruskan lewat konteks; middleware bertingkat tidak query ulang.
- Pilih kolom minimum; passwordHash tidak diperlukan saat query sesi rutin dan tidak dikirim ke FE.
- Hindari update lastSeen tiap request. Indeks token hash/session/FK user mendukung pencarian.
- /auth/me dapat memakai profil terbaru dari pemeriksaan sesi, menghindari query identik kedua.
- Tidak ada cache lintas request dengan TTL yang menunda disable. Cache bersama hanya jika invalidasi langsung terbukti memenuhi kebutuhan.

### 5.3 Rotasi, konkurensi, pencabutan

- Pertahankan hash refresh, conditional revoke, dan rotasi atomik. Tidak log token mentah/cookie/password/CSRF secret.
- Serialisasikan refresh dengan disable pada akun/sesi. Re-check aktif/deleted/revoked dalam transaksi sebelum membuat refresh pengganti.
- Refresh yang sempat membaca akun aktif tidak boleh membuat sesi aktif setelah disable selesai.
- Reset password/perubahan role mempertahankan pencabutan sesuai kebijakan.
- Uji multi-tab: Set-Cookie hasil rotasi yang kalah tidak merusak sesi valid atau memicu refresh loop.
- **Usulan teknis:** ID sesi stabil per login/perangkat dan pengelompokan riwayat rotasi bila diperlukan; perubahan skema auth memakai migrasi terpisah. Jangan memvalidkan kembali token revoked untuk mengatasi race.
- Penanganan reuse membedakan replay mencurigakan dan tab bersamaan dalam kebijakan teruji.
- Request yang sudah lolos sebelum disable tidak otomatis dapat dibatalkan. Mutasi kritis re-check status/izin di transaksi sebelum commit dengan urutan lock konsisten.

### 5.4 CSRF, XSS, file privat

- HttpOnly mencegah JavaScript membaca token; script berbahaya masih dapat menjalankan aksi melalui browser. Pencegahan XSS tetap diperlukan.
- Validasi Origin dengan allowlist aktual dan token CSRF pada POST/PUT/PATCH/DELETE, termasuk login/refresh/logout/upload chunk. SameSite hanya lapisan tambahan.
- **Usulan teknis:** signed double-submit CSRF terikat konteks sesi dan header X-CSRF-Token; bukan sekadar membandingkan cookie acak tanpa signature/binding. Rinci bootstrap sebelum login dan rotasi setelah autentikasi.
- CSRF token boleh dibaca FE untuk header; access/refresh tetap HttpOnly. CSRF token bukan bukti login.
- GET/HEAD tidak mutasi bisnis. Scheduler cleanup memakai autentikasi server-to-server tersendiri; pengecualiannya tidak menjadi bypass browser umum.
- Pertahankan rate limit login; evaluasi rate limit refresh dan logging tanpa rahasia.
- Audit sink XSS/dependency/script dan kompatibilitas Next.js/CSP sebelum enforcement report-only.
- File/thumbnail/upload memeriksa sesi dan resource; tidak ada token di URL.
- Respons privat tidak masuk cache publik/CDN bersama; 304 tetap diotorisasi. Cache FE dibersihkan saat logout/401 terminal.

### 5.5 Kontrak auth target — usulan teknis

| Endpoint | Target |
| --- | --- |
| POST /api/v1/auth/login | Identifier/password + login CSRF; profil/status, Set-Cookie tanpa token JSON. |
| POST /api/v1/auth/refresh | Cookie refresh + CSRF; rotasi/Set-Cookie tanpa refreshToken body. |
| POST /api/v1/auth/logout | Cookie sesi/refresh + CSRF; revoke/clear cookie, termasuk access expired. |
| GET /api/v1/auth/me | Cookie access + pemeriksaan sesi; profil/capability. |
| Bootstrap CSRF | Tentukan endpoint/respons sebelum login dan sesudah rotasi, tanpa mengekspos token auth. |

Cutover BE–FE bersama. Jangan merilis cookie-only BE ketika FE masih mengharapkan token JSON. Cabut sesi lama, hapus key archistudio.auth.v1, dan minta login ulang. Menghapus storage saja tidak mencabut token yang disalin.

## 6. Struktur target dan aturan dependensi

1. Workspace boleh mengimpor shared/core. Office, SPV, SM tidak saling mengimpor implementasi atau tipe.
2. Shared hanya shared/core. Core hanya core/paket eksternal.
3. Tetap Route → Controller → Service → Repository. Jika memakai *.query.ts, itu repository baca; controller tetap melalui service/policy.
4. Ekstrak kontrak/mapper/policy/repository bersama secukupnya; jangan menyalin domain atau memasukkan seluruh bisnis ke shared.
5. ESLint mengunci import relatif/alias/barrel/type-only; circular saja tidak membuktikan arah dependensi.
6. Evaluasi Knip/circular tiap batch; jangan menghapus dependency runtime berdasarkan deteksi statis semata.

Pohon ringkas target:

    be/src/
    ├── app.ts, server.ts
    ├── core/
    │   ├── config/       # env, logger, Prisma
    │   ├── errors/       # AppErrors, ResponseError
    │   ├── http/         # response, pagination, validate, error handler, logging, rate limit
    │   ├── security/     # JWT/hash, cookie/CSRF murni, tipe request
    │   ├── time/         # kalender/deadline WIB
    │   ├── storage/      # adapter Drive, signature file
    │   └── pdf/          # loader/fonts/aset
    ├── shared/
    │   ├── auth/         # 4 layer, middleware sesi dan CSRF
    │   ├── files/        # streaming, stored-file, resource authorization
    │   ├── uploads/      # sesi/chunk/complete/cancel/cleanup
    │   ├── reporting/    # kontrak/mapper minimum dan akses status sesi foto bersama
    │   └── guards/       # role/project/assignment/akses riwayat
    └── workspaces/
        ├── router.ts
        ├── office/
        │   ├── office.router.ts
        │   ├── dashboard/, projects/, reports/, site-manager-reports/
        │   └── finance/, members/, freelance-payments/, agent-payments/, pdf-export/
        └── fields/
            ├── fields.router.ts
            ├── supervisor/
            │   ├── supervisor.router.ts
            │   └── home/, projects/, reports/, finance/
            └── site-manager/
                ├── site-manager.router.ts
                └── home/, projects/, reports/, supervisor-reports/, finance/

- Auth middleware berbasis DB tidak ditempatkan di core.
- Shared upload tidak mengimpor ReportUploadSessionService workspace SPV. Ekstrak kepemilikan/status sesi yang diperlukan; urutan bisnis tetap di use case SPV.
- Ekstrak ProjectService.assertCanAccessProject beserta akses datanya agar shared file/upload tidak bergantung Office.
- Office report/PDF memakai kontrak/mapper minimum bersama, tidak mengimpor workspace SPV.
- Perbarui declaration Express/tsconfig dan aset PDF/runtime saat pindah; typecheck saja tidak menguji aset.
- report-lock.* menjadi report-obligation.* di BE/FE; nama baru tidak menghapus fungsi kalender kewajiban.

## 7. Endpoint dan migrasi caller

Semua path berawalan /api/v1. Namespace akhir: /office, /fields/supervisor, /fields/site-manager; shared /auth, /files, /uploads, /health.

| Sekarang | Target |
| --- | --- |
| /office/* | Tetap; pilih /office/users dan pertahankan /office/site-manager/reports untuk mengurangi perubahan. |
| /field/bootstrap SPV | /fields/supervisor/home |
| /field/bootstrap SM | /fields/site-manager/home |
| /field/projects/* | /fields/supervisor/projects/* atau /fields/site-manager/projects/* sesuai fitur/role |
| /field/reports/* SPV | /fields/supervisor/reports/* |
| /field/reports dan /:id untuk SM | /fields/site-manager/supervisor-reports dan /:id |
| /field/site-manager/reports/* | /fields/site-manager/reports/* |
| /field/expenses/* | /fields/supervisor/expenses/* atau /fields/site-manager/expenses/* |
| /office/uploads/* dan /field/uploads/* | Shared /uploads/* |
| /files/:storedFileId/content | Tetap shared, cookie/session + scope |
| /reports/upload-sessions/cleanup | Usulan /uploads/cleanup; token server-to-server, scheduler ikut pindah |

- Hapus root legacy /projects, /areas, /reports, /expenses, /payments, /drawings, /documents, /comms, /dashboard, /exports, /users sesudah caller berpindah.
- Hapus /field setelah smoke workspace baru. Cleanup lama baru dihapus setelah scheduler/secret pengganti teruji.
- Cleanup dipasang sebelum route parameter dan bukan di belakang middleware role browser.
- Caller mencakup API, hook/default ApiSurface, shared upload, preview/PDF, auth store/bootstrap, tests, docs operasional, job eksternal.
- Upload shared tidak membentuk URL workspace. Hapus method mutasi SPV yang tersisa pada API baca milik SM.
- Role router dilengkapi otorisasi resource service/repository; batas Owner/Admin yang sudah ada tidak dilonggarkan.

## 8. Assignment, DTO, dan database

### 8.1 Assignment atomik

- Verifikasi index DB terhadap migrasi: unique SPV terbuka dan petugas per area.
- Lock Supervisor/area secara konsisten; re-check overlap periode di transaksi create/replace. Pemeriksaan satu titik tanggal tidak membuktikan seluruh rentang bebas overlap.
- Pertahankan partial unique index; petakan konflik menjadi error domain 409.
- Pergantian concurrent memakai state terbaru/conditional update, bukan ID assignment lama tanpa re-check.
- Uji SPV multi-area ditolak dan SM multi-area berhasil. Ganti mock selalu-null dengan fixture per skenario, bukan membuat unit test mengakses DB tanpa sengaja.

### 8.2 DTO dan timestamp

- Presenter expense eksplisit: area hanya id/code/name yang perlu. Tidak mengekspos assignment, passwordHash, tokenHash, session ciphertext atau otorisasi internal.
- Prinsip yang sama untuk bootstrap/report/file/auth; jangan spread ORM tanpa audit kontrak.
- Inventarisasi schema/DB; hanya instant tanpa timezone dikonversi ke Timestamptz(3).
- Cakup model yang benar-benar ada: User termasuk deletedAt, refresh, project, area/assignment, report/upload/file/photo, drawing/comms/document, payee/payment/agent.
- Jangan membuat ulang model lama yang sudah dihapus, termasuk ReportUnlock bila tidak ada pada schema.
- DATE bisnis (startDate/endDate/reportDate/expenseDate/routineWeekStart/recordDate/dueDate/paidAt) tetap DATE sesuai schema.
- Kolom timestamp yang terbukti berisi UTC dikonversi dengan USING column AT TIME ZONE 'UTC'; jangan konversi ulang timestamptz yang sudah benar.
- Backup, uji epoch/null/default/index dan pemulihan. Perubahan tipe tidak membuktikan nilai historis memang UTC.
- Perubahan skema auth bila diperlukan memakai migrasi terpisah.

## 9. Tahap implementasi setelah izin mulai

Tidak ada langkah ini dijalankan hanya karena rancangan selesai dibuat.

| Tahap | Pekerjaan | Gate |
| --- | --- | --- |
| 0. Baseline | Git BE/FE terpisah; schema/client/fixture; selesaikan lint/typecheck/Knip yang gagal. | Baseline tepercaya, perubahan pengguna aman, assertion tidak dilemahkan. |
| 1A. Waktu | WIB ms, seluruh query assignment, status BE, arsip tanpa write-on-GET. | Cutoff/hari/minggu/zona berbeda teruji. |
| 1B. Urutan SPV | Policy tertua, kontrak BE, create session/submit atomik, UI mengikuti BE. | URL/API tidak bypass; terlambat tetap diterima. |
| 1C. SM | Weekly susulan/kewajiban lama, urgent, baca riwayat termasuk file. | List/count/detail/foto konsisten, area lain ditolak. |
| 1D. Assignment/DTO | Konkurensi area/SPV, SM multi-area, presenter eksplisit. | Integration test PostgreSQL dan kontrak DTO lulus. |
| 2. Auth | Cookie/CSRF, sesi per request, disable seluruh sesi, FE bootstrap/refresh/logout, cutover. | Security test dan browser HTTPS; token tidak terekspos FE. |
| 3. DB | Migrasi timestamp terisolasi; migrasi auth terpisah bila diperlukan. | Epoch utuh; generate/typecheck/build/test sesuai schema. |
| 4. Core/shared | Ekstraksi dependensi nyata, pindah bertahap dengan shim sementara. | Import/circular/Knip/typecheck/test/aset runtime benar. |
| 5. Office | Pindah per satu-dua domain, URL tetap. | Alur Office dan batas Owner/Admin benar. |
| 6. Field/API | Expand route, migrasi semua caller/scheduler, contract legacy. | Smoke SPV/SM/file/cleanup; legacy 404 setelah cutover. |
| 7. Penutupan | Hapus shim, ESLint boundary, sinkron dokumen, verifikasi penuh. | Gate final dan review lulus. |

- Pisahkan perbaikan perilaku dari pemindahan massal file.
- Tiap batch: typecheck/lint/test relevan; full suite sebelum pindah tahap; circular/Knip tiap batch perpindahan.
- Final BE: typecheck, lint, test, build, audit:circular, audit:knip. FE: typecheck, lint, test, build, browser smoke.
- Instalasi, migrasi, commit/push/deploy mengikuti otorisasi dan kebijakan workspace saat pelaksanaan, bukan otomatis dari dokumen.

## 10. Matriks verifikasi wajib

| Area | Skenario |
| --- | --- |
| Cutoff/WIB | SPV 17:00:00.000 dan SM Sabtu 18:00:00.000 on-time; +1 ms late; hasil identik di zona berbeda. |
| Urutan | Tertua diterima; berikutnya ditolak sampai sebelumnya tersimpan; libur dilewati; filter/page tidak mengubah kandidat sah. |
| Susulan | Laporan harian lama tetap diterima tanpa ambang tunggakan/unlock. |
| Concurrent submit | Dua tab tidak melewati urutan/menyimpan duplikat; retry tidak menggandakan foto/laporan. |
| Weekly/urgent | Minggu lalu dikirim Senin berikutnya diterima dan late; periode invalid/duplikat ditolak; urgent tidak memenuhi weekly. |
| SM read | Laporan sebelum tugas boleh dibaca pada area sah; area lain ditolak; count/detail/foto selaras. |
| Assignment | SPV satu area, SM beberapa; overlap/pergantian concurrent diuji PostgreSQL nyata. |
| DTO | Tidak ada siteManagerAssignments atau rahasia auth pada JSON. |
| Cookie | Atribut benar; token tidak di JSON/storage/URL/log. |
| Refresh | Access expired diperpanjang, refresh invalid ditolak, multi-tab tidak loop/merusak sesi. |
| Disable | Seluruh sesi ditolak setelah commit, termasuk access belum expired, refresh/file/thumbnail/upload. |
| Race auth | Refresh+disable tidak meninggalkan sesi aktif; enable tidak menghidupkan sesi lama. |
| Logout/password/role | Logout access expired bekerja; pencabutan reset password/role tetap benar. |
| CSRF/cache | Mutasi tanpa token/Origin sah ditolak; GET tidak mutasi; auth no-store, 304 diotorisasi, cache privat tidak bocor. |
| DB/cutover | Epoch utuh, DATE tetap; role silang 403; legacy 404 setelah pindah; scheduler bekerja. |

Test yang mewakili keputusan lama diperbarui bersama jejak requirement dan test pengganti. Jangan menghapus/skip test atau melonggarkan assertion agar hijau. Gunakan waktu server dibekukan untuk kasus batas.

## 11. Sinkronisasi dokumen dan kasus terbuka

Dokumen berikut memiliki catatan revisi yang mengacu pada implementasi terbaru:

- docs/02-prd.md: BR-09/AC-24.1 dan narasi multi-area; BR-45/AC-45.1 yang membolehkan melompati tanggal; BR-20/22 tanpa menghidupkan tunggakan/unlock; weekly susulan, baca SM, auth/disable.
- docs/03-system-design.md: cookie/sesi/CSRF, akses riwayat, dependensi dan transaksi.
- docs/04-database-erd.md: timestamp/index/skema sesi bila berubah.
- docs/05-api-contract.md: endpoint/error urutan, capability/status BE, cookie/CSRF, auth tanpa token JSON, cleanup.
- docs/06-ui-design.md dan docs/07-development-plan.md: UI mengikuti BE, auth bootstrap, batch baru.
- Konvensi/ADR lama tentang Bearer/localStorage, kalender timezone proyek, tanpa urutan ditandai digantikan keputusan terbaru.
- README, .env.example, deployment/cleanup: HTTPS/origin/proxy, cookie/expiry/CSRF, CORS bila perlu, scheduler; tanpa kredensial nyata.

**Kasus yang perlu keputusan sebelum bagian terkait diimplementasikan:**
1. Apakah SM tetap dapat membaca area lama setelah masa tugas berakhir.
2. Bagaimana backlog SPV pada area lama diselesaikan ketika SPV dipindah ke area baru.

Jangan menghapus kewajiban historis atau memperluas akses permanen tanpa keputusan. Pekerjaan lain yang independen dapat direncanakan terpisah.

## 12. Referensi keamanan

- [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html): kontrol cookie/sesi dan keterbatasan HttpOnly.
- [OWASP CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html): Origin, signed double-submit, dan SameSite sebagai lapisan tambahan.

Referensi mendasari rancangan; bukan klaim kontrol telah diimplementasikan atau aplikasi sudah aman. Keberhasilan dibuktikan melalui implementasi, pengujian, dan review.
