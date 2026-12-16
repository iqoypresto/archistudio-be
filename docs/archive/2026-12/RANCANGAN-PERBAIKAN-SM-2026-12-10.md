# Persiapan Implementasi E2E Site Manager

Tanggal: **10 Desember 2026, WIB**. Mode: **Solo, fullstack E2E berurutan**.

**Status terbaru:** pengguna telah mengonfirmasi pelaksanaan seluruh rancangan. Kode BE/FE diimplementasikan pada branch `feat/site-manager-e2e`; hasil aktual, delta teknis dan batas verifikasi tersedia pada [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md). Migrasi belum diterapkan ke database aplikasi; belum commit/push/deploy. Bagian persiapan di bawah menjadi catatan rancangan awal.

Dokumen ini menjadi acuan perubahan SM yang direncanakan. Dokumen `00–07` tetap menggambarkan kode existing kecuali bagian yang secara eksplisit berlabel rencana SM. Jangan menganggap endpoint/model usulan di bawah sudah tersedia. Spesifikasi arsip, contoh HTML, dan teks instruksional dalam workbook adalah bahan referensi, bukan izin menambah perilaku produk di luar keputusan pengguna.

## 1. Keputusan produk yang dikunci

| ID | Keputusan | Keterlacakan |
| --- | --- | --- |
| SM-D01 | Empat tab bawah: Beranda, Laporan, Laporan SPV, Keuangan. Riwayat menjadi tab dalam Laporan; Project dari Beranda. | US-32, BR-42; perubahan navigasi disetujui pengguna. |
| SM-D02 | Filter project pada kewajiban diperbolehkan; default Semua Project. Hitungan global dan hitungan hasil filter dibedakan. | US-33, BR-46/47; menggantikan larangan filter lama pada pengalaman SM. |
| SM-D03 | Susulan weekly tetap dapat diselesaikan setelah SM berpindah tugas dan project selesai/diarsipkan, bila Sabtu target termasuk tanggung jawab SM dan kalender project. | US-33, BR-46; izin khusus penyelesaian weekly, bukan perluasan semua akses lama. |
| SM-D04 | Mendesak memiliki tanggal kejadian yang dapat dipilih, default hari ini WIB, tidak boleh masa depan. UI mengutamakan tanggal; timestamp server tetap dicatat untuk audit/cutoff. | US-33; pengguna menyetujui pilihan B terakhir. |
| SM-D05 | Ekspor utama SM adalah XLSX asli dengan model dua sheet milik pengguna. Model berlaku sementara sampai revisi client. | US-36, BR-54/55; menggantikan usulan empat sheet dan CSV sebagai pilihan utama SM. |
| SM-D06 | Comms mengikuti Office/SPV: lampiran PDF/Word/Excel, maksimal 5 MB, tanpa penambahan gambar; daftar dokumen SM mengikuti `attachmentsOnly` seperti SPV. | US-20, BR-35. |
| SM-D07 | Form laporan SM mengikuti pola SPV: Keterangan → Foto → Konfirmasi, satu dialog kirim final, isian sementara per tab, upload/retry/cancel dan hasil tidak pasti. | US-32/33, BR-42/47. |
| SM-D08 | Tidak ada klasifikasi baru Ada Kendala/Progres Lancar, status telah dibaca, approval, atau revisi laporan SPV. | US-13, BR-48; US-37 historis dibatalkan. |
| SM-D09 | Aturan isi SM tetap 1–50 blok, maksimal 5.000 karakter/blok, total 50.000; 1–20 foto JPG/PNG/WebP maksimal 5 MB/foto, caption wajib maksimal 500. | BR-47 dan validasi SM existing; pola form SPV tidak mengubah kuota/format SM menjadi aturan SPV. |
| SM-D10 | Data daftar, count, agregasi, sorting, kalender WIB, izin dan keterlambatan ditentukan backend. Urgent tidak menutup weekly; weekly tidak memakai urutan wajib harian SPV. | BR-42, BR-46, BR-48, BR-50..55. |

## 2. Baseline dan ruang lingkup

- Dua repository terpisah: `be` dan `fe`; branch saat persiapan: `develop`, working tree bersih sebelum dokumentasi paket ini.
- Tidak membuat branch, memasang paket, menjalankan migrasi, commit/push, atau mengubah data aplikasi pada persiapan ini.
- Usulan branch implementasi nanti: `feat/site-manager-e2e` pada masing-masing repo; jangan langsung bekerja di `develop` tanpa kesepakatan saat mulai.
- Pertahankan auth cookie HttpOnly, CSRF, pencabutan sesi, namespace role, dan privasi file yang sudah ada.
- Endpoint/komponen shared perlu diuji regresi untuk Office dan SPV. Desain visual SM menggunakan inspirasi HTML, bukan menyalin monolit HTML atau state demo.
- Pembuatan Google Sheets langsung, sinkronisasi dua arah, impor Excel, pengeditan transaksi melalui workbook, revisi laporan, serta pencatatan telah dibaca tidak termasuk paket ini.
- Tidak ada akses permanen SPV-area-lama yang tersirat dari keputusan susulan weekly SM.

## 3. Workbook referensi sementara

### 3.1 Identitas referensi

- File: [Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx).
- Versi acuan: `sm-expense-client-reference-v1`.
- [Manifest](references/site-manager/template-manifest.json) mencatat hash, ukuran, dan status.
- SHA-256: `36399864484bd8de5146db8d1b4a5fcfbbcd9abb1fc82f8057bd6e4e333a2709`.
- Ukuran: 16.605 byte. Salinan referensi BE/FE harus identik dengan sumber yang diperiksa.
- File asli di Downloads dan salinan referensi dipertahankan tanpa perubahan. Nilai dummy tidak menjadi input produksi.

### 3.2 Struktur yang dipakai

| Sheet | Komponen acuan |
| --- | --- |
| Dashboard & Rekap | Header project/periode/SM; empat ringkasan; rekap area/Supervisor; rekap kategori; matriks area × kategori; tren harian; dua grafik pengeluaran. |
| Data Transaksi | Header konteks; jumlah/nominal/foto terfilter; tabel Excel `TblTransaksi`; filter, dropdown referensi, tanggal dan mata uang; freeze di atas baris data. |

Kolom `Data Transaksi`: No., Tanggal, Project, Kode Area, Nama Area, Supervisor, Kategori, Keterangan, Nominal (Rp), Foto Bukti. Contoh berisi 24 transaksi, total Rp16.830.000 dan 36 foto; empat area, salah satunya tanpa transaksi. Ini menjadi fixture penerimaan awal, bukan batas jumlah area atau baris.

### 3.3 Penyesuaian produksi yang wajib direncanakan

1. Jumlah area/baris dinamis; lima kategori berasal dari enum domain. Referensi tabel, formula, merge presentasi, grafik, cache grafik, print area dan anchor harus mengikuti ukuran data.
2. Nama project, SM, tanggal ekspor, cakupan area/kategori dan periode diambil dari request yang lolos scope dan profil sesi. Label dummy hanya untuk fixture; keluaran nyata tidak berlabel DATA DUMMY.
3. Isi nama area dan **Supervisor pencatat transaksi** dari record berizin. Jangan menyalin formula lookup contoh yang mengambil Supervisor saat ini dari master area lalu mengubah identitas transaksi lama.
4. Rekap/dashboard merupakan seluruh dataset ekspor. Strip `SUBTOTAL` di Data Transaksi mengikuti filter Excel lokal. Mengubah filter lokal tidak diam-diam mengganti dashboard keseluruhan; label perbedaannya harus jelas.
5. Ringkasan memiliki total nominal, jumlah transaksi, rata-rata per hari dengan transaksi, dan jumlah foto bukti. Persentase transaksi dengan bukti = transaksi dengan ≥1 foto / jumlah transaksi. Jumlah foto bukan jumlah transaksi. Nol transaksi tidak boleh dilabeli 100% lengkap.
6. Rata-rata/hari aktif dalam referensi berarti **hari dengan transaksi**; jangan menyamakannya dengan kalender hari kerja. Tren mencakup tanggal dari Senin target hingga minimum(Minggu target, tanggal bisnis saat ekspor); tanggal berlalu tanpa transaksi tampil nol, tanggal mendatang tidak disajikan sebagai aktual nol.
7. Pertahankan sublabel proyeksi 7 hari sebagai estimasi aritmetika dari rata-rata hari bertransaksi × 7, diberi arti jelas sebagai estimasi, bukan transaksi aktual atau forecast tersimpan. Tanpa transaksi/penyebut nol, rata-rata/proyeksi ditampilkan tidak tersedia; jangan membagi nol atau mengarang persentase.
8. File berisi numeric amount, DATE, formula sederhana, subtotal/filter dan dua grafik asli. Tidak ada macro, koneksi data eksternal, tautan Drive publik, cookie, atau foto privat yang disematkan.
9. Rekonsiliasi: jumlah rincian = total area = total kategori = total matriks = total tren = KPI total. Rata-rata dihitung dari komponen, bukan merata-ratakan rata-rata per area.
10. Jumlah data dibatasi backend (baseline 5.000 transaksi). Kelebihan ditolak jelas, tidak dipotong. Validasi representasi numeric Excel agar nominal/total tidak kehilangan presisi; jangan mengubah angka besar menjadi pembulatan diam-diam.
11. Cache nilai formula dan grafik perlu ditulis agar preview awal tidak kosong. `calcOnLoad` saja bukan bukti semua pembaca menampilkan angka. Uji Excel; uji impor Google Sheets bila kompatibilitas itu akan diklaim.
12. Pemeriksaan referensi melalui engine pratinjau menghasilkan `#VALUE!` pada tiga formula gabungan teks/TEXT (Dashboard B7/F7 dan Data C5), sementara agregasi numeric/dua grafik dapat dihitung. Sel formula sumber tidak memiliki cached result. Ini **belum membuktikan error di Excel asli**; keluaran implementasi harus menghindari ketergantungan pada format TEXT yang tidak terverifikasi dan menuliskan cache dengan tipe benar.

### 3.4 Pilihan renderer dan dependency

Gate teknis SM-00: pilih renderer setelah membuktikan round-trip template mempertahankan dua chart, format, table, merge presentasi, formula, cached result, dan freeze. Jangan memakai reader/writer yang menghapus chart tanpa pemberitahuan.

Prioritas desain: renderer XLSX berbasis template yang mempertahankan bagian OOXML/chart/relationships, dengan pengisian dataset dan perluasan bagian dinamis. Jika library tidak bisa mempertahankan chart, pertimbangkan adapter ZIP/XML khusus untuk bagian template; buktikan schema order dan pembukaan tanpa repair. Ini keputusan teknis yang diuji sebelum paket produksi dikunci. Library artifact yang dipakai agen untuk review bukan dependency server aplikasi.

Dependency XLSX produksi belum ada dalam manifest BE. Tidak memasang dependency pada fase persiapan. Catat pilihan, versi terkunci, lisensi, kemampuan, dan perintah instalasi saat gate SM-00 selesai. Template disimpan lokal di deployment/backend; file ekspor dihasilkan on-demand dari snapshot DB, tanpa menulis ke Drive atau mengubah transaksi.

## 4. Desain akses, kalender, dan data

### 4.1 Matriks scope

| Operasi SM | Policy yang direncanakan |
| --- | --- |
| Beranda/Project aktif | Penugasan aktif hari bisnis server; jumlah project unik dan hanya area kelolaan berizin. |
| Baca laporan SPV/foto | Penugasan area aktif sekarang; isi sebelum awal tugas boleh dibaca. Sesudah tugas berakhir akses SPV tidak diperluas. |
| Buat weekly/susulan | Assignment SM mencakup Sabtu minggu target; tanggal target sah dalam kalender project. Project selesai/arsip tidak menghapus kewajiban sah. Penugasan aktif sekarang tidak menjadi syarat tambahan. |
| Buat urgent | Penugasan masih aktif saat kirim; tanggal kejadian tidak masa depan dan berada dalam masa penugasan relevan. Izin susulan weekly tidak membuka urgent di area lama. |
| Baca laporan SM | Pertahankan scope laporan SM existing berdasarkan assignment pada tanggal target/submit; tanggal kejadian tidak diam-diam memperluas pembaca. Selaraskan detail, list, foto dan thumbnail. |
| Baca/export expense | Pertahankan scope tanggal expense terhadap assignment SM. Pilihan konteks history hanya berasal dari data expense yang memang berizin. Tidak memperluasnya menjadi seluruh data project karena ada satu area penugasan. |
| Drawing/Comms | Scope project yang ditugaskan sesuai policy existing; Drawing aktif, Comms attachment-only. Area counts tetap hanya area SM. Tidak menambahkan mutasi. |

Gunakan policy yang sama untuk obligation, konteks form, upload, complete, submit, cancel/status terkait, dan file. Pengecualian project arsip hanya untuk kewajiban weekly yang sah. Soft-deleted target tetap ditolak; pembukaan arsip umum bukan lingkup paket.

### 4.2 Kalender dan status

- Server mengambil `now` satu kali per evaluasi; `BUSINESS_TIMEZONE=Asia/Jakarta`.
- Weekly: `weekStart` Senin, tidak masa depan; deadline Sabtu 18:00:00.000 WIB. Equality tepat waktu, +1 ms terlambat.
- Urgent: tanggal kejadian DATE; tidak mempunyai cutoff weekly, tidak menutup kewajiban rutin, boleh lebih dari satu laporan/hari.
- Belum terkirim dan terlambat adalah dimensi berbeda. Badge jumlah menghitung report yang belum ada, bukan seluruh status LATE.
- DTO kewajiban: area/project, weekStart, weekEnd, deadlineAt, submissionState(MISSING/SUBMITTED), timeliness(DUE/LATE/ON_TIME), reportId, submittedDate, canCreate, blockedReason. Nilai diturunkan, tidak disimpan sebagai flag baru.
- Summary membedakan currentWeekMissing dan overdueMissing; summary global tetap sama saat filter daftar berubah.

### 4.3 Delta schema yang diusulkan

| Model | Perubahan usulan | Aturan |
| --- | --- | --- |
| SiteManagerReport | `eventDate DATE NULL` | Wajib pada urgent baru; null pada weekly. Legacy urgent tetap null, UI menyebut fallback sebagai Tanggal kirim, bukan mengarang tanggal kejadian. Timestamp submittedAt dipertahankan. |
| SiteManagerReportSubmission (baru) | UUID session/report stabil, authorId, areaId, type, weekStart nullable, eventDate nullable, status, expiresAt, submittedReportId unik nullable, payloadHash nullable, createdAt/updatedAt | Status OPEN → FINALIZING → SUBMITTED; OPEN dapat CANCELLED/EXPIRED. FINALIZING diselesaikan/di-reconcile sebelum cleanup. `unknown` adalah keadaan client, bukan hasil final DB. |
| StoredFile / DriveUploadSession | Utamakan relasi logis target reportId stabil ke submission SM | Tidak mencampur sesi SPV. Ikat author, area, type dan tanggal target pada konteks server; file READY harus tepat purpose/target/uploader. |

Sesi SM mengelompokkan kuota, pembatalan dan finalisasi yang belum tersedia pada alur existing. Gunakan lock assignment/sesi/file yang konsisten, re-check scope dalam transaksi, dan batas kuota atomik. Jangan memegang transaksi DB selama upload/permintaan Drive. Audit cleaner agar file sesi SM live/finalizing/terikat report tidak dihapus.

Unique weekly area+minggu pada SQL existing dipertahankan. Duplicate request identik mengembalikan hasil sesudah otorisasi; ID sama dengan isi berbeda ditolak. Konflik photo unique/position tidak boleh semuanya dilabeli weekly already exists. Tidak menerapkan migrasi sebelum SQL, target DB, backup dan staging ditinjau.

## 5. Kontrak API delta (usulan, belum dimount)

Prefix SM `/api/v1/fields/site-manager`. Cookie/CSRF dan envelope ResponseHelper dipertahankan. Nama route statis didaftarkan sebelum `/:id`.

| Endpoint | Delta kontrak / tujuan |
| --- | --- |
| GET `/home` | summary project/area aktif, currentWeekMissing, overdueMissing, generatedAt/businessDate; preview project scoped berkelompok. |
| GET `/projects/managed` | Grouped project dengan areaCount, Supervisor unik, unassignedSupervisorCount; pagination dan total dari BE. |
| GET `/projects/:id/managed-summary` | Project dan area SM, assignment startsOn, count Drawing aktif/Comms attachment berizin. |
| GET `/reports/obligations?projectId=&page=&pageSize=` | DTO terpisah status kirim/late, canCreate/alasan, metadata pagination, global summary. Default Semua Project. |
| GET `/reports/form-context?type=&areaId=&weekStart=&eventDate=` | Konteks tervalidasi untuk area aktif/weekly historis, deadline, izin, minggu target; urgent options hanya assignment aktif. |
| GET `/reports?projectId=&areaId=&type=&page=&pageSize=` | Summary berisi cuplikan, jenis, periode/tanggal, author, photoCount, timeliness; tidak mengirim semua body/foto. Filter diterapkan sebelum pagination. |
| GET `/reports/:reportId` | Detail lengkap, metadata foto (nama/MIME/ukuran/path), eventDate, tanggal kirim; pertahankan Office melalui mapper yang kompatibel. |
| POST `/reports/upload-sessions` | `{reportId,areaId,type,weekStart?,eventDate?}` → `{sessionId,reportId,expiresAt,context}`; stable ID dan init identik aman diulang setelah otorisasi. |
| GET `/reports/upload-sessions/:sessionId/status` | Hasil otoritatif milik actor: OPEN/FINALIZING/SUBMITTED/CANCELLED/EXPIRED dan reportId bila sudah tersimpan. Bukan lookup first urgent by area/date. |
| DELETE `/reports/upload-sessions/:sessionId` | Batalkan sesi OPEN milik actor, cleanup file tidak terikat; finalizing/submitted tidak dihancurkan. |
| POST `/reports/weekly`, `/reports/urgent` | Tambahkan sessionId; urgent memerlukan eventDate. Type/area/period cocok konteks server. Teks/caption/foto sesuai batas SM. Recheck transaksi dan idempotensi. |
| GET `/supervisor-reports` | Filter area existing; pagination nyata; cuplikan dan photoCount yang ringan. Tanpa klasifikasi kendala/mark-as-read. |
| GET `/expenses/context` | Pilihan project/area aktif dan konteks historis yang memiliki expense berizin; tidak menggunakan endpoint SPV untuk role SM. |
| GET `/expenses?projectId=&areaId=&dateFrom=&dateTo=&category=&page=&pageSize=` | Tambah category; list/count dari scope identik. Senin–Minggu dipakai konsisten dengan summary. |
| GET `/expenses/weekly-summary?projectId=&areaId=&weekStart=` | Total, transactionCount, proofPhotoCount, lima kategori dan areaBreakdown; seluruh dataset, bukan halaman list. |
| GET `/expenses/export.xlsx?projectId=&areaId=&weekStart=&category=` | Biner MIME XLSX, Content-Disposition nama aman; template v1 dua sheet, dataset bounded snapshot yang sama untuk semua komponen. |
| GET `/projects/:projectId/drawings`, `/comms` | Pakai API baca existing; tambah paging/count hanya bila kontrak dibutuhkan untuk data besar. Comms direction/search/attachmentsOnly sesuai SPV. |

Upload file tetap melalui `/api/v1/uploads/sessions/**` dengan konteks session SM yang tervalidasi. Endpoint file tetap `/api/v1/files/:id/content` dan autentikasi sebelum conditional 304. Tidak ada token di URL publik.

Tambahkan export XLSX khusus SM; jangan mengganti response CSV Office secara diam-diam. Route CSV SM lama dapat dipertahankan selama transisi, tetapi UI SM menggunakan XLSX. Hapus kompatibilitas lama hanya setelah caller diaudit. FieldSession SPV, kuota 15 foto SPV, dan finance/new SPV tidak berubah oleh paket ini.

Error yang dipakai/diperluas: 401 auth; 403 scope/CSRF; 404 target; 409 duplicate/version/session-finalizing/conflicting-payload; 422 invalid-date/period/photo/text; export terlalu besar/presisi tidak terwakili. Kode baru harus ditambahkan ke katalog AppErrors dan dipetakan ke field atau tindakan retry yang tepat. Nama final error baru ditetapkan pada SM-01, bukan string ad hoc dalam komponen.

## 6. Frontend, route dan state

| Layar | Rencana komposisi |
| --- | --- |
| Shell | Header tunggal per layar, empat tab bawah; tab disembunyikan pada form/detail/subhalaman, viewer di atasnya. URL sebagai sumber navigasi. |
| Beranda | Sapaan/profil sesi, jumlah area/project, ringkasan kewajiban terpisah current/susulan, enam pintasan, grouped managed-project preview. |
| Laporan | `/reports?tab=obligations|history`; filter project/type dan page di URL. `/history` lama redirect ke tab history dengan parameter tervalidasi. |
| Form | Keterangan → Foto → Konfirmasi; satu dialog kirim final; parameter dikonfirmasi form-context backend. Konteks weekly terkunci, urgent tanggal dapat dipilih. |
| Riwayat/detail SM | Cuplikan, jenis/periode/tanggal, author, on-time/late; full detail dan viewer; Back kembali ke tab/filter/page/scroll asal. Deep link invalid tidak mengambil record pertama. |
| Laporan SPV | Filter area aktif; kelompok tanggal dari hasil server; muat sebelumnya melalui pagination nyata; detail isi/foto tanpa approval/revisi/klasifikasi atau status dibaca. |
| Keuangan | Pilih project, detail area/minggu, total/kategori/areaBreakdown, list berpaginasi, viewer bukti, panel cakupan ekspor XLSX. |
| Project | Satu kartu per project; detail area SM, Drawing aktif, Comms In/Out attachment-only plus pencarian. |
| Akun/Bantuan | username/phone/role aktual, logout API+cache cleanup; FAQ dan kontak sah, tanpa email/nomor dummy. |

Prinsip state: pilihan project/minggu/area/kategori/page masuk query key. Request lama tidak menimpa hasil filter baru. Setiap panel memuat/empty/error+retry/success sendiri; jangan mengganti error ringkasan dengan nol atau semua kewajiban selesai. Skeleton hanya area konten; shell tidak menghilang ketika data loading.

Pola SPV yang diadaptasi: React Hook Form + Zod; stepper; caption dialog; preview; upload dua worker/bounded; per-photo progress/retry/reselect; status uploading/saving/failed/unknown; abort dan konfirmasi keluar; clear draft setelah submitted/cancel; server reconciliation sebelum retry unknown. Tidak menyalin field WORK/NO_WORK/cuaca/worker count atau kuota SPV ke SM.

Draft sessionStorage SM dipisah berdasarkan user + jenis + area + weekStart atau reportId urgent stabil. Simpan teks, eventDate, step, caption, metadata session/file; tidak menyimpan kredensial atau menjanjikan file lokal pulih setelah reload. Foto lokal yang hilang diminta dipilih ulang. Logout/pergantian akun memusatkan cleanup kedua prefix SPV/SM, abort, blob URL revoke dan auth-generation guard.

Back perangkat: viewer/modal ditutup dahulu; form bertahap kembali satu tahap; saat upload dapat membatalkan dengan dialog; saving/unknown perlu memastikan hasil backend. Teks/keterangan/foto/tanggal/area termasuk dirty state. Jangan menyalin handler prototipe yang hanya mengecek teks.

UI menampilkan tanggal DD/MM/YYYY atau format tanggal Indonesia, tanpa jam pengiriman. Deadline weekly tetap menyebut 18.00 WIB. Kalender validasi tetap ISO DATE pada API; date formatting bukan otorisasi. Tingkat sentuh 44–48 px, safe area, keyboard, 200% text, reduced motion, focus trap dialog, dan zoom browser diperiksa.

## 7. Ekspor data dan integritas workbook

1. Panel export memuat project/periode/area saat ini; kategori default Semua, dapat dipilih eksplisit. Label cakupan tampil sebelum unduh. Total ekspor hanya dataset tersebut, bukan satu halaman UI.
2. Backend memvalidasi role, target dan scope sebelum mengambil snapshot bounded. Rincian dan agregasi harus konsisten meskipun transaksi baru masuk; gunakan snapshot query/transaksi baca singkat atau agregasi dari hasil snapshot yang sama. Query tidak mengambil bytes foto.
3. Typed DTO renderer: expenseId internal untuk trace/test, expenseDate, projectId/code/name, areaId/code/name, supervisorId/name pembuat, category enum/label, description, amount integer, proofPhotoCount. Jangan deduplikasi berdasarkan nama/kode saja.
4. Renderer template terpisah dari scope repository. Semua string input ditulis sebagai literal string, tidak menjadi formula dari awalan `=`, `+`, `-`, `@` atau hyperlink eksternal yang tidak diminta.
5. Referensi chart/table/named range/dropdown dinamis mengikuti data. Tabel header-only/empty tidak menambah transaksi fiktif. Cache formula/chart, MIME, nama file, unzip integrity dan open-without-repair diuji.
6. `SUBTOTAL` strip mengikuti filter lokal Data; dashboard tetap snapshot seluruh data ekspor. Buku bukan alat import/edit DB. Menambahkan baris manual tidak dijanjikan menyinkronkan aplikasi.
7. Nol data: total/count nol; kelengkapan bukti, rata-rata, perubahan/proyeksi yang tidak terdefinisi tampil tidak tersedia. Tanggal mendatang tidak menyamar sebagai nol aktual.
8. Tata cetak landscape dan print area mencakup **grafik di bawah baris sel terakhir**. Pada referensi, kedua chart berjangkar mulai row index 44; `max_row=44` tidak cukup menentukan batas cetak/render.
9. Jangan menulis file hasil export ke template di disk. Model referensi immutable dan berversi; penggantian model client mengubah versi/template adapter tanpa mengubah aturan scope data.

## 8. Task dan urutan implementasi

Matriks di bawah adalah urutan rancangan awal. Status aktual telah diperbarui pada [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md) dan `07-development-plan.md`. PIC: Solo; lingkup E2E kecuali disebutkan. Nama file baru adalah rancangan, bukan klaim file telah ada.

| Task | Milestone / pekerjaan | File utama yang akan disentuh | Dependensi dan AC |
| --- | --- | --- | --- |
| SM-00 | M0: proof renderer template, chart/cache, dynamic rows dan pilihan dependency | `shared/finance/export/*` (rancangan spike), fixture template, manifest package setelah izin | Mulai; AC-SM-10/11/12 |
| SM-01 | M0: policy/DTO/errors, matriks scope/calendar | `workspaces/fields/site-manager/reports/*`, `shared/site-manager-reports/*`, `core/errors/*`, docs kontrak | Keputusan D01–10; AC01/02/03/04 |
| SM-02 | M0: schema eventDate dan session SM, SQL+constraint+rencana rollback | `prisma/schema.prisma`, migration SQL baru; repository sesi SM baru | SM-01; migrasi belum dieksekusi; AC03/04/05 |
| SM-03 | M1: obligation/history/form-context, backlog arsip dan filter server | report route/controller/service/repository, policy kalender; read mapper Office | SM-01/02; AC01/02/03/06 |
| SM-04 | M1: init/upload quota/cancel/status/finalization idempotent | uploads validation/guard/reservation/cleaner/file policy, sesi SM, submit service/repository | SM-02/03; AC03/04/05/13 |
| SM-05 | M1: auth draft cleanup dan form SM tiga langkah | fitur SM reports `schemas/hooks/lib/components`, primitive SPV yang layak dipakai ulang, `core/auth/auth-lifecycle.ts` | SM-03/04; AC04/05/07/13 |
| SM-06 | M2: shell empat tab dan navigasi URL | SM shell, app page/layout/history redirect, return context whitelist | SM-01; AC07/08 |
| SM-07 | M2: Home dan grouped Project data/UI | `shared/field-home/*`, SM projects route/controller/reader, fitur SM home/projects | SM-06; AC01/08/09 |
| SM-08 | M2: Riwayat/detail SM dan viewer | SM reports list/detail api/types/hooks/UI, file metadata/guard, shared viewer | SM-03/06; AC06/07/13 |
| SM-09 | M2: SPV reader filter/pagination/cuplikannya | SM supervisor-reports + shared reporting DTO/repository, viewer | SM-06; AC09/13 |
| SM-10 | M3: Finance scope/query, context, summary/areaBreakdown | shared finance validation/service/repository, SM finance route, FE finance types/api/hooks | SM-01; AC09/10 |
| SM-11 | M3: Export XLSX template terpilih dan UI | SM export route/controller/service, renderer/assets, FE export panel; template v1 | SM-00/10; AC10/11/12 |
| SM-12 | M3: Drawing/Comms/Profile/Help | SM project subpages/api/hooks, read guards existing, account UI; Comms mengikuti SPV | SM-07; AC09/13 |
| SM-13 | M4: tests, typecheck/lint/build, boundaries, pemeriksaan query | BE/FE tests yang terkait; checklist manual akun/DB/Drive | Semua task fitur; seluruh AC |
| SM-14 | M4: sinkronisasi dokumentasi hasil, rilis dan handoff | docs 00–07 kedua repo, catatan implementasi, manual test, release notes | SM-13; hasil nyata dipisahkan dari mock/manual pending |

Jalankan task per fitur sampai E2E dan ceknya selesai sebelum modul berikutnya. File fokus mengikuti ≤200 baris, fungsi kecil, tanpa prisma di service/controller, tanpa API langsung dari komponen. Touchpoint shared (schema, upload cleaner, auth-lifecycle, finance controller/DTO, file guard) selalu dicek regresi SPV/Office.

## 9. Acceptance criteria dan traceability

| ID | Kebutuhan / jejak | Bukti penerimaan |
| --- | --- | --- |
| AC-SM-01 | US-32/33, BR-42/46 | Home current/susulan benar; late-submitted tidak masuk missing; zero area bukan error yang disamarkan. |
| AC-SM-02 | US-33, BR-46/47 | Empat keadaan badge, global/filter counts, weekly Monday, exact cutoff 18 WIB dan +1 ms, minggu depan ditolak. |
| AC-SM-03 | US-33, BR-46 | Mantan assignment mengirim weekly target sah pada project selesai/arsip melalui form dan foto nyata; di luar tanggung jawab ditolak, urgent lama tidak ikut terbuka. |
| AC-SM-04 | US-33, D04/D09 | eventDate default WIB, masa depan ditolak, tanggal di luar assignment ditolak, legacy null dilabeli Tanggal kirim; 1–20 foto dan batas teks/caption SM. |
| AC-SM-05 | US-33, integritas upload | Submit identik paralel/retry hanya satu report; changed payload conflict; kuota 20 atomik; request unknown di-reconcile dengan ID sesi; cancel vs finalize/cleanup tidak menghapus file attached. |
| AC-SM-06 | US-33, BR-48 | List summary ringan; filter sebelum pagination; detail/file scope sama; membuka laporan lama dan Office tetap bekerja. |
| AC-SM-07 | US-32/33 | Tiga tahap, edit review, caption modal, sessionStorage per user/context, reload/reselection, logout lintas tab, Back/refresh/deep link dan dirty states bekerja. |
| AC-SM-08 | US-32, BR-42 | Empat tab, alias history, return route aman; no first-record fallback; grouped project tidak menggandakan jumlah. |
| AC-SM-09 | US-13/20/23/36, BR-03/35/40/48/54 | SPV >30 report dapat dimuat; SM aktif membaca SPV pra-tugas, area lain ditolak; Drawing/Comms project benar; tidak ada gambar Comms atau mutasi SM. |
| AC-SM-10 | US-36, BR-50..55 | Project+area+minggu+category konsisten; aggregate seluruh scope; dataset export sama; 5000 batas, presisi dan string literal aman. |
| AC-SM-11 | US-36, D05 | File XLSX dua sheet mengikuti template v1, dua grafik asli, chart/table/merge/validation references dinamis, rupiah dan DATE typed; file membuka tanpa repair; output per area 0/1/4/lebih banyak dan dataset kosong valid. |
| AC-SM-12 | US-36, D05 | Fixture 24 transaksi = Rp16.830.000/36 foto; seluruh rekap/matriks/tren sama; subtotal lokal mengikuti filter; provenance Supervisor lama tidak berubah; formula dan chart bereaksi saat data disalin/diubah pada salinan test. |
| AC-SM-13 | BR-42/48/54, privasi | 401/403/404 nyata, CSRF, scope file sebelum304, revoked session, query-cache/async stale tidak menampilkan data akun lama. |

Uji otomatis: unit policy, HTTP integration route/role, repo/DB transaction untuk race kritis, FE hooks/API/form state. Tests tidak diubah agar sekadar lulus. Baseline run baru dicatat saat implementasi dimulai; hasil sebelumnya bukan bukti paket SM telah diuji.

Uji manual browser/staging: akun SM aktif/mantan/area lain, Owner/Admin Office, SPV; PostgreSQL dan Drive nyata, upload/refresh/cancel/network response lost; viewport320/390/448/desktop, keyboard, text200%, reduced motion, Back Android. Uji workbook pada Excel, filter lokal, formula/cache, baris dinamis, chart/print continuation. Impor Sheets diperiksa bila kompatibilitas dijanjikan. Semua manual yang belum dijalankan ditandai pending, bukan pass.

## 10. Gate mulai, migrasi dan rilis

1. **Persiapan saat ini:** simpan dokumen, referensi immutable+manifest, matriks task/AC; tidak mengubah aplikasi.
2. **Mulai coding:** setelah pengguna mengonfirmasi mulai, periksa ulang status/branch dan ambil baseline check. Kerjakan SM-00/01 terlebih dahulu; jangan langsung merombak seluruh FE.
3. **Dependency:** setelah SM-00 memilih renderer yang terbukti, tampilkan versi/perintah paket kepada pengguna; instalasi belum diotorisasi oleh permintaan persiapan ini.
4. **Migrasi:** SQL disiapkan dan ditinjau; backup, DB target, staging, backfill/null legacy, constraint serta rollback disetujui sebelum eksekusi. Jangan membalik status migration lama berdasarkan catatan historis.
5. **Rilis:** pasangan BE/FE terkoordinasi karena DTO Home/summary, session submit dan eventDate berubah. Uji caller Office/shared; tidak mengganti CSV Office. Commit/push/deploy mengikuti instruksi pengguna, tidak dilakukan pada persiapan.
6. **Revisi client:** pertahankan template v1 sampai model baru disetujui. Versi baru disimpan dengan hash baru; jangan menimpa bukti template lama.

## 11. Hasil persiapan dan batas verifikasi

- Workbook pilihan pengguna dibaca secara typed; struktur, formula, tabel, freeze, merge, dua chart dan nilai sumber diperiksa; kedua sheet serta chart dirender untuk review.
- Salinan referensi BE/FE dan manifest cocok hash dengan sumber yang diperiksa. Workbook sumber tidak ditulis ulang.
- Masalah renderer pada formula teks dicatat sebagai keterbatasan engine review, bukan klaim Excel asli gagal.
- Belum ada kode fitur, schema/migrasi baru, dependency produksi, tes paket SM baru, login browser akun aplikasi, uji Drive, atau deployment.
- Langkah berikutnya setelah konfirmasi mulai: **SM-00 proof template renderer** dan **SM-01 policy/DTO**, baru perubahan schema dan alur laporan.
