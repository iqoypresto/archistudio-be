# Skenario manual Fields — Supervisor dan Site Manager

> Mulai tes berdua dari [MANUAL_TEST.md](../MANUAL_TEST.md). Rujukan detail lengkap ada di [MANUAL_TEST_TEKNIS.md](../MANUAL_TEST_TEKNIS.md); file ini adalah lampiran awal.

Bagian ini melanjutkan `MANUAL_TEST.md` dan skenario Office. Gunakan `P_ID` untuk project **MT26**, `A_ID` untuk area A milik `supervisor`, dan `B_ID` untuk area B milik `supervisor2` bila disiapkan. Penugasan Supervisor mulai **D-1**; penugasan `site_manager` mencakup area A. **D0** adalah tanggal hari ini dalam WIB, **D-1** sehari sebelumnya, **W** hari Senin dari minggu yang memuat tanggal pengeluaran. Semua UUID, timestamp, tanggal, host, token, ukuran file aktual, dan identitas sesi bertanda huruf kapital adalah **perlu diverifikasi/diganti dari hasil runtime**, bukan nilai literal untuk dikirim. Seed menyediakan username, bukan email; gunakan akun yang benar-benar masih ada setelah reset.

Semua path request di bawah relatif terhadap base API aktual, default `/api/v1` (`fe/src/core/api/http-client.ts`, mount `be/src/workspaces/router.ts`). Header mutasi: `Content-Type: application/json`, cookie sesi `[DISAMARKAN]` yang dikirim otomatis, dan `X-CSRF-Token: [DISAMARKAN]`. GET memakai cookie yang sama. Respons JSON ditulis sebagai **cuplikan field penting**, bukan seluruh body. Biner upload memakai header khusus yang dijelaskan di F-03. Kontrol umum sesi, jaringan, validasi, dan double submit mengikuti bagian cek umum panduan utama; jangan mengulang untuk setiap form.

Tidak ada request langsung browser ke Supabase dalam alur ini. Browser memanggil Express; Prisma/SQL dan panggilan Drive berlangsung di server. Cocokkan mutasi pada dashboard database dan log server. Nama file akhir/ID Drive hanya dipastikan dari `stored_files` dan folder Drive yang sesuai; jangan menganggap nama lokal dipertahankan verbatim. Tidak boleh ada hash kata sandi, credential database, OAuth refresh token, URI sesi Drive terenkripsi/dekripsi, atau data pengguna di luar cakupan pada body respons.

## F-01 — Kritis — Keadaan kosong sesudah reset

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

## F-02 — Kritis — Konteks penugasan, project, dan kewajiban tertua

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

## F-03 — Kritis — Happy path laporan WORK dengan upload nyata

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

## F-04 — Kritis — Hari tanpa pekerjaan dan batas waktu hari ini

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

## F-05 — Kritis — Worst/edge validasi report dan upload sebelum request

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

## F-06 — Kritis — Worst urutan tanggal, duplikat, dan sesi milik aktor lain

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

## F-07 — Sedang — Riwayat/report detail, gambar, dan scope role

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

## F-08 — Kritis — Happy path pengeluaran Supervisor dengan dua bukti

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

## F-09 — Kritis — Worst/edge pengeluaran: batas dan scope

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

## F-10 — Sedang — Keuangan SM, filter area/kategori dan XLSX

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

## F-11 — Kritis — Happy path laporan mingguan SM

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

## F-12 — Kritis — Worst/edge SM: duplikat mingguan, tanggal, foto, payload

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

## F-13 — Kritis — Laporan mendesak SM dan PDF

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

## F-14 — Kritis — Aksi bersamaan dan respons pengiriman tidak pasti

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

## F-15 — Sedang — Hak baca setelah akhir penugasan / project selesai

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

## Temuan dari pembacaan source Fields

1. Akun seed tidak memiliki email dan aplikasi login memakai `identifier` nomor HP/username; jangan mengganti kolom email dengan email rekaan. Role OWNER, ADMIN, SITE_MANAGER, SUPERVISOR tersedia dalam seed, tetapi keberadaan/aktivasi akun saat ini perlu diverifikasi pada database yang akan direset.
2. Batas bisnis harian memakai WIB 17.00; laporan mingguan SM memakai Sabtu 18.00 WIB. Jangan mengharapkan timezone project menggeser dua cutoff itu. Uji cutoff nyata yang belum dilakukan harus ditandai belum diuji.
3. Beberapa inner route report menyebut role lebih luas, tetapi parent `/fields/supervisor` tetap khusus SUPERVISOR dan parent `/fields/site-manager` tetap khusus SITE_MANAGER. Gunakan surface Office untuk Owner/Admin, bukan menyimpulkan izin dari inner route saja.
4. Batas foto Supervisor 1–15 (caption 250), SM 1–20 (caption 500), bukti expense 1–10. Source input Supervisor menerima JPEG/PNG/HEIC/HEIF; output upload maksimal 5 MiB. Validasi manager-file internal menerima hasil persiapan JPEG/PNG/WebP. Jangan menyamakan seluruh batas/mime tersebut.
5. Reset database tidak membersihkan draft lokal/session storage browser. Sebelum pengujian bersih gunakan mekanisme browser yang dijelaskan pada persiapan panduan utama; draft dengan session/report ID lama bisa mencoba memakai referensi yang sudah tidak ada setelah reset.
6. Test sebelumnya menemukan draft sessionStorage JSON rusak dikembalikan `null` tetapi entri rusaknya tetap ada (`fe/src/workspaces/fields/supervisor/features/reports/lib/supervisor-report-session.ts`). Tidak diperbaiki dalam tugas ini.


