# Rancangan revisi storage Google Drive dan penamaan file

**Revisi FE setelah pengukuran langsung:** tiga project uji memerlukan 18,56–19,77 detik sampai 7/7 folder siap. Source FE kini menunggu kesiapan pada halaman detail project dengan progres dan polling DB setiap 2 detik. Request create tetap singkat; worker tetap independen. Lihat [pengukuran, bentuk layar, dan implementasi revisi](UJI-WAKTU-DAN-FE-TUNGGU-FOLDER-2026-12-18.md). Tambahan ini belum deploy.

**Pembaruan eksekusi 18 Desember 2026:** generate dan satu migrasi pending berhasil dijalankan setelah persetujuan pengguna. Seluruh 33 folder siap, 115 file dipindahkan dan 115 di-rename; verifikasi akhir bersih, dicatat pada [laporan eksekusi database dan Drive](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Bagian gate awal di bawah merupakan riwayat sebelum persetujuan. Worker persisten hosting dan role Developer tetap belum diaktifkan.

Tanggal: 18 Desember 2026. Status: rancangan disetujui dan source lokal diimplementasikan pada feat/storage-drive-folders-naming. Generate/migrate dan penerapan DB/Drive belum dijalankan. Lihat [catatan implementasi](IMPLEMENTASI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md).

Dokumen ini menggantikan usulan lazy folder pada jalur upload, eager folder yang ditunggu request create project, dan fallback upload ke root dalam percakapan sebelumnya. Referensi laporan awal: `LAPORAN-E2E-STORAGE-DAN-RANCANGAN-FOLDER-GDRIVE-2026-12-18.md` dari pengguna. Instruksi di laporan/brief adalah bahan review; keputusan percakapan terbaru menjadi acuan.

## 1. Keputusan pengguna dan hasil yang dituju

| Keputusan | Rancangan akhir |
| --- | --- |
| Struktur folder Opsi B | Satu root di `GOOGLE_DRIVE_FOLDER_ID`, registry seluruh turunan di DB |
| Waktu penyiapan project | Otomatis dipicu ketika project dibuat; tidak menunggu upload pertama |
| Urutan | Folder project dahulu, lalu enam subfolder secara berurutan |
| UI create project | POST menunggu transaksi DB; FE kemudian menunggu seluruh tujuh folder READY sebelum halaman kerja terbuka |
| Ketahanan | Pekerjaan persisten, kemajuan folder dicatat, retry melanjutkan yang belum selesai |
| Upload normal | Hanya membaca kesiapan/ID dari DB; tidak membuat atau memindai folder Drive |
| Upload sebelum siap | Tolak sementara dengan pesan yang jelas; tidak melakukan provisioning dalam upload |
| File lama bermasalah | Lewati dan laporkan; jangan menebak atau menghapus |
| Nama file | Label manusiawi, konteks bisnis dari server, pembeda pendek di belakang |
| Backup sekarang | Hanya Owner; akses akun Google/email dipegang Owner |
| Developer backup | Rancangan terpisah; belum menambah role, endpoint, atau UI pada paket ini |

Project juga dapat dibuat saat pekerjaan lapangan sudah berjalan. Seluruh folder tetap dibuat sejak awal; Owner/Admin melihat progres kesiapan sebelum halaman kerja terbuka. Upload sebelum siap tetap ditolak sementara. Ini mengurangi pekerjaan pada request upload, bukan menghilangkan pembacaan DB, otorisasi, atau validasi file.

## 2. Baseline yang telah dicocokkan dengan source lokal

Repo BE dan FE berada di `develop` saat peninjauan. Pemeriksaan source bukan bukti E2E staging/production.

| Source aktual | Kondisi saat ini dan delta yang diperlukan |
| --- | --- |
| `src/workspaces/office/projects/project.service.ts` | `createProject` memvalidasi lalu memanggil repository; tidak melakukan Drive I/O. Izin OWNER/ADMIN yang sudah ada tetap dipertahankan. |
| `src/shared/projects/project.repository.ts` | `create` langsung `prisma.project.create`; diubah menjadi transaksi project + enqueue pekerjaan. |
| `src/core/storage/drive-upload.adapter.ts` | Root dibuat tanpa parent; semua sesi file memakai `requireFolderId()`. Tambah ID/parent/metadata folder dan tujuan upload eksplisit. |
| `src/shared/uploads/upload.service.ts` | Menulis root ke `StoredFile.driveFolderId`; ganti dengan ID hasil pembacaan registry. |
| `src/shared/uploads/upload-init.service.ts` | Belum meneruskan folder record ke adapter; ini wajib diubah, termasuk pada retry sesi lama. |
| `src/shared/uploads/upload-reservation.repository.ts` | Sudah memiliki reuse berdasarkan requestId dan guard payload/status; pertahankan sebagai otoritas akhir. |
| `src/shared/uploads/upload-complete.service.ts` | Gambar READY langsung dikembalikan; lease gambar dan intent normalisasi sudah ada, tidak dihapus. |
| `src/shared/uploads/upload.service.ts`, `complete` | Non-gambar READY masih divalidasi ulang dan jalur mismatch dapat membatalkan file belum terikat. Perlu guard idempotensi sebelum migrasi online. |
| `src/shared/uploads/report-photo-file-name.ts` | Nama `RPT-...-Pxx-suffix`; ganti label manusiawi. |
| `src/shared/uploads/payment-proof-file-name.ts` | Nama `BP-AGT/FRL-...`; ganti label manusiawi. |
| `src/shared/uploads/upload-file.policy.ts` | Sanitasi dasar dan batas MIME/ukuran; perlu sanitasi nama lintas Drive/Windows tanpa mengubah kebijakan format/ukuran. |
| `src/core/pdf/pdf-artifact.service.ts` | Cache tujuh hari ke root; kegagalan persist cache sudah tidak menggagalkan PDF yang berhasil dibuat. |
| `src/shared/uploads/drive-storage-cleanup.service.ts` | Cleaner memakai registry dan file ID, sudah memakai lease per file. Pertahankan. |
| `src/server.ts`, `package.json` | Entrypoint Express tersedia; belum ada worker provisioning, script drain, atau konfigurasi host worker terverifikasi. |
| `scripts/check-boundaries.cjs` | Core tidak boleh mengimpor shared; folder API di core, orkestrasi project/job di shared. |

Pencarian `GOOGLE_DRIVE_FOLDER_ID`, `requireFolderId`, `in parents`, dan `files.list` pada `be/src`/`be/scripts` menunjukkan ketergantungan root terutama pada adapter upload, create session, konfigurasi, dan CLI root. Tidak ditemukan pemindai produksi berbasis daftar anak langsung root pada pencarian ini. Audit diulang pada diff implementasi, termasuk utilitas baru.

## 3. Bentuk folder dan contoh berkas

```text
ArchiStudio — Files/                         ROOT konfigurasi
├── Projects/
│   └── [AS-001] Renovasi Rumah Bandung/
│       ├── 01-Laporan-Harian-SPV/
│       │   └── 18 Des 2026 - AS-001 - Area A01 - Laporan SPV - Foto 01 - A7B2C3.jpg
│       ├── 02-Laporan-Site-Manager/
│       ├── 03-Pengeluaran-Lapangan/
│       ├── 04-Drawings/
│       ├── 05-Dokumen-Keluar/
│       └── 06-Comms/
├── HR-Payments/
│   ├── Agent/
│   └── Freelance/
└── _Cache-PDF/
```

`Projects` dan folder global disiapkan melalui pekerjaan bootstrap/CLI sebelum cutover upload baru. Worker project tetap memastikan `Projects` siap sebelum membuat folder project. Tidak ada panggilan Drive dari request create project.

## 4. Alur create project dan loop belakang layar

```mermaid
sequenceDiagram
  participant UI as FE Owner/Admin
  participant API as Project API
  participant DB as PostgreSQL
  participant W as Worker storage
  participant D as Google Drive
  UI->>API: Buat project
  API->>DB: Transaksi: simpan Project + pekerjaan PROJECT_SYNC
  DB-->>API: Commit
  API-->>UI: 201, kontrak project existing
  W->>DB: Klaim pekerjaan jatuh tempo
  W->>D: Pastikan Projects, lalu folder project
  W->>DB: Registry folder project READY
  loop Enam kategori, berurutan
    W->>D: Buat/verifikasi folder dengan ID tetap
    W->>DB: Catat folder READY
  end
  W->>DB: Tandai pekerjaan selesai bila versi masih cocok
  loop FE selama PREPARING
    UI->>API: GET project storage-status setiap 2 detik
    API->>DB: Baca registry dan job; tanpa request Drive
    API-->>UI: status + jumlah folder siap
  end
  Note over UI: Halaman kerja terbuka setelah 7/7 READY
```

- Project dan enqueue berada dalam transaksi DB yang sama. Jika enqueue gagal, transaksi project ikut batal; tidak ada project baru tanpa pekerjaan provisioning.
- Tidak mengubah `Project.status` bisnis menjadi status storage. Kesiapan storage dihitung dari tujuh registry yang diwajibkan: root project + enam kategori berstatus READY.
- Loop tidak memakai `Promise.all` untuk subfolder satu project. Satu worker awal memproses satu project aktif; optimasi lintas project dilakukan setelah pengukuran.
- Folder yang READY dilewati pada retry. Gagal di kategori keempat berarti iterasi berikutnya memeriksa registry dan melanjutkan bagian yang belum selesai.
- Target nama diambil dari project terbaru. Soft-delete saat provisioning membuat worker menghentikan pekerjaan project baru yang tidak punya arsip; folder yang sudah ada tidak otomatis dihapus. Arsip historis pada migrasi ditangani eksplisit oleh CLI.
- Selesai berarti seluruh tujuh folder terkonfirmasi, bukan sekadar pekerjaan pernah dicoba.

## 5. Pelaksana pekerjaan: harus independen dari request FE

Desain utama: antrean PostgreSQL ringan + entrypoint worker Node terpisah. Tidak membutuhkan Redis atau vendor antrean baru.

| Mode | Kontrak |
| --- | --- |
| `storage:worker` | Proses jangka panjang terpisah dari web API; polling DB berkala, shutdown tertib, restart oleh process supervisor/host |
| `storage:drain --once` | Eksekusi terbatas untuk staging/operator atau scheduler; berhenti saat budget habis, pekerjaan tetap tersimpan |
| Host API serverless | Worker ditempatkan pada host proses persisten atau drain dipicu scheduler server-to-server yang andal; pekerjaan tidak digantung pada umur request API |

Saat implementasi, mode otomatis harus dihubungkan ke hosting nyata dan diuji sebelum cutover. Repo menyebut Vercel/Railway, tetapi tidak membuktikan scheduler/worker produksi sudah tersedia. Pemilihan resource/deployment worker adalah gate operasional yang masih terbuka, bukan alasan menunda penyusunan kode/dokumen.

Tidak memakai `void provisionFolders()` setelah `res.send`, `setTimeout` dalam request sebagai satu-satunya pemicu, kunjungan Dashboard Owner, atau browser polling sebagai pelaksana. Proses tidak boleh bergantung pada Owner tetap membuka halaman.

Budget awal per satu percobaan job: 45 detik, lease 120 detik; worker boleh berhenti lebih cepat sebelum folder berikutnya bila budget hampir habis. Nilai final disesuaikan runtime nyata. Pengambilan OAuth, request, retry, dan jeda menggunakan signal/budget yang sama. Loop mengurangi request bersamaan; budget dan checkpoint yang mengatasi timeout.

Retry job awal 5 detik, 30 detik, 2 menit, 10 menit, lalu maksimal 30 menit dengan jitter. Setelah delapan kegagalan sementara berturut-turut, job menjadi BLOCKED untuk inspeksi; target penyiapan maksimal lima menit dalam kondisi normal adalah target operasional yang harus diukur, bukan jaminan saat Drive down. CLI status/worker log menampilkan keterlambatan; masalah tidak dibiarkan tanpa observabilitas.

## 6. Skema database yang ditambahkan

### 6.1 DriveFolder / drive_folders

| Field | Rancangan |
| --- | --- |
| `id` | UUID PK |
| `rootDriveFolderId`, `scopeKey` | Identitas root + scope deterministik |
| `projectId` | Opsional, relasi Project dengan onDelete SetNull |
| `purpose` | StoragePurpose opsional |
| `driveFolderId` | ID yang telah disiapkan sebelum create Drive; unique |
| `parentDriveFolderId`, `folderName` | Parent yang diharapkan dan nama terakhir yang dikonfirmasi |
| `status` | PLANNED, READY, BLOCKED |
| `lastVerifiedAt`, `lastErrorCode` | Pemeriksaan dan kode aman, nullable |
| `createdAt`, `updatedAt` | UTC timestamptz(3) |

Constraint `@@unique([rootDriveFolderId, scopeKey])`; indeks `projectId`. Indeks parent ditambah hanya jika ada query aktual yang memakainya.

Scope global: ROOT_PROJECTS, ROOT_HR, HR_AGENT, HR_FREELANCE, PDF_CACHE. Scope project: PROJECT:<id>:ROOT dan PROJECT:<id>:<StoragePurpose>.

### 6.2 DriveStorageJob / drive_storage_jobs

Tabel ini adalah antrean pekerjaan operasional yang diperlukan oleh keputusan background. Ini berbeda dari tabel jurnal migrasi file yang tetap tidak ditambahkan.

| Field | Rancangan |
| --- | --- |
| `id` | UUID PK |
| `rootDriveFolderId`, `scopeKey`, `kind` | Scope GLOBAL atau PROJECT:<id>; jenis GLOBAL_SYNC / PROJECT_SYNC |
| `projectId` | Nullable, onDelete SetNull; scopeKey mempertahankan identitas historis |
| `status` | PENDING, RUNNING, RETRY_WAIT, DONE, BLOCKED |
| `requestedVersion`, `completedVersion` | Integer; mencegah permintaan sync baru hilang saat job sedang berjalan |
| `attemptCount`, `nextRunAt`, `lastErrorCode` | Penjadwalan retry, dihitung ulang setelah keberhasilan |
| `lockToken`, `lockedUntil` | Lease klaim pekerjaan; token membatasi penulisan hasil oleh worker lama |
| `createdAt`, `updatedAt` | UTC timestamptz(3) |

Constraint unique `(rootDriveFolderId, scopeKey, kind)`. Indeks antrean `(status, nextRunAt)` dan indeks pemulihan `(status, lockedUntil)` sesuai query claim. Tambahkan relasi Project untuk kedua model. Tidak menambah kolom readiness duplikat pada Project.

Claim dilakukan atomik melalui transaksi pendek/SQL `FOR UPDATE SKIP LOCKED` dan token lease; HTTP terjadi setelah commit. RUNNING dengan lease kedaluwarsa boleh diklaim ulang. Update hasil harus cocok token yang masih berlaku. Pekerjaan baru pada scope yang sedang RUNNING menaikkan requestedVersion tanpa mengganti token worker aktif. Worker menyimpan versi yang diklaim; jika versi berubah, jangan tandai permintaan terbaru DONE, jadwalkan ulang. Mutasi label eksternal yang telanjur berjalan bisa sementara basi; iterasi terbaru/rekonsiliasi mengembalikannya ke nama project terbaru.

### 6.3 Perubahan yang tidak dibutuhkan

- Tidak menambah tabel jurnal migrasi file; audit pemindahan memakai NDJSON.
- Tidak menambah enum Role DEVELOPER pada paket ini.
- Tidak menghapus atau mengganti StoredFile/DriveUploadSession dan constraint attachment yang sudah ada.
- Tidak merombak status project, laporan, pembayaran, atau pengeluaran.

## 7. Idempotensi folder tanpa lease folder

Algoritma ini dipanggil worker/CLI, bukan request upload:

1. Baca registry `(root, scope)`. READY mengembalikan ID; BLOCKED menolak dengan sebab yang tersimpan.
2. Jika belum ada, cari folder dengan penanda aplikasi+root+scope yang unik (termasuk trash untuk mencegah pengganti otomatis). Bila tidak ditemukan, generate satu ID Drive. Insert PLANNED dengan unique conflict diabaikan, lalu baca ulang record pemenang; seluruh kandidat tetap diverifikasi. Lebih dari satu kandidat memblokir pekerjaan.
3. Gunakan ID dan parent dari record pemenang; cocokkan konteksnya dengan scope/root yang diminta. Folder induk harus READY.
4. Create folder memakai ID tetap, parent eksplisit, MIME folder, dan appProperties: identitas aplikasi, versi struktur, root, scope.
5. Pada sukses atau 409, verifikasi metadata aktual: ID, MIME, parent, trashed, penanda scope/root. Nama yang basi diselaraskan melalui job, bukan dianggap identitas berbeda.
6. Ubah PLANNED menjadi READY secara bersyarat. Bila nol baris berubah, baca ulang status dan jangan mengembalikan folder BLOCKED sebagai sukses.
7. Timeout/rate limit/5xx membiarkan PLANNED. Konflik metadata yang terkonfirmasi menjadi BLOCKED dengan update bersyarat; respons worker lama tidak boleh menimpa READY sembarangan.

Crash setelah generate tetapi sebelum insert hanya meninggalkan ID tak terpakai. Crash setelah insert atau setelah create menggunakan ID yang sudah tersimpan pada retry. Unique DB memilih satu ID; bukan nama folder yang melakukan dedupe. Tidak perlu RuntimeLease tambahan pada setiap folder.

404 atau 403 tidak otomatis berarti folder hilang permanen. Periksa status/reason, akses akun, root dan objek terkait. Rate limit sementara di-retry; masalah OAuth/root massal menghentikan drain dan dilaporkan, bukan menandai seluruh folder rusak atau membuat pengganti.

## 8. Upload baru dan sesi lama

### 8.1 Upload project baru

1. Otorisasi dan resolve target menggunakan aturan yang sudah ada.
2. Jika requestId sudah ada, validasi owner, purpose, target, MIME/ukuran, masa berlaku, dan status; gunakan sesi tersebut tanpa menghitung ulang nama/folder.
3. Untuk sesi baru, baca registry DB: ketujuh folder project wajib READY. Ambil ID kategori yang sesuai dalam query repository yang dibatasi scope.
4. Jika belum siap, lempar `CONFLICT` dengan pesan `Penyimpanan project sedang disiapkan. Silakan coba beberapa saat lagi.` Jangan reserve file, membuat folder, atau fallback ke root.
5. Jika BLOCKED, gunakan `STORAGE_UNAVAILABLE` dengan pesan folder perlu diperiksa pengelola. Jangan membocorkan ID Drive/token.
6. Bentuk nama file satu kali, reserve dengan driveFolderId tersebut. Repository tetap otoritas akhir bila request paralel melakukan reuse.
7. Init Drive selalu memakai `current.storedFile.driveFolderId` yang dibaca ulang dari record, termasuk ketika melanjutkan sesi sebelum deployment.

Global HR membaca registry Agent/Freelance yang disiapkan bootstrap; cache PDF membaca PDF_CACHE. Keduanya juga tidak membuat folder pada jalur upload/persist. Cache belum siap berarti persist dilewati; PDF yang berhasil dibangun tetap dikembalikan.

### 8.2 Konteks yang diperlukan

| Jalur | Perubahan repository/resolver |
| --- | --- |
| REPORT_PHOTO SPV | Teruskan area.projectId/code, tanggal laporan, urutan foto dari konteks server |
| REPORT_PHOTO Office | Ganti reportExists boolean dengan findReportFolderContext: submitted report, project/area code+id, reportDate; pertahankan validasi status existing |
| SITE_MANAGER_REPORT_PHOTO | Teruskan area.projectId; tanggal WEEKLY=weekStart, URGENT=eventDate |
| EXPENSE_PROOF | Teruskan area.projectId/code dan expenseDate yang telah diperiksa; pertahankan pengecekan body.projectId terhadap area |
| DRAWING, PROJECT_DOCUMENT, COMMS_ATTACHMENT | Ambil project yang diotorisasi beserta code, bukan mempercayai kode/nama tambahan dari FE |
| PAYMENT_PROOF | payee.type dan payee.name dari DB; tanggal unggah server, bukan tanggal pembayaran yang belum diketahui |

### 8.3 Completion dan cleaner

- Pertahankan MIME/signature/parent/ukuran verification sebelum transisi UPLOADING ke READY, normalisasi JPEG, intent checksum, serta lease gambar.
- Completion berulang untuk READY non-gambar: setelah cek otorisasi/sesi existing, kembalikan receipt tersimpan tanpa memvalidasi ulang parent menggunakan snapshot lama atau menjalankan cleanup penolakan. Jangan mengubah uploadedAt pada retry.
- Jangan memperlonggar akses sesi expired/cancelled atas nama idempotensi. Hasil READY yang sudah terikat tidak boleh dibatalkan oleh retry.
- Cleaner tetap memilih kandidat DB, memeriksa referensi domain, dan menghapus berdasarkan driveFileId. Lease file existing tidak dicabut.
- Migrasi pemindahan tidak membutuhkan retrofit pengunci baru di seluruh cancel/complete. Namun bukti tes interleaving completion READY, cancellation, cleaner dan move adalah syarat migrasi online. Jika gagal, perbaiki atau jalankan maintenance terkontrol; jangan mengklaim aman hanya karena file ID tetap.

## 9. Penamaan file yang lebih mudah dibaca

### 9.1 Aturan umum

- Label bahasa Indonesia, spasi normal, pemisah ` - `, tanggal `18 Des 2026` dari date-only bisnis yang relevan.
- Pembeda pendek enam karakter diletakkan paling belakang. ID database tetap identitas teknis; nama boleh sama dan tidak digunakan untuk mencari/menghapus file.
- Gunakan nama asli yang bermakna untuk nota/drawing/dokumen. Hapus karakter kontrol, slash, karakter nama Windows `<>:"|?*`, trailing dot/spasi; tangani nama reserved Windows. Sanitasi kode project juga, bukan hanya nama.
- Batas nama file usulan 160 karakter termasuk ekstensi/suffix; potong bagian deskripsi dahulu, jangan menghilangkan ekstensi atau pembeda. Folder project: nama maksimal 80 karakter setelah code prefix yang juga dibatasi; tidak menjamin semua panjang path ZIP cocok untuk seluruh perangkat.
- Ekstensi awal mengikuti MIME terverifikasi. Normalisasi gambar mengubah menjadi .jpg tanpa mengganti batang nama. Jangan menulis .jpg untuk PDF/Word/Excel.
- Nama dibentuk sekali untuk record baru; requestId reuse mengembalikan nama yang sudah tersimpan.
- Perubahan nama/kode project/payee tidak merename massal file historis.
- Konten nama asli tidak selalu bermakna (misalnya IMG_1234); awalan kategori/project/tanggal tetap membantu tanpa menebak isi foto atau melakukan OCR.

### 9.2 Contoh nama hasil

| Kategori | Contoh |
| --- | --- |
| SPV | `18 Des 2026 - AS-001 - Area A01 - Laporan SPV - Foto 01 - A7B2C3.jpg` |
| SM weekly | `Minggu 14 Des 2026 - AS-001 - Area A01 - Laporan SM - Foto 01 - A7B2C3.jpg` |
| SM urgent | `18 Des 2026 - AS-001 - Area A01 - Laporan SM Mendesak - Foto 01 - A7B2C3.jpg` |
| Pengeluaran | `18 Des 2026 - AS-001 - Bukti Pengeluaran - nota material - A7B2C3.jpg` |
| Drawing | `AS-001 - Drawing - denah lantai 1 - A7B2C3.jpg` |
| Quotation | `AS-001 - Quotation - penawaran renovasi - A7B2C3.pdf` |
| BAST | `AS-001 - BAST - serah terima pekerjaan - A7B2C3.pdf` |
| Invoice | `AS-001 - Invoice - pembayaran tahap 1 - A7B2C3.pdf` |
| Comms | `AS-001 - Comms - persetujuan material - A7B2C3.pdf` |
| Pembayaran | `Bukti Bayar - Agent - Budi - Unggah 18 Des 2026 - A7B2C3.jpg` |
| PDF harian | `AS-001 - Laporan Harian - 18 Des 2026.pdf` |
| PDF bulanan | `AS-001 - Rekap Laporan - Des 2026.pdf` |
| PDF rentang | `AS-001 - Laporan - 01 Des 2026 s.d. 18 Des 2026.pdf` |

Weekly memakai penanda awal minggu, bukan menganggap weekStart sebagai tanggal submit. Tanggal pengeluaran dari body yang telah diotorisasi; pembayaran berlabel Unggah karena sesi belum tentu mengetahui paidAt. Dokumen .docx/.xlsx mempertahankan ekstensi aktual. Nama PDF download tidak memerlukan suffix acak; identitas cache tetap hash sumber.

### 9.3 File lama

Migrasi folder tidak sekaligus melakukan rename. Setelah lokasi bersih, CLI rename terpisah menawarkan preview nama lama -> nama baru. Metadata historis tidak cukup berarti dilewati; jangan mengarang urutan foto atau tanggal transaksi. UPLOADING dan file yang sedang dinormalisasi tidak direname.

Sebelum setiap rename, simpan intent NDJSON dan pastikan tersimpan ke disk. Sesudah PATCH, verifikasi lalu sinkron StoredFile.fileName dengan kondisi READY, driveFileId dan nama lama. Retry menerima nama lama atau nama tujuan yang cocok intent; jika Drive sudah bernama tujuan cukup sinkron DB. Kegagalan penyelarasan DB dilaporkan, tidak menghapus file. Sesuaikan UploadImageResult.fileName yang masih digunakan untuk recovery agar tidak ada intent lama yang bertentangan; teliti kebutuhan ini pada implementasi. API header nama file dan tampilan mengambil nama terbaru DB. Tidak membuat dua sumber nama permanen baru.

## 10. Perubahan lifecycle update project

Update code/name dan enqueue PROJECT_SYNC dalam satu transaksi pendek. Pekerjaan yang sama dapat melengkapi folder dan menyinkronkan label dengan membaca project terbaru. API update tidak menunggu rename Drive.

Jika seluruh registry sudah READY lalu rename tertunda, upload tetap boleh karena readiness tidak bergantung pada status job rename. Nama folder yang basi tidak memutus hubungan project/file. Perubahan cepat A -> B -> C memakai requestedVersion; rekonsiliasi memastikan hasil akhir C. Kode project lama pada nama file historis tidak diubah otomatis.

## 11. Migrasi file lama

### 11.1 Urutan CLI dan data yang dibaca

1. `drive:folders --dry-run`, lalu `--apply`: bootstrap global dan enqueue/sinkron folder seluruh project yang relevan; termasuk arsip selesai/soft-delete dengan file READY.
2. Jalankan worker/drain sampai struktur project relevan lengkap.
3. `drive:migrate-folders --dry-run`: tampilkan jumlah, scope simbolis/ID yang sudah tersedia, UNMAPPED, CONFLICT dan lokasi anomali.
4. `drive:migrate-folders --apply`: hanya pindahkan ke registry READY; skrip pemindahan tidak diam-diam membuat struktur yang belum disiapkan.
5. `drive:verify-folders`: baca metadata aktual seluruh sampel/cakupan yang diminta, bukan hanya record DB yang terlihat berbeda.
6. Rename historis melalui `drive:rename-files --dry-run`, kemudian `--apply` terpisah jika preview telah ditinjau.

Dry-run tidak membuat folder, lease, job atau jurnal DB. Boleh menulis laporan lokal yang dinyatakan sebagai output CLI. Mode apply memakai NDJSON durable sebelum mutasi dan sesudah hasil; tidak menulis OAuth/session URI ke log. Batasi akses file laporan karena berisi ID/nama. File log bukan sumber kebenaran tunggal untuk rerun.

### 11.2 Pemetaan sesuai Prisma aktual

| Kategori | Sumber utama/fallback |
| --- | --- |
| SPV terkirim | reportPhoto.report.area.projectId |
| SPV belum submit | reportUploadSessionPhoto.session.area.projectId; fallback target REPORT_UPLOAD_SESSION melalui sesi jika relasi bantu hilang tetapi target masih valid |
| SPV Office | target REPORT -> DailyReport.area.projectId |
| SM terkirim | siteManagerReportPhoto.report.area.projectId |
| SM belum submit | SiteManagerReportSubmission dicari dengan reportId = targetId, bukan id = targetId |
| Pengeluaran tambahan | expensePhoto.expense.projectId |
| Pengeluaran utama | expenseProof.projectId |
| Pengeluaran belum submit | target EXPENSE, targetQualifier=areaId -> Area.projectId |
| Drawing/dokumen/comms | Relasi domain projectId, fallback target PROJECT |
| PaymentRecord | paymentRecord.payee.type, fallback target PAYEE |
| AgentPayment | agentPayment.contract.payee.type, fallback target PAYEE |

Resolver membandingkan semua konteks yang tersedia. Tidak cukup data = UNMAPPED; data bertentangan = CONFLICT. Keduanya dilewati. Query arsip tidak menggunakan filter aktif yang akan menyembunyikan project historis.

### 11.3 Per file dan hasil

- Kandidat READY dengan driveFileId non-null; UPLOADING, DELETE_PENDING, DELETED dilewati. PdfArtifact lama dibiarkan TTL/cleaner.
- Pagination keyset, konkurensi awal tiga file, satu apply run per root melalui lease CLI existing; lease dimiliki operator proses dan diperpanjang dengan token. Kehilangan lease menghentikan pekerjaan baru. Mutasi per file tetap idempoten jika proses lama sempat menyelesaikan request.
- Baca ulang status, driveFileId, tujuan bisnis, dan registry sebelum mutasi. Jika berubah, skip.
- Baca parents aktual. Jika di luar root/subfolder aplikasi yang dikenal, laporkan unexpected_location untuk inspeksi; jangan menarik file dari lokasi lain secara otomatis.
- Jika sudah di tujuan, cukup sinkron DB. Jika belum, catat intent durable lalu move memakai parent aktual. Retry move memeriksa ulang metadata; jangan mengulang add/remove parent secara buta.
- Verifikasi hasil, kemudian updateMany dengan id + READY + driveFileId yang sama + driveFolderId lama. Nol baris berarti skipped_changed; jangan memaksa status atau metadata lama.
- 404 dicatat missing_or_inaccessible; bukan bukti pasti penghapusan. Jika cleaner menghapus file di tengah proses, kategorikan perubahan/ketidaktersediaan tanpa menghidupkan record kembali.
- Ringkasan: moved, dbSyncedOnly, alreadyInTarget, skippedChanged, unmapped, conflict, unexpectedLocation, missingOrInaccessible, failed. Hitungan remainingToMove berbeda dari totalReady.

## 12. Root, akses, bootstrap, dan pemulihan

- Simpan root kanonik, bukan alias `root`. Sebelum worker/CLI mutasi, cocokkan root konfigurasi dengan namespace registry/job; pergantian root bukan migrasi otomatis.
- Registry kosong pada instalasi baru boleh dibootstrap. Registry hilang sementara folder lama masih ada memerlukan pemulihan terkontrol melalui penanda appProperties; jangan langsung membangun duplikat.
- Verifikasi root dapat diakses, merupakan folder, tidak trashed; periksa kemampuan create/move yang relevan. Scope drive.file tidak memberi akses ke seluruh isi akun.
- Folder BLOCKED tidak diganti otomatis. Owner/operator memeriksa akses/restore, lalu CLI verifikasi dan requeue sesuai bukti. Rekonsiliasi tidak mengadopsi nama kembar tanpa penanda.
- Root dan email Google hanya dipegang Owner saat ini. Developer sebagai operator kode tidak otomatis berhak membaca/mengunduh arsip; tidak ada pemberian akses backup dalam paket ini.
- Pembagian folder kepada akun lain belum dilakukan. Backup Drive manual bukan backup DB, bukan pula restore aplikasi lengkap.

## 13. Daftar kode yang akan dibuat

Nama file baru berikut adalah target implementasi; belum ada di source. Setiap file kode <=200 baris dan fungsi ringkas; pecah helper bila diperlukan.

| File/kelompok baru | Tanggung jawab |
| --- | --- |
| `prisma/migrations/<timestamp>_drive_folder_and_job/migration.sql` | Tabel, enum, unique, index dan relasi additive; tanpa HTTP |
| `src/core/storage/drive-folder.adapter.ts` | generate ID, create folder ber-ID tetap, get metadata folder lengkap |
| `src/core/storage/drive-parent.adapter.ts` | move dan rename dengan status/reason internal aman |
| `src/core/storage/drive-error.ts` | Tipe internal status/reason; pemetaan ke AppErrors di boundary |
| `src/shared/storage/drive-folder.constants.ts` | Scope, enam kategori, label HR, versi penanda |
| `src/shared/storage/drive-folder.repository.ts` | Registry dan insert pemenang/CAS readiness |
| `src/shared/storage/drive-folder-ensure.service.ts` | ensure hanya untuk worker/CLI |
| `src/shared/storage/drive-folder-read.service.ts` | resolve ID siap dari DB, tanpa Drive I/O |
| `src/shared/storage/drive-storage-job.repository.ts` | enqueue dalam TX, claim, retry, fencing token dan versi |
| `src/shared/storage/drive-storage-job.service.ts` | Loop provisioning/rename dan bootstrap |
| `src/shared/storage/drive-storage-plan.helper.ts` | Urutan folder dan kesiapan tujuh registry |
| `src/shared/storage/drive-folder-name.helper.ts` | Sanitasi label folder |
| `src/shared/uploads/upload-file-name.helper.ts` | Sanitasi/builder umum label file, suffix, tanggal |
| `src/shared/uploads/upload-receipt.helper.ts` | Receipt tersimpan bersama untuk retry READY |
| `src/workspaces/office/pdf-export/pdf-file-name.helper.ts` | Label unduhan harian, bulanan, rentang dan laporan tunggal; helper berada pada layer yang boleh membaca konteks Office |
| `scripts/run-storage-worker.ts` | Entrypoint worker persisten/drain; shutdown dan koneksi DB |
| `scripts/drive-folders.ts` | Preview, bootstrap, backfill job, status, requeue dan sync nama |
| `scripts/migrate-drive-folders.ts` | Pemindahan file; orkestrasi tipis |
| `scripts/verify-drive-folders.ts` | Audit lokasi aktual, registry, nama dan job tertunda |
| `scripts/rename-drive-files.ts` | Preview/apply rename historis terpisah |
| `scripts/drive-migration/*` | Resolver domain, pagination, NDJSON, retry dan laporan modular |
| Tes registry/job/nama/migrasi | Unit, integrasi PostgreSQL dan fixture Drive sesuai bagian 16 |

## 14. Daftar kode yang diubah dan yang dikurangi

| File existing | Ditambah/diubah | Dikurangi/diganti |
| --- | --- | --- |
| `prisma/schema.prisma` | Dua model baru, enum teknis dan relasi Project | Tidak menghapus tabel bisnis |
| `src/shared/projects/project.repository.ts` | Transaksi create/update + enqueue dari repository job dengan transaction client | Create/update standalone untuk mutasi yang memerlukan sinkronisasi |
| `src/workspaces/office/projects/project.service.ts` | Meminta mutasi atomik dengan job saat create/code/name berubah | Tidak memasukkan ensure/loop/rename HTTP ke request |
| `src/core/storage/drive-upload.adapter.ts` | Folder tujuan eksplisit sesi; kompatibilitas CLI root dipertahankan | Root hardcoded untuk semua file aplikasi |
| `src/core/storage/drive-file.adapter.ts` | Metadata status/reason yang dapat dipakai migrasi; existing streaming tetap | Penyamaan semua kegagalan metadata tanpa informasi internal |
| `src/core/storage/drive-api.client.ts` | Retry sesuai operasi/reason, shared signal/budget, jitter | Retry buta move dengan parents snapshot lama |
| `src/core/storage/drive-oauth.client.ts` | AbortSignal sampai token fetch | Timeout token terpisah yang bisa melampaui budget induk |
| `src/shared/uploads/upload.repository.ts` | Context project/report/purpose dan requestId lookup terotorisasi | reportExists boolean menjadi konteks yang tetap mempertahankan guard status |
| `src/shared/uploads/upload-target.service.ts` | projectId/code, area/date/order, document type/payee context | Tidak memercayai label dari input FE |
| `src/shared/uploads/upload-field-attachment.service.ts` | projectId/code dan naming context untuk SM/expense | Tidak membuat folder saat upload |
| `src/shared/uploads/upload.service.ts` | Baca registry READY, reuse sesi sebelum generate nama, receipt READY non-gambar | env root sebagai tujuan; retry READY yang dapat berujung cleanup penolakan |
| `src/shared/uploads/upload-init.service.ts` | Teruskan current.storedFile.driveFolderId | Ketergantungan default root pada inisialisasi |
| `src/shared/uploads/upload-reservation.repository.ts` | Lookup/reuse guard bersama bila diperlukan; pertahankan validasi final dan kuota | Tidak menghapus lock/reservasi/idempotensi existing |
| `src/shared/uploads/upload-session.repository.ts` | Receipt/reuse query sesuai guard existing | Tidak mengendurkan pembatalan dan attachment guard |
| `src/shared/uploads/report-photo-file-name.ts` | Label SPV/SM manusiawi dengan suffix belakang | Pola RPT yang sulit dibaca sebagai output baru |
| `src/shared/uploads/payment-proof-file-name.ts` | Jenis/nama payee normal, tanggal berlabel Unggah | Label BP/AGT/FRL yang padat sebagai output baru |
| `src/shared/uploads/upload-file.policy.ts` | Sanitasi lintas platform/ekstensi | Tidak mengubah batas format/ukuran pada paket ini |
| `src/core/pdf/pdf-artifact.service.ts` | Cache ke ID PDF_CACHE dari DB; bump versi cache bila perilaku nama artefak berubah | Upload cache baru ke root |
| `src/workspaces/office/pdf-export/{pdf-export,pdf-export-period,single-report-pdf}.service.ts` | Nama unduhan manusiawi melalui helper bersama | Builder LH padat/tersebar untuk keluaran baru |
| `single-report-pdf.service.ts`, fungsi `sanitizeReportPdfFilename` | Alihkan pembentukan nama laporan tunggal ke helper PDF baru, perbarui pemanggil/test yang mengimpor helper existing | Jangan menghapus export lama sebelum seluruh referensinya dipindah |
| Controller unduhan PDF/file yang relevan | Pastikan Content-Disposition aman untuk spasi/Unicode dan ekstensi; uji nama baru | Interpolasi header yang tidak aman jika nama non-ASCII diizinkan |
| `src/core/config/env.config.ts` | Validasi opsi worker yang benar-benar diperlukan; konfigurasi server-only | Tidak menambah secret/role ke frontend |
| `package.json` | Script worker, drain, folder, migrate, verify, rename; build entrypoint sesuai output compiler | Tidak ada dependency antrean eksternal wajib |
| `scripts/README.md`, `docs/runbooks/*` | Operasi worker, retry, root, journal, rollback | Klaim tanpa background runner untuk provisioning baru |

File baru yang menggantikan helper tidak berarti file lama langsung dihapus. Hapus hanya kode/helper yang terbukti tidak lagi dipakai setelah pencarian referensi. Tidak ada penghapusan source besar atau penghapusan cleaner/lock. Penghapusan nama lama berarti builder output baru berubah; file historis tetap terbaca.

Tes existing seperti `tests/site-manager-photo-file-name.test.ts` dan `tests/cr06-payment-proof-file-name.test.ts` perlu disesuaikan ke format baru sambil tetap menguji sumber tanggal, konteks server, ekstensi dan suffix. Jangan sekadar melonggarkan assertion agar semua string diterima. Untuk foto tambahan Office yang belum memiliki urutan final, gunakan label `Foto Tambahan` dengan suffix; jangan mengarang nomor posisi atau menambah query count yang rawan race hanya demi nama.

## 15. FE, kontrak API, dan backup terpisah

- Payload/DTO create project dan upload tetap existing; create mengembalikan sukses setelah transaksi DB+job commit.
- FE Owner/Admin kini menunggu seluruh tujuh folder lewat `ProjectStorageGate` pada detail project. Polling DB setiap 2 detik hanya selama PREPARING; READY membuka detail. Gangguan koneksi memberi Cek lagi; ATTENTION meminta pemeriksaan operator. Refresh tetap memakai project yang sama.
- Endpoint tambahan GET `/api/v1/office/projects/:id/storage-status` hanya untuk Owner/Admin, membaca status DB, tidak mengeksekusi worker. CLI status/requeue tetap dipakai operator; bukan fitur backup untuk role baru.
- Receipt fileName bisa lebih panjang; periksa pemotongan teks dan nama unduhan. Ini verifikasi kompatibilitas; jika ada cacat tampilan, perbaikan FE minimal dicatat eksplisit, bukan dianggap nol risiko.
- Role DEVELOPER dan fitur backup FE/BE ditulis dalam [rancangan terpisah](RANCANGAN-ROLE-DEVELOPER-BACKUP-2026-12-18.md). Tidak menambah enum atau hak akses secara parsial di paket folder.

## 16. Verifikasi yang wajib dilakukan saat implementasi

| Kelompok | Skenario dan bukti |
| --- | --- |
| Project/job | Create transaction menyimpan project+job, rollback keduanya jika enqueue gagal, tidak ada Drive call dalam request |
| Worker | Folder parent lebih dahulu, enam kategori berurutan, timeout di tengah dilanjutkan, retry backoff, lease expired/restart, worker lama tidak menandai job baru DONE |
| Registry | Dua ensure paralel memilih satu ID melalui unique PostgreSQL nyata; crash sebelum/sesudah create, 409 terverifikasi, PLANNED/READY/BLOCKED race |
| Nama | Semua purpose, Unicode, ekstensi, kontrol/Windows reserved, truncate, nama generik, tanggal bisnis vs Unggah, reuse requestId tidak berubah |
| Upload | Semua purpose memakai folder DB; kesiapan belum lengkap menolak tanpa reserve/Drive call; request lama memakai folder lama; init retry memakai record pemenang |
| Completion | READY non-gambar berulang tidak menghapus file/mengganti uploadedAt; UPLOADING tetap memverifikasi penuh; auth/expired/cancel guard tidak dilewati |
| Migrasi | Semua jalur Prisma, conflict/unmapped, Drive sukses DB gagal, perubahan status/ID, delete bersamaan, parent eksternal, NDJSON intent sebelum mutasi, rerun tidak menggandakan |
| Rename historis | Preview old/new, data kurang dilewati, Drive rename sukses DB gagal pulih, READY/session lama aman, header fileName terbaru |
| PDF/cleaner | Cache folder belum siap tetap mengembalikan PDF berhasil, cache lama dibersihkan ID, cleaner menghapus file subfolder dan tidak menyentuh attachment |
| Staging | Generate ID/create/409/get/move dengan app/root staging terotorisasi, worker otomatis berjalan setelah FE ditutup, rename/move dan sample baca/export |

Perintah target: `npm run typecheck`, `npm run typecheck:scripts`, `npm run lint`, `npm run audit:boundaries`, seluruh `npm test`, dan build worker/web sesuai script build final. Jangan menjalankan script migrasi/seed terhadap DB aplikasi sebagai bagian tes. Test unit sendiri tidak membuktikan uniqueness/claim SQL; integrasi memakai PostgreSQL disposable terpisah.

Hasil verifikasi source lokal dicatat pada [laporan implementasi](IMPLEMENTASI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Pemeriksaan dokumen/link bukan pengganti tes fitur; PostgreSQL nyata dan E2E Drive tetap memerlukan gate tersendiri.

## 17. Rollout dan rollback

1. Spike Drive staging dan inventaris host worker; pastikan akun produksi/root yang diotorisasi Owner.
2. Implementasi adapter/registry/job/nama dan guard READY; jalankan tes.
3. Terapkan skema additive melalui operator, tanpa seed/reset.
4. Mulai worker dan bootstrap global; enqueue backfill folder project existing; tunggu verifikasi lengkap.
5. Aktifkan backend folder-aware. Jalur create atomik enqueue; periksa worker menghasilkan project dan enam subfolder meski browser ditutup.
6. Preview migrasi; tinjau unmapped/conflict/unexpected location. Apply pada jam sepi setelah izin eksekusi data aktual.
7. Verifikasi parent Drive, baca/preview/export sampel, ulangi migrasi untuk sesi root yang baru menjadi READY.
8. Preview rename historis secara terpisah; jangan menganggap persetujuan rancangan sebagai izin rename massal production.

Rollback minimum tetap memahami StoredFile.driveFolderId dan completion READY yang aman. Kode lama yang menginisialisasi sesi ke root tidak dijadikan target rollback tanpa audit sesi unfinished. Worker dapat dihentikan; pekerjaan tetap ada. Jangan drop schema atau memindahkan balik file secara massal saat rollback kode. Pemulihan lokasi/nama dari NDJSON memeriksa kondisi terbaru dan tidak menghidupkan file deleted/pending.

## 18. Urutan implementasi dan keterlacakan

| Tahap | Hasil yang dapat ditinjau |
| --- | --- |
| A | Spike, dua model/migration, adapter error/ID/metadata dan registry idempoten |
| B | Atomic enqueue, worker+claim+retry, bootstrap, status/requeue dan sinkron nama |
| C | Upload read-only registry, init memakai record, completion READY, naming baru seluruh purpose/PDF |
| D | CLI migrasi/verify/rename dan NDJSON, uji SQL/interleaving dan staging |
| E | Runbook host, rollback, pemeriksaan FE existing, aktivasi terkontrol |

Keterlacakan: project/provisioning ke US-04 dan kebutuhan storage privat US-31/BR-41 historis; foto ke US-07..09 dan US-33; pembayaran ke US-17; dokumen/drawing/comms ke US-18..20; PDF ke US-15/21/27; pengeluaran ke US-34/35 dan BR-50. Nomor historis mengikuti dokumen aktif dan tidak menciptakan BR baru. Persetujuan pengguna pada percakapan ini adalah sumber perubahan teknis penyiapan eager-background dan label file.

### Yang masih menjadi gate sebelum rilis

- Host worker/scheduler otomatis nyata, dukungan binary/Node/DB, restart dan biaya disepakati sebelum deploy; belum tersedia bukti konfigurasinya di repo.
- Akses akun/root produksi tetap Owner; tidak meminta kredensial melalui dokumen/log.
- Preview migrasi dan rename data produksi, jadwal apply, hasil spike dan smoke test ditinjau sebelum perubahan eksternal dijalankan.
- Rancangan role Developer tetap terpisah; tidak menjadi prasyarat rilis folder.

## 19. Sumber teknis

- [Google: ID yang disiapkan sebelum create, termasuk folder](https://developers.google.com/workspace/drive/api/guides/create-file).
- [Google: appProperties dan pencarian penanda](https://developers.google.com/workspace/drive/api/guides/properties).
- [Google: pemindahan melalui addParents/removeParents](https://developers.google.com/workspace/drive/api/guides/folder).
- [Google: scope drive.file](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).
- [Google: status/reason error dan retry](https://developers.google.com/workspace/drive/api/guides/handle-errors).

Penerapan scope, kemampuan akun, akses folder dan batas waktu tetap harus dibuktikan di lingkungan staging yang mewakili deployment; dokumen API bukan pengganti spike.
