# Tes manual ArchiStudio setelah reset dummy

> Untuk pelaksanaan berdua, mulai dari [MANUAL_TEST.md](MANUAL_TEST.md). Dokumen ini adalah rujukan teknis request/response, database, batas validasi, dan ID skenario ketika diperlukan.

Panduan ini berasal dari source FE/BE di workspace, bukan hasil menjalankan E2E baru. Reset belum dijalankan dan database/Drive live belum diperiksa. Jangan menganggap akun seed pasti ada di database target. Semua password diisi sendiri dan tidak disimpan ke Git.

## Persiapan dan urutan pelaksanaan

1. Hentikan seluruh instance FE, BE, storage worker, dan scheduler cleanup yang mengakses database/Drive ini. Ini mencegah worker menulis ulang data dan endpoint cleanup/cancel menyentuh file ketika Anda membersihkan Drive.
2. Cocokkan project Supabase dan root Drive. `be/.env` dibaca script melalui path tetap; environment terminal yang sudah ada mengalahkan `.env`. Koneksi memakai `DIRECT_URL` bila terisi, baru `DATABASE_URL`. Jangan menyalin URL koneksi/password ke catatan atau screenshot. Untuk Supabase pooler, ref project bisa ada di username koneksi; cocokkan host + username + database yang ditampilkan dengan Dashboard. Nama database `postgres` saja tidak cukup mengidentifikasi project.
3. Jalankan **preview read-only** di bawah. Ini bukan reset: script menampilkan target, jumlah baris, akun/role aktif, dan lima ID folder global. Bila skema berbeda, RLS publik aktif, atau registry global tidak lengkap/READY, script menolak. Periksa penyebabnya; jangan menonaktifkan policy atau mengarang ID folder.
4. Di Drive, **Anda sendiri** menghapus file dummy dan folder khusus project yang sudah tidak diperlukan. Pertahankan root `GOOGLE_DRIVE_FOLDER_ID` serta lima folder global pada tabel berikut. Folder tersebut boleh dikosongkan dari file dummy, tetapi ID foldernya harus tetap sama. Periksa ID dan akses tulis secara manual, bukan hanya nama folder. Tidak ada perintah Drive dalam deliverable ini.
5. Jalankan `--apply` di terminal interaktif, tinjau target lagi, lalu ketik persis `RESET <targetFingerprint>` yang ditampilkan. Pengetikan ini juga menyatakan aplikasi/worker/scheduler telah berhenti dan folder global masih valid. Tidak ada opsi konfirmasi otomatis/piping.
6. Pastikan keluar dengan kode 0 dan pesan `COMMIT berhasil: users utuh, lima konfigurasi folder utuh, semua tabel reset lainnya kosong.` Jalankan preview lagi untuk memastikan hasil. Bila gagal, jangan langsung menguji; baca bagian penolakan/rollback.
7. Tutup tab aplikasi lama. Bersihkan site data **khusus origin aplikasi ini** di DevTools Application/Storage, termasuk cookie dan draft lokal/sessionStorage; jangan membersihkan situs lain. Buka profil browser terpisah per role. `refresh_tokens` sudah kosong sehingga sesi lama tidak berlaku, tetapi kredensial user tetap sama.
8. Hidupkan kembali aplikasi dan worker memakai prosedur operasional yang sudah ada. Kode server tidak otomatis mengantrekan global provisioning. Pembuatan project akan mengantrekan job folder khusus project; cek sampai siap sebelum upload. Jangan menjalankan seed lama.
9. Jalankan A-01 dan C-01, lalu F-01 untuk keadaan kosong **sebelum** membuat project. Lanjutkan Office O-01–O-05 untuk project/area, lalu F-02 dan seterusnya. Tunda penggantian supervisor, penyelesaian project, dan aksi destruktif sampai laporan/pengeluaran/PDF sudah diuji. Gunakan data hasil langkah sebelumnya, bukan membuat fixture yang sama berulang.

### Cara menjalankan script (Anda sendiri)

Dari terminal VS Code pada folder `be`, dengan dependency repository sudah terpasang:

```powershell
node scripts/reset-manual-test.cjs
node scripts/reset-manual-test.cjs --apply
```

Perintah pertama hanya preview; perintah kedua baru menawarkan konfirmasi. Script menggunakan `pg` dan `dotenv` yang sudah menjadi dependency BE. Tidak perlu password baru atau instalasi paket. Tidak ada backup yang dibuat. Data user dan konfigurasi disimpan sementara di memori untuk pemeriksaan/restorasi dalam transaksi yang sama, tidak ditulis ke file.

### Folder global yang wajib dipertahankan

| Scope registry | Lokasi bawaan dari implementasi | Alasan |
|---|---|---|
| Root env (bukan baris registry) | Folder dengan ID `GOOGLE_DRIVE_FOLDER_ID` | Namespace aplikasi; harus benar-benar ada dan writable |
| `ROOT_PROJECTS` | `<root>/Projects` | Parent folder project |
| `ROOT_HR` | `<root>/HR-Payments` | Parent bukti pembayaran |
| `HR_AGENT` | `<root>/HR-Payments/Agent` | Tujuan `PAYMENT_PROOF` Agent |
| `HR_FREELANCE` | `<root>/HR-Payments/Freelance` | Tujuan `PAYMENT_PROOF` Freelance |
| `PDF_CACHE` | `<root>/_Cache-PDF` | Cache PDF |

Jika satu folder hilang, membuat folder baru dengan nama sama **tidak** mempertahankan ID. Hentikan persiapan. Operator perlu memulihkan folder asli dari Trash bila memungkinkan atau meninjau provisioning/registry dengan tooling existing `scripts/drive-folders.ts` dan `drive-folder-ensure.service.ts`. Tool existing dapat membuat/adopsi folder berdasarkan metadata `appProperties`, bukan nama saja. Panduan ini tidak menyediakan perintah untuk mengubah Drive atau registry dan script reset tidak memperbaiki ID yang sudah rusak. `READY` di DB bukan bukti bahwa folder masih hidup di Drive.

Sumber: `src/core/storage/drive-folder.constants.ts`, `drive-folder-read.service.ts`, `src/shared/storage/drive-storage-job.service.ts`, `drive-folder-ensure.service.ts`, `src/server.ts`, `src/storage-worker.ts`.

### Tabel yang dipertahankan dan dibersihkan

| Tabel/objek | Perlakuan dan alasan |
|---|---|
| `public.users` | Semua baris/kolom utuh: id, username, phone, password_hash, role, name, job_title, is_active, deleted_at, timestamp; login/profil/role berada di sini |
| `public.drive_folders` | Hanya lima baris global di atas yang dipertahankan persis; registry project dibersihkan. Pengecualian konfigurasi wajib agar upload pembayaran/PDF tetap dapat berjalan |
| `public._prisma_migrations` | Riwayat migrasi utuh |
| `auth.*`, termasuk `auth.users`/identities jika ada; schema Supabase lainnya | Tidak ditargetkan atau diubah. Source aplikasi tidak bergantung pada Supabase Auth |
| Enum `Role`, kategori, status, tipe dan konfigurasi environment | Tidak diubah; tidak ada tabel role/permission/master kategori terpisah untuk di-seed |
| Constraint, index, trigger, function, policy RLS | Tidak diubah/dinonaktifkan |
| `projects`, `areas`, `area_assignments`, `site_manager_assignments` | Kosong; buat project dan penugasan baru melalui UI |
| `daily_reports`, `report_photos`, `report_upload_sessions`, `report_upload_session_photos` | Kosong; termasuk sesi foto Supervisor |
| `site_manager_reports`, `site_manager_report_photos`, `site_manager_report_submissions` | Kosong; termasuk identitas submission/retry |
| `expenses`, `expense_proofs` | Kosong |
| `external_payees`, `payment_records`, `payment_idempotency_records` | Kosong |
| `agent_contracts`, `agent_payments`, `agent_payment_idempotency_records`, `agent_owner_notes` | Kosong |
| `drawings`, `project_documents`, `comms_entries` | Kosong |
| `stored_files`, `drive_upload_sessions`, `upload_image_results`, `pdf_artifacts` | Kosong; semua referensi file dummy dan sesi resumable dihapus dari DB |
| `drive_storage_jobs`, `runtime_leases`, `rate_limit_buckets`, `refresh_tokens` | Kosong; tidak menyisakan job pending, lock, rate-limit lama, atau sesi login lama |

Allowlist lengkap: `scripts/reset-manual-test-tables.cjs`. Source tabel: `prisma/schema.prisma` dan migrasi sampai folder/job Drive. Tidak ada reference data tambahan yang di-seed. Lima konfigurasi global dikembalikan dari baris asli di dalam transaksi yang sama; akun tidak dibuat ulang.

Reset menggunakan satu `BEGIN`/`COMMIT`, lock tabel, `TRUNCATE ... RESTART IDENTITY RESTRICT`, pemulihan konfigurasi, lalu pemeriksaan seluruh isi user dan jumlah baris. Tidak memakai `CASCADE`. ID source memakai UUID/text; tidak ditemukan sequence serial dalam migrasi, tetapi owned sequence tabel target akan di-reset jika ada. Preview menggunakan transaksi read-only terpisah dan rollback. Idempotent: pengulangan menghasilkan user + lima konfigurasi yang sama, tanpa menggandakan data.

Penolakan aman: tabel public tidak dikenal/tabel baseline hilang, partition/foreign table, RLS public, trigger `ON TRUNCATE`, trigger INSERT pada `drive_folders` yang tidak ada pada baseline, migrasi belum selesai, folder global tidak konsisten, atau FK dari luar allowlist. FK diperiksa katalog lalu PostgreSQL tetap menegakkan `TRUNCATE ... RESTRICT`; error menyebabkan rollback seluruh transaksi. Timeout lock 10 detik dan statement 60 detik saat apply. Kegagalan koneksi tidak mencetak secret. Jika koneksi terputus tepat saat COMMIT, hasil bisa ambigu: jalankan preview ulang sebelum memutuskan retry. Status folder remote tidak diperiksa script.

## Tabel akun uji

**Tidak ada field email pada model User atau seed.** Kolom email sengaja tidak diisi alamat buatan. Login memakai username atau phone. Identitas di bawah berasal dari `prisma/seed/seed-data.ts`, keberadaannya di DB **perlu diverifikasi** lewat output preview. Isi password hanya pada salinan lokal panduan, jangan commit.

| Email | Username / nomor HP seed | Role | Hak akses ringkas dari router | Password |
|---|---|---|---|---|
| Tidak tersedia pada skema | `owner` / `081199900001` | OWNER | Office, anggota, project/penugasan, laporan, finance; HR Agent/Freelance dan catatan pribadi Owner | |
| Tidak tersedia pada skema | `admin` / `081199900002` | ADMIN | Office dan pengelolaan sesuai guard endpoint; bukan HR khusus Owner | |
| Tidak tersedia pada skema | `site_manager` / `081199900003` | SITE_MANAGER | Fields Site Manager; data area kelolaan/penugasan | |
| Tidak tersedia pada skema | `supervisor` / `081199900004` | SUPERVISOR | Fields Supervisor; laporan/pengeluaran pada area penugasannya | |
| Tidak tersedia pada skema | `supervisor2` / `081199900005` | SUPERVISOR | Akun pembanding isolasi area/pengguna | |
| Tidak tersedia pada skema | `supervisor3` / `081199900006` | SUPERVISOR | Cadangan penggantian supervisor | |
| Tidak tersedia pada skema | `supervisor4` / `081199900007` | SUPERVISOR | Cadangan | |

Semua empat role ada dalam seed; belum dapat menyatakan semuanya ada/aktif di DB target. Jika preview tidak menunjukkan akun aktif untuk suatu role, catat di Temuan lalu gunakan pengelolaan anggota yang tersedia setelah login Owner. Reset tidak mengaktifkan akun nonaktif/soft-deleted dan tidak mengganti password.

## Konvensi data dan bukti

`D0`/`D` = hari ini menurut `Asia/Jakarta`, `D-1` = sehari sebelumnya; ubah placeholder menjadi tanggal ISO nyata saat uji, jangan kirim string `D0` ke API. Project utama `MT26`/area `A` dibuat O-02, status BERJALAN, start/assignment `D-1`, timezone `Asia/Jakarta`, `routineHolidays: []`. Catat `P_ID`, `A_ID`, ID akun, ID report, submission, file/session/payee yang benar dari response; semua UUID/token/waktu yang ditulis sebagai placeholder **perlu diverifikasi** saat runtime. Jangan memakai ID seed project lama setelah reset.

File uji: foto asli JPEG/PNG, HEIC/HEIF bila tersedia, PDF valid, file teks `.txt`, file kosong, serta ukuran tepat di batas dan di atas batas modul yang diuji. Batas backend init upload umum `5 * 1024 * 1024 = 5.242.880` byte, chunk route `4mb`; foto FE dapat dikompresi sebelum request sehingga ukuran file asli bukan ukuran payload. Gunakan byte aktual yang terlihat di Network, jangan menyimpulkan batas server hanya dari pemilihan file FE. Sumber `src/shared/uploads/upload.validation.ts`, `upload.route.ts`, `../fe/src/shared/lib/prepare-report-image.ts`.

## Developer Tools — ditulis sekali

1. Buka F12 → **Network** → filter **Fetch/XHR**, centang **Preserve log**; bersihkan daftar sebelum satu skenario agar replay/retry mudah dihitung. Jangan menghapus data aplikasi lagi setelah skenario mulai.
2. Pilih request → **Headers**: method, URL nyata, status, `Origin`, `Content-Type`, `X-CSRF-Token`, `Content-Range` atau `Idempotency-Key` bila skenario memakainya. Cookie autentikasi dikirim browser otomatis. Jangan menyalin nilainya ke bukti.
3. **Payload**: bedakan JSON, query string, dan chunk biner. **Response/Preview**: catat field penting dan pesan persis. Simpan screenshot yang sudah menyamarkan password, cookie, token dan data pribadi. Header autentikasi menggunakan cookie, bukan asumsi Bearer token.
4. Buka **Console** untuk error runtime; simpan teks/stack yang relevan dan langkah reproduksi. Warning tidak otomatis berarti skenario gagal; cocokkan dengan hasil UI/data.
5. Prefix API Express adalah `/api/v1`; semua path di panduan merujuk prefix ini kecuali disebut lain. `NEXT_PUBLIC_API_URL` dapat memberi origin/prefix aktual; bila relatif, Next `rewrites()` meneruskan `/api/*` ke `API_PROXY_TARGET`. Request browser tetap terlihat sebagai URL FE/proxy, bukan koneksi langsung Supabase.
6. Database dibaca/ditulis oleh server Prisma. Panggilan backend→Supabase PostgreSQL dan backend→Google Drive tidak terlihat sebagai request Drive/Supabase di browser. Periksa dashboard Supabase Table Editor/SQL read-only dan log BE/worker; cek file di Drive secara manual. Request halaman Next/RSC bukan bukti API bisnis berhasil. Untuk unduhan biner, pilih response PDF/XLSX/image; error biner masih bisa berisi JSON envelope, jangan mengharapkan JSON pada unduhan sukses.

Header umum JSON mutasi: `Content-Type: application/json`, `Origin: <origin-FE-yang-diizinkan>`, `X-CSRF-Token: <disamarkan>`, `Cookie: <disamarkan>`. GET tidak perlu CSRF; `GET /api/v1/auth/csrf` mengeluarkan token yang dipakai client pada mutasi. `as-access`, `as-refresh`, `as-csrf` memakai `HttpOnly`, `SameSite=Lax`, path `/`; produksi menambah prefix `__Host-` dan `Secure`. `withCredentials:true` ada pada Axios. Ini berasal dari `src/core/security/cookie.util.ts`, `src/shared/auth/csrf.middleware.ts`, `../fe/src/core/api/http-client.ts`.

Envelope sukses JSON: `{ "success": true, "message": "<pesan dari controller>", "data": <hasil> }`, list berpaginasi menambah `meta`. Error: `{ "success": false, "error": { "code": "<kode>", "message": "<pesan>", "fields": { "<field>": ["<pesan>"] } } }`; `fields` hanya bila tersedia. Semua contoh body fitur adalah subset field, bukan klaim seluruh respons. Sumber `src/core/http/response.helper.ts`, `error-handler.middleware.ts`.

**Tidak boleh muncul dalam response/log browser:** `passwordHash`/`password_hash`, password dalam response, JWT secret, Google client secret/refresh token, connection string DB, session URI Drive/ciphertext internal, atau isi privat pengguna/area lain. Password memang dikirim pada request login/reset-password yang sah; samarkan saat menyimpan bukti. Token CSRF memang bagian response auth; JWT akses/refresh tidak dikirim sebagai field JSON oleh controller auth saat ini, melainkan cookie HttpOnly. ID file publik aplikasi/path content yang memang DTO tidak otomatis dianggap kebocoran.

## Cek umum — rujuk C-01 sampai C-05 dari fitur

### C-01 · kritis · Validasi input dan batas

- **Target:** frontend mencegah payload tidak valid; server tetap menolak payload invalid yang dilewatkan langsung.
- **Prasyarat:** login A-01; pilih satu form fitur dan batas/pesan yang disebut di skenario tersebut.
- **Akun/input:** akun yang boleh mengakses fitur; kosong, whitespace, nilai tepat batas dan batas+1 dari schema fitur. Contoh login identifier `ab`, password `12345`.
- **Langkah:** submit contoh invalid melalui UI, periksa Network; lalu bandingkan dengan payload invalid melalui replay request yang sudah sah (CSRF/cookie tetap disamarkan). Jangan replay endpoint cleanup/cancel Drive tanpa konteks uji yang tepat.
- **Hasil di UI:** pesan field sesuai schema fitur. Login: `Masukkan nomor HP atau username.` dan `Kata sandi minimal 6 karakter.`; tetap `/login`.
- **Request:** login FE invalid tidak boleh mengirim **POST `/api/v1/auth/login`** (request bootstrap/CSRF lain tidak dihitung sebagai submit). Replay server invalid: JSON `{"identifier":"ab","password":"12345"}` + header mutasi umum.
- **Response:** FE memblokir → tidak ada response submit. Bila sampai BE → **422** `{"success":false,"error":{"code":"VALIDATION_ERROR","message":"Data yang dikirim tidak valid.","fields":{"identifier":["Masukkan nomor HP atau username minimal 3 karakter."],"password":["Kata sandi minimal 6 karakter."]}}` untuk contoh login ini; field fitur lain mengikuti schema fiturnya.
- **Data:** tidak ada perubahan transaksi/user dari validasi gagal; request login dapat menambah `rate_limit_buckets` sebelum validasi controller. Jangan menganggap seluruh DB tidak berubah karena counter operasional.
- **Hasil:** [ ] Lulus [ ] Gagal. Catatan:
- **Sumber:** `../fe/src/core/auth/auth.validation.ts`, `src/shared/auth/auth.validation.ts`, `src/core/http/validate.ts`, `rate-limit.middleware.ts`.

### C-02 · kritis · Sesi habis dan logout antar-tab

- **Target:** refresh otomatis dan pencabutan sesi tidak membuka akses privat.
- **Prasyarat:** A-01 sukses, dua tab pada profil sama; lakukan sekali pada fitur baca tanpa mutasi.
- **Akun/input:** `supervisor` atau akun nyata ekuivalen; tunggu expiry access sesuai env (default source `15m`, nilai deployment perlu diverifikasi), lalu GET ulang.
- **Langkah:** lihat satu retry refresh ketika access kedaluwarsa; logout tab satu lalu coba akses tab dua. Untuk browser tanpa cookie akses, refresh cookie saja tidak otomatis menggantikan auth pada setiap endpoint; catat urutan request nyata.
- **Hasil di UI:** refresh berhasil mempertahankan halaman; logout sukses menampilkan `Anda telah keluar dari sistem.`; sesi lokal dibersihkan dan akses privat meminta login. Teks redirect sementara tergantung guard, perlu diverifikasi.
- **Request:** GET fitur yang sedang dibuka; saat expired dapat diikuti GET `/auth/csrf`, POST `/auth/refresh`, retry GET. Logout POST `/auth/logout` tanpa payload bisnis + header umum.
- **Response:** refresh **200** `{"success":true,"message":"Sesi berhasil diperbarui.","data":{"refreshed":true,"csrfToken":"<disamarkan>"}}`; logout **200** `{"success":true,"message":"Logout berhasil.","data":{"loggedOut":true}}`. Setelah dicabut, endpoint terlindungi dapat **401 AUTHENTICATION_REQUIRED**, pesan `Anda belum login atau sesi telah berakhir.`; refresh invalid **401 REFRESH_TOKEN_INVALID**, pesan `Sesi tidak valid atau telah dicabut. Silakan login ulang.` `/auth/me` tanpa kedua cookie **401 AUTH_SESSION_MISSING**, pesan `Belum ada sesi login. Silakan masuk.` Envelope mengikuti standar di atas.
- **Data:** `refresh_tokens.token_hash` dirotasi pada refresh; logout mengisi `revoked_at`; tidak mengubah transaksi. Cookie dibersihkan. Data role sebelumnya tidak boleh muncul saat ganti akun.
- **Hasil:** [ ] Lulus [ ] Gagal. Catatan:
- **Sumber:** `auth.service.ts`, `auth.controller.ts`, `auth.middleware.ts`, `../fe/src/core/api/http-client.ts`, `../fe/src/core/auth/auth-lifecycle.ts`.

### C-03 · sedang · Koneksi putus / pemulihan

- **Target:** UI tidak menganggap data tersimpan bila respons tidak diketahui; retry tidak menggandakan transaksi.
- **Prasyarat:** form valid tersiapkan; lakukan sekali pada mutasi biasa dan sekali pada upload yang dirujuk fitur.
- **Akun/input:** akun pemilik aksi; data konkret skenario fitur.
- **Langkah:** Network → Offline sebelum submit, coba; Online lagi. Untuk koneksi putus setelah request terkirim, baca ulang daftar/detail sebelum mengulang.
- **Hasil di UI:** harus keluar dari loading atau menyediakan retry sesuai komponen; pesan jaringan spesifik perlu diverifikasi runtime, jangan menggantinya dengan pesan bisnis buatan. Input/draft sesuai perilaku fitur.
- **Request:** method/path/payload mengikuti fitur; periksa `(failed)`/cancelled dan jumlah retry. Tidak semua retry berarti submit ganda.
- **Response:** ketika browser offline tidak ada status HTTP/body server. Jika request sempat sampai dan respons hilang, hasil server **belum diketahui**; periksa DB/read-back. Jangan mencatat seolah 500 otomatis.
- **Data:** cek jumlah record berdasarkan ID/idempotency dari skenario; upload parsial boleh punya sesi operasional tetapi tidak boleh dianggap laporan/payment selesai.
- **Hasil:** [ ] Lulus [ ] Gagal. Catatan:
- **Sumber:** HTTP timeout Axios `15_000` ms dan client retry di `../fe/src/core/api/http-client.ts`; upload recovery di `../fe/src/core/api/upload-client.ts`.

### C-04 · kritis · Double submit / dua tab

- **Target:** satu aksi bisnis menghasilkan satu record; konflik nyata dilaporkan.
- **Prasyarat:** payload valid fitur dengan bukti yang sama; lakukan sekali pada laporan dan satu payment yang mendukung idempotency.
- **Akun/input:** akun pemilik aksi, ID submission/payment/key nyata hasil skenario.
- **Langkah:** klik cepat dua kali ketika submit; catat tombol pending. Ulangi dari dua tab yang sudah menyiapkan konteks sama; jangan menebak bahwa state button antar-tab tersinkron.
- **Hasil di UI:** tombol pending tidak memicu submit baru dari tab sama. Dua tab mengikuti guard/konflik fitur, tidak ada dua transaksi identik.
- **Request:** path/payload fitur; untuk payment periksa `Idempotency-Key` asli. Jangan gunakan key baru untuk menguji replay key yang sama.
- **Response:** tab yang diblok FE tidak ada request/response kedua. Respons replay/konflik mengikuti skenario laporan/payment, tidak ada satu kode universal untuk semua fitur. Key sama dengan payload beda pada endpoint pendukung → **409 IDEMPOTENCY_KEY_REUSED**, `Kunci idempotensi sudah dipakai untuk isi permintaan yang berbeda.`
- **Data:** hitung satu record bisnis dan relasi file/idempotency yang sesuai; tidak ada saldo terpotong ganda.
- **Hasil:** [ ] Lulus [ ] Gagal. Catatan:
- **Sumber:** `src/core/errors/common-errors.ts`, service idempotency payment/report terkait.

### C-05 · kritis · Hak akses / CSRF / isolasi data

- **Target:** guard server tetap berlaku walau UI/URL dimanipulasi.
- **Prasyarat:** A-01 semua role; project/area A dan B sudah dibuat bila menguji scope.
- **Akun/input:** `admin` mencoba HR Owner; `supervisor2` mencoba ID area/report milik `supervisor`.
- **Langkah:** buka URL menu yang tak berhak; inspeksi request via replay GET atau mutasi sah yang diganti ID. Uji sekali header CSRF hilang pada mutasi JSON yang memang boleh untuk akun itu. Hindari endpoint cleanup; bukan skenario pengguna biasa.
- **Hasil di UI:** menu terlarang tidak memberi akses data; pesan server tepat pada aksi yang mencapai server. Lokasi redirect/fallback mengikuti halaman, perlu diverifikasi bila tidak ditulis per fitur.
- **Request:** contoh GET `/api/v1/office/hr/agents` oleh ADMIN (query default boleh kosong); cookie akun admin. Contoh mutasi fitur tanpa `X-CSRF-Token`; gunakan origin/cookie sah.
- **Response:** HR ADMIN **403 FORBIDDEN**, `Anda tidak memiliki akses untuk melakukan aksi ini.` Header CSRF hilang **403 CSRF_INVALID**, `Verifikasi keamanan permintaan tidak valid. Muat ulang halaman.` Axios bisa mengambil CSRF baru dan mengulang sekali; rekam response pertama dan retry. Akses ID area lain mengikuti `AREA_SCOPE_FORBIDDEN`/404 yang ditetapkan fitur, jangan menuntut satu pesan untuk semua resource.
- **Data:** tidak ada transaksi baru; tidak ada hash/secret/data privat akun lain dalam response. Counter/akses log operasional boleh berubah.
- **Hasil:** [ ] Lulus [ ] Gagal. Catatan:
- **Sumber:** router Office dan HR, `auth.middleware.ts`, `csrf.middleware.ts`, katalog error, HTTP interceptor FE.

## Autentikasi

### A-01 · kritis · Login empat role, kredensial salah, logout

- **Target:** user yang dipertahankan tetap dapat masuk dengan password lama dan mendarat di workspace sesuai role.
- **Prasyarat:** reset diverifikasi; site data lama dibersihkan; akun aktif ada pada output preview.
- **Akun/input:** `owner`, `admin`, `site_manager`, `supervisor`; password masing-masing Anda isi. Login alternatif phone sesuai tabel. Worst path gunakan identifier `owner` dengan password salah yang panjangnya minimal 6, misalnya `Salah-Manual-123!` (pastikan memang bukan password akun).
- **Langkah:** buka `/login`, isi form, klik masuk; ulangi pada profil browser terpisah per role. Coba password salah; uji input pendek memakai C-01; logout memakai C-02.
- **Hasil di UI:** sukses toast `Selamat datang, <name>.`; Owner/Admin → `/office/dashboard`; SM → `/fields/site-manager/home`; SPV → `/fields/supervisor/home`. Password salah tetap login dan pesan `Nomor HP/username atau kata sandi salah.` Akun nonaktif bila memang ada → `Akun Anda sedang dinonaktifkan. Hubungi Owner atau Admin.`
- **Request:** GET `/api/v1/auth/csrf`, lalu POST `/api/v1/auth/login` dengan header mutasi umum dan `{"identifier":"owner","password":"<disamarkan>"}`. `GET /api/v1/auth/me` memverifikasi profil sesi setelahnya.
- **Response:** login **200** `{"success":true,"message":"Login berhasil.","data":{"user":{"id":"<USER_ID>","username":"owner","role":"OWNER","name":"<nama aktual>","phone":"<phone aktual>","jobTitle":"<jabatan aktual>"},"csrfToken":"<disamarkan>"}}`; cookie sesi melalui `Set-Cookie`. Salah **401 INVALID_CREDENTIALS** dengan pesan di atas; nonaktif **403 ACCOUNT_INACTIVE**. Profil **200** `{"success":true,"message":"Profil pengguna berhasil diambil.","data":{"id":"<USER_ID>","role":"OWNER","isActive":true}}` (subset).
- **Data:** login menambah `refresh_tokens` dengan hash token, bukan mengganti `users.password_hash`; login gagal tidak menambah sesi dan dapat menambah rate-limit bucket. Bila sengaja menguji rate limit, identifier limit 12/15 menit dan IP 120/15 menit; request selanjutnya **429 RATE_LIMITED**, `Terlalu banyak permintaan. Coba lagi setelah beberapa saat.` + `Retry-After`. Lakukan paling akhir agar tidak mengganggu uji utama.
- **Hasil:** [ ] Lulus [ ] Gagal. Catatan:
- **Sumber:** `src/shared/auth/*`, `src/core/http/message.constant.ts`, `rate-limit.middleware.ts`, `../fe/src/core/auth/{auth.store,auth.hooks}.ts`, `LoginFormCard.tsx`.

## Skenario seluruh fitur aplikasi

Seluruh langkah fitur ada langsung dalam file ini. Cakupan berikut adalah panduan yang akan Anda jalankan sendiri; bukan klaim fitur sudah lulus E2E.

| Kelompok fitur | Skenario |
|---|---|
| Autentikasi, role, sesi, CSRF, jaringan, double submit | A-01, C-01–C-05 |
| Anggota: daftar, pencarian, buat/edit, password, status | O-01, O-06, O-07 |
| Project: buat, edit, filter, kesiapan folder, selesai/reopen | O-02, O-03, O-18, O-19, N-01 |
| Area, penugasan SPV/SM, konflik, riwayat | O-04, O-05, O-18, O-19 |
| Drawing upload/preview/arsip; dokumen keluar Quotation/BAST/Invoice | O-08, O-UPLOAD, O-09 |
| Comms In/Out dan lampiran | O-10, F-16 |
| Dashboard, laporan SPV/SM Office, PDF harian/rentang/bulanan | O-11, O-12 |
| Agent/Freelance, kontrak, cicilan, bukti, cancel, catatan Owner | O-13–O-16 |
| Finance Office, bukti, rekap, ekspor | O-17 |
| Home/project Fields, scope, data kosong | F-01, F-02, F-15, N-01 |
| SPV: kewajiban, WORK/NO_WORK, upload, cutoff, validasi, retry/duplikat | F-03–F-06, F-14 |
| SPV: riwayat/detail/foto dan pembaca SM/PDF | F-07 |
| SPV: catat pengeluaran multi-bukti/detail, batas/scope | F-08, F-09 |
| SM: finance/filter/XLSX | F-10 |
| SM: weekly/urgent, kewajiban, riwayat/detail/PDF, retry/konflik | F-11–F-14 |
| Fields: baca Drawing/Comms, preview dan akses file langsung | F-16 |
| Profil, bantuan, drawer/menu akun dan navigasi empat role | F-17, F-18, N-01 |

Urutan efisien: A-01 → F-01 (sebelum project) → O-01–O-07 → O-02/O-04/O-05 bila belum dikerjakan → O-08–O-10 → F-02–F-14 → F-16–F-18 → O-11–O-17 → O-19/N-01 → O-18/F-15 terakhir. Skenario yang sudah dikerjakan tidak perlu diulang; C-01–C-05 dirujuk sesuai fitur. O-19 mengubah nama tanpa mengubah kode/tanggal agar fixture laporan tetap sah. Jika kewajiban weekly belum tersedia pada tanggal nyata, tandai belum diuji dan jalankan saat syaratnya terpenuhi.

## Office — Owner dan Admin

Sumber akun: `prisma/seed/seed-data.ts`. Akun contoh di bawah adalah **username**, bukan email. Repo tidak menyediakan email pada akun aplikasi. Keberadaan/keaktifan akun seed dalam DB aktual perlu diverifikasi; reset mempertahankan akun aktual, bukan membuat ulang akun seed. Password diisi sendiri, tidak dicantumkan di sini.

Gunakan `D0` = tanggal bisnis hari tes di `Asia/Jakarta`; `D1` = sehari sebelum D0. Semua contoh tanggal literal berikut memakai substitusi D0/D1 menjadi `YYYY-MM-DD` saat eksekusi (contoh hanya jika cocok: D0 `2026-12-23`, D1 `2026-12-22`). Simpan ID nyata sebagai `P_ID`, `A_ID`, `U_ID`, `AGENT_ID`, `PAYMENT_ID`, `FILE_ID`; nilai ID bukan string literal untuk dikirim. Buat project `MT26` dan area `A` sekali, lalu gunakan untuk tes Fields dan kembali ke skenario Office setelah Fields selesai. Jangan selesaikan project atau ganti supervisor sebelum skenario laporan selesai.

Semua path request dalam bagian ini relatif terhadap base API aktual yang berakhiran `/api/v1` (lihat konfigurasi FE dan Network). Mutasi JSON: `Content-Type: application/json`, `X-CSRF-Token: <disamarkan>`, cookie autentikasi `<disamarkan>` yang dikirim browser. GET memakai cookie; header dan mekanisme lengkap merujuk bagian DevTools di MANUAL_TEST.md. Cookie produksi berawalan `__Host-`; jangan menyalin nilainya ke catatan. Contoh response menampilkan field penting saja, bukan daftar lengkap. `fields` error validasi merupakan pemetaan field ke array pesan, bukan `errors` di top level (`src/core/http/error-handler.middleware.ts`).

### O-01 — kritis — daftar anggota dan pembatasan role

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

### O-02 — kritis — project pertama dan kesiapan folder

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

### O-03 — sedang — validasi, duplikat, dan persaingan kode project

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

### O-04 — kritis — area dan penugasan awal Supervisor/Site Manager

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

### O-05 — kritis — penugasan konflik dan isolasi area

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

### O-06 — sedang — CRUD anggota uji dan validasi batas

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

### O-07 — kritis — reset sandi dan status pada akun uji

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

### O-08 — kritis — Drawing, preview, arsip, dan upload ditolak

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

### O-UPLOAD — kritis — kontrak Network bersama untuk upload Office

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

### O-09 — kritis — dokumen keluar khusus Owner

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

### O-10 — sedang — Comms In/Out dengan attachment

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

### O-11 — kritis — membaca laporan dan dashboard setelah tes Fields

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

### O-12 — kritis — PDF harian/rentang/bulanan dan kondisi belum lengkap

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

### O-13 — kritis — kontrak Agent dan cicilan berbukti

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

### O-14 — kritis — kontrak terkunci, melebihi saldo, dan concurrent payment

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

### O-15 — kritis — pembatalan cicilan dan catatan privat Owner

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

### O-16 — sedang — Freelance hanya perbedaan kontrak yang relevan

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

### O-17 — sedang — rekap pengeluaran dan export Office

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

### O-18 — kritis — pergantian Supervisor, penutupan dan buka kembali project (terakhir)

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

### Temuan dan batas pembuktian Office

- Akun seed memakai username/phone, **tidak punya email**. Mengisi email contoh akan mengarang data; tabel akun utama harus menandainya tidak tersedia.
- `officeApiRouter` membatasi semua `/office/*` ke OWNER/ADMIN sebelum route child; role Fields membaca route `/fields/*`. Deklarasi beberapa route child yang mencantumkan empat role tidak membatalkan gate induk.
- Halaman Freelance saat ini memakai kontrak factory bersama Agent (`/office/hr/freelancers`), sementara endpoint legacy `/office/payments` masih ada. Tes satu tidak otomatis menguji yang lain.
- Setelah reset tanpa job/folder metadata, kesiapan project perlu operasi provisioning implementasi yang ada. Panduan ini tidak menyertakan perintah Drive atau klaim bahwa reset sendiri membuat folder eksternal siap.
- File DB dan Drive tidak selalu atomik: upload berhasil tetapi attach gagal dapat meninggalkan file sementara; hapus dokumen dapat sukses DB sementara cleanup Drive tertunda (service mencatat warning). Verifikasi konsistensi pada status akhir dengan akses dashboard/log yang sah; jangan menyatakan sukses Drive hanya dari 200 API.
- Cakupan error di atas bersumber dari kode, belum eksekusi manual. Label UI yang belum ditemukan dengan pasti ditandai perlu diverifikasi; jangan menggantinya dengan pesan perkiraan. Error validasi FE yang menahan request tidak memiliki HTTP status/body.


## Fields — Supervisor dan Site Manager

Bagian ini melanjutkan `MANUAL_TEST.md` dan skenario Office. Gunakan `P_ID` untuk project **MT26**, `A_ID` untuk area A milik `supervisor`, dan `B_ID` untuk area B milik `supervisor2` bila disiapkan. Penugasan Supervisor mulai **D-1**; penugasan `site_manager` mencakup area A. **D0** adalah tanggal hari ini dalam WIB, **D-1** sehari sebelumnya, **W** hari Senin dari minggu yang memuat tanggal pengeluaran. Semua UUID, timestamp, tanggal, host, token, ukuran file aktual, dan identitas sesi bertanda huruf kapital adalah **perlu diverifikasi/diganti dari hasil runtime**, bukan nilai literal untuk dikirim. Seed menyediakan username, bukan email; gunakan akun yang benar-benar masih ada setelah reset.

Semua path request di bawah relatif terhadap base API aktual, default `/api/v1` (`fe/src/core/api/http-client.ts`, mount `be/src/workspaces/router.ts`). Header mutasi: `Content-Type: application/json`, cookie sesi `[DISAMARKAN]` yang dikirim otomatis, dan `X-CSRF-Token: [DISAMARKAN]`. GET memakai cookie yang sama. Respons JSON ditulis sebagai **cuplikan field penting**, bukan seluruh body. Biner upload memakai header khusus yang dijelaskan di F-03. Kontrol umum sesi, jaringan, validasi, dan double submit mengikuti bagian cek umum panduan utama; jangan mengulang untuk setiap form.

Tidak ada request langsung browser ke Supabase dalam alur ini. Browser memanggil Express; Prisma/SQL dan panggilan Drive berlangsung di server. Cocokkan mutasi pada dashboard database dan log server. Nama file akhir/ID Drive hanya dipastikan dari `stored_files` dan folder Drive yang sesuai; jangan menganggap nama lokal dipertahankan verbatim. Tidak boleh ada hash kata sandi, credential database, OAuth refresh token, URI sesi Drive terenkripsi/dekripsi, atau data pengguna di luar cakupan pada body respons.

### F-01 — Kritis — Keadaan kosong sesudah reset

- **Target:** akun tetap masuk; Fields menangani ketiadaan penugasan tanpa error server.
- **Prasyarat:** reset selesai; jalankan sebelum skenario Office membuat project/assignment.
- **Akun/input:** username `supervisor`, lalu `site_manager`; email tidak tersedia di seed; password isi sendiri di panduan utama.
- **Langkah:** masuk; buka `/fields/supervisor/home`, `/fields/supervisor/finance`, `/fields/supervisor/finance/new`, `/fields/supervisor/reports`; ganti akun dan buka `/fields/site-manager/reports`.
- **Hasil di UI:** form pengeluaran baru menampilkan **“Tidak ada penugasan aktif”** dan **“Pengeluaran baru memerlukan area aktif pada project yang berjalan. Riwayat tetap tersedia di halaman keuangan.”**; keuangan menampilkan **“Tidak ada penugasan aktif. Anda tetap dapat membaca riwayat pengeluaran.”**; kewajiban Supervisor kosong: **“Tidak ada laporan yang perlu ditindaklanjuti”**; SM kosong: **“Tidak ada kewajiban pada pilihan ini”**. Teks beranda lain perlu dicatat saat runtime.
- **Request di DevTools:** `GET /fields/supervisor/home`, `GET /fields/supervisor/expenses/context`, `GET /fields/supervisor/reports/my-obligations?...`, `GET /fields/site-manager/reports/obligations`; header GET umum, tanpa payload.
- **Response di DevTools:** 200. Contoh parsial konteks `{ "success": true, "message": "Konteks keuangan berhasil diambil.", "data": { "active": null } }`; kewajiban SM `{ "success": true, "message": "Kewajiban laporan mingguan berhasil diambil.", "data": { "items": [] } }`. Periksa daftar kosong tidak berubah menjadi 500.
- **Data:** tidak ada project/area/expense/report baru; login sendiri dapat menambah `refresh_tokens` dan rate-limit state, sehingga database tidak akan tetap hanya users setelah aplikasi dipakai.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/workspaces/fields/supervisor/home/home.controller.ts`; `src/shared/finance/expense.controller.ts`; FE `SupervisorExpenseNewPage.tsx`, `SupervisorFinancePage.tsx`, `SupervisorReportObligationsContent.tsx`, `SiteManagerObligationList.tsx`.

### F-02 — Kritis — Konteks penugasan, project, dan kewajiban tertua

- **Target:** project/area yang disiapkan Office tampil kepada aktor yang ditugaskan; laporan dimulai dari tanggal tertua.
- **Prasyarat:** Office O-02/O-04 menyiapkan P_ID/A_ID, assignment mulai D-1, `routineHolidays: []`, project dapat dipakai setelah folder READY.
- **Akun/input:** `supervisor`, area A, tanggal D-1; `site_manager` untuk pemeriksaan project kelolaan.
- **Langkah:** Supervisor buka beranda, `/fields/supervisor/projects`, detail P_ID, daftar kewajiban. Pilih kewajiban A tanggal D-1. SM buka `/fields/site-manager/home` dan project kelolaan.
- **Hasil di UI:** link **“Buat Laporan”** menuju `/fields/supervisor/reports/new?areaId=A_ID&date=D-1`. Kewajiban berikutnya terkunci bila tanggal lebih tua belum terkirim; kartu dapat menampilkan **“Selesaikan laporan sebelumnya terlebih dahulu”** atau teks tanggal dari data. Detail proyek/area sama dengan Office. Jangan menganggap `supervisor2` melihat area A sebagai miliknya.
- **Request di DevTools:** GET `/fields/supervisor/home`, `/fields/supervisor/projects`, `/fields/supervisor/projects/P_ID`, `/fields/supervisor/reports/my-areas-status`, `/fields/supervisor/reports/my-obligations?status=ALL&page=1&pageSize=10`; SM GET `/fields/site-manager/projects/managed?page=1&pageSize=20` sesuai UI runtime.
- **Response di DevTools:** 200, envelope `success:true`; kewajiban memakai `data` array + `meta`, field item seperti `areaId`, `reportDate`, `canCreate`, `requiredReportDate` bergantung hasil kalkulasi. Beranda Supervisor message **“Beranda Supervisor berhasil diambil.”**; project kelolaan message **“Project kelolaan.”**.
- **Data:** read-only; `area_assignments` dan `site_manager_assignments` menjadi sumber scope; tidak menambah `daily_reports` hanya karena editor dibuka.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/workspaces/fields/supervisor/reports/report-obligation.service.ts`; `src/shared/reporting/report-submission.policy.ts`; `src/workspaces/fields/site-manager/home/manager-home.controller.ts`; FE `ReportObligationCard.tsx`.

### F-03 — Kritis — Happy path laporan WORK dengan upload nyata

- **Target:** satu laporan tersimpan bersama foto milik sesi/akun yang benar; hasil dapat dibaca kembali.
- **Prasyarat:** F-02, A tanggal D-1 adalah kewajiban paling awal; siapkan `manual-a.jpg` valid sekitar 100 KiB. ID sesi **RS_ID**, sesi file **US_ID**, file **F_ID**, laporan **R_ID** berasal dari respons.
- **Akun/input:** `supervisor`; Ada Pekerjaan; progres `Pemasangan rangka plafon area A selesai 20 persen.`; kendala `Tidak ada`; rencana `Melanjutkan pemasangan rangka plafon.`; cuaca `CERAH`; pekerja `5`; caption `Kondisi area A sebelum finishing`.
- **Langkah:** isi tiga tahap editor, pilih foto, tinjau, buka **“Kirim laporan ini sekarang?”**, klik **“Kirim laporan”** sekali. Kembali melalui **“Kembali ke Daftar Laporan”**, buka detail R_ID.
- **Hasil di UI:** overlay **“Laporan Terkirim”**; daftar `/fields/supervisor/reports`, detail `/fields/supervisor/reports/R_ID` memuat isi/foto. D-1 dicatat terlambat jika sudah lewat batas D-1 pukul 17.00 WIB; dialog menampilkan **“Batas waktu pukul 17.00 sudah terlewati. Laporan ini akan dicatat terlambat.”**.
- **Request di DevTools:** (a) `POST /fields/supervisor/reports/upload-sessions` payload `{ "areaId":"A_ID", "reportDate":"D-1" }`; (b) `POST /uploads/sessions` payload `{ "reportSessionId":"RS_ID", "areaId":"A_ID", "reportDate":"D-1", "photoOrder":1, "file":{ "fileName":"manual-a.jpg", "contentType":"image/jpeg", "fileSizeBytes":102400 } }` — ukuran/nama aktual hasil persiapan FE perlu diverifikasi; (c) `PUT /uploads/sessions/US_ID/chunks`, `Content-Type: application/octet-stream`, `Content-Range: bytes 0-102399/102400` jika ukuran aktual tepat 102400, body biner; (d) `POST /uploads/sessions/US_ID/complete`; (e) `POST /fields/supervisor/reports/submit` payload `{ "sessionId":"RS_ID", "areaId":"A_ID", "reportDate":"D-1", "reportType":"WORK", "progressText":"Pemasangan rangka plafon area A selesai 20 persen.", "obstaclesText":"Tidak ada", "tomorrowPlanText":"Melanjutkan pemasangan rangka plafon.", "weather":"CERAH", "workerCount":5, "photos":[{ "storedFileId":"F_ID", "caption":"Kondisi area A sebelum finishing", "sortOrder":0, "takenAt":null }] }`. FE dapat mengisi `takenAt` dari EXIF; cocokkan payload aktual. Semua mutasi menyertakan CSRF dan cookie umum.
- **Response di DevTools:** sesi laporan 201 `{ "success":true, "message":"Data berhasil dibuat.", "data":{ "sessionId":"RS_ID", "expiresAt":"ISO_RUNTIME" } }`; sesi file 201 `data` memuat `storedFileId`, `uploadSessionId`, `chunkSizeBytes`, `expiresAt`, `fileName`, `contentType`, `fileSizeBytes`; chunk/complete 200 message **“Data berhasil diperbarui.”**, detail status field perlu diverifikasi; submit 201 `{ "success":true, "message":"Laporan harian berhasil dikirim.", "data":{ "id":"R_ID", "reportType":"WORK", "status":"SUBMITTED", "isLate":true } }`. GET detail 200 **“Data berhasil diambil.”**.
- **Data:** `daily_reports` satu baris `(area_id,report_date)` unik; `report_number` berbentuk `LH/MT26/KODEAREA/YYYYMMDD`; `submitted_at`, `is_late`, `signed_by_name/title` ditetapkan server; `report_photos` menghubungkan R_ID/F_ID; `report_upload_sessions` terselesaikan, file sesi menjadi attached; `stored_files` READY dan referensi Drive terisi; file fisik di Drive dapat dilihat manual. Drive HTTP tidak terlihat sebagai request browser langsung.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/workspaces/fields/supervisor/reports/report.controller.ts`, `report-direct.service.ts`; `src/shared/reporting/report.validation.ts`, `report.helper.ts`; `src/shared/uploads/upload.route.ts`, `upload.validation.ts`, `upload.type.ts`; FE `supervisor-report.api.ts`, `SupervisorDailyReportEditor.tsx`, `ReportConfirmations.tsx`, `shared/components/reports/ReportSuccessOverlay.tsx`.

### F-04 — Kritis — Hari tanpa pekerjaan dan batas waktu hari ini

- **Target:** NO_WORK tetap memerlukan alasan/foto; waktu server menentukan keterlambatan.
- **Prasyarat:** F-03 berhasil sehingga kewajiban berikutnya D0. Lakukan pada hari yang sama; bila hari berganti pilih tanggal tertua yang ditawarkan API.
- **Akun/input:** `supervisor`, A, D0, NO_WORK, alasan `Hujan deras sehingga pekerjaan dihentikan.`, foto `manual-hujan.jpg` valid.
- **Langkah:** pilih **“Tidak Ada Pekerjaan”**, isi alasan, satu foto, konfirmasi dan kirim. Catat waktu server saat submit; jangan mengubah clock database/server.
- **Hasil di UI:** dialog menampilkan jenis **“Tidak Ada Pekerjaan”** dan jumlah foto; sukses **“Laporan Terkirim”**. Sebelum batas 17.00 dialog menyebut **“Batas pukul 17.00 belum terlewati. Status akhir mengikuti waktu yang dicatat server.”**; sesudah batas gunakan teks F-03. Uji tepat sekitar batas hanya bila waktu nyata memungkinkan, kalau tidak tandai belum diuji.
- **Request di DevTools:** rangkaian upload sama F-03 untuk D0; final `POST /fields/supervisor/reports/submit` dengan `reportType:"NO_WORK"`, `noWorkReason` di atas, `photos:[{storedFileId:F2_ID,caption:"Kondisi hujan",sortOrder:0}]`, `sessionId`, `areaId`, `reportDate`; field WORK mengikuti payload FE aktual.
- **Response di DevTools:** 201 `message:"Laporan harian berhasil dikirim."`, `data.reportType:"NO_WORK"`, `data.noWorkReason`, `data.isLate` mengikuti server (bukan nilai yang dipilih klien); sesi/unggah status F-03.
- **Data:** satu `daily_reports` baru untuk D0 + `report_photos`, file READY; `is_late` mengacu WIB dan pukul 17, walaupun project timezone berbeda. Jangan membuat dua laporan untuk area/tanggal sama untuk mengejar dua sisi cutoff.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/core/time/business-date.ts`; `src/shared/reporting/report.helper.ts`; `report-direct.service.ts`; FE `NoWorkReportFields.tsx`, `report.schema.ts`, `ReportConfirmations.tsx`.

### F-05 — Kritis — Worst/edge validasi report dan upload sebelum request

- **Target:** input tidak lengkap/terlalu besar ditolak lokal sebelum submit/upload.
- **Prasyarat:** kewajiban terbuka lain pada A/tanggal berikutnya atau area uji tambahan; jangan mengubah laporan F-03/F-04. Rujuk cek umum validasi.
- **Akun/input:** `supervisor`; progres `ab`, caption 251 karakter, tanpa foto, 16 foto; `manual.txt`; HEIC/HEIF >5×1024×1024 byte. JPEG/PNG besar boleh melalui persiapan/kompresi; jangan menganggap semua source >5 MiB ditolak langsung.
- **Langkah:** uji variasi pada tahap terkait, masing-masing kembali ke input valid sebelum variasi berikutnya; tinjau Network saat lanjut/kirim.
- **Hasil di UI:** progres **“Isi progres pekerjaan minimal 3 karakter.”**; tanpa foto tahap lanjut **“Pilih minimal 1 dan maksimal 15 foto sebelum melanjutkan.”**; pilihan 16 foto **“Jumlah foto laporan harus antara 1 sampai 15 foto.”**; `manual.txt` **“Format \"manual.txt\" tidak didukung. Gunakan JPG, PNG, atau HEIC.”**; HEIC/HEIF besar **“Foto HEIC/HEIF maksimal 5 MiB. Pilih foto yang lebih kecil.”**. Caption >250 ditangani schema/input; teks runtime perlu diverifikasi karena schema hanya menetapkan max tanpa pesan kustom.
- **Request di DevTools:** aksi yang ditolak FE tidak boleh mengirim `POST /fields/supervisor/reports/submit`; file yang ditolak pemilihan tidak boleh membuka sesi file `/uploads/sessions`. GET context/prefetch tetap boleh terjadi.
- **Response di DevTools:** **tidak ada status/body** untuk request yang tidak terkirim. Jika validasi dilewati dengan payload invalid pada replay manual, 422 `{ "success":false,"error":{"code":"VALIDATION_ERROR","message":"Data yang dikirim tidak valid.","fields":{...}} }`; field tepat mengikuti pelanggaran dan perlu dicocokkan.
- **Data:** tidak ada laporan/file baru akibat input yang ditolak; sesi dari percobaan valid sebelumnya dibedakan berdasarkan ID.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** FE `features/reports/schemas/report.schema.ts`, `photo-queue.schema.ts`, `SupervisorDailyReportEditor.tsx`; BE `report.validation.ts`, `core/http/error-handler.middleware.ts`.

### F-06 — Kritis — Worst urutan tanggal, duplikat, dan sesi milik aktor lain

- **Target:** backend tetap menegakkan urutan/scope/idempotensi ketika request yang sudah ditangkap diubah; hanya pada data dummy uji.
- **Prasyarat:** simpan payload F-03; untuk urutan gunakan area lain dengan kewajiban tertua belum terkirim. Untuk ID/sesi gunakan nilai benar dari akun uji sendiri, bukan UUID rekaan.
- **Akun/input:** `supervisor` dan `supervisor2`; replay melalui DevTools dengan sesi/CSRF milik akun aktif. Jangan menyalin cookie antar akun.
- **Langkah:** (a) ulangi payload submit F-03 yang sama sebagai `supervisor`; (b) pada area uji lain coba tanggal valid lebih baru daripada kewajiban tertua; (c) sebagai `supervisor2` buka detail R_ID dari F-03, kemudian coba menginisialisasi sesi pada A. Request replay bypass UI adalah pemeriksaan backend, bukan langkah normal aplikasi.
- **Hasil di UI:** pengulangan tidak menambah kartu duplikat; detail dari akun lain tidak boleh menampilkan isi/foto. Teks penolakan yang ditampilkan UI tergantung komponen penanganan; error Network di bawah adalah acuan persis.
- **Request di DevTools:** (a/b) `POST /fields/supervisor/reports/submit`, JSON F-03; (c) `GET /fields/supervisor/reports/R_ID` dan `POST /fields/supervisor/reports/upload-sessions` `{areaId:A_ID,reportDate:D0}`. Scope/future/urutan dapat menolak sebelum file diperiksa; jangan menebak satu error untuk semua variasi.
- **Response di DevTools:** (a) 201 sukses mengembalikan laporan terdahulu jika tanggal/owner sama; bukan jaminan 409 untuk retry identik. (b) 409 `error.code:"PREVIOUS_REPORT_REQUIRED"`, message **“Selesaikan laporan tanggal TANGGAL_TERTUA terlebih dahulu.”** (atau **“Tidak ada kewajiban laporan untuk tanggal tersebut.”** bila tidak ada kewajiban). (c) detail R_ID 404 `RESOURCE_NOT_FOUND`, **“Data tidak ditemukan.”**, karena query dibatasi supervisor ID. Status inisialisasi scope perlu diverifikasi dari jalur runtime, tidak diasumsikan sama dengan detail. Bila memakai foto READY sesi lain pada submit valid: 400 `INVALID_FILE_REFERENCE`, **“Referensi file tidak valid atau bukan milik sesi/entitas ini.”**.
- **Data:** jumlah laporan F-03 tetap satu; penolakan tidak membuat report_photo/file reference lintas akun.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `report-direct.service.ts`, `src/shared/reporting/report-read.service.ts`, `report-submission.policy.ts`, `report-upload-session.service.ts`; `src/core/errors/common-errors.ts`, `domain-errors.ts`.

### F-07 — Sedang — Riwayat/report detail, gambar, dan scope role

- **Target:** data laporan konsisten di riwayat Supervisor dan pembaca Site Manager.
- **Prasyarat:** F-03/F-04, Site Manager punya assignment A yang masih aktif; file Drive masih tersedia.
- **Akun/input:** `supervisor`, kemudian `site_manager`; pencarian kode `MT26`, filter WORK/NO_WORK dan rentang D-1..D0.
- **Langkah:** buka riwayat Supervisor dan detail R_ID, perbesar foto. SM buka `/fields/site-manager/supervisor-reports`, filter project/area, buka R_ID dan unduh PDF. Coba daftar Supervisor memakai akun SM sebagai uji role.
- **Hasil di UI:** detail SM `/fields/site-manager/supervisor-reports/R_ID` memuat **“ISI LAPORAN”**, **“Pekerjaan hari ini”** atau **“Alasan tidak ada pekerjaan”**; status **“Terkirim terlambat”** atau **“Tepat waktu”**; dokumentasi bisa dibuka **“Ukuran penuh”**. Hasil pencarian kosong di Supervisor: **“Tidak ada laporan yang cocok”**. Daftar dan jumlah foto sesuai submit; route Supervisor tidak boleh dianggap bisa diakses SM meski inner route menyebut role lain, karena router parent menolak.
- **Request di DevTools:** GET `/fields/supervisor/reports?search=MT26&...`, `/fields/supervisor/reports/R_ID`; SM GET `/fields/site-manager/supervisor-reports?projectId=P_ID&...`, `/fields/site-manager/supervisor-reports/R_ID`, `/fields/site-manager/supervisor-reports/R_ID/pdf`; gambar GET `/files/F_ID/content?variant=thumb`/`full` sesuai aksi. Payload tidak ada.
- **Response di DevTools:** daftar/detail 200 `message:"Data berhasil diambil."`; list `data`, `meta`, optional `tabCounts`; detail `photos`, isi dan identitas report; PDF 200 `Content-Type:application/pdf`, `Content-Disposition:attachment; filename="NAMA_RUNTIME"`, `Cache-Control:private, no-store` — body biner, bukan JSON. Role SM → `/fields/supervisor/reports` 403 `{success:false,error:{code:"FORBIDDEN",message:"Anda tidak memiliki akses untuk melakukan aksi ini."}}`.
- **Data:** read-only report; server dapat membuat cache `pdf_artifacts`/lease dan file PDF Drive sesuai jalur render, bukan laporan harian baru. Drive dan SQL tidak muncul langsung di Network browser; cek server/dashboard.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/workspaces/fields/supervisor/supervisor.router.ts`; `src/workspaces/fields/site-manager/supervisor-reports/*`; FE `SupervisorHistoryResults.tsx`, `ManagerSupervisorInformation.tsx`, `ManagerSupervisorNarrative.tsx`, `ManagerSupervisorPhotos.tsx`.

### F-08 — Kritis — Happy path pengeluaran Supervisor dengan dua bukti

- **Target:** nominal rupiah dan urutan banyak bukti tersimpan sebagai satu transaksi.
- **Prasyarat:** penugasan A aktif pada D0 dan project berjalan; siapkan dua JPEG/PNG bukti valid; UUID **E_ID** dibuat FE, F3_ID/F4_ID berasal sesi upload.
- **Akun/input:** `supervisor`; kategori MEAL; tanggal D0; nominal `60000`; keterangan `Konsumsi lima pekerja area A.`; foto bukti `nota-1.jpg`, `nota-2.jpg`.
- **Langkah:** `/fields/supervisor/finance/new`, isi form, pilih dua foto, tinjau **“Simpan pengeluaran ini?”**, klik **“Unggah & Simpan”**, buka transaksi pada riwayat.
- **Hasil di UI:** **“Pengeluaran Tersimpan”**, **“Catatan pengeluaran dan bukti foto sudah tersimpan.”**, kemudian riwayat keuangan; detail `/fields/supervisor/finance/E_ID` memuat Rp60.000 dan dua bukti yang dapat dilihat. Format nominal spasi/pemisah mengikuti renderer runtime.
- **Request di DevTools:** untuk tiap bukti POST `/uploads/sessions` `{purpose:"expense-proof",areaId:A_ID,projectId:P_ID,expenseId:E_ID,expenseDate:D0,file:{fileName:"nota-1.jpg",contentType:"image/jpeg",fileSizeBytes:UKURAN_AKTUAL}}`; chunk/complete F-03; final POST `/fields/supervisor/expenses` `{ "expenseId":"E_ID", "projectId":"P_ID", "areaId":"A_ID", "category":"MEAL", "expenseDate":"D0", "amount":60000, "description":"Konsumsi lima pekerja area A.", "proofStoredFileId":"F3_ID", "proofStoredFileIds":["F3_ID","F4_ID"] }`; detail GET `/fields/supervisor/expenses/E_ID`.
- **Response di DevTools:** create 201 `{success:true,message:"Pengeluaran berhasil dicatat.",data:{id:"E_ID",amount:"60000",proofStoredFileId:"F3_ID",proofPhotos:[{storedFileId:"F3_ID",sortOrder:0},{storedFileId:"F4_ID",sortOrder:1}]}}` (cuplikan); detail 200 **“Detail pengeluaran berhasil diambil.”**, metadata foto dapat ditambahkan. `amount` respons string untuk BigInt, payload number.
- **Data:** `expenses.id=E_ID`, `amount=60000`, `supervisor_id` aktor, `expense_date=D0`; dua `expense_proofs` urutan 0/1; bukti pertama sama `expenses.proof_stored_file_id`; dua stored_files READY, file fisik bukti di Drive. Bukan dua transaksi karena ada dua foto.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/shared/finance/expense.validation.ts`, `expense.service.ts`, `expense.repository.ts`; FE `expense.api.ts`, `use-expense-form.ts`, `ExpenseSubmissionDialog.tsx`.

### F-09 — Kritis — Worst/edge pengeluaran: batas dan scope

- **Target:** input nol/desimal/future dan bukti duplikat/asing ditolak; akun lain tidak membaca transaksi E_ID.
- **Prasyarat:** F-08; form baru dengan konteks aktif. Rujuk validasi umum untuk input lain dan jaringan/double submit pada F-08.
- **Akun/input:** `supervisor`, nominal `0`, `1.5`, tanggal D0+1, keterangan kosong, 11 foto; kemudian `supervisor2` detail E_ID.
- **Langkah:** coba variasi input satu per satu; cek Network. Untuk uji backend replay payload valid dengan `proofStoredFileIds:[F3_ID,F3_ID]`; tidak perlu membuat foto palsu/merusak Drive.
- **Hasil di UI:** nominal string yang bukan digit bulat **“Masukkan nominal rupiah bulat positif.”**; nol **“Nominal harus berupa rupiah bulat positif.”**; future **“Tanggal pengeluaran tidak boleh melewati hari ini (WIB).”**; kosong **“Keterangan wajib diisi.”**. Detail pengguna lain harus tidak mengungkap isi/foto; teks pembungkus UI dicatat runtime.
- **Request di DevTools:** submit yang ditolak FE tidak mengirim POST `/fields/supervisor/expenses`; batas 11 bukti tidak boleh menghasilkan sebelas attachment dalam satu transaksi (pesan picker perlu diverifikasi). Replay invalid duplicate ke endpoint create; akun lain GET `/fields/supervisor/expenses/E_ID`.
- **Response di DevTools:** FE invalid tidak ada status/body submit; duplicate array 422 `VALIDATION_ERROR`, `error.fields.proofStoredFileIds` memuat **“Bukti foto tidak boleh duplikat.”**; akun `supervisor2` detail 404 `{success:false,error:{code:"RESOURCE_NOT_FOUND",message:"Data tidak ditemukan."}}`.
- **Data:** E_ID tetap satu; tidak ada proof duplikat; input gagal tidak menambah `expenses`; file yang sudah terunggah dari percobaan valid bisa ada tanpa expense sampai retry/maintenance, jangan salah anggap rollback DB otomatis menghapus Drive.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/shared/finance/expense.validation.ts`, `expense.service.ts`; FE `expense.schema.ts`, `ExpenseProofPicker.tsx`.

### F-10 — Sedang — Keuangan SM, filter area/kategori dan XLSX

- **Target:** satu pengeluaran Supervisor muncul pada scope SM yang mengelola A; ringkasan dan XLSX konsisten.
- **Prasyarat:** F-08, assignment SM A mencakup tanggal pengeluaran; tidak ada transaksi lain dengan filter sama.
- **Akun/input:** `site_manager`, P_ID, A_ID, minggu W yang memuat D0, kategori MEAL; expected data uji 1 transaksi/2 foto/Rp60.000.
- **Langkah:** `/fields/site-manager/finance`, pilih project/periode/area/kategori; buka bukti; unduh Excel; lalu pilih filter kategori tanpa transaksi untuk empty state.
- **Hasil di UI:** total, jumlah transaksi, jumlah foto konsisten; file Excel terbuka tanpa corruption dan baris/total/caption tidak silang area. Teks empty state keuangan SM perlu diverifikasi dari runtime; jangan mengambil teks empty report untuk fitur ini.
- **Request di DevTools:** GET `/fields/site-manager/expenses/context?weekStart=W`; `/fields/site-manager/expenses?projectId=P_ID&areaId=A_ID&category=MEAL&dateFrom=W&dateTo=W+6&page=1&pageSize=20`; `/fields/site-manager/expenses/weekly-summary?projectId=P_ID&weekStart=W&areaId=A_ID&category=MEAL&page=1`; `/fields/site-manager/expenses/export.xlsx?...` dengan scope yang sama.
- **Response di DevTools:** context 200 message **“Konteks keuangan SM.”**; summary 200 **“Ringkasan keuangan SM.”**, data mencakup totalAmount, transactionCount, proofPhotoCount dan areaBreakdown (field total aktual cocokkan source `manager-expense.service.ts`); list 200 **“Data pengeluaran berhasil diambil.”**; XLSX 200 `Content-Type:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition:attachment; filename="pengeluaran-sm-W.xlsx"`, `Cache-Control:private, no-store`, body biner. Jangan mengasumsikan JSON sukses untuk ekspor. Nominal >presisi Excel memberi 422 `EXPENSE_EXPORT_PRECISION`, **“Nominal melampaui presisi angka Excel. Persempit cakupan ekspor.”** bila fixture runtime memang mencapai batas; tidak perlu membuat data besar hanya untuk cek ini.
- **Data:** read-only expense/proofs; XLSX dibentuk server, tidak membuat transaksi baru dan tidak ada request browser langsung ke DB.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/workspaces/fields/site-manager/finance/manager-expense.controller.ts`, `manager-expense.service.ts`, `manager-export.service.ts`; FE `manager-finance.api.ts`.

### F-11 — Kritis — Happy path laporan mingguan SM

- **Target:** satu area/minggu menghasilkan satu laporan dengan blok paragraf/bullet, foto, dan identitas penulis.
- **Prasyarat:** assignment `site_manager` pada A mencakup Sabtu target periode dan project aktif pada tanggal target. Ambil **W_SM** dari item obligations `canCreate:true`; jangan menebak minggu yang tersedia. Jika assignment mulai setelah Sabtu saat ini dan tidak ada item, siapkan periode eligible melalui Office dengan tanggal valid atau tunggu periode, catat belum dapat diuji.
- **Akun/input:** `site_manager`; blok paragraph `Kemajuan minggu ini: rangka plafon area A selesai 20 persen.`; bullet `Material tahap berikutnya sudah tiba.`; JPEG satu foto caption `Ringkasan pekerjaan mingguan area A`.
- **Langkah:** `/fields/site-manager/reports`, tab **“Kewajiban”**, pilih A/W_SM; isi, foto, konfirmasi **“Ringkasan Laporan”**, klik **“Kirim Laporan”**, lalu buka riwayat/detail **SMR_ID**.
- **Hasil di UI:** ringkasan memberi keterangan **“Periksa isi dan dokumentasi. Laporan yang sudah dikirim tidak dapat diedit.”**; sukses menggunakan overlay **“Laporan Terkirim!”**; daftar `/fields/site-manager/reports` dan detail `/fields/site-manager/reports/SMR_ID` menampilkan isi yang sama. Tidak ada aksi edit laporan terkirim. Toast hook, bila dipakai jalur UI tersebut, berbunyi **“Laporan Site Manager berhasil dikirim.”**; jangan wajibkan toast bila overlay menangani jalur ini.
- **Request di DevTools:** GET `/fields/site-manager/reports/obligations?projectId=P_ID&page=1`; GET `/fields/site-manager/reports/form-context?type=WEEKLY&areaId=A_ID&weekStart=W_SM`; POST `/fields/site-manager/reports/upload-sessions` `{type:"WEEKLY",areaId:A_ID,weekStart:W_SM,reportId:SMR_ID}`; tiap foto POST `/uploads/sessions` `{purpose:"site-manager-report-photo",areaId:A_ID,reportId:SMR_ID,photoOrder:1,file:{...}}` + chunk/complete F-03; final POST `/fields/site-manager/reports/weekly` `{sessionId:SMS_ID,reportId:SMR_ID,areaId:A_ID,weekStart:W_SM,bodyBlocks:[{type:"paragraph",text:"Kemajuan minggu ini: rangka plafon area A selesai 20 persen."},{type:"bullet",text:"Material tahap berikutnya sudah tiba."}],photos:[{storedFileId:F5_ID,caption:"Ringkasan pekerjaan mingguan area A",position:0}]}`.
- **Response di DevTools:** context 200 **“Konteks laporan.”**, `data.canCreate:true`; sesi 201 **“Sesi laporan siap.”**, `data.sessionId`, `data.reportId`, `data.status`, `data.context`; weekly 201 `{success:true,message:"Laporan mingguan berhasil dikirim.",data:{id:"SMR_ID",type:"WEEKLY",...}}`; list/detail 200 **“Riwayat laporan Site Manager berhasil diambil.”** / **“Detail laporan Site Manager berhasil diambil.”**. `late` ditentukan server terhadap Sabtu 18.00 WIB; timestamp/label perlu diverifikasi.
- **Data:** `site_manager_reports` (author_id, area_id, type WEEKLY, routine_week_start/end, body_blocks, submitted_at); `site_manager_report_photos` position 0; `site_manager_report_submissions` SUBMITTED mengacu ID laporan; file READY berelasi ke foto. UUID `reportId` konsisten sejak inisialisasi sampai submit.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/workspaces/fields/site-manager/reports/site-manager-report.service.ts`, `site-manager-context.*`, `site-manager-obligation.helper.ts`; `src/shared/site-manager-reports/site-manager-report.validation.ts`, `site-manager-submit.repository.ts`; FE `use-manager-submission.ts`, `ManagerReportConfirmation.tsx`.

### F-12 — Kritis — Worst/edge SM: duplikat mingguan, tanggal, foto, payload

- **Target:** laporan satu minggu tidak diduplikasi, tanggal event tidak di masa depan, input blok/foto punya batas.
- **Prasyarat:** F-11 berhasil; simpan SMR_ID/SMS_ID. Untuk form lain gunakan area/periode masih terbuka agar tidak terhalang duplikat sebelum validasi.
- **Akun/input:** `site_manager`; replay payload F-11 identik lalu ID baru untuk minggu sama; tanggal URGENT D0+1; file `manual.txt`; tanpa foto; caption 501 karakter; blok total >50.000 karakter.
- **Langkah:** buka ulang A/W_SM; cek konteks; pada form baru uji input invalid satu per satu. Hanya replay payload yang sudah direkam untuk pemeriksaan backend; header sesi milik aktor sendiri.
- **Hasil di UI:** konteks minggu terkirim memblokir pembuatan dengan **“Laporan rutin periode ini sudah terkirim.”**; tanpa foto **“Sertakan 1–20 foto.”**; caption **“Keterangan foto maksimal 500 karakter.”**; MIME tidak valid **“Foto harus JPG, PNG, WebP dan maksimal 5 MB.”**; total teks **“Total isi maksimal 50.000 karakter.”**. Validasi lokal harus mencegah submit request, bukan mengharapkan server error di setiap percobaan.
- **Request di DevTools:** GET form-context A/W_SM; untuk replay final POST `/fields/site-manager/reports/weekly`; konteks urgent masa depan GET `/fields/site-manager/reports/form-context?type=URGENT&areaId=A_ID&eventDate=D0+1`. Path tanggal diganti tanggal aktual.
- **Response di DevTools:** konteks duplikat 200 `canCreate:false`, `reportId:SMR_ID`, `blockedReason:"Laporan rutin periode ini sudah terkirim."`; retry identik dengan session/report sama bersifat rekonsiliasi/idempotensi menurut repository, jangan wajibkan 409. Pembuatan weekly baru yang berbenturan memberi 409 `SITE_MANAGER_WEEKLY_REPORT_EXISTS`, **“Laporan rutin Site Manager untuk area dan minggu ini sudah dikirim.”**; reuse ID dengan isi berbeda dapat 409 `SM_SUBMISSION_CONFLICT`, **“ID laporan sudah dipakai dengan isi berbeda.”**. Konteks urgent future 422 `REPORT_DATE_IN_FUTURE`, **“Laporan tidak dapat dikirim untuk tanggal yang akan datang.”**. FE invalid tidak memiliki status/body submit. Duplikat foto/position bila dilewati FE: 422 `VALIDATION_ERROR`, field photos **“Foto atau urutan foto tidak boleh duplikat.”**.
- **Data:** tetap satu weekly per area/minggu; penolakan tidak menambah report/photos lintas scope; file yang sudah dibuat sebelum submit gagal dapat tetap ada untuk retry, bukan bukti submit sukses.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `site-manager-context.service.ts`, `src/shared/site-manager-reports/site-manager-write.repository.ts`, `site-manager-submit.repository.ts`; FE `manager-report.schema.ts`, `ManagerReportPhotoStep.tsx`.

### F-13 — Kritis — Laporan mendesak SM dan PDF

- **Target:** URGENT terpisah dari WEEKLY; laporan terkirim dan PDF tetap konsisten.
- **Prasyarat:** assignment A aktif pada D0, project belum SELESAI; F-11 tidak harus ada bila periode weekly belum tersedia.
- **Akun/input:** `site_manager`, tanggal D0, paragraph `Air masuk ke area A; pekerjaan diamankan sambil menunggu penanganan.`, satu foto JPEG valid caption `Kondisi area A saat kejadian`.
- **Langkah:** buka pilihan laporan mendesak pada `/fields/site-manager/reports/new`, isi area/tanggal, foto, kirim; lihat tab **“Riwayat”**, detail **SMU_ID**, unduh PDF melalui UI. Parameter `type` pada URL form mengikuti link yang ditampilkan UI; jangan menebak format query.
- **Hasil di UI:** **“Ringkasan Laporan”** sebelum submit, **“Laporan Terkirim!”** setelahnya; halaman `/fields/site-manager/reports/SMU_ID`; isi PDF sama dengan report, foto tampil, nama/role penulis sesuai session. Weekly dan urgent tidak tertukar saat filter jenis.
- **Request di DevTools:** GET form-context type URGENT/eventDate D0; POST upload-sessions `{type:"URGENT",areaId:A_ID,eventDate:D0,reportId:SMU_ID}` + upload foto F-11; POST `/fields/site-manager/reports/urgent` `{sessionId:SMUS_ID,reportId:SMU_ID,areaId:A_ID,eventDate:D0,bodyBlocks:[{type:"paragraph",text:"Air masuk ke area A; pekerjaan diamankan sambil menunggu penanganan."}],photos:[{storedFileId:F6_ID,caption:"Kondisi area A saat kejadian",position:0}]}`; GET `/fields/site-manager/reports/SMU_ID/pdf`.
- **Response di DevTools:** 201 `{success:true,message:"Laporan mendesak berhasil dikirim.",data:{id:SMU_ID,type:"URGENT",...}}`; PDF 200 `application/pdf`, attachment filename runtime, `private, no-store`, biner; bila foto tidak tersedia server dapat 503 `PDF_PHOTO_UNAVAILABLE`, **“Satu atau lebih foto laporan tidak dapat dimuat. PDF belum dibuat; coba lagi setelah file tersedia.”**, bukan PDF kosong yang dinyatakan sukses. Tidak perlu menghapus Drive untuk memicu error; catat hanya jika kondisi terjadi.
- **Data:** satu `site_manager_reports` URGENT dengan `event_date=D0` dan author/area benar; photo relation, submission state, stored_files READY; ekspor dapat memanfaatkan `pdf_artifacts`. File Drive diverifikasi manual dan tidak diubah oleh panduan ini.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `site-manager-report.controller.ts`, `site-manager-report.service.ts`; `src/shared/site-manager-reports/site-manager-pdf.controller.ts`, `site-manager-pdf.service.ts`; FE `site-manager-report.api.ts`, `use-manager-pdf-download.ts`.

### F-14 — Kritis — Aksi bersamaan dan respons pengiriman tidak pasti

- **Target:** retry/double click tidak menduplikasi laporan atau expense; UI membedakan gagal pasti dengan respons yang hilang.
- **Prasyarat:** form sah belum terkirim pada salah satu kewajiban baru, atau pengeluaran baru; lakukan satu percobaan terkontrol per jenis transaksi sesuai cek umum, tidak mengulang seluruh happy path.
- **Akun/input:** `supervisor` untuk report/expense; `site_manager` untuk urgent; pakai isi valid F-03/F-08/F-13 dengan ID baru dari FE.
- **Langkah:** lakukan cek umum double submit; bila menguji network putus lakukan sesudah save mulai dan sambungkan lagi. Untuk balapan dua tab pakai konteks area/tanggal atau week sama dan ID sesi aktual masing-masing; jangan membuka transaksi baru ketika status lama belum jelas.
- **Hasil di UI:** tombol busy mencegah klik kedua; Supervisor dapat menampilkan **“Status pengiriman belum dapat dipastikan”** dan **“Belum bisa memastikan apakah server menerima laporan. Periksa status lagi sebelum mencoba ulang.”** bila rekonsiliasi ikut gagal; expense **“Penyimpanan Belum Dapat Dipastikan”** dan **“Respons server terputus. Coba lagi untuk memastikan catatan yang sama tersimpan tanpa membuat duplikat.”**; SM **“Hasil kirim belum diketahui. Sambungkan jaringan dan periksa status.”** bila status tidak bisa dibaca. Teks tergantung tahap kegagalan aktual; jangan mewajibkan semua pesan sekaligus.
- **Request di DevTools:** hanya satu submit normal per klik busy; bila respons report hilang FE GET `/fields/supervisor/reports?areaId=A_ID&reportDate=TANGGAL&scope=own&page=1&pageSize=1`; SM GET `/fields/site-manager/reports/upload-sessions/SMR_ID/status` (ID session saat ini mengikuti reportId dalam hook); expense retry mempertahankan E_ID. Lihat payload/header dari skenario happy yang dipakai.
- **Response di DevTools:** saat Offline dapat `(failed)`/tidak ada HTTP response — bukan status 500 buatan. Setelah tersambung, status SM 200 `{success:true,message:"Status laporan.",data:{sessionId:SMR_ID,status:"SUBMITTED",reportId:SMR_ID,...}}` bila save sudah selesai. Persaingan report dapat 409 `UPLOAD_SESSION_FINALIZING`, **“Laporan sedang diproses. Tunggu sebentar sebelum mencoba kembali.”**, atau 409 `REPORT_ALREADY_EXISTS`, **“Laporan untuk area dan tanggal ini sudah dikirim.”**; retry identical owner/date dapat sukses 201 record lama seperti F-06. SM context berubah/expired dapat 409 `SM_SESSION_INVALID` **“Sesi laporan tidak aktif atau konteksnya berubah. Buka kembali formulir.”**. Hasil tepat bergantung urutan race, perlu diverifikasi dari Network, tetapi tidak boleh ada duplikat record bisnis.
- **Data:** satu report per `(area_id,report_date)`, satu weekly per area/minggu, satu expense per E_ID; jumlah foto final sama input, tidak tertaut ganda; orphan upload sementara dibedakan dari foto final. Jangan memicu maintenance/cleanup Drive secara manual untuk skenario ini.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** FE `SupervisorDailyReportEditor.tsx`, `use-manager-submission.ts`, `ExpenseSubmissionDialog.tsx`, `use-expense-form.ts`; BE `report-direct.service.ts`, `site-manager-submit.repository.ts`, `expense.repository.ts`, `domain-errors.ts`, `site-manager-errors.ts`.

### F-15 — Sedang — Hak baca setelah akhir penugasan / project selesai

- **Target:** mengakhiri assignment/project tidak menghapus laporan terdahulu; penulisan baru harus mengikuti policy.
- **Prasyarat:** semua happy path Fields selesai; jalankan setelah Office mencoba penggantian Supervisor/status project, agar tidak memutus skenario pembuatan sebelumnya. Catat tanggal akhir assignment efektif.
- **Akun/input:** `supervisor` lama, `supervisor2` pengganti bila disiapkan, `site_manager`; R_ID, E_ID, SMR_ID/SMU_ID terdahulu.
- **Langkah:** buka kembali riwayat/detail lama; coba konteks form baru pada tanggal di luar assignment dan pada project SELESAI, melalui navigasi UI yang tersedia. Bila UI tidak menawarkan aksi, catat request submit tidak terkirim; opsional replay request context untuk memeriksa backend dengan data dummy.
- **Hasil di UI:** riwayat Supervisor yang pernah ditugaskan tetap dapat dibaca sesuai owner/scope; form baru pengeluaran tanpa assignment menampilkan **“Tidak ada penugasan aktif”**. Jangan menyamakan hak baca SM historis dan Supervisor: scope berbeda; setelah assignment SM berakhir, hasil baca tergantung policy tanggal report dan scope pembaca aktual, perlu diverifikasi.
- **Request di DevTools:** GET detail/list seperti F-07/F-08; POST `/fields/supervisor/reports/upload-sessions` untuk konteks terlarang, atau GET SM form-context yang sudah diblokir. Jangan mengharuskan submit jika tombol UI memang tidak ada.
- **Response di DevTools:** report yang projectnya SELESAI ditolak 422 `PROJECT_ALREADY_COMPLETED`, **“Project sudah berstatus selesai dan tidak menerima laporan baru.”**; tanggal di luar penugasan dapat 403 `ASSIGNMENT_ENDED`, **“Masa penugasan Anda pada area ini telah berakhir untuk tanggal laporan tersebut.”**, atau scope tidak ditemukan sesuai repository sebelum policy (perlu diverifikasi). SM URGENT di luar cakupan 403 `AREA_SCOPE_FORBIDDEN`, **“Anda hanya dapat mengakses area yang ditugaskan kepada Anda.”**. GET data yang masih dalam hak baca 200; jangan menuntut satu status untuk semua role setelah perubahan scope.
- **Data:** report/expense lama tidak berubah atau terhapus hanya karena assignment berakhir; assignment end_date dan project status/completed_at berasal mutasi Office; penolakan tidak menambah report/expense.
- **Hasil:** [ ] Lulus [ ] Gagal — Catatan: __________
- **Sumber:** `src/shared/reporting/report.guard.ts`, `report-read.service.ts`, `report-submission.policy.ts`; `src/shared/site-manager-reports/site-manager-write.repository.ts`; `src/shared/finance/expense-context.service.ts`, `expense.service.ts`.

### Temuan dari pembacaan source Fields

1. Akun seed tidak memiliki email dan aplikasi login memakai `identifier` nomor HP/username; jangan mengganti kolom email dengan email rekaan. Role OWNER, ADMIN, SITE_MANAGER, SUPERVISOR tersedia dalam seed, tetapi keberadaan/aktivasi akun saat ini perlu diverifikasi pada database yang akan direset.
2. Batas bisnis harian memakai WIB 17.00; laporan mingguan SM memakai Sabtu 18.00 WIB. Jangan mengharapkan timezone project menggeser dua cutoff itu. Uji cutoff nyata yang belum dilakukan harus ditandai belum diuji.
3. Beberapa inner route report menyebut role lebih luas, tetapi parent `/fields/supervisor` tetap khusus SUPERVISOR dan parent `/fields/site-manager` tetap khusus SITE_MANAGER. Gunakan surface Office untuk Owner/Admin, bukan menyimpulkan izin dari inner route saja.
4. Batas foto Supervisor 1–15 (caption 250), SM 1–20 (caption 500), bukti expense 1–10. Source input Supervisor menerima JPEG/PNG/HEIC/HEIF; output upload maksimal 5 MiB. Validasi manager-file internal menerima hasil persiapan JPEG/PNG/WebP. Jangan menyamakan seluruh batas/mime tersebut.
5. Reset database tidak membersihkan draft lokal/session storage browser. Sebelum pengujian bersih gunakan mekanisme browser yang dijelaskan pada persiapan panduan utama; draft dengan session/report ID lama bisa mencoba memakai referensi yang sudah tidak ada setelah reset.
6. Test sebelumnya menemukan draft sessionStorage JSON rusak dikembalikan `null` tetapi entri rusaknya tetap ada (`fe/src/workspaces/fields/supervisor/features/reports/lib/supervisor-report-session.ts`). Tidak diperbaiki dalam tugas ini.




## Fitur tambahan yang diperiksa pada inventaris halaman

### O-19 — sedang — edit project dan area tanpa membuat ulang data

- **Target:** perubahan master tampil pada pembaca Office/Fields dengan relasi laporan lama tetap utuh.
- **Prasyarat:** O-04 dan laporan Fields selesai, project belum SELESAI; jalankan sebelum O-18.
- **Akun/input:** `admin`; project name `Project Tes Manual Revisi`, location `Jakarta Selatan Revisi`; area name `Area Tes Manual Revisi`. Pertahankan code MT26/A, tanggal, timezone, dan hari libur agar hasil laporan sebelumnya tetap dapat dibandingkan.
- **Langkah:** ubah nama/lokasi project melalui modal edit, simpan; edit nama area; refresh detail Office lalu project Fields. Coba nama area kosong melalui C-01. Untuk pemeriksaan konfigurasi timezone/hari libur, lakukan pada project MTRACE dari O-03 setelah skenario laporan, bukan mengubah jadwal project utama di tengah uji.
- **Hasil di UI:** toast `Data project berhasil diperbarui.` dan `Data area berhasil diperbarui.`; detail `/office/projects/P_ID` menampilkan nama baru dan area yang sama. Hasil validasi kosong mengikuti schema form; jika ditahan FE tidak ada PATCH.
- **Request di DevTools:** PATCH `/api/v1/office/projects/P_ID` JSON `{"name":"Project Tes Manual Revisi","location":"Jakarta Selatan Revisi"}`; PATCH `/api/v1/office/areas/A_ID` JSON `{"name":"Area Tes Manual Revisi"}` + header mutasi umum. UI bisa mengirim field lain dari form; cocokkan Payload. Replay area `{"name":""}` untuk validasi BE.
- **Response di DevTools:** project **200** `{"success":true,"message":"Data project berhasil diperbarui.","data":{"id":"<P_ID>","name":"Project Tes Manual Revisi"}}`; area **200** `{"success":true,"message":"Data area berhasil diperbarui.","data":{"id":"<A_ID>","name":"Area Tes Manual Revisi"}}` (subset). Replay nama area kosong **422 VALIDATION_ERROR**, `Data yang dikirim tidak valid.`, `fields.name:["Nama area tidak boleh kosong."]`. Invalid frontend tidak punya response submit. C-05 berlaku untuk role yang mencoba PATCH Office tanpa hak akses.
- **Data:** `projects.name/location/updated_at`, `areas.name/updated_at` berubah; ID, assignment, report, expense dan relasi file tetap sama. Penamaan folder bila diproses worker mengikuti kode yang ada; tidak diasumsikan selesai hanya dari HTTP 200, cek readiness/log yang relevan tanpa perintah Drive dari panduan ini.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:
- **Sumber:** `src/workspaces/office/projects/project.controller.ts`, `project.service.ts`, `area.controller.ts`; `src/shared/projects/area.validation.ts`; FE `features/projects/hooks/project.hooks.ts`, `area.hooks.ts`.

### F-16 — kritis — pembacaan Drawing/Comms lapangan dan konten file langsung

- **Target:** SPV/SM membaca file project yang ditugaskan, hanya Drawing aktif; akses konten tetap diperiksa server.
- **Prasyarat:** O-08 Drawing aktif dan arsip, O-10 Comms dengan lampiran nyata pada P_ID; kedua role masih ditugaskan sebelum O-18. Jika hanya catatan tanpa attachment, daftar file lapangan boleh kosong.
- **Akun/input:** `supervisor`, `site_manager`; search nama file yang benar, lalu `zz-tidak-ada-29371`; file arsip dari O-08 dan FILE_ID aslinya dicatat sebelum diarsipkan.
- **Langkah:** buka `/fields/supervisor/projects/P_ID/drawings` dan `/comms`; ulangi pada prefix `/fields/site-manager/projects/P_ID`. Cari file, buka preview, pindah Comms In/Out. Coba URL konten Drawing arsip di sesi lapangan sendiri. Jangan mengganti cookie dengan Owner untuk membuktikan akses lapangan.
- **Hasil di UI:** SPV search gagal Drawing `File tidak ditemukan`, tanpa drawing `Belum ada gambar di project ini`; Comms search gagal `Dokumen tidak ditemukan`. SM heading `Drawing aktif` atau `Dokumen Comms`, tombol `Buka dokumen`; empty `Dokumen tidak ditemukan`. Tab `Comms In`/`Comms Out` mengganti arah dan mereset search. Drawing arsip tidak boleh tampil sebagai aktif.
- **Request di DevTools:** GET `/api/v1/fields/supervisor/projects/P_ID/drawings?archiveStatus=ACTIVE&search=<nama>`; GET `/api/v1/fields/supervisor/projects/P_ID/comms?direction=INBOUND&attachmentsOnly=true&search=<nama>` lalu OUTBOUND. SM GET `/api/v1/fields/site-manager/projects/P_ID/drawings?search=<nama>` dan `/api/v1/fields/site-manager/projects/P_ID/comms?direction=INBOUND&search=<nama>&attachmentsOnly=true`; urutan query mengikuti Network aktual. Preview mengikuti `contentPath`, umumnya GET `/api/v1/files/FILE_ID/content?variant=full` (thumb untuk gambar bila diminta). Cookie sesi, tanpa body/CSRF.
- **Response di DevTools:** list **200** `{"success":true,"message":"Galeri Drawing berhasil diambil.","data":[...]}` atau `Daftar catatan Comms berhasil diambil.`; search kosong `data:[]`. Content **200** biner dengan `Content-Type` file, `ETag`, `Vary: Cookie`, `Cache-Control: private, no-cache, must-revalidate`; revalidasi ETag dapat **304** tanpa body. FILE_ID Drawing arsip oleh non-Owner **403 FORBIDDEN**, `Hanya Owner yang dapat mengakses Drawing yang sudah diarsipkan.` Project di luar scope yang memang ada dapat **403 AREA_SCOPE_FORBIDDEN**, message list Drawing `Anda hanya dapat melihat Drawing pada project yang ditugaskan kepada Anda.` atau list Comms `Anda hanya dapat mengakses Comms pada project yang ditugaskan kepada Anda.`; project tidak ada **404 RESOURCE_NOT_FOUND**, `Project tidak ditemukan.`
- **Data:** tidak ada row bisnis baru; drawing/Comms/file asli tetap milik project yang sama. Request browser menuju BE content proxy, pembacaan Drive terjadi di server. Pengujian ini tidak memerintahkan perubahan/penghapusan file Drive.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:
- **Sumber:** `src/shared/projects/{drawing-read,comms-read,project-read}.service.ts`, `src/shared/files/{file.controller,file.service}.ts`; FE `SupervisorDrawingList.tsx`, `SupervisorCommsList.tsx`, `ManagerProjectFiles.tsx`, `manager-project.api.ts`.

### F-17 — sedang — profil dan ringkasan penugasan akun lapangan

- **Target:** data profil sesuai akun login dan assignment, bukan sisa cache akun lain; halaman tidak mengarang fitur edit profil mandiri.
- **Prasyarat:** A-01 dan O-04; bandingkan empty F-01 bila sudah direkam, tidak perlu reset ulang.
- **Akun/input:** `supervisor`, kemudian `site_manager`, profil browser terpisah.
- **Langkah:** buka `/fields/supervisor/account`; baca nama, username, nomor telepon, jabatan, penugasan. SM buka menu `Buka akun dan pengaturan` → `Profil Saya` atau `/fields/site-manager/account`; bandingkan jumlah project/area. Gunakan C-03 untuk kegagalan baca dan C-02 saat ganti akun.
- **Hasil di UI:** SPV `Informasi Akun`, `Penugasan Aktif`, catatan `Untuk perubahan data akun atau penugasan, hubungi Admin Office.`; tanpa assignment `Belum ada penugasan aktif. Hubungi Admin Office untuk informasi penugasan.` SM `Informasi Akun`, `Site Manager · Aktif` setelah profile dimuat, penugasan `<n> Project · <n> Area`, catatan `Data akun, kata sandi, dan penugasan wilayah kerja dikelola oleh Admin Office.` Nama/nilai nyata perlu diverifikasi dari user yang dipertahankan, jangan memaksakan nama seed.
- **Request di DevTools:** GET `/api/v1/auth/me`; SPV GET `/api/v1/fields/supervisor/home`; SM GET `/api/v1/fields/site-manager/home` dari `site-manager-bootstrap.api.ts`. Tidak ada payload mutasi. React Query boleh menggunakan cache sehingga pembukaan ulang tidak selalu membuat request baru.
- **Response di DevTools:** me **200** `{"success":true,"message":"Profil pengguna berhasil diambil.","data":{"id":"<USER_ID>","username":"<username aktual>","role":"<role aktual>","isActive":true}}` (subset); home SPV **200** message `Beranda Supervisor berhasil diambil.`; home/bootstrap SM **200** `message:"Beranda SM."` dengan field ringkasan `summary.projectCount/areaCount` sesuai DTO. Kegagalan sesi memakai C-02; kegagalan offline tanpa HTTP body memakai C-03. Response tidak boleh memuat password hash atau identitas akun lain.
- **Data:** hanya baca `users` dan assignment/project; bukan perubahan password/profil. Data fallback di UI saat error bukan bukti request sukses.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:
- **Sumber:** FE `SupervisorAccountPage.tsx`, `ManagerAccount.tsx`, `ManagerAccountDrawer.tsx`, `use-site-manager-bootstrap.ts`; BE `src/shared/auth/auth.controller.ts` dan controller home.

### F-18 — rendah — pusat bantuan dan menu akun

- **Target:** bantuan, navigasi drawer, dan kontak placeholder tampil sesuai source; tidak menjanjikan integrasi support yang belum ada.
- **Prasyarat:** login role lapangan; tidak perlu transaksi baru.
- **Akun/input:** `supervisor` dan `site_manager`.
- **Langkah:** buka `/fields/supervisor/help`, expand FAQ lalu tutup; SM buka menu akun `Pusat Bantuan` → `/fields/site-manager/help`; expand FAQ yang berbeda. Buka/tutup drawer dan tekan Back browser sekali. Periksa target link kontak dengan hover/inspeksi atribut, tanpa mengirim pesan atau menelepon.
- **Hasil di UI:** SPV `Panduan Supervisor`, `Pertanyaan Umum`, `Hubungi Admin Office`; contoh FAQ `Mengapa laporan berikutnya terkunci?`. SM `Pertanyaan Umum`, FAQ `Kapan batas kirim Laporan Rutin?`, `Butuh Bantuan Langsung?`, `Chat WhatsApp Admin`, `Telepon Support Office`, dan **`Nomor kontak sementara (dummy).`**. Drawer SM `Akun & Pengaturan`; navigasi profil/bantuan menutup overlay sebelum pindah, Back tidak boleh menghasilkan loop. Detail urutan history browser perlu diverifikasi runtime.
- **Request di DevTools:** tidak ada API bisnis khusus FAQ saat accordion dibuka; Next route/RSC dan bootstrap/auth layout masih boleh muncul. Membuka drawer SM dapat GET `/api/v1/auth/me`; tidak ada POST ke backend untuk sekadar membuka FAQ. Link luar di source `https://wa.me/6281234567890` dan `tel:+6281234567890`; cukup inspeksi, tidak perlu diaktifkan.
- **Response di DevTools:** accordion lokal tidak punya status/body API. Bila me terpicu, **200** envelope profil A-01. Jika pengguna logout dari menu secara terpisah, gunakan kontrak C-02, bukan menguji ulang di sini. Tidak boleh ada request mengirim isi pesan otomatis.
- **Data:** tidak mengubah tabel bisnis/file; fitur FAQ lokal. Kontak dummy dicatat sebagai Temuan kesiapan penggunaan, tidak diperbaiki pada tugas ini.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:
- **Sumber:** FE `SupervisorHelpPage.tsx`, `ManagerHelp.tsx`, `ManagerAccountDrawer.tsx`, `use-manager-overlay-back.ts`.

### N-01 — sedang — navigasi, filter, pagination dan refresh tanpa duplikasi fixture

- **Target:** seluruh halaman pada inventaris di bawah dapat dicapai role yang benar; filter dan Back/refresh tidak mencampur data/konteks.
- **Prasyarat:** gunakan fixture O-02–O-17/F-02–F-14 yang sudah dibuat. Jangan membuat puluhan transaksi hanya untuk memenuhi pagination. Jika data belum cukup untuk halaman kedua, tandai bagian next-page belum diuji.
- **Akun/input:** keempat akun sesuai role; contoh search `MT26`, lalu `zz-tidak-ada-29371`, status `BERJALAN` dan `SELESAI` pada daftar project Office.
- **Langkah:** jalankan satu lintasan menu tiap role di inventaris; uji satu daftar project, satu riwayat laporan, dan satu finance dengan search/filter/reset/Back/refresh. Buka detail yang ada lalu kembali; periksa tanggal, area dan pagination yang tersisa. Coba URL Office pada role Fields melalui C-05. Ukuran layar ponsel/desktop dipakai untuk memastikan menu/dialog/action tetap dapat diakses.
- **Hasil di UI:** label dan empty mengikuti skenario fitur bersangkutan; tidak ada halaman kosong akibat exception Console, overlay tertinggal, atau data role sebelumnya. Setelah clear filter, data yang sebelumnya ada dapat ditemukan lagi. Tidak menuntut teks atau persistensi filter yang tidak dijanjikan komponen; catat nilai aktual dan kegagalan navigasi yang teramati.
- **Request di DevTools:** contoh GET `/api/v1/office/projects?page=1&pageSize=10&search=MT26&status=BERJALAN`; query daftar laporan/finance mengikuti O-11/O-17/F-07/F-10. Back/refresh boleh memakai cache atau GET ulang; tidak boleh POST/PATCH bisnis hanya karena membuka daftar/detail. Replay query project `page=0` atau `pageSize=101` untuk batas BE.
- **Response di DevTools:** project **200** `{"success":true,"message":"Daftar project berhasil diambil.","data":[...],"meta":{...},"statusCounts":{...}}`; search tak cocok `data:[]`; query invalid server **422 VALIDATION_ERROR**, `Data yang dikirim tidak valid.`, detail `fields` mengikuti validasi Zod/runtime. Response halaman Next/RSC tidak harus JSON API. Error role/sesi mengikuti C-05/C-02.
- **Data:** read-only business records; jumlah report/payment/expense tidak bertambah dari navigasi. Cache/query refetch bukan duplicate transaksi.
- **Hasil:** [ ] Lulus [ ] Gagal — catatan:
- **Sumber:** `src/shared/projects/project.validation.ts`, `src/workspaces/office/projects/project.controller.ts`; FE halaman App Router, `workspace-nav.config.ts`, pagination/filter components masing-masing fitur.

## Inventaris halaman FE dan keterlacakan skenario

Daftar ini diambil dari seluruh `fe/src/app/**/page.tsx` saat revisi panduan. Terdapat **50 halaman**, termasuk entry/redirect; setiap halaman memiliki rujukan skenario. Ini membuktikan cakupan inventaris panduan, **bukan** membuktikan skenario sudah dijalankan/lulus. Bagian `[projectId]`, `[reportId]`, `[expenseId]` diganti ID nyata. Checkbox menandai halaman sudah dilalui; hasil bisnis tetap dicatat pada skenario yang dirujuk.

| Route FE dari source | Skenario | Sudah dilalui |
|---|---|---|
| `/login` | A-01, N-01 | [ ] |
| `/fields/site-manager/account` | F-17 | [ ] |
| `/fields/site-manager/finance` | F-10 | [ ] |
| `/fields/site-manager/help` | F-18 | [ ] |
| `/fields/site-manager/history` | F-11–F-14 | [ ] |
| `/fields/site-manager/home` | F-01, F-02, F-15, N-01 | [ ] |
| `/fields/site-manager` | A-01, N-01 | [ ] |
| `/fields/site-manager/projects/[projectId]/comms` | F-16 | [ ] |
| `/fields/site-manager/projects/[projectId]/drawings` | F-16 | [ ] |
| `/fields/site-manager/projects/[projectId]` | F-01, F-02, F-15, N-01 | [ ] |
| `/fields/site-manager/projects` | F-01, F-02, F-15, N-01 | [ ] |
| `/fields/site-manager/reports/[reportId]` | F-11–F-14 | [ ] |
| `/fields/site-manager/reports/new` | F-11–F-14 | [ ] |
| `/fields/site-manager/reports` | F-11–F-14 | [ ] |
| `/fields/site-manager/supervisor-reports/[reportId]` | F-07 | [ ] |
| `/fields/site-manager/supervisor-reports` | F-07 | [ ] |
| `/fields/supervisor/account` | F-17 | [ ] |
| `/fields/supervisor/finance/[expenseId]` | F-01, F-08, F-09 | [ ] |
| `/fields/supervisor/finance/new` | F-01, F-08, F-09 | [ ] |
| `/fields/supervisor/finance` | F-01, F-08, F-09 | [ ] |
| `/fields/supervisor/help` | F-18 | [ ] |
| `/fields/supervisor/history` | F-07 | [ ] |
| `/fields/supervisor/home` | F-01, F-02, F-15, N-01 | [ ] |
| `/fields/supervisor` | A-01, N-01 | [ ] |
| `/fields/supervisor/projects/[projectId]/comms` | F-16 | [ ] |
| `/fields/supervisor/projects/[projectId]/drawings` | F-16 | [ ] |
| `/fields/supervisor/projects/[projectId]` | F-01, F-02, F-15, N-01 | [ ] |
| `/fields/supervisor/projects` | F-01, F-02, F-15, N-01 | [ ] |
| `/fields/supervisor/reports/[reportId]` | F-02–F-07, F-14 | [ ] |
| `/fields/supervisor/reports/new` | F-02–F-07, F-14 | [ ] |
| `/fields/supervisor/reports` | F-02–F-07, F-14 | [ ] |
| `/office/dashboard` | O-11, N-01 | [ ] |
| `/office/finance` | O-17 | [ ] |
| `/office/hr/agent/payment` | O-13, O-14, O-15 | [ ] |
| `/office/hr/freelance/payment` | O-16 | [ ] |
| `/office/members` | O-01, O-06, O-07 | [ ] |
| `/office` | A-01, N-01 | [ ] |
| `/office/projects/[projectId]/comms/in` | O-10 | [ ] |
| `/office/projects/[projectId]/comms/out` | O-10 | [ ] |
| `/office/projects/[projectId]/document-in/reports/daily` | O-12 | [ ] |
| `/office/projects/[projectId]/document-in/reports/monthly` | O-12 | [ ] |
| `/office/projects/[projectId]/document-out` | O-09 | [ ] |
| `/office/projects/[projectId]/drawings` | O-08 | [ ] |
| `/office/projects/[projectId]` | O-02–O-05, O-18, O-19, N-01 | [ ] |
| `/office/projects` | O-02–O-05, O-18, O-19, N-01 | [ ] |
| `/office/reports/[reportId]` | O-11, O-12 | [ ] |
| `/office/reports` | O-11, O-12 | [ ] |
| `/office/site-manager-reports/[reportId]` | O-11, O-12 | [ ] |
| `/office/site-manager-reports` | O-11, O-12 | [ ] |
| `/` | A-01, N-01 | [ ] |

## Temuan dan batas verifikasi

1. **Email/Supabase Auth tidak sesuai implementasi aplikasi:** model `User` tidak punya email; login memakai username/phone dan bcrypt/JWT. `auth.users` jika ada tetap utuh, tetapi bukan sumber login BE ini. Tidak ada RLS/policy dalam migrasi repo; status live perlu diverifikasi. Script menolak RLS public aktif tanpa menonaktifkannya.
2. **Seed lama tidak cocok:** `prisma/seed/seed-reset.repository.ts` menghapus user dan `seed-foundation.repository.ts` membuat akun/password dan dummy lagi. Script baru tidak memanggil seed tersebut.
3. **Hasil bukan literally hanya tabel users:** lima registry folder global adalah konfigurasi wajib yang dipertahankan sesuai pengecualian reference data; tabel transaksi lainnya kosong. Role/kategori merupakan enum, tidak memerlukan seed tabel.
4. **Folder READY bisa basi:** DB-only read tidak memastikan ID masih ada di Drive; global provisioning tidak otomatis diantrekan saat server/worker start. Jangan hapus folder global, mengganti nama sama bukan pemulihan ID. Jika sudah terhapus, reset sengaja tidak memperbaiki konfigurasi.
5. **Akun role yang hilang di live DB:** semua empat role tersedia di seed; keberadaan/keaktifan akun live belum diverifikasi. Isi berdasarkan preview: ______.
6. **Draft rusak:** test sebelumnya mendokumentasikan pembacaan draft Supervisor JSON rusak menghasilkan `null` tetapi item sessionStorage tetap tersimpan; tidak ada perbaikan app pada tugas ini. Bersihkan site data sebelum uji.
7. **Warning Select:** run test FE sebelumnya mengeluarkan warning controlled/uncontrolled di `ManagerReportTextStep`. Belum terbukti sebagai bug E2E; catat bila Console/runtime menunjukkan masalah yang sama.
8. Script diperiksa sintaks/lint dan dibandingkan statis dengan schema/migrasi; tidak dijalankan terhadap database. Kredensial, jumlah user live, root Drive writable, role live, timezone tanggal aktual, dan deployment tetap perlu Anda verifikasi. Tidak ada bug yang diperbaiki.
9. **Kontak bantuan SM masih dummy:** `ManagerHelp.tsx` menyebut `Nomor kontak sementara (dummy).` dan memakai WhatsApp/telepon placeholder. Catat hasil F-18; panduan tidak mengubah kontak tersebut.

Tambahkan temuan baru dengan ID skenario, screenshot tersamarkan, request/response nyata, serta kondisi DB/Drive. Jangan memasukkan password atau secret ke dokumen yang akan di-commit.
