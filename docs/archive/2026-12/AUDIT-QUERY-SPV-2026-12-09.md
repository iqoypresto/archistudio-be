# Audit query SPV E2E — 9 Desember 2026

## Keputusan

Gunakan **Prisma Client sebagai pilihan pertama** untuk CRUD, filter, relasi, count, agregasi dan upsert sederhana. Pertahankan **hybrid Prisma + SQL berparameter** untuk operasi kalender tanpa row laporan, pagination gabungan kewajiban, lock PostgreSQL dan operasi atomik bersyarat.

Audit menelusuri FE API/hook -> router SPV -> controller/service -> repository bersama, termasuk auth, upload, dan file privat. FE tetap memakai Axios/API; tidak menjalankan SQL atau mengakses DB. Tidak ada klaim bahwa raw SQL selalu lebih cepat. Benchmark latency produksi belum dilakukan.

## Query yang dialihkan atau dibersihkan pada perubahan ini

| Bagian | Sebelumnya | Sekarang dan alasan |
| --- | --- | --- |
| Scope project SPV | Raw SELECT mencari ID area penugasan aktif, kemudian query project | Prisma relation filter `areas.some.assignments.some` langsung pada query project. Actor, tanggal WIB, soft delete dan status project tetap difilter. Menghapus query pencarian ID pendahulu. |
| Scope project SM pada repository bersama | Raw SELECT ID area, kemudian query project | `areas.some.siteManagerAssignments.some` dengan rentang tanggal aktif; pemisahan role tetap. |
| Metadata hasil normalisasi upload | Raw SELECT upload_image_results | `uploadImageResult.findUnique` + select empat field yang dibutuhkan. Model sudah tersedia di schema/client. |
| Simpan metadata konversi | Raw INSERT ON CONFLICT | `uploadImageResult.upsert` pada storedFileId, create/update metadata yang sama. |
| Lepas runtime lease | Raw DELETE berdasarkan key/token | `runtimeLease.deleteMany({where:{key,token}})`; token pemilik tetap menjadi syarat. |
| Cleanup rate-limit kedaluwarsa | Raw DELETE berdasarkan expires_at | `rateLimitBucket.deleteMany` dengan batas expiry yang sama. |
| Repository kewajiban legacy | Dua raw SELECT di report-obligation.repository.ts | File dihapus karena bukan jalur aplikasi aktif. Script remediation-db-smoke yang masih mengimpor legacy diperbarui ke ReportObligationService aktif. |

Enam call site raw aktif dialihkan ke Prisma Client; dua call site SQL legacy dihapus. Optimasi scope project juga menghapus pemanggilan pencarian ID terpisah sebelum lookup/list/count project. Jumlah SQL internal untuk relasi masih bergantung pada strategi Prisma; tidak diklaim seluruh respons detail menjadi tepat satu SQL.

Konteks riwayat expense sudah menggunakan `area.findMany` + `expenses.some({supervisorId})` dari koreksi sebelumnya. Ia mengambil project/area unik secara alami melalui model Area, bukan memuat seluruh transaksi untuk deduplikasi.

## Pemetaan alur SPV setelah audit

| Alur/endpoint | Prisma Client | SQL yang tetap digunakan | Alasan |
| --- | --- | --- | --- |
| Auth /auth/me, login, refresh, logout | User/sesi, create, updateMany, pencabutan sesi | FOR UPDATE user pada create/rotasi sesi | Menjaga konsistensi terhadap disable/revoke akun bersamaan. Query model biasa tidak memberikan row lock ini. |
| GET /fields/supervisor/home | FieldBootstrapRepository memakai assignment/area/project select | report-summary.repository dan report-area-status.repository | generate_series membentuk hari wajib termasuk tanggal yang belum memiliki laporan. Agregasi/missing dilakukan DB, bukan FE; libur dan rentang assignment/project tetap sama. |
| GET /reports/my-obligations | Pagination/status disajikan service | report-work-item.repository | CTE kalender + UNION kewajiban belum ada dan laporan terlambat + window tanggal tertua + filter/count/pagination DB. Memindahkan ke FE atau memuat semua laporan untuk dipaginasi tidak dipilih. |
| GET /reports/my-areas-status | DTO service | report-area-status.repository | Kalender kewajiban, pendingDates, status hari ini dan nextAllowedReportDate satu jalur DB. |
| GET /reports dan /reports/:id, Riwayat | findMany/count/select dan findFirst/include | Tidak ada SQL data khusus SPV di jalur baca tersebut | includeTabCounts hanya Owner/Admin; query tab Office di repository bersama tidak dipanggil SPV. |
| POST /reports/submit | Konteks assignment/report, file READY, create report/foto di transaction | report-schedule.repository; report-scope-lock.repository; lock parent/file | Kalender tanggal tertua tetap ditegakkan ulang BE. Lock mencegah ganti assignment/finalize/cancel/cleanup bersaing. |
| Project list/detail/area | Predicate relasi Prisma, findMany/count/findFirst/select | Tidak ada raw query pada ProjectReadRepository | Predicate actor/assignment aktif berada langsung dalam query project. Detail area difilter dengan predicate yang sama. |
| Drawing/Comms | Query model dan pemeriksaan scope project | Lock hanya jika operasi file bersama memerlukannya | Membaca daftar/gambar tidak memerlukan raw query untuk mencari scope project lagi. Viewer tetap menggunakan endpoint file privat. |
| Expense context/list/summary/detail | area.findMany, assignment.findMany, expense.findMany/count/groupBy/findUnique | Tidak ada raw SELECT untuk list/summary/context SPV | GroupBy DB menghasilkan kategori dan total; actor selalu berasal dari sesi. Project/area/minggu list dan summary selaras. |
| POST /expenses | Resolver assignment aktif, validasi bukti, create/retry dalam transaction | Advisory lock supervisor, FOR SHARE project, FOR UPDATE area/file | Transaction saja tidak menggantikan penguncian yang mencegah assignment atau bukti berubah sebelum commit. |
| Upload sesi/chunk/complete/cancel | StoredFile, DriveUploadSession, ReportUploadSession, kuota/count, hasil konversi | Lock user/parent/file dan claim runtime lease | Menghindari slot foto ganda, finalize/cancel bersaing, dan dua proses konversi untuk file yang sama. Metadata hasil gambar kini memakai model Prisma. |
| Rate limit login/upload | Cleanup expiry dengan deleteMany | INSERT ON CONFLICT + CASE + RETURNING | Increment/reset counter fixed-window harus atomik lintas request/proses. Mengganti menjadi read -> update tanpa jaminan atomik menimbulkan race. |
| Runtime lease upload | Release dengan deleteMany | Conditional INSERT ON CONFLICT WHERE expired RETURNING | Claim hanya berhasil untuk lease kosong/kedaluwarsa dalam satu statement atomik. |
| File privat | Akses dan metadata domain melalui model Prisma | Tidak ada tambahan raw SELECT khusus viewer SPV | Scope role/pemilik tetap diperiksa sebelum konten/cache dikembalikan. |

Lock yang dipertahankan berada pada shared/auth/auth.repository.ts, shared/reporting/report-scope-lock.repository.ts, report-upload-session.repository.ts, shared/uploads/upload-lock.repository.ts, upload-reservation.repository.ts, serta shared/finance/expense-write.guard.ts dan expense.repository.ts. Advisory lock mengembalikan proyeksi scalar `SELECT 1 AS locked FROM ...`, sehingga tidak mendeserialisasi kolom void.

## SQL pada modul bersama yang bukan query SPV

- `ExpenseRepository.findManyForSiteManager` dan `weeklySummaryForSiteManager` menggunakan EXISTS yang membandingkan tanggal transaksi dengan masa assignment SM. Branch SPV tidak memanggil metode ini. Temporal join lintas row tersebut dipertahankan dalam SQL; tidak diubah menjadi filter FE.
- `SiteManagerReportRepository` berisi query scope weekly/urgent SM; tidak berada pada router SPV.
- `fetchOfficeReportTabCounts` dan query PDF/arsip Office bukan alur data SPV. Tidak dihitung sebagai query Home/riwayat SPV hanya karena filenya berada di shared/core.
- Perubahan ini tidak mengonversi seluruh SQL Office atau menambah schema untuk memaksakan ORM-only.

## Keamanan dan kriteria hybrid

1. Parameter SQL memakai Prisma.sql/tagged template; tidak membangun SQL dengan interpolasi string input pengguna.
2. Actor/scope diterapkan di BE sebelum list/count/aggregate; menggunakan ORM tidak otomatis memberikan RBAC.
3. Native Prisma dipilih jika dapat menyatakan aturan yang sama dengan jelas, tanpa memuat data berlebih atau menambah request DB yang tidak perlu.
4. SQL khusus dipertahankan bila perlu membentuk row kalender, window/UNION terpaginasikan, row/advisory lock, atau conditional upsert atomik. Alasan dicatat di tabel di atas.
5. SQL yang dipertahankan tetap harus diuji PostgreSQL nyata. Tipe generic queryRaw bukan validasi schema SQL pada compile time.
6. TypedSQL dapat dipertimbangkan untuk query SQL tetap di perubahan terpisah; tidak ditambahkan konfigurasi/codegen/dependency baru pada paket ini.

## Verifikasi

- 188 tes BE / 44 file dan 86 tes FE / 22 suite lulus.
- Regresi baru: scope project SPV/SM dengan predicate relasi dan tanggal WIB, pembacaan/upsert metadata gambar, token release lease, cleanup bucket, format nominal, payload tanpa separator, urutan upload -> save, retry bukti, dan abort sebelum save.
- Pemeriksaan DB baca saja `check-supervisor-prisma-scope.ts client_supervisor2`: 1 project, 1 area, project di luar scope ditolak, metadata hasil gambar cocok. Tidak ada transaksi atau file yang ditulis/dihapus oleh script ini.
- Typecheck, lint, build dan boundary check dicatat pada laporan implementasi. Tidak ada benchmark produksi atau klaim semua SQL lebih cepat setelah refactor.
- Pemeriksaan visual perangkat, konfirmasi unggah expense dari browser, dan uji SM 15 foto tetap dilakukan pengguna sesuai keputusan sebelumnya.
