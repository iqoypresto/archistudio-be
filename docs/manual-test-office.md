# Skenario Office (bagian dari MANUAL_TEST.md)

> Mulai tes berdua dari [MANUAL_TEST.md](../MANUAL_TEST.md). Rujukan detail lengkap ada di [MANUAL_TEST_TEKNIS.md](../MANUAL_TEST_TEKNIS.md); file ini adalah lampiran awal.

Sumber akun: `prisma/seed/seed-data.ts`. Akun contoh di bawah adalah **username**, bukan email. Repo tidak menyediakan email pada akun aplikasi. Keberadaan/keaktifan akun seed dalam DB aktual perlu diverifikasi; reset mempertahankan akun aktual, bukan membuat ulang akun seed. Password diisi sendiri, tidak dicantumkan di sini.

Gunakan `D0` = tanggal bisnis hari tes di `Asia/Jakarta`; `D1` = sehari sebelum D0. Semua contoh tanggal literal berikut memakai substitusi D0/D1 menjadi `YYYY-MM-DD` saat eksekusi (contoh hanya jika cocok: D0 `2026-12-23`, D1 `2026-12-22`). Simpan ID nyata sebagai `P_ID`, `A_ID`, `U_ID`, `AGENT_ID`, `PAYMENT_ID`, `FILE_ID`; nilai ID bukan string literal untuk dikirim. Buat project `MT26` dan area `A` sekali, lalu gunakan untuk tes Fields dan kembali ke skenario Office setelah Fields selesai. Jangan selesaikan project atau ganti supervisor sebelum skenario laporan selesai.

Semua path request dalam bagian ini relatif terhadap base API aktual yang berakhiran `/api/v1` (lihat konfigurasi FE dan Network). Mutasi JSON: `Content-Type: application/json`, `X-CSRF-Token: <disamarkan>`, cookie autentikasi `<disamarkan>` yang dikirim browser. GET memakai cookie; header dan mekanisme lengkap merujuk bagian DevTools di MANUAL_TEST.md. Cookie produksi berawalan `__Host-`; jangan menyalin nilainya ke catatan. Contoh response menampilkan field penting saja, bukan daftar lengkap. `fields` error validasi merupakan pemetaan field ke array pesan, bukan `errors` di top level (`src/core/http/error-handler.middleware.ts`).

## O-01 — kritis — daftar anggota dan pembatasan role

- **Target:** memastikan akun yang dipertahankan tampil, serta batas Office/aksi khusus Owner bekerja.
- **Prasyarat:** reset diverifikasi; login akun terpisah sesuai tabel akun utama.
- **Akun/input:** `owner` (OWNER), `admin` (ADMIN), lalu `supervisor` (SUPERVISOR) dan `site_manager` (SITE_MANAGER).
- **Langkah:** Owner membuka `/office/members`; cari `supervisor`. Admin membuka daftar yang sama. Pada sesi Admin coba akses `/office/hr/agent/payment` dan dokumen keluar; pada sesi Fields buka URL Office. Jika UI mengalihkan tanpa request, catat sebagai penolakan FE; untuk membuktikan BE, gunakan request read-only GET terautentikasi dengan akun role tersebut (tanpa mengganti cookie antar akun).
- **Hasil di UI:** daftar anggota pada Owner/Admin; modul kontrak berjudul `Pembayaran Agent` hanya untuk Owner. Teks/tujuan pengalihan akses route perlu diverifikasi di browser; jangan menyimpulkan 403 API jika browser tidak mengirim request.
- **Request di DevTools:** `GET /office/users?page=1&pageSize=10&search=supervisor`. Uji baca yang ditolak: Admin `GET /office/hr/agents` atau `GET /office/projects/P_ID/documents`; Supervisor/Site Manager `GET /office/users`.
- **Response di DevTools:** daftar `200 {"success":true,"message":"Daftar pengguna berhasil diambil.","data":[{"id":"<id>","username":"supervisor","role":"SUPERVISOR"}],"meta":{...},"summary":{...}}`; RBAC API `403 {"success":false,"error":{"code":"FORBIDDEN","message":"Anda tidak memiliki akses untuk melakukan aksi ini."}}`. Filter dapat memberi beberapa akun, bukan harus satu.
- **Data:** baca `users`; tidak ada mutasi. Response tidak boleh mengandung `passwordHash`/`password_hash`, token, secret, atau isi catatan pribadi Owner.
- **Sumber:** `src/workspaces/office/office.router.ts`, `members/user.route.ts`, `members/user.controller.ts`, `src/shared/auth/auth.middleware.ts`; FE `src/workspaces/office/features/agent-payments/lib/contract-subject.config.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-02 — kritis — project pertama dan kesiapan folder

- **Target:** membuat satu project yang dipakai sepanjang pengujian dan membuktikan layar menunggu kesiapan storage.
- **Prasyarat:** O-01; konfigurasi Drive/root sudah diperiksa menurut persiapan utama; pengelola sudah menyiapkan proses worker yang ada. Agent tidak menjalankan Drive/worker untuk tes ini.
- **Akun/input:** `owner` (OWNER); kode `MT26`, nama `Project Tes Manual`, lokasi `Jakarta Selatan`, client `Client Tes Manual`, mulai D1, status `BERJALAN`, zona `Asia/Jakarta`, hari libur rutin kosong.
- **Langkah:** buka `/office/projects`, tambah project satu kali; simpan `P_ID` dari response. Ikuti halaman project dan tunggu readiness. Kembali ke daftar lalu buka project yang sama jika proses lama; jangan membuat project pengganti.
- **Hasil di UI:** toast `Project tersimpan. Menyiapkan seluruh folder project…`; halaman `/office/projects/P_ID` menampilkan `Menyiapkan folder project` dan `n/7 folder siap` selama belum siap. Jika blocked: `Penyiapan folder perlu diperiksa`; jika pemeriksaan koneksi gagal: `Status penyimpanan belum terbaca`. Setelah `READY`, konten project terbuka.
- **Request di DevTools:** `POST /office/projects` payload `{"code":"MT26","name":"Project Tes Manual","location":"Jakarta Selatan","clientName":"Client Tes Manual","startDate":"<D1>","endDate":null,"status":"BERJALAN","timezone":"Asia/Jakarta","routineHolidays":[]}`; polling `GET /office/projects/P_ID/storage-status`.
- **Response di DevTools:** create `201 {"success":true,"message":"Project berhasil dibuat.","data":{"id":"<P_ID>","code":"MT26",...}}`; status `200 {"success":true,"message":"Status penyiapan penyimpanan project.","data":{"state":"PREPARING","readyCount":0,"totalCount":7,"projectName":"Project Tes Manual",...}}`, akhirnya `state:"READY",readyCount:7`. Nilai awal dapat lebih dari 0 jika worker sudah memproses. Nilai `startedAt`, timing, retry ditentukan runtime.
- **Data:** row `projects` berisi code/status/timezone/routine_holidays; job `drive_storage_jobs` dan metadata `drive_folders` disiapkan implementasi yang ada. BE/worker menangani folder Drive; Network browser hanya menunjukkan API/polling, bukan operasi Drive. Cek status DB dan log worker untuk proses sisanya.
- **Sumber:** `src/workspaces/office/projects/project.service.ts`, `src/shared/projects/project.repository.ts`, `project-storage.service.ts`; FE `src/workspaces/office/features/projects/hooks/project.hooks.ts`, `components/ProjectStorageGate.tsx`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-03 — sedang — validasi, duplikat, dan persaingan kode project

- **Target:** membedakan penolakan FE, konflik bisnis, dan race unique constraint.
- **Prasyarat:** O-02 berhasil; jangan menambah project lain yang tidak perlu.
- **Akun/input:** `owner`/`admin`; ulangi kode `MT26`; kode invalid `M T`, nama kosong; endDate D1-1 sebelum startDate D1.
- **Langkah:** pada form tambah, uji invalid satu per satu; lalu kirim project valid dengan kode `MT26`. Jika perlu cek concurrent create, gunakan kode baru `MTRACE` sama di dua sesi; simpan satu project sukses untuk tes scope area B nanti. Rujuk cek umum double submit.
- **Hasil di UI:** invalid FE `Kode hanya boleh huruf, angka, strip, atau underscore.`, `Nama project wajib diisi.`, atau `Tanggal selesai project tidak boleh lebih awal dari tanggal mulai.`; konflik kode yang sudah ada menampilkan `Kode project sudah digunakan.`. Request invalid frontend seharusnya tidak terkirim.
- **Request di DevTools:** invalid FE: tidak ada POST. Konflik: `POST /office/projects` dengan payload O-02 memakai code yang sama. Bypass FE dengan code invalid tetap JSON pada endpoint yang sama.
- **Response di DevTools:** invalid FE: tidak ada status/body. Duplikat terdeteksi service: `409 {"success":false,"error":{"code":"CONFLICT","message":"Kode project sudah digunakan."}}`. Race yang lolos pemeriksaan service dapat menjadi `409 ... message:"Data sudah ada (duplikat)."` dari Prisma P2002. Validasi BE `422 ... error:{code:"VALIDATION_ERROR",message:"Data yang dikirim tidak valid.",fields:{...}}`.
- **Data:** tidak ada duplikat `projects.code`; invalid tidak membuat row/job storage. Uji race paling banyak satu row dengan kode baru.
- **Sumber:** `src/shared/projects/project.validation.ts`, `src/workspaces/office/projects/project.service.ts`, `src/core/http/error-handler.middleware.ts`; FE `features/projects/schemas/project.validation.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-04 — kritis — area dan penugasan awal Supervisor/Site Manager

- **Target:** membentuk konteks Fields yang sah tanpa mengisi transaksi dummy lewat seed.
- **Prasyarat:** O-02 READY; ambil ID akun `supervisor` dan `site_manager` dari daftar anggota; aktif sesuai O-01.
- **Akun/input:** `owner` atau `admin`; area code `A`, nama `Area Tes Manual`, tanggal mulai D1, initialSupervisorId akun `supervisor`; Site Manager akun `site_manager` mulai D1.
- **Langkah:** tambah area di detail project; catat `A_ID`. Gunakan aksi penugasan Site Manager pada area A. Login kedua akun Fields dan pastikan project/area tersedia. Gunakan P_ID/A_ID ini untuk seluruh skenario Fields.
- **Hasil di UI:** toast `Area baru berhasil ditambahkan.` lalu `Site Manager berhasil ditugaskan ke area.`; area A dan supervisor aktif tampil pada detail `/office/projects/P_ID`.
- **Request di DevTools:** `POST /office/projects/P_ID/areas` payload `{"code":"A","name":"Area Tes Manual","initialSupervisorId":"<supervisor-id>","startDate":"<D1>"}`; `POST /office/areas/A_ID/site-manager-assignments` payload `{"siteManagerId":"<site_manager-id>","effectiveStartDate":"<D1>"}`.
- **Response di DevTools:** `201 {"success":true,"message":"Area baru berhasil dibuat.","data":{"id":"<A_ID>",...}}`; penugasan SM `200 {"success":true,"message":"Site Manager area berhasil diperbarui.","data":{...}}`. Detail field assignment lihat response aktual, bukan asumsi nama dari UI.
- **Data:** `areas(project_id,code,name)`, `area_assignments(area_id,supervisor_id,start_date,assigned_by_id)` serta `site_manager_assignments(area_id,site_manager_id,start_date,assigned_by_id)`; tanggal/relasi harus sesuai input. Tidak ada upload file.
- **Sumber:** `src/workspaces/office/projects/area.controller.ts`, `area.service.ts`, `area-site-manager.service.ts`, `src/shared/projects/area.validation.ts`; FE `features/projects/hooks/area.hooks.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-05 — kritis — penugasan konflik dan isolasi area

- **Target:** satu Supervisor tidak boleh memegang dua area aktif; akun lain tidak otomatis mendapat data A.
- **Prasyarat:** O-04. Untuk konteks kedua, tambah area B hanya menggunakan `supervisor2` (atau akun Supervisor aktif lain yang benar-benar ada). Bila hanya satu akun tersedia, catat keterbatasan dan jangan membuat akun/role fiktif.
- **Akun/input:** `admin`; upaya area `B` dengan `initialSupervisorId` milik `supervisor` yang sudah di A, start D1; lalu `supervisor2` untuk area B valid.
- **Langkah:** coba tambah B dengan supervisor A, catat penolakan. Pilih supervisor2 lalu buat B. Login supervisor2 dan cek bahwa data A tidak terbaca (rincian API Fields di bagian Fields).
- **Hasil di UI:** konflik `Supervisor hanya dapat memegang satu area aktif.`; sesudah input diperbaiki toast `Area baru berhasil ditambahkan.`. Duplikat kode A pada project sama: `Kode area sudah digunakan pada project ini.`.
- **Request di DevTools:** `POST /office/projects/P_ID/areas` payload O-04 ganti code/name B dan ID supervisor A; lalu ganti ID supervisor2. Duplikat kode gunakan A.
- **Response di DevTools:** konflik `409 {"success":false,"error":{"code":"CONFLICT","message":"Supervisor hanya dapat memegang satu area aktif."}}`; duplikat kode `409` code sama dengan pesan di atas; valid `201` seperti O-04. Tiga percobaan ini dibedakan, jangan mengharapkan satu response berisi semua error.
- **Data:** request gagal tidak meninggalkan `areas`/assignment setengah jadi; valid membuat satu B dan assignment supervisor2. Simpan B_ID untuk skenario scope, namun jangan menugaskan SM ke B jika ingin menguji area yang belum menjadi scope-nya.
- **Sumber:** `src/workspaces/office/projects/area.service.ts`, `src/shared/projects/area.repository.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-06 — sedang — CRUD anggota uji dan validasi batas

- **Target:** pembuatan/perubahan anggota tidak bocor credential dan aturan Admin terjaga.
- **Prasyarat:** O-01; akun tersimpan tetap dipertahankan. Akun baru `manual_spv` adalah input tes baru, bukan akun seed; gunakan hanya untuk pengujian anggota agar akun utama tetap sama.
- **Akun/input:** `owner`, lalu `admin`; nama `Supervisor Tes Manual`, username `manual_spv`, phone `081234567899`, role `SUPERVISOR`, jobTitle `Supervisor`, password `<isi sendiri minimal 6 karakter>`.
- **Langkah:** coba username `ab`, phone `abc`, lalu input valid; catat U_ID. Ubah nama menjadi `Supervisor Tes Manual Ubah`. Ulangi username/phone sama untuk cek konflik. Admin mencoba membuat SITE_MANAGER melalui request terkontrol hanya bila ingin membuktikan enforcement BE (UI mungkin tidak menyediakan pilihan).
- **Hasil di UI:** FE invalid `Username minimal 3 karakter.` / `Nomor HP minimal 8 karakter.` (uji terpisah); valid toast `Akun pengguna berhasil dibuat.` dan `Data pengguna berhasil diperbarui.`. Konflik `Username sudah terdaftar.` atau `Nomor HP sudah terdaftar.` sesuai field yang digandakan. Admin hanya melihat/memakai pilihan yang diizinkan.
- **Request di DevTools:** `POST /office/users` payload `{"name":"Supervisor Tes Manual","username":"manual_spv","phone":"081234567899","password":"<disamarkan>","role":"SUPERVISOR","jobTitle":"Supervisor"}`; `PATCH /office/users/U_ID` payload `{"name":"Supervisor Tes Manual Ubah"}`. Password diubah/diisi manual, jangan gunakan placeholder literal. Invalid FE tidak mengirim request; bypass BE menjadi 422.
- **Response di DevTools:** create `201 ... message:"Akun pengguna berhasil dibuat.",data:{id,username,role,...}`; update `200 ... message:"Data pengguna berhasil diperbarui."`; duplikat `409 error:{code:"CONFLICT",message:"Username sudah terdaftar."}` (phone serupa); Admin create SITE_MANAGER `403 error:{code:"FORBIDDEN",message:"Admin hanya berwenang membuat akun dengan peran Supervisor."}`.
- **Data:** `users` row baru lalu name berubah, password_hash hanya tersimpan DB dan **tidak boleh tampil response**. Tidak ada auth.users Supabase yang dibuat oleh alur ini; lihat temuan autentikasi utama. Batas username 3–50, name 1–100, phone 8–20, password 6–100 di validasi BE; cek umum batas panjang cukup sekali.
- **Sumber:** `src/workspaces/office/members/user.validation.ts`, `user.service.ts`, `user.repository.ts`; FE `features/members/schemas/user.validation.ts`, `hooks/user.hooks.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-07 — kritis — reset sandi dan status pada akun uji

- **Target:** perubahan credential/status mencabut sesi akun target, tanpa merusak akun yang dipertahankan.
- **Prasyarat:** O-06; login `manual_spv` di sesi browser terpisah. Jangan lakukan pada akun penguji utama.
- **Akun/input:** Owner/Admin sebagai pelaku; target U_ID (`manual_spv`), newPassword `<isi sendiri>`, confirmPassword sama.
- **Langkah:** uji konfirmasi tidak sama; setelah valid, reset sandi. Pada sesi target akses API lagi lalu login ulang dengan sandi baru. Nonaktifkan target; coba login; aktifkan kembali. Admin mencoba aksi pada akun Owner melalui API bila menguji enforcement.
- **Hasil di UI:** mismatch `Konfirmasi kata sandi baru tidak sesuai.` tanpa request; valid toast `Kata sandi akun manual_spv berhasil di-reset.`. Login nonaktif: `Akun Anda sedang dinonaktifkan. Hubungi Owner atau Admin.`. Perilaku waktu redirect sesi target perlu diverifikasi karena lifecycle token melibatkan refresh; jangan anggap semua tab langsung tertutup.
- **Request di DevTools:** `PATCH /office/users/U_ID/reset-password` payload `{"newPassword":"<disamarkan>"}`; `PATCH /office/users/U_ID/status` payload `{"isActive":false}` kemudian true. Akses akun target melalui request biasa yang sudah didokumentasikan pada AUTH, tanpa menyalin token.
- **Response di DevTools:** reset `200 {"success":true,"message":"Kata sandi pengguna berhasil di-reset.","data":{"id":"<U_ID>","username":"manual_spv"}}`; status `200 ... message:"Status pengguna berhasil diperbarui.",data:{id,isActive:false}`. Akun nonaktif login `403 error:{code:"ACCOUNT_INACTIVE",message:"Akun Anda sedang dinonaktifkan. Hubungi Owner atau Admin."}`. Reset Admin terhadap non-Supervisor `403 error:{code:"FORBIDDEN",message:"Admin hanya berwenang mereset kata sandi akun Supervisor."}`.
- **Data:** `users.password_hash`/`is_active`, perubahan sesi/tokens menurut `user-session.repository.ts`; akun utama tidak berubah. Response tidak boleh mengembalikan sandi/hash.
- **Sumber:** `src/workspaces/office/members/user.controller.ts`, `user.service.ts`, `user-session.repository.ts`; FE `members/hooks/user.hooks.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-08 — kritis — Drawing, preview, arsip, dan upload ditolak

- **Target:** upload hanya format gambar yang diizinkan; arsip mempertahankan file/riwayat; Admin baca saja.
- **Prasyarat:** O-02 READY; project belum selesai. Satu JPG asli `drawing-manual.jpg` ukuran kecil, PDF asli `drawing-invalid.pdf`; bukan sekadar mengganti ekstensi file.
- **Akun/input:** `owner` untuk upload/arsip, `admin` untuk read-only.
- **Langkah:** buka `/office/projects/P_ID/drawings`, upload JPG, preview, lalu arsipkan dari UI dan lihat daftar arsip. Pilih PDF sebagai Drawing untuk kasus gagal. Uji Admin hanya melihat aksi yang diizinkan. Uji ukuran mengacu hasil **setelah kompresi**, bukan ukuran sumber awal.
- **Hasil di UI:** `Drawing berhasil diunggah.`, `Drawing berhasil diarsipkan.`, status `Diarsipkan`; PDF ditolak `Drawing hanya mendukung file JPG, PNG, atau WebP (bukan PDF/SketchUp — BR-33).` tanpa upload request.
- **Request di DevTools:** rangkaian upload pada O-UPLOAD di bawah dengan purpose `drawing`, projectId P_ID; attach `POST /office/projects/P_ID/drawings` payload `{"storedFileId":"<FILE_ID>"}`; arsip `POST /office/drawings/<drawing-id>/archive`; baca `GET /office/projects/P_ID/drawings?includeArchived=true`.
- **Response di DevTools:** attach `201 ... message:"Drawing berhasil diunggah.",data:{id,projectId,storedFileId,fileName,mimeType,sizeBytes,contentPath,archivedAt:null}`; arsip `200 ... message:"Drawing berhasil diarsipkan.",data:{archivedAt:"<timestamp>",...}`. Invalid FE tidak ada status/body; bypass MIME backend `400 error:{code:"UNSUPPORTED_FILE_TYPE",message:"Format file tidak didukung untuk fitur ini."}`. Drawing di atas 4 MiB yang benar-benar terkirim ditolak `413 FILE_TOO_LARGE`; FE memeriksa ukuran akhir 4 MiB.
- **Data:** `drawings(project_id,stored_file_id,archived_at)` dan `stored_files`/`drive_upload_sessions`. Arsip mengubah timestamp, tidak menghapus file Drive. Preview konten lewat `GET /files/FILE_ID/content`; jangan harapkan URL Drive privat/credential dikirim ke browser.
- **Sumber:** `src/workspaces/office/projects/drawing.*`, `src/shared/projects/drawing.helper.ts`; FE `features/projects/hooks/drawing.hooks.ts`, `schemas/drawing.validation.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-UPLOAD — kritis — kontrak Network bersama untuk upload Office

- **Target:** membuktikan byte upload, finalisasi, lalu attachment entitas berjalan berurutan. Jalankan sekali lengkap dengan O-08; skenario dokumen/bukti/Comms cukup memeriksa perbedaan purpose, MIME, batas, dan target.
- **Prasyarat:** role/target sah, file asli; rujuk cek umum offline/putus koneksi dan double submit.
- **Akun/input:** Owner; JPG `drawing-manual.jpg`, `image/jpeg`, contoh `fileSizeBytes:102400` **hanya jika byte file asli memang 102400**; requestId UUID browser.
- **Langkah:** pertahankan Network log saat upload; perhatikan session→chunks→complete→attach. Untuk kegagalan koneksi, pulihkan jaringan dan periksa status sesi sebelum mengulang; jangan menganggap semua retry membuat file baru.
- **Hasil di UI:** toast hasil attachment mengikuti O-08/O-09/O-13, bukan sukses hanya setelah session dibuat. Pesan koneksi aktual perlu diverifikasi di browser.
- **Request di DevTools:** `POST /uploads/sessions` payload `{"purpose":"drawing","projectId":"<P_ID>","file":{"requestId":"<uuid>","fileName":"drawing-manual.jpg","contentType":"image/jpeg","fileSizeBytes":102400}}`; `PUT /uploads/sessions/<session-id>/chunks` binary body, `Content-Type: application/octet-stream`, `Content-Range: bytes 0-102399/102400`; `POST /uploads/sessions/<session-id>/complete`. Besar chunk diambil dari receipt, tidak di-hardcode. Saat retry, `GET /uploads/sessions/<session-id>` dapat muncul. Setelah failure FE dapat mengirim cancel session; ini perilaku aplikasi, bukan perintah operasi Drive manual.
- **Response di DevTools:** session `201 {"success":true,"message":"Data berhasil dibuat.","data":{"uploadSessionId":"<uuid>",...}}` (receipt juga menentukan chunk size); chunk `200 ... message:"Data berhasil diperbarui.",data:{nextOffsetBytes:102400}`; complete `200 ... message:"Data berhasil diperbarui.",data:{storedFileId:"<FILE_ID>",contentType:"image/jpeg",fileSizeBytes:<aktual>,...}`. File yang diproses dapat berubah ukuran/MIME sesuai purpose. Koneksi browser putus: status HTTP bisa tidak ada/failed, bukan otomatis 500. Drive tidak tersedia yang diteruskan sebagai domain error `503 {"success":false,"error":{"code":"STORAGE_UNAVAILABLE","message":"Google Drive tidak dapat dijangkau atau kredensial Drive belum disetel. Coba lagi beberapa saat."}}`.
- **Data:** `stored_files` dan `drive_upload_sessions` mencatat status/offset; entitas bisnis belum dibuat sebelum attach sukses. Operasi Drive hanya server→Drive, tidak terlihat di Fetch/XHR browser; cek log server/worker dan metadata DB. Tidak boleh ada `sessionUriCiphertext`, refresh secret, OAuth access token, private key, atau password dalam response browser.
- **Sumber:** `src/shared/uploads/upload.route.ts`, `upload.controller.ts`, `upload.validation.ts`, `upload.service.ts`, `upload-file.policy.ts`; FE `src/core/api/upload.api.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-09 — kritis — dokumen keluar khusus Owner

- **Target:** unggah/preview Quotation dan pembatasan dokumen privat.
- **Prasyarat:** P_ID READY, Owner login; PDF asli `quotation-manual.pdf`, ukurannya 1 byte–5 MiB. Storage cleanup awal tetap dilakukan sendiri sesuai persiapan, tidak ada skrip Drive pada panduan ini.
- **Akun/input:** Owner; type `QUOTATION`; Admin untuk negatif.
- **Langkah:** `/office/projects/P_ID/document-out`, pilih Quotation, unggah satu PDF lalu preview. Uji PDF >5 MiB dan JPG salah format. Admin membuka URL yang sama; jangan mengubah role lewat database.
- **Hasil di UI:** satu file valid toast `1 file Quotation berhasil diunggah.`; oversized `quotation-manual.pdf: Ukuran file dokumen keluar maksimal 5 MB per file (BR-34).` (nama file mengikuti input). JPG ditolak dengan pesan `Dokumen keluar hanya mendukung format PDF, Word (.doc/.docx), atau Excel (.xls/.xlsx) (BR-34).`; teks halaman penolakan route Admin perlu diverifikasi.
- **Request di DevTools:** O-UPLOAD dengan `purpose:"project-document",projectId:P_ID,type:"QUOTATION"`; attach `POST /office/projects/P_ID/documents` payload `{"type":"QUOTATION","storedFileId":"<FILE_ID>"}`; list `GET /office/projects/P_ID/documents?type=QUOTATION`. Invalid FE tidak mengirim session/attach. Admin API read mendapat 403.
- **Response di DevTools:** attach `201 ... message:"Dokumen keluar berhasil diunggah.",data:{id,type:"QUOTATION",contentPath,...}`; list `200 ... message:"Daftar dokumen keluar project berhasil diambil.",data:[...],countsByType:{QUOTATION:<n>,BAST:<n>,INVOICE:<n>}`. Admin `403 FORBIDDEN` amplop standar O-01. File >5 MiB yang dipaksa ke init terkena schema global `422 VALIDATION_ERROR`, bukan selalu 413; MIME salah yang lolos schema menjadi `400 UNSUPPORTED_FILE_TYPE`.
- **Data:** `project_documents(project_id,type,stored_file_id)`, `stored_files`; hanya Owner boleh membaca konten file dokumen ini. Catatan implementasi: aksi hapus dokumen aplikasi (bila Anda memilih mengujinya sendiri) menghapus row lalu menandai cleanup file; server mencoba hapus Drive dan log warning jika tertunda. `200 deleted:true` tidak sendiri membuktikan file Drive langsung hilang. Panduan tidak menyediakan command/script penghapusan Drive.
- **Sumber:** `src/workspaces/office/projects/project-document.route.ts`, `project-document.service.ts`, `project-document.helper.ts`; FE `features/projects/schemas/project-document.validation.ts`, `hooks/project-document.hooks.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-10 — sedang — Comms In/Out dengan attachment

- **Target:** tanggal/arah dan perubahan catatan konsisten; akses lapangan hanya baca sesuai scope.
- **Prasyarat:** P_ID aktif; akun admin; gunakan dokumen yang valid menurut O-09, tidak pakai FILE_ID Drawing/dokumen lain sebagai attachment.
- **Akun/input:** `admin`; subject `Konfirmasi jadwal manual`, note `Pekerjaan mulai besok`, entryDate D0, direction `INBOUND`.
- **Langkah:** buka `/office/projects/P_ID/comms/in`; simpan catatan tanpa attachment; ubah catatan. Jika ingin menguji attachment, unggah PDF melalui UI dengan purpose terpisah `comms-attachment`. Baca tampilan Out yang seharusnya tidak memasukkan catatan IN; kosongkan subject untuk negatif.
- **Hasil di UI:** toast `Catatan Comms berhasil disimpan.` lalu `Catatan Comms berhasil diperbarui.`. Pesan validasi FE subject dan pengalihan halaman perlu diverifikasi pada form aktual; BE pasti `Subjek komunikasi wajib diisi.` untuk create kosong.
- **Request di DevTools:** `POST /office/projects/P_ID/comms` payload `{"entryDate":"<D0>","direction":"INBOUND","subject":"Konfirmasi jadwal manual","note":"Pekerjaan mulai besok","attachment":null}`; `PATCH /office/comms/<id>` payload `{"note":"Jadwal dikonfirmasi"}`; list `GET /office/projects/P_ID/comms?direction=INBOUND`. Untuk attachment gunakan O-UPLOAD purpose comms lalu `attachment:{storedFileId:"<FILE_ID>"}`.
- **Response di DevTools:** create `201 ... message:"Catatan Comms berhasil ditambahkan.",data:{id,direction:"INBOUND",entryDate:"<D0>",subject,...}`; update `200 ... message:"Catatan Comms berhasil diperbarui."`; invalid yang mencapai BE `422 error:{code:"VALIDATION_ERROR",message:"Data yang dikirim tidak valid.",fields:{subject:["Subjek komunikasi wajib diisi."]}}`. FE yang menolak lokal: tidak ada request/status/body.
- **Data:** `comms_entries(project_id,direction,entry_date,subject,note,created_by_id,updated_by_id,attachment_stored_file_id)`; attachment terpisah di `stored_files`. Tidak ada duplicate entry dari double click (cek umum; bila ternyata ada, catat temuan, karena tidak ada idempotency key Comms yang dijanjikan kontrak ini).
- **Sumber:** `src/workspaces/office/projects/comms.*`, `src/shared/projects/comms.validation.ts`, `comms.helper.ts`, `src/shared/guards/role-policy.ts`; FE `features/projects/hooks/comms.hooks.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-11 — kritis — membaca laporan dan dashboard setelah tes Fields

- **Target:** hasil laporan yang dikirim Fields terlihat dengan identitas/tanggal/foto yang konsisten tanpa membuat transaksi kedua.
- **Prasyarat:** jalankan skenario Fields report WORK/NO_WORK serta Site Manager WEEKLY/URGENT terlebih dahulu; simpan report IDs; P_ID aktif.
- **Akun/input:** `owner`, lalu `admin`; filter project P_ID dan tanggal yang benar-benar dikirim pada skenario Fields.
- **Langkah:** `/office/reports`→detail `/office/reports/<reportId>`; `/office/site-manager-reports`→detail `/office/site-manager-reports/<reportId>`; `/office/dashboard`, pilih tanggal. Bandingkan nama area, penulis, isi, jumlah foto dengan Fields. Uji filter hasil kosong dengan search yang tidak cocok; jangan membuat data tambahan hanya untuk pagination.
- **Hasil di UI:** data sama dengan report Fields; jika filter kosong, label state kosong persis perlu diverifikasi di komponen/browser. Dashboard tidak menambah report, dan tidak menampilkan payment overview khusus Owner kepada Admin.
- **Request di DevTools:** `GET /office/reports?projectId=P_ID` dan `/office/reports/<reportId>`; `GET /office/site-manager/reports?projectId=P_ID` dan detail `/office/site-manager/reports/<reportId>`; `GET /office/dashboard/summary?projectId=P_ID&date=D0`; `GET /office/dashboard/supervisor-lateness?projectId=P_ID&dateFrom=D1&dateTo=D0`.
- **Response di DevTools:** daily list/detail `200 ... message:"Data berhasil diambil."`; SM list `200 ... message:"Riwayat laporan Site Manager berhasil diambil.",data:[...],meta:{...}` dan detail message `Detail laporan Site Manager berhasil diambil.`; dashboard `200 ... message:"Data ringkasan dashboard berhasil diambil",data:{metrics:{...},targetDate:"<D0>",areas:[{areaId,status,reportId,...}],systemOverview:{...}}`. Rekap `200 ... message:"Rekap keterlambatan supervisor berhasil diambil",data:[...],summary:{...}`. Counter/nilai aktual perlu diverifikasi, tidak diasumsikan sama untuk dua hari/two roles.
- **Data:** baca `daily_reports`, `report_photos`, `site_manager_reports`, `site_manager_report_photos`, `areas`, assignments. Tidak ada mutasi report/arsip karena hanya baca. URL file adalah endpoint privat; isi catatan Owner/payment khusus Owner tidak boleh bocor kepada Admin.
- **Sumber:** `src/workspaces/office/reports/office-report.*`, `site-manager-reports/office-sm-report.*`, `dashboard/dashboard.*`; FE app routes terkait.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-12 — kritis — PDF harian/rentang/bulanan dan kondisi belum lengkap

- **Target:** export memakai laporan sebenarnya dan menolak PDF harian jika area wajib belum melapor.
- **Prasyarat:** O-11; pilih satu tanggal dengan laporan lengkap, dan (jika ada) tanggal/area wajib yang belum lengkap dari skenario Fields. Jangan mengubah data DB untuk memaksakan kondisi.
- **Akun/input:** `owner` atau `admin`; P_ID; D0/D1, month `YYYY-MM` dari tanggal tes.
- **Langkah:** gunakan `/office/projects/P_ID/document-in/reports/daily` untuk export harian/rentang; halaman monthly untuk ringkasan/bulanan. Buka hasil PDF dan cocokkan nomor laporan, tanggal bisnis, foto. Coba harian tanggal belum lengkap. Untuk uji rentang invalid, frontend dapat menahan request; catat Network aktual.
- **Hasil di UI:** PDF valid terunduh/terbuka; nama file dinamis jangan di-hardcode. Kasus harian belum lengkap menampilkan pesan server `PDF belum dapat dibuat karena masih ada area wajib lapor yang belum mengirim laporan.`; bila request diblok UI, tidak ada response. Rencana render/rentang/bulanan tidak boleh diasumsikan memiliki syarat kelengkapan yang sama tanpa melihat hasil.
- **Request di DevTools:** `GET /office/exports/daily-report-pdf?projectId=P_ID&date=D0`; `GET /office/exports/daily-report-range-pdf?projectId=P_ID&fromDate=D1&toDate=D0`; `GET /office/exports/monthly-report-summary?projectId=P_ID&month=<YYYY-MM>` dan `monthly-report-pdf` dengan query sama; satu report `GET /office/reports/<reportId>/pdf`.
- **Response di DevTools:** export valid `200`, binary PDF (`%PDF`), `Content-Type: application/pdf`, `Cache-Control: private, no-store`, attachment `Content-Disposition`; bukan JSON success. Summary `200 {"success":true,"message":"Data berhasil diambil.","data":{...}}`. Harian belum lengkap yang mencapai service `409 {"success":false,"error":{"code":"DAILY_REPORTS_INCOMPLETE","message":"PDF belum dapat dibuat karena masih ada area wajib lapor yang belum mengirim laporan."}}`; foto tidak tersedia `503 PDF_PHOTO_UNAVAILABLE` dengan pesan sumber; range terbalik BE `422 VALIDATION_ERROR`, fields.toDate `Tanggal akhir harus sama atau setelah tanggal awal.`.
- **Data:** baca reports/photos; export dapat mengisi `pdf_artifacts` (cache) dan log proses server. Drive/download foto berada di backend, tidak terlihat sebagai request Drive browser. Jika rentang besar tidak tersedia pada data manual kecil, catat cakupan `PDF_EXPORT_TOO_LARGE` belum diuji, jangan mengklaim lulus.
- **Sumber:** `src/workspaces/office/pdf-export/pdf-export.route.ts`, `.controller.ts`, `.validation.ts`, `.service.ts`, `pdf-export-period.service.ts`, `src/core/errors/common-errors.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-13 — kritis — kontrak Agent dan cicilan berbukti

- **Target:** nominal kontrak/sisa/cicilan konsisten dan bukti transfer wajib.
- **Prasyarat:** Owner; JPG/PNG bukti asli ≤2 MiB; tidak menggunakan FILE_ID dari purpose lain. Login utama tetap akun seed; penerima Agent bukan akun login.
- **Akun/input:** `owner`; nama `Agent Manual`, phone `081234567811`, contractAmount string `1000000`; payment amount `400000`, paidAt D0, note `Cicilan pertama manual`.
- **Langkah:** `/office/hr/agent/payment`, buat Agent, catat AGENT_ID; tambahkan cicilan dengan bukti lalu buka riwayat/preview. Ulangi submit yang sama melalui UI satu kali sesuai cek double submit; untuk replay API gunakan header idempotency dan payload persis dari request milik sendiri.
- **Hasil di UI:** `Data Agent dan kontrak berhasil ditambahkan.` lalu `Pembayaran cicilan Agent berhasil dicatat.`; sisa Rp600.000 dan status pembayaran parsial (label UI aktual perlu diverifikasi). Input tanpa bukti harus ditahan form atau divalidasi BE, tidak boleh menyimpan cicilan tanpa bukti.
- **Request di DevTools:** `POST /office/hr/agents` payload `{"name":"Agent Manual","phone":"081234567811","contractAmount":"1000000"}`; upload O-UPLOAD purpose `payment-proof`, payeeId AGENT_ID; `POST /office/hr/agents/AGENT_ID/payments`, tambahan `Idempotency-Key: <UUID-disamarkan>`, payload `{"amount":"400000","paidAt":"<D0>","note":"Cicilan pertama manual","proof":{"storedFileId":"<FILE_ID>"}}`.
- **Response di DevTools:** create `201 ... message:"Data Agent dan kontrak berhasil ditambahkan.",data:{id,contractAmount:"1000000",remaining:"1000000",contractStatus:"UNPAID",...}`; payment `201 ... message:"Pembayaran cicilan Agent berhasil dicatat.",data:{payment:{id,amount:"400000",status:"ACTIVE",...},contract:{totalPaid:"400000",remaining:"600000",contractStatus:"PARTIALLY_PAID",isContractLocked:true,...}}`. Replay key+payload sama mengembalikan entitas yang sama (`201`, bukan membuat row kedua).
- **Data:** `external_payees`, `agent_contracts`; `agent_payments(contract_id,amount,paid_at,proof_stored_file_id,created_by_id,status)`; `agent_payment_idempotency_records(actor_id,idempotency_key,request_hash,agent_payment_id)`; `stored_files` bukti. Tidak ada login baru untuk Agent. Jangan tampilkan credential/Drive resumable URL di response.
- **Sumber:** `src/workspaces/office/agent-payment/agent-payment.route.ts`, `.controller.ts`, `.validation.ts`, `.helper.ts`, `agent-payment-tx.service.ts`, `agent-payment-tx.repository.ts`; FE `agent-payments/hooks/agent-payment.hooks.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-14 — kritis — kontrak terkunci, melebihi saldo, dan concurrent payment

- **Target:** pembayaran pertama mengunci nilai kontrak; race transaksi tidak melampaui kontrak.
- **Prasyarat:** O-13; sisa awal 600000. Gunakan bukti baru tersendiri untuk setiap pembayaran yang berbeda, jangan memakai FILE_ID yang sudah attached.
- **Akun/input:** Owner; update contractAmount `1200000`; payment `600001`; untuk race dua sesi masing-masing `400000` memakai dua key UUID berbeda dan dua bukti baru.
- **Langkah:** coba ubah nilai kontrak sesudah cicilan; coba bayar di atas sisa; terakhir kirim dua cicilan 400000 hampir bersamaan dari dua sesi Owner. Jangan jalankan race bila saldo sudah berubah tanpa menyesuaikan nominal/prasyarat.
- **Hasil di UI:** edit nilai kontrak dinonaktifkan oleh UI; jika request manual mencapai BE, `Nilai kontrak Agent dikunci permanen setelah pembayaran pertama tercatat.`. Overspend menampilkan `Nominal pembayaran melebihi sisa nilai kontrak Agent.`. Pada race paling banyak satu payment 400000 berhasil; total active tidak boleh >1000000. Catat hasil aktual termasuk jika UI menahan request.
- **Request di DevTools:** `PATCH /office/hr/agents/AGENT_ID` payload `{"contractAmount":"1200000"}`; payment endpoint/payload O-13 dengan amount di atas dan key baru. Untuk cek misuse idempotency, replay key O-13 dengan amount berbeda (payload lain sama).
- **Response di DevTools:** locked `409 error:{code:"AGENT_CONTRACT_LOCKED",message:"Nilai kontrak Agent dikunci permanen setelah pembayaran pertama tercatat."}`; overspend `409 error:{code:"CONTRACT_AMOUNT_EXCEEDED",message:"Nominal pembayaran melebihi sisa nilai kontrak Agent."}`. Key sama payload beda `409 error:{code:"IDEMPOTENCY_KEY_REUSED",message:"Kunci idempotensi sudah dipakai untuk isi permintaan yang berbeda."}`. Request yang diblok UI tidak punya status/body; race sukses 201 seperti O-13, loser domain conflict 409 sesuai row-lock setelah saldo diperiksa.
- **Data:** row lock pada kontrak, total ACTIVE tetap ≤ contract_amount; invalid tidak membuat payment/idempotency baru. Upload bukti yang berhasil tetapi payment ditolak dapat tertinggal sementara sebagai file belum attached dan dibersihkan lifecycle aplikasi; jangan mengasumsikan hilang instan.
- **Sumber:** `agent-payment-tx.repository.ts`, `agent-payment.service.ts`, `src/core/errors/common-errors.ts`; FE hooks dan form `features/agent-payments/components`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-15 — kritis — pembatalan cicilan dan catatan privat Owner

- **Target:** batal tidak menghapus riwayat; saldo dihitung ulang, kontrak tetap terkunci; catatan bukan field saldo.
- **Prasyarat:** O-13/O-14; pilih PAYMENT_ID yang masih ACTIVE dan catat saldo sebelum batal; jangan bergantung pada race yang gagal.
- **Akun/input:** Owner; reason `Salah input nominal manual`; note content `Catatan internal tes manual`.
- **Langkah:** alasan `ab` untuk negatif lalu alasan valid; setelah batal tampilkan riwayat termasuk pembatalan, refresh saldo. Tambahkan/edit catatan pribadi. Admin mencoba GET notes untuk memastikan 403. Jika ada Owner kedua aktual, catat ID kedua dan buktikan isolasi catatan; bila tidak ada, catat belum dapat diuji, jangan membuat akun OWNER lewat DB.
- **Hasil di UI:** invalid `Alasan pembatalan minimal 3 karakter.` tanpa request; sukses `Pembayaran berhasil dibatalkan.`; catatan `Catatan pribadi berhasil ditambahkan.` lalu `Catatan pribadi berhasil diperbarui.`; UI saldonya meningkat sebesar payment yang dibatalkan, nilai kontrak tetap terkunci.
- **Request di DevTools:** `POST /office/hr/agents/AGENT_ID/payments/PAYMENT_ID/cancel` payload `{"reason":"Salah input nominal manual"}`; list `GET /office/hr/agents/AGENT_ID/payments?includeCancelled=true`; notes `POST /office/hr/agents/AGENT_ID/notes` payload `{"content":"Catatan internal tes manual"}`; `PATCH .../notes/<note-id>` content baru; read Admin `GET .../notes`.
- **Response di DevTools:** cancel `200 ... message:"Transaksi pembayaran Agent berhasil dibatalkan.",data:{payment:{status:"CANCELLED",cancelReason:"Salah input nominal manual",cancelledAt:"<timestamp>",...},contract:{isContractLocked:true,...}}`; ulang cancel `409 error:{code:"AGENT_PAYMENT_ALREADY_CANCELLED",message:"Transaksi pembayaran ini sudah dibatalkan sebelumnya."}`; note create `201 ... message:"Catatan pribadi berhasil ditambahkan.",data:{ownerId,agentId,content,...}`; Admin notes `403 FORBIDDEN` O-01.
- **Data:** `agent_payments.status='CANCELLED'`, `void_reason`, `voided_at`, `voided_by_id`; payment/bukti tetap tercatat; `agent_owner_notes(owner_id,payee_id,content)`. Summary memakai pembayaran ACTIVE; totalPaymentCount historis tetap >0 sehingga locked. Catatan Owner lain tidak boleh muncul dalam list/detail response.
- **Sumber:** `agent-payment.controller.ts`, `agent-payment-tx.repository.ts`, `agent-owner-note.repository.ts`, `agent-payment.helper.ts`; FE hooks `agent-payment.hooks.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-16 — sedang — Freelance hanya perbedaan kontrak yang relevan

- **Target:** variasi Freelance diuji tanpa mengulang seluruh mekanisme Agent.
- **Prasyarat:** O-13–15 membuktikan factory/service pembayaran bersama; Owner login.
- **Akun/input:** `owner`; `Freelance Manual`, phone kosong/null, contractAmount `500000`; cicilan `200000` dengan JPG baru ≤2 MiB.
- **Langkah:** buka `/office/hr/freelance/payment`; buat Freelance tanpa phone, bayar satu cicilan dengan bukti, cocokkan saldo; Admin coba baca endpoint. Tidak perlu ulang seluruh race/validasi generik O-14.
- **Hasil di UI:** `Data Freelance dan kontrak berhasil ditambahkan.`; `Pembayaran cicilan Freelance berhasil dicatat.`; phone kosong ditampilkan `-`; Admin tidak mendapat modul Owner.
- **Request di DevTools:** `POST /office/hr/freelancers` payload `{"name":"Freelance Manual","phone":null,"contractAmount":"500000"}`; upload purpose `payment-proof`, payeeId `<freelancer-id>`; `POST /office/hr/freelancers/<id>/payments` dengan Idempotency-Key dan payload O-13 amount `200000`; Admin `GET /office/hr/freelancers`.
- **Response di DevTools:** create `201 ... message:"Data Freelance dan kontrak berhasil ditambahkan.",data:{phone:null,contractAmount:"500000",...}`; payment `201 ... message:"Pembayaran cicilan Freelance berhasil dicatat.",data:{contract:{remaining:"300000",...},payment:{...}}`; Admin 403 amplop O-01. API legacy `/office/payments` bukan endpoint halaman kontrak ini; jangan menyimpulkan coverage halaman dari tes legacy.
- **Data:** `external_payees.type='FREELANCE'`, `agent_contracts`, `agent_payments` dan idempotency/storage bersama, bukan akun `users`.
- **Sumber:** `src/workspaces/office/agent-payment/freelancer-payment.route.ts`, `agent-payment.validation.ts`; FE `features/agent-payments/lib/contract-subject.config.ts`, page `office/hr/freelance/payment/page.tsx`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-17 — sedang — rekap pengeluaran dan export Office

- **Target:** data expense dari Fields tampil dan export sesuai periode/filter, bukan duplikasi transaksi.
- **Prasyarat:** skenario pengeluaran Supervisor selesai; P_ID/expenseId nyata; catat kategori/nominal/tanggal yang dikirim.
- **Akun/input:** `owner` atau `admin`, project P_ID, period `daily`, anchorDate D0, category `MEAL` bila itu yang dibuat Fields.
- **Langkah:** `/office/finance`; pilih project/periode, lihat bukti dan export yang disediakan UI. Bandingkan total dengan satu expense Fields. Uji filter yang tidak memiliki data dan periode batas bulan lewat cek umum, tanpa mengulang input expense.
- **Hasil di UI:** nominal/bukti konsisten; label keadaan kosong dan notifikasi export aktual perlu diverifikasi, tidak diasumsikan ada toast tertentu.
- **Request di DevTools:** `GET /office/expenses?projectId=P_ID&dateFrom=D0&dateTo=D0`; `GET /office/expenses/<expenseId>`; `GET /office/expenses/summary?projectId=P_ID&period=daily&anchorDate=D0`; export API `GET /office/expenses/export-xlsx?projectId=P_ID&period=daily&anchorDate=D0` (CSV endpoint `/export` juga tersedia, cek apakah UI menawarkannya).
- **Response di DevTools:** list `200 ... message:"Data pengeluaran berhasil diambil.",data:[...],meta:{...}`; detail `200 ... message:"Detail pengeluaran berhasil diambil."`; summary `200 ... message:"Rekap pengeluaran periode berhasil dihitung."`; XLSX `200 Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Cache-Control: private, no-store`, attachment binary. Query export tanpa anchorDate/weekStart jika dipaksa ke API: `422 VALIDATION_ERROR` dengan pesan field/root `anchorDate atau weekStart wajib diisi.`. Batas >5000 baris menghasilkan `413 EXPENSE_EXPORT_TOO_LARGE`, tetapi tidak perlu membanjiri data manual; tandai belum diuji jika dataset tidak mencukupi.
- **Data:** baca `expenses`, `expense_proofs`, `stored_files`; export tidak membuat expense baru. Bukti tidak boleh mengungkap token Drive atau file privat di luar scope request.
- **Sumber:** `src/workspaces/office/finance/expense.route.ts`, `src/shared/finance/expense.controller.ts`, `expense.validation.ts`, `expense.service.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## O-18 — kritis — pergantian Supervisor, penutupan dan buka kembali project (terakhir)

- **Target:** riwayat tanggal penugasan tidak ditimpa, project selesai read-only, hanya Owner boleh selesai/reopen.
- **Prasyarat:** seluruh tes laporan/upload/finance selesai. Untuk ganti Supervisor pilih akun aktif yang tidak memegang area lain (mis. supervisor3 jika aktual tersedia), tanggal efektif D0 jika penugasan awal D1. Simpan laporan yang sudah dibuat, jangan hapus.
- **Akun/input:** `owner`; supervisor pengganti valid; `admin` untuk percobaan selesai/reopen.
- **Langkah:** ganti supervisor area A, baca riwayat. Coba tanggal efektif D1 yang sama dengan awal sebelum percobaan valid untuk mendapat error; Owner menandai project SELESAI, pastikan aksi mutasi hilang; Admin mencoba reopen; Owner reopen dengan status BERJALAN saja, lalu cek data historis tetap ada.
- **Hasil di UI:** pergantian `Supervisor berhasil ditugaskan.`; project `Data project berhasil diperbarui.`; read-only `Project sudah berstatus selesai dan bersifat baca saja.` di area yang menampilkan pesan tersebut. Admin tidak dapat memilih status selesai/reopen; jika API dipaksa, pesan service sesuai response di bawah. Jangan mengharapkan semua komponen mempunyai teks read-only identik tanpa cek runtime.
- **Request di DevTools:** `POST /office/areas/A_ID/assignments` payload `{"supervisorId":"<pengganti-id>","effectiveStartDate":"<D0>"}`; `GET /office/areas/A_ID/assignments`; `PATCH /office/projects/P_ID` payload `{"status":"SELESAI"}`, kemudian Owner `{"status":"BERJALAN"}`. Percobaan tanggal invalid menggunakan D1; Admin mengirim status selesai/reopen hanya untuk tes izin.
- **Response di DevTools:** valid assignment `200 ... message:"Penugasan supervisor berhasil diperbarui."`; tanggal sama/lebih awal `400 {"success":false,"error":{"code":"INVALID_ASSIGNMENT_DATE","message":"Tanggal efektif penugasan baru harus lebih baru dari tanggal mulai penugasan aktif saat ini."}}` jika pengganti tidak konflik area lain. Update Owner `200 ... message:"Data project berhasil diperbarui."`. Admin selesai `403 FORBIDDEN` message `Hanya Owner yang dapat menandai project selesai.`; Admin reopen `403 FORBIDDEN` message `Hanya Owner yang dapat membuka kembali project yang sudah selesai.`. Mutasi area/drawing/Comms project selesai `422 PROJECT_ALREADY_COMPLETED`; pesan spesifik lihat helper masing-masing. Request yang diblok FE tidak ada response.
- **Data:** `area_assignments` lama berakhir sehari sebelum tanggal efektif baru, row baru dimulai tanggal efektif, riwayat dipertahankan; `projects.status/completed_at` terisi saat selesai dan completed_at null saat reopen. Daily reports/photos lama tidak berubah/hilang. Tidak ada aksi Drive manual dalam skenario ini.
- **Sumber:** `src/workspaces/office/projects/area.service.ts`, `project.service.ts`; FE `features/projects/schemas/project.validation.ts`, `hooks/area.hooks.ts`.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:

## Temuan dan batas pembuktian Office

- Akun seed memakai username/phone, **tidak punya email**. Mengisi email contoh akan mengarang data; tabel akun utama harus menandainya tidak tersedia.
- `officeApiRouter` membatasi semua `/office/*` ke OWNER/ADMIN sebelum route child; role Fields membaca route `/fields/*`. Deklarasi beberapa route child yang mencantumkan empat role tidak membatalkan gate induk.
- Halaman Freelance saat ini memakai kontrak factory bersama Agent (`/office/hr/freelancers`), sementara endpoint legacy `/office/payments` masih ada. Tes satu tidak otomatis menguji yang lain.
- Setelah reset tanpa job/folder metadata, kesiapan project perlu operasi provisioning implementasi yang ada. Panduan ini tidak menyertakan perintah Drive atau klaim bahwa reset sendiri membuat folder eksternal siap.
- File DB dan Drive tidak selalu atomik: upload berhasil tetapi attach gagal dapat meninggalkan file sementara; hapus dokumen dapat sukses DB sementara cleanup Drive tertunda (service mencatat warning). Verifikasi konsistensi pada status akhir dengan akses dashboard/log yang sah; jangan menyatakan sukses Drive hanya dari 200 API.
- Cakupan error di atas bersumber dari kode, belum eksekusi manual. Label UI yang belum ditemukan dengan pasti ditandai perlu diverifikasi; jangan menggantinya dengan pesan perkiraan. Error validasi FE yang menahan request tidak memiliki HTTP status/body.
