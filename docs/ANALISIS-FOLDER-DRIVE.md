# Analisis E2E penyiapan folder project — pemeriksaan baca saja

## Pembaruan setelah reset kedua — kondisi terbaru

Bagian historis di bawah merekam keadaan sebelum reset kedua. Jangan menganggap job PENDING lama masih ada. Pembacaan terbaru pada `2026-12-28T06:08:18.577Z` menunjukkan **projects, drive_storage_jobs, dan drive_folders kosong**; pengguna mengonfirmasi belum membuat project baru.

Pembacaan Drive setelah reset kedua:

- Root `ArchiStudio Private Files` masih ada, `trashed:false`, `canAddChildren:true`.
- Pencarian metadata managed dengan root aplikasi menemukan **61 folder**, semuanya `trashed:true`, tanpa halaman hasil tambahan. Ini inventaris folder dengan metadata managed, bukan klaim seluruh isi akun Drive.
- Lima scope global ROOT_PROJECTS/ROOT_HR/HR_AGENT/HR_FREELANCE/PDF_CACHE ada di hasil tersebut dan semuanya di Trash.
- Fungsi source **`findManagedDriveFolder(root, 'ROOT_PROJECTS', signal)` benar-benar dipanggil secara read-only**. Hasilnya `found:true`, `name:'Projects'`, `trashed:true`. Jadi pencarian source menerima folder di Trash sebagai kandidat existing bukan sekadar dugaan dari query statis.
- Tidak ada pemanggilan `ensureDriveFolder`, `createDriveFolder`, worker, create project, reset, atau penulisan DB dalam pemeriksaan ini.

### Mengapa reset dari nol belum menyelesaikan masalah

1. Create project hanya menambah job PROJECT_SYNC di DB; worker terpisah tetap diperlukan. Reset tidak menyalakan worker.
2. Saat registry kosong, worker mencari folder ROOT_PROJECTS existing lewat appProperties. Pada kondisi terbaru, fungsi itu memilih `Projects` di Trash.
3. Ensure lalu menggunakan ID existing tersebut untuk perencanaan. Jalur berikutnya mencoba create dan memverifikasi metadata. Metadata `trashed:true` tidak dapat dinilai READY oleh verifikasi. **Error Google tepat pada percobaan tulis belum diukur**, karena audit tidak menjalankan operasi tulis.
4. Dengan demikian, registry DB kosong tidak sama dengan namespace Drive benar-benar kosong. Folder di Trash masih ditemukan oleh pencarian source.
5. Selain itu, dengan registry lima global kosong, upload bukti pembayaran dan cache PDF belum punya konfigurasi READY. PROJECT_SYNC hanya memastikan global Projects; ia tidak menginisialisasi seluruh HR/PDF. Startup API/worker tidak otomatis enqueue GLOBAL_SYNC.

### Mengapa proses dapat lambat meski konfigurasi sudah sehat

Ini penjelasan struktur kode, **bukan benchmark create live**:

- Worker menunggu 5 detik ketika tidak menemukan job; job yang datang sesaat setelah pengecekan idle dapat menunggu hingga interval itu selesai.
- Satu PROJECT_SYNC memproses parent Projects, root project, lalu enam subfolder **secara berurutan**.
- Untuk folder baru tanpa kandidat existing: search metadata → generate ID → POST create → GET verifikasi = empat request Google per folder, ditambah roundtrip DB find/plan/ready. Tujuh folder project baru memerlukan sekitar **28 request Google**, di luar GET root, OAuth, dan penyiapan parent global bila belum ada. Ini jumlah request pada jalur sukses yang dibaca dari source, bukan hasil pengukuran operasi tulis.
- Pembacaan yang benar-benar diukur: GET root termasuk OAuth sekitar **1.837 ms**, scan metadata sekitar **609 ms**, dan pemanggilan fungsi lookup ROOT_PROJECTS termasuk OAuth pada proses baru sekitar **982 ms**. Pengukuran satu kali dari mesin audit tidak mewakili latency hosting atau waktu create.
- Setiap job punya deadline total **45 detik**. Bila rangkaian serial melewati deadline atau request gagal, job dapat retry dengan penundaan 5/30/120/600/1800 detik + jitter, dan diblokir setelah batas percobaan. Progres READY yang sudah tersimpan dapat dipakai pada retry.
- FE polling setiap 2 detik menambah jeda sampai perubahan terlihat. Mengubah polling saja tidak memperbaiki job yang belum diambil atau parent di Trash.

### Prioritas perbaikan yang perlu direview

1. **Kebenaran pemilihan existing:** exclude folder di Trash dan validasi metadata kandidat sebelum adopsi ID. Saat ini perilaku salah pada lookup terverifikasi.
2. **Konsistensi READY:** jangan menganggap READY di DB selalu berarti folder remote masih hidup; tentukan perilaku saat folder dihapus/Trash, tanpa membuat ulang folder ambigu atau mengganti referensi diam-diam.
3. **Operasional worker/bootstrap:** pastikan worker pada DB/root yang sama berjalan dan global provisioning memiliki prosedur eksplisit setelah registry dibersihkan. Ini membutuhkan bukti service/log, bukan hanya HTTP API sehat.
4. **Diagnostik:** bedakan gagal pra-claim/OAuth/Drive/metadata dengan pesan aman tanpa secret; catat durasi tahap dan perubahan status sehingga UI/log tidak hanya terlihat menunggu.
5. **Performa setelah jalur benar:** kurangi roundtrip dan pertimbangkan paralelisme terbatas pada subfolder setelah parent siap, dengan menjaga identitas/idempotensi/lease. Ukur lebih dahulu pada alur create nyata yang diizinkan. Tidak ada optimasi atau perubahan kode pada audit ini.

**Batas hasil terbaru:** belum ada project baru, jadi belum ada waktu POST Owner → 7/7 READY yang dapat diukur. Temuan yang sudah pasti adalah lookup folder memilih Trash; penyebab worker deployment tidak mengambil job pada percobaan terdahulu masih membutuhkan bukti operasional terpisah. Tidak ada klaim create live telah lulus.

## Kesimpulan berbasis bukti

Ditemukan dua keadaan operasional nyata pada database dan akun Google yang dikonfigurasi oleh BE workspace:

1. Dua job project masih `PENDING`, `attempt_count=0`, `completed_version=0`, `last_error_code=null`, tanpa lease aktif dan tanpa registry folder project. Job belum pernah berhasil di-claim worker. Penyebab worker belum claim belum dapat dipastikan: bisa proses tidak ada, berbeda target DB/root, atau gagal sebelum claim.
2. Lima folder global bernilai `READY` di database, tetapi metadata Google Drive untuk ID yang sama menyatakan `trashed:true`. Ini ketidaksesuaian registry dengan penyimpanan nyata. Root aplikasi sendiri tidak trashed dan dapat menambah child menurut metadata akun Google aplikasi.

Tidak ada worker/provisioning yang dijalankan pada audit ini. Tidak ada folder/file yang dibuat, diubah, dihapus atau dipulihkan; database hanya diakses melalui transaksi `BEGIN READ ONLY` lalu `ROLLBACK`. Tidak ada secret/token yang dicetak. Karena tidak menjalankan provisioning, audit ini belum membuktikan pembuatan tujuh folder berhasil setelah pemulihan.

## Bukti yang diperiksa

### Log pengguna

Log berasal dari `npm run dev` → `tsx watch src/server.ts`, port 4000 development. Itu bukti proses API lokal, bukan log service worker hosting. API berhenti setelah SIGINT pada 13:01:05 waktu log. Tidak ada log worker dalam potongan yang diberikan; ketiadaannya di terminal API tidak membuktikan worker tidak ada di mesin/service lain.

`POST /api/v1/office/projects` berhasil 201, lalu UI memanggil status berulang. Error `AUTH_SESSION_MISSING` terjadi sebelum login sukses dan tidak menerangkan folder macet setelah project sudah dibuat. Respons HTTP 304 pada polling berarti representasi tidak berubah; bukan status kegagalan Drive. Perubahan field waktu `takingLonger` atau data lain dapat membuat response berikutnya kembali 200.

### Database dari konfigurasi BE workspace

Pembacaan memakai `DATABASE_URL` yang sama jenisnya dengan Prisma runtime aplikasi, bukan mengasumsikan `DIRECT_URL` merupakan DB runtime. Host yang terbaca adalah Supabase pooler, database `postgres`. Semua root job dan registry global yang dibaca cocok dengan `GOOGLE_DRIVE_FOLDER_ID` lokal. Ini belum memverifikasi environment milik service deployment teman.

| Project | ID | Status job | Percobaan | Folder project READY |
|---|---|---|---:|---:|
| Project Tes Manual (`MT26`) | `ed97e9a7-2cee-46b9-8da1-29e88d2ad4e6` | PENDING | 0 | 0 |
| Kedai Ahmed (`PRJ`) | `21b009bb-c620-4450-ad5f-0d8e1eee28ab` | PENDING | 0 | 0 |

Keduanya merupakan project berbeda. Project pertama cocok dengan nama/startedAt pada JSON awal; project kedua cocok dengan URL polling pada log terbaru. Kedua job memiliki `requested_version=1`, `completed_version=0`, `last_error_code=null`, `locked_until=null`; daftar registry folder khusus project kosong.

### Metadata Google Drive aktual

Metadata dibaca melalui adapter GET aplikasi dengan identitas OAuth dari konfigurasi BE, bukan akun Google browser yang diasumsikan sama. OAuth berhasil mendapatkan akses untuk pembacaan metadata ini. Nilai token/secret tidak ditampilkan dan tidak disimpan.

| Scope / nama | Status DB | `trashed` Drive | Catatan |
|---|---|---|---|
| Root env — ArchiStudio Private Files | Bukan baris global | false | Folder, `canAddChildren:true` |
| ROOT_PROJECTS — Projects | READY | true | Folder global di Trash |
| ROOT_HR — HR-Payments | READY | true | Folder global di Trash |
| HR_AGENT — Agent | READY | true | Folder global di Trash |
| HR_FREELANCE — Freelance | READY | true | Folder global di Trash |
| PDF_CACHE — _Cache-PDF | READY | true | Folder global di Trash |

Metadata parent dan appProperties scope cocok dengan registry pada semua lima folder. `canAddChildren:true` yang juga dikembalikan pada folder di Trash tidak membatalkan fakta `trashed:true`; folder tersebut tidak boleh dianggap sehat hanya karena capability flag.

## Alur nyata dari source

1. Form FE memanggil API create project. BE menyimpan project dan job PROJECT_SYNC dalam transaksi yang sama: `src/shared/projects/project.repository.ts:31`. Hasil 201 bukan tanda folder fisik sudah dibuat.
2. API `src/server.ts` hanya menjalankan HTTP server. Runner worker adalah entry terpisah `src/storage-worker.ts:6`; proses API tidak otomatis menjalankannya.
3. Worker membaca root env, lalu claim job yang DB/root-nya cocok. Claim mengubah job menjadi RUNNING, menaikkan attempt_count dan memberi lease 120 detik: `src/shared/storage/drive-storage-job.repository.ts:22`.
4. Setelah claim, worker memeriksa namespace dan metadata root Drive: `src/shared/storage/drive-storage-job.service.ts:44`.
5. PROJECT_SYNC memastikan parent Projects, satu root project dengan nama `[code] name`, dan enam subfolder tujuan. Tujuh folder yang dihitung UI adalah root project + enam subfolder, **bukan** lima folder global: `src/core/storage/drive-folder.constants.ts` dan `drive-storage-job.service.ts:37`.
6. Folder baru melalui proses plan DB → buat/adopsi Drive → baca/verifikasi metadata → READY: `src/shared/storage/drive-folder-ensure.service.ts:12`.
7. Setelah semua langkah berhasil, worker menyelesaikan job. API storage-status menghitung READY dari registry DB saja: `src/shared/projects/project-storage.service.ts:19`. Ia tidak mengeksekusi worker dan tidak memeriksa Drive langsung.
8. FE polling setiap dua detik selama PREPARING: `../fe/src/workspaces/office/features/projects/hooks/project-storage.hooks.ts:13`; konten project baru dibuka ketika state READY.

`takingLonger:true` berarti umur job sejak created_at >60 detik, **bukan** durasi worker telah bekerja. PREPARING + retrying:false hanya mempersempit job ke PENDING/RUNNING; pembacaan DB dalam audit ini mengonfirmasi PENDING untuk kedua project.

## Temuan kode yang memperumit pemulihan/diagnosis

| Temuan source | Dampak yang dapat dijelaskan | Batas kesimpulan |
|---|---|---|
| `ensureDriveFolder` langsung menerima row READY (`drive-folder-ensure.service.ts:38`) | Folder global yang masuk Trash masih dianggap siap oleh registry | Terjadi ketidaksesuaian live pada lima folder, tetapi belum dieksekusi ulang untuk mengukur error provisioning berikutnya |
| `findManagedDriveFolder` tidak menyaring `trashed=false` (`drive-folder.adapter.ts:45`) | Bila registry kosong, pencarian managed dapat menemukan folder di Trash | Risiko jalur pemulihan; bukan penyebab job PENDING yang belum pernah claim |
| Claim difilter root sebelum namespace check (`job.repository.ts:22`, `job.service.ts:60`) | Worker memakai root lain dapat terus idle tanpa pesan mismatch, walau ada job di root berbeda | Root worker hosting belum dibaca, tidak boleh dianggap pasti salah |
| Config Google opsional saat startup API; error OAuth dibungkus STORAGE_UNAVAILABLE (`env.config.ts`, `drive-oauth.client.ts:37`) | API sehat belum membuktikan worker punya akses Drive; alasan OAuth spesifik tidak terlihat di kode error umum | Akses baca OAuth **lokal saat audit** berhasil; environment hosting tetap belum diketahui |
| Outer catch worker hanya memberi pesan generik (`storage-worker.ts:18`) | Kegagalan koneksi/SQL/root sebelum claim tidak otomatis mengisi last_error_code job | PENDING + attempt 0 belum membedakan worker mati vs gagal pra-claim |
| Log completed tidak memeriksa row count dari complete (`job.service.ts:67`, `job.repository.ts:38`) | Lease hilang dapat membuat log saja tidak cukup membuktikan job DONE | Risiko race lease, tidak teramati pada kedua job saat audit |
| Batas eksekusi job 45 detik, folder berurutan (`job.service.ts:58`) | Provisioning lambat bisa retry dengan progres READY tersimpan | Tidak relevan sebagai penyebab awal attempt 0 |

Temuan kode dicatat untuk review. Tidak ada perbaikan aplikasi dilakukan tanpa izin.

## Urutan tindak lanjut yang aman

1. **Pemilik Drive memulihkan lima folder global dari Trash secara manual**, termasuk parent dan anak yang diperlukan. Pertahankan ID asli yang tercatat DB. Membuat folder baru dengan nama sama tidak menjaga referensi. Audit tidak menyediakan perintah/script Drive.
2. Pastikan ID yang sama sekarang `trashed:false`, parent benar, root sesuai env, dan akun Google aplikasi punya akses. Jika sudah dihapus permanen, hentikan langkah ini dan rencanakan rekonsiliasi registry/provisioning terpisah; jangan mengganti ID sembarang.
3. Pengelola memeriksa service worker pada environment yang benar. Cocokkan build, DATABASE_URL/root, keberadaan konfigurasi OAuth, dan log startup. `npm run dev` pada log yang diberikan hanya menjalankan API. Audit tidak menjalankan atau menyertakan perintah aktivasi worker karena itu akan memproses operasi Drive.
4. Setelah folder global pulih dan pengelola mengaktifkan worker yang benar, gunakan job/project yang sudah ada. Tidak perlu reset DB atau membuat ulang project untuk menguji antrean yang pending.
5. Pantau transisi job dan registry lewat pembacaan status: PENDING → RUNNING → DONE, percobaan bertambah, root project + enam subfolder READY, UI 7/7 READY. Jika RETRY_WAIT/BLOCKED, baca last_error_code dan log worker yang sama; jangan menebak dari HTTP 200 polling.
6. Cocokkan fisik tujuh folder project dan registry, bukan hanya UI READY. Sesudah itu baru lanjut test upload; jangan mengirim upload saat parent masih di Trash.

## Yang belum dapat dinyatakan lulus

- Worker hosting teman benar-benar aktif dan memakai target yang sama.
- Pembuatan folder setelah global folder dipulihkan.
- Ketahanan restart/retry/idempotensi pada operasi live yang belum dijalankan.
- Kesiapan keseluruhan aplikasi hanya dari endpoint status 200.

Hasil audit ini adalah diagnosis baca saja dengan bukti DB + metadata Drive aktual, bukan eksekusi E2E mutasi yang sudah lulus.
