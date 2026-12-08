# 02 — PRD dan status implementasi E2E

Status dibandingkan dengan source BE/FE `develop` pada 8 Desember 2026. Ini adalah kebutuhan **dan** status implementasinya; `Ada di kode` tidak berarti sudah diuji di browser atau production. ID `BR-*` lama dipertahankan sebagai rujukan keputusan; katalog rinci historis berada di `architecture-revision/02-prd.md`.

| Kebutuhan / rujukan | Perilaku yang disetujui | Status kode saat audit |
| --- | --- | --- |
| Auth, `BR-04/05` | Login, logout, refresh; disable memutus akses berikutnya | Ada: cookie HttpOnly, CSRF, cek sesi+akun DB, revoke saat disable. Browser HTTPS/multi perangkat belum diuji langsung. |
| Role dan area, `BR-42/43` | SPV satu area aktif; SM beberapa; riwayat penugasan | Ada di service/repository dan pengujian mock; uji konkurensi PostgreSQL nyata belum dilakukan. |
| Harian SPV, `BR-44/45` | Cutoff 17 WIB; terlambat tetap diterima; tanggal tertua wajib dahulu | Ada. BE mengirim obligation/status, FE membantu menonaktifkan aksi yang belum boleh. Tidak ada endpoint unlock. |
| Weekly/urgent SM, `BR-46/47` | Weekly per area per minggu, Sabtu 18 WIB; susulan minggu lalu diterima; urgent mandiri | Ada di route/service dan UI. Penyimpanan/Drive E2E browser belum diuji. |
| Visibilitas laporan, `BR-48` | Owner membaca laporan; SM aktif membaca laporan SPV sebelum masa tugasnya | Ada untuk baca laporan/foto pada scope area aktif. Akses setelah penugasan berakhir belum diputuskan. |
| Revisi SPV, `BR-49`, `US-37`, `AC-37.1/37.2` | SPV/SM mengajukan revisi, SPV mengubah, audit jejak | **Gap:** tidak ada endpoint aktif pengajuan/perubahan revisi pada route laporan saat ini. Jangan tampilkan sebagai kemampuan selesai. |
| Expense, `BR-50..55` | SPV mencatat pengeluaran, ringkasan mingguan; role berizin membaca/ekspor | Pencatatan, baca, agregasi dan ekspor ada. Format ekspor BE **CSV**, bukan `.xlsx`; klaim “Excel file” berarti dibuka Excel, bukan workbook native. Pengajuan revisi expense tidak terlihat pada route aktif. |
| Office | Project/area/member, dashboard, laporan, archive, drawing, dokumen, comms, PDF, freelance/Agent payment | Route dan UI ada. Izin dan scope tetap harus diuji dengan akun nyata sebelum rilis. |
| File privat | Upload resumable, simpan metadata, baca berizin | Ada. Drive nyata dan seluruh role target belum diuji pada audit ini. |

## Kriteria penerimaan kritis yang terverifikasi di source

- `AC-44.1/44.2`: tepat 17:00:00.000 WIB tidak terlambat; +1 ms terlambat.
- `AC-45.1`: jika ada tanggal wajib lebih lama, submit tanggal lebih baru mendapat `409 PREVIOUS_REPORT_REQUIRED`.
- Weekly SM untuk minggu lampau boleh dibuat jika penugasan mencakup Sabtu minggu itu; urgent tidak mengisi kewajiban weekly.
- Auth tidak menerima Bearer; data role dari user DB terbaru. Disable mencabut sesi untuk request baru setelah transaksi selesai.

## Batas ruang lingkup

Tidak ada lock tunggakan/manual unlock aktif. Tidak ada approval SM untuk laporan SPV. `ReportUnlock` di schema adalah residu historis, bukan fitur. Modul revisi laporan dan revisi expense yang dijanjikan spesifikasi lama harus diputuskan sebagai pekerjaan lanjutan, bukan dianggap telah memenuhi acceptance criteria. Lihat [audit](AUDIT-E2E-2026-12-08.md).
