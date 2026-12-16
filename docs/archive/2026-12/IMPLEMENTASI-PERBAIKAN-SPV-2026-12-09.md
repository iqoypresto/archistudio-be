# Implementasi perbaikan SPV — 9 Desember 2026

Status: implementasi E2E pada working tree `develop` BE dan FE, mengikuti [rancangan yang disetujui](RANCANGAN-PERBAIKAN-SPV-2026-12-09.md). Tidak ada commit, push, deploy, instalasi package, atau migrasi baru. FE/BE perlu dipasang sebagai pasangan karena respons Home berubah.

## Hasil perubahan

| Bagian | Implementasi |
| --- | --- |
| Home | Label Tepat Waktu, Terlambat, Belum Dikirim. Query BE menghitung semua kewajiban penugasan area/project aktif, termasuk minggu sebelumnya dan hari ini, dengan kalender/libur/WIB. FE hanya membaca angka `assignmentSummary`. |
| Daftar laporan | Filter dihapus; refresh, pagination, kartu, status backend dan urutan tanggal tertua dipertahankan. Filter Riwayat tetap tersedia. |
| Upload foto | Status full-width tepat di bawah foto; retry/pilih ulang terpisah. Keterangan dibuka melalui modal foto/textarea; Simpan memperbarui foto berdasarkan ID, Batal/Tutup tidak mengubah caption lama. |
| HEIC | Modal mencoba preview lokal, kemudian preview file READY. Browser tanpa dukungan HEIC mendapat penjelasan sambil menunggu; thumbnail HEIC yang sudah uploaded memakai endpoint thumbnail privat. |
| Viewer SPV | Komponen preview/viewer sendiri untuk foto laporan dan bukti expense; gambar Drawing/Comms memakai viewer yang sama, dokumen non-gambar tetap memakai viewer dokumen existing. Loading/error/retry ditangani. |
| Portal/tema | Dialog, sheet dan select SPV membawa token SPV melalui `supervisor-ui.css`. Tema cokelat existing dipertahankan; warna kategori dideklarasikan sebagai token. |
| Detail riwayat | Tombol Kembali ke Riwayat di konten dihapus; header back tetap. |
| Keuangan utama | Header utama SPV, info khusus SPV, total/chart tengah, rincian kiri, kartu riwayat lebih terbaca dan aksen kategori. |
| Keuangan baru | `/fields/supervisor/finance/new`, form RHF/Zod satu halaman tanpa step. Project/area informasi tetap. Tanggal, kategori, nominal, keterangan dan bukti divalidasi. |
| Konteks/data | GET expenses/context memberi konteks aktif dan pasangan project/area historis milik actor. History memakai Prisma area.findMany dengan relasi expenses.some dan select minimal; tidak mengambil seluruh transaksi untuk deduplikasi di FE. List/count/summary memakai pemilik/project/area/minggu yang sama. |
| Penyimpanan expense | BE resolve konteks aktif; body project/area opsional hanya assertion kompatibilitas. Recheck di transaksi memakai lock supervisor/project/area, file proof READY/target/uploader dan lock file. ID+payload identik mengembalikan record yang sama; ID sama dengan isi berbeda -> konflik. |
| Retry/form lifecycle | Bukti yang selesai diunggah digunakan ulang saat retry dalam halaman yang sama. Upload/request browser dibatalkan saat form unmount/logout; respons sesi lama tidak memicu navigasi keuangan. Request yang sudah diterima server dapat tetap selesai. |
| Navigasi expense | Minggu/area/page tersimpan di URL, pergantian konteks reset halaman, sukses mengganti route form dengan halaman minggu transaksi. |
| Async states | AsyncStateView di Home/riwayat/keuangan dan halaman lain; skeleton mengikuti konten home/reports/history/detail/project/files/form/finance. Bottom navigation shell tidak dibungkus loading data; bootstrap auth tidak menggambar skeleton navigasi. |
| shadcn | Tombol native pada SPV diganti Button; kategori memakai Select; report type/cuaca RadioGroup; upload Progress. Primitive tambahan memakai Base UI yang sudah terpasang. |

## Bukti query database — baca saja

1. Rekonsiliasi `client_supervisor2`, 9 Desember 2026 pukul 17.46 WIB: **6 tepat waktu, 3 terlambat, 10 belum dikirim**. `assignmentSummary.missing` sama dengan seluruh `pendingDates`: **10**. Total work items kebetulan 10 pada snapshot tersebut; secara umum daftar juga dapat berisi laporan terkirim terlambat sehingga total seluruh kartu tidak selalu sama dengan missing.
2. Keuangan akun yang sama, minggu **7–13 Desember 2026**: **1 transaksi, Rp30.000**. List/count/summary cocok; akses service detail expense pemilik lain ditolak **403 AREA_SCOPE_FORBIDDEN**. Tidak mengambil bytes bukti atau mengubah transaksi.
3. **10 fixture PostgreSQL lulus**: kategori tepat waktu/terlambat/missing, kewajiban minggu lampau, libur, awal assignment, awal project, assignment mendatang/berakhir, project selesai/arsip, pergantian hari WIB, dan batas akhir project. Fixture memakai SELECT dengan CTE yang membayangi nama tabel; tidak membuat tabel/schema atau menulis data bisnis.

Snapshot database bukan angka permanen, dapat berubah setelah laporan/transaksi berikutnya.

## Verifikasi otomatis

| Pemeriksaan | Hasil |
| --- | --- |
| BE test suite | 181 tes / 42 file lulus, tanpa skip/todo |
| FE test suite | 82 tes / 21 suite lulus, tanpa skip/todo |
| BE typecheck | Lulus |
| BE typecheck:scripts | Lulus |
| FE typecheck | Lulus; juga dijalankan oleh build |
| Lint BE/FE | Lulus |
| Build BE/FE | Lulus |
| BE boundary check | Lulus: core/shared/Office/SPV/SM |
| git diff --check | Lulus pada kedua repo |
| Hallmark static sweep | 12 file/scope komponen baru: 0 FAIL, 0 REFLEX, 0 WARN. Render tier tidak dijalankan. |
| Fresh-context source review | Dua temuan diselesaikan: preview HEIC dan penerusan filter area summary SM. Tidak ada klaim visual/browser. |

Tes baru mengunci konteks aktif, manipulasi ID, tanggal di luar assignment, assignment ganda, histori sendiri, pemilik list/detail, area/week summary, recheck saat simpan, retry ID identik/berbeda, kontrak Home serta validasi dan parameter API FE.

Semua file source baru/fitur yang diubah berada di bawah 200 baris. `src/app/globals.css` adalah file global existing yang sudah lebih dari 200 baris; perubahan hanya menambahkan import stylesheet SPV, bukan merombak styling Office.

## Skrip pemeriksaan baca saja (BE)

Dijalankan dari root repo BE dengan konfigurasi DB aplikasi. Tidak menampilkan kredensial.

```powershell
node node_modules/tsx/dist/cli.mjs scripts/check-supervisor-summary-fixtures.ts
node node_modules/tsx/dist/cli.mjs scripts/check-supervisor-home.ts client_supervisor2
node node_modules/tsx/dist/cli.mjs scripts/check-supervisor-finance-scope.ts client_supervisor2
```

Pemeriksaan finance dibatasi maksimal 1.000 transaksi pada satu konteks/minggu. Tanpa data, skrip menyatakan tidak ada konteks dan tidak menganggapnya pembuktian akses terhadap data nyata.

## Verifikasi yang masih dilakukan pengguna

Pengguna memilih menjalankan sendiri [uji manual SPV/SM](UJI-MANUAL-SPV-2026-12-09.md), termasuk unggah 15 foto SM dan membaca 15 foto laporan SPV dari sisi SM. Belum ada screenshot, pemeriksaan perangkat/keyboard, uji jaringan browser/Drive nyata, ataupun klaim deployment untuk paket ini. Keberhasilan upload 15 foto SPV sebelum paket ini adalah laporan pengguna.

Paket ini tidak menjalankan migrasi UTC atau migrasi lain yang sudah tersedia pada repo. Gate operasional pada dokumen terdahulu tetap terpisah.

## File utama untuk review tim

- BE: shared/reporting/report-summary.repository.ts; workspaces/fields/supervisor/home/home.service.ts.
- BE: shared/finance/expense-context.*, expense-write.guard.ts, expense.repository/service/validation/controller.ts; supervisor/finance/expense.route.ts; shared/uploads/upload-field-attachment.service.ts.
- FE: supervisor/components/SupervisorDialog, SupervisorPhotoPreview/Viewer, SupervisorFilePreview, SupervisorContentSkeleton; supervisor-ui.css.
- FE: supervisor/features/finance (API, hooks, schema, context types, form/page/summary/history); route finance/new.
- FE: HomeAssignmentSummary, PhotoCaptionDialog, PhotoUploadQueue, riwayat/detail, skeleton/layout dan kontrol terkait.

Kontrak delta lengkap terdapat di [05-api-contract.md](05-api-contract.md); aturan aktif/historis dan UI di [02-prd.md](02-prd.md) dan [06-ui-design.md](06-ui-design.md).

## Koreksi runtime Prisma sesudah uji pengguna

Log pengguna menunjukkan POST expenses gagal 500 setelah bukti berhasil diunggah. Penyebab: SELECT pg_advisory_xact_lock(...) mengembalikan kolom PostgreSQL void yang tidak dapat dideserialisasi queryRaw Prisma. Query diperbaiki menjadi SELECT 1 AS locked FROM pg_advisory_xact_lock(...), tetap berparameter dan mempertahankan lock sampai akhir transaksi. Guard assignment yang memakai pola serupa juga diperbaiki.

Tes sebelumnya memakai mock query lock sehingga tidak mendeteksi tipe hasil PostgreSQL ini. Skrip BE check-prisma-advisory-lock.ts sekarang mereproduksi error lama, lalu menguji guard assignment dan expense dengan lock nyata; semuanya lulus tanpa membuat expense atau assignment. Uji kirim expense dari browser tetap perlu diulang pengguna; keberhasilan guard tidak diklaim sebagai submit browser E2E.

Konteks riwayat expense telah disesuaikan ke Prisma Client: area.findMany dengan expenses.some(supervisorId), select project/area minimal, dan orderBy. SQL khusus tetap dibatasi untuk kalender tanggal yang belum memiliki row laporan dan lock PostgreSQL, dengan alasan eksplisit. Prisma Client menjadi pilihan pertama untuk CRUD, relasi, filter, count dan agregasi yang bisa diungkapkan melalui API model. Tidak ada instalasi atau migrasi baru.

## Perapian UI dan audit Prisma SPV lanjutan

- Home: catatan "Belum Dikirim mencakup..." dan ikon tiga metrik dihapus; definisi/angka backend tidak berubah.
- Foto langkah 2: placeholder "Belum ada keterangan" dihapus. Caption yang ada tampil ringkas maksimal dua baris; tombol Tambah/Edit keterangan tetap.
- Keuangan: judul tambahan Catatan Pengeluaran dan ikon informasi dihapus; tombol Catat Pengeluaran tetap. Project/area ditampilkan dalam ExpenseProjectContext dengan label aktif/historis yang jelas, dipakai juga di form baru.
- Form expense: padding horizontal tambahan, nominal berformat ribuan saat diketik (1.500.000), nilai RHF/payload tetap digit rupiah (1500000). Nominal invalid/di atas safe integer tetap ditolak schema.
- Bukti foto: tombol Pilih/Ganti Foto Bukti, instruksi foto struk/nota, format/ukuran, thumbnail, nama file dan Periksa Foto Bukti. Validasi format/ukuran dilakukan saat memilih dan sebelum review.
- Alur simpan: Tinjau & Simpan -> modal konfirmasi -> Unggah & Simpan -> animasi/progres unggah -> animasi menyimpan -> animasi berhasil hanya setelah respons BE sukses. Lihat Riwayat Pengeluaran menutup alur; gagal memberi Coba Lagi/Kembali ke Form. Bukti READY digunakan ulang bila konteks sama. Reduced motion dihormati.
- Invalidasi expense menandai cache stale tanpa refetch sebelum layar sukses; data dimuat kembali saat membuka riwayat. Menghindari refetch konteks yang tidak diperlukan di tengah konfirmasi sukses.
- Audit query E2E dan alasan hybrid disimpan terpisah di [AUDIT-QUERY-SPV-2026-12-09.md](AUDIT-QUERY-SPV-2026-12-09.md). Enam call site raw aktif dialihkan ke Prisma Client, dua SQL legacy dihapus; scope project memakai predicate relasi langsung.

Verifikasi paket lanjutan: 188 tes BE dan 86 tes FE lulus. Format nominal dan urutan/abort/retry penyimpanan memiliki tes baru. Pengecekan DB baca saja membuktikan scope project/area dan metadata gambar. Uji browser animasi/picker tetap belum dijalankan agen.

## Revisi bukti dan konfirmasi pengeluaran

Lihat [REVISI-BUKTI-PENGELUARAN-SPV-2026-12-09.md](REVISI-BUKTI-PENGELUARAN-SPV-2026-12-09.md) untuk kompresi bersama laporan harian, worker lokal, state siap, modal, redirect otomatis, build Tailwind dan bukti pengujian terbaru. Bagian ini menggantikan navigasi sukses manual dan batas ukuran awal JPG/PNG pada catatan sebelumnya.
