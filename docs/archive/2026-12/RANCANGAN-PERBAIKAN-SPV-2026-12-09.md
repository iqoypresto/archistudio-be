# Rancangan perbaikan SPV — 9 Desember 2026

Status: disetujui pengguna dalam chat sebelum implementasi. Eksekusi solo E2E; kedua repo menyimpan salinan keputusan yang sama. Perubahan berada di working tree `develop`, tanpa commit/push otomatis.

## Keputusan yang disetujui

| Area | Keputusan |
| --- | --- |
| Penugasan | SPV paling banyak satu area aktif, project mengikuti area; SM dapat beberapa area/project. |
| Home | Tepat Waktu / Terlambat / Belum Dikirim selama penugasan pada area/project aktif, bukan mingguan. |
| Belum Dikirim | Seluruh tanggal wajib sampai hari ini, termasuk minggu lampau dan hari ini; dihitung BE. |
| Kalender | Awal kewajiban = maksimum awal project dan awal assignment; batas = minimum hari ini, akhir project/assignment. Libur rutin dan tanggal mendatang tidak dihitung. |
| Laporan terlambat | Sudah dikirim melewati cutoff; laporan yang belum dikirim tetap kategori Belum Dikirim. Cutoff existing 17.00 WIB, tepat 17.00 belum terlambat. |
| Daftar laporan | Hapus kontrol filter; pertahankan seluruh daftar, refresh, pagination, dan urutan tanggal tertua. Filter Riwayat tetap ada. |
| Foto laporan baru | Status selebar kartu tepat di bawah foto; caption melalui modal foto + textarea + Simpan/Batal. |
| Viewer | Komponen khusus SPV untuk foto laporan, bukti expense dan gambar project; token juga tersedia pada portal. |
| Detail riwayat | Hapus tombol kembali di dalam konten; back header tetap. |
| Keuangan utama | Header utama SPV, total/chart tengah, rincian kiri, font lebih besar, kartu riwayat dengan aksen kategori. |
| Pengeluaran baru | Route `/fields/supervisor/finance/new`, satu halaman tanpa stepper; area/project tetap dari server. |
| Tanggal expense baru | Tidak sebelum awal assignment aktif dan tidak setelah hari ini/akhir assignment. |
| Histori expense | Tetap tersedia untuk pemilik; konteks project/area lama dipisahkan dari konteks aktif. Konteks historis tidak mengubah tujuan pembuatan. |
| Query | List/count/summary memakai pemilik, project, area dan minggu yang sama. Hanya field yang diperlukan; file dimuat saat dibuka. |
| State | AsyncStateView + skeleton mengikuti halaman; navigasi tidak menjadi skeleton saat memuat data. Bootstrap auth terpisah. |
| Komponen | Gunakan primitive shadcn/Base UI existing; tambahan lokal RadioGroup/Progress memakai dependency Base UI yang sudah terpasang. |

## Urutan dan pemetaan implementasi

| Tahap | Jejak kebutuhan | BE | FE |
| --- | --- | --- | --- |
| A: data Home | US-28, BR-43/44/45 | home.service, report-summary.repository; SQL seluruh rentang aktif | HomeAssignmentSummary, DTO assignmentSummary, invalidasi existing |
| B: keuangan | US-34/35, BR-43/50..54 | expense-context repository/service, validation, scope/guard transaksi | API/hook konteks, cache per area/minggu, navigasi URL |
| C: foto | US-09/13/16, BR-16 | Tidak mengubah kontrak caption/kuota SPV | PhotoCaptionDialog, SupervisorPhotoPreview/Viewer, portal bertema |
| D: halaman | US-28..31/34/35 | Context endpoint dan create server-resolved | FinancePage, ExpenseNewPage, SummaryCard, HistoryList, hapus filter laporan |
| E: konsistensi | BR-42/54, UI async states | Pertahankan router/RBAC | skeleton per halaman, AsyncStateView, shadcn kontrol |
| F: verifikasi | Seluruh kriteria di atas | Regresi, fixture PostgreSQL SELECT-only, rekonsiliasi akun | Regresi, typecheck, lint, build, Hallmark statis |

## Batas implementasi

- Tidak menambah tabel, package, migrasi, revisi laporan, atau alur approval baru.
- Pembuatan expense mempertahankan UUID yang dipakai upload bukti. Actor dari sesi; project/area body opsional hanya sebagai assertion kompatibilitas dan tidak dapat memperluas scope.
- Konteks historis adalah pasangan project/area yang memiliki transaksi milik actor; bukan daftar seluruh assignment atau data orang lain.
- Viewer dokumen non-gambar tetap memakai penampil dokumen existing.
- Uji manual Site Manager 15 foto akan dilakukan pengguna, sesuai keputusan terakhir di chat. Batas existing SM tetap 20 foto.
- Status kode, hasil otomatis, hasil DB baca saja, dan hasil manual harus dibedakan. Tidak ada klaim deploy atau uji Drive nyata.
