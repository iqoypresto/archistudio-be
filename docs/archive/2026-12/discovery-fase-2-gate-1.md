# Ringkasan Discovery Fase Produk 2 — Gate 1 Disetujui

## Prioritas Awal Fase Produk 2 — Aturan Laporan Harian & PDF

Lima aturan berikut dan implementasinya ditempatkan pada bagian awal Fase Produk 2, sebelum urutan modul Fase 2 lainnya. Keputusan ini berasal dari konfirmasi pengguna tanggal 19 November 2026.

- **BR-09 — Penugasan Supervisor:** `OWNER` dan `ADMIN` boleh menugaskan supervisor yang sama ke beberapa area/project. Supervisor tetap hanya dapat melihat area yang ditugaskan kepadanya.
- **BR-22 — Buka Kunci:** `OWNER` dan `ADMIN` boleh membuka kunci area setelah tunggakan melewati 3 hari kerja wajib lapor. Backend menjadi sumber kebenaran untuk role dan batas tunggakan; frontend hanya menampilkan status/aksi dari backend.
- **BR-23 — Waktu Foto & Label:** Gunakan waktu pengambilan dari EXIF bila tersedia. Jika EXIF tidak tersedia/valid, jangan mengarang waktu pengambilan; waktu unggah tetap ditampilkan terpisah. Backend menentukan status terlambat menurut cutoff project dan menampilkan label `Diunggah terlambat` pada laporan yang terlambat.
- **BR-25 — Arsip Laporan:** Laporan `TERKIRIM` otomatis diarsipkan setelah tanggal laporan lewat menurut zona waktu project. Tanpa cron, backend mengisi `archivedAt` pada permintaan arsip/laporan terkait berikutnya; laporan terlambat untuk tanggal lampau langsung diarsipkan setelah berhasil dikirim. Draft dan laporan yang belum masuk tetap menjadi tunggakan, bukan arsip. `OWNER` dan `ADMIN` dapat melihat arsip.
- **BR-30 — Ekspor PDF Harian:** Halaman laporan di aplikasi tetap menjadi tampilan utama; PDF hanya dibuat saat `OWNER` atau `ADMIN` meminta ekspor satu project dan satu tanggal. Backend menolak ekspor sampai semua area yang wajib melapor pada tanggal itu sudah memiliki laporan `TERKIRIM`. Area kosong tidak dicetak sebagai placeholder. Laporan yang sudah diarsipkan tetap disertakan dalam PDF historis. Header perusahaan tetap `ARCHISTUDIO`; pengaturan logo/nama perusahaan tidak dibuat pada cakupan ini.
- **Aturan teknis PDF:** `pdfmake` dan font dimuat secara lazy di backend saat ekspor diminta. Paket PDF tidak dimasukkan ke bundle frontend. Pemeriksaan bisnis dan kelengkapan tetap berada di backend; UI hanya menampilkan hasilnya.

## Urutan Modul Fase Produk 2 Lainnya

Urutan scope yang disepakati:

1. Pembayaran Freelance/Agent
2. Drawing
3. Dokumen Keluar
4. Comms
5. PDF Bulanan
6. PDF Laporan Harian per Rentang Tanggal

Sidebar `application-shell1` menjadi masukan task baru di Fase 2.

---

## Menu dan Project

- **Menu global:** Dashboard, Semua Laporan lintas project, Anggota Tim, dan Human Resources.
- **Human Resources** memiliki menu Freelance dan Agent terpisah; masing-masing berisi Payment. Progress dikeluarkan dari scope saat ini.
- **Project Switcher** membuka konteks `/projects/[projectId]`, dengan aksi *Kelola Semua Project* ke `/projects`. Daftar mengikuti akses role; Supervisor hanya melihat project dengan area penugasan aktif.
- **Menu konteks project:**
  - Overview & Area
  - Drawing In/Out
  - Document Out (Quotation, BAST, Invoice)
  - Document In (Project Report Daily/Monthly dan Comms)
- **Header dan mobile drawer** menampilkan breadcrumb serta nama/kode project aktif.

---

## Modul

### Pembayaran

- Pencatatan global tanpa project.
- Nama wajib, nomor HP opsional, banyak catatan per orang.
- Owner mencatat status sudah/belum dibayar, nominal, dan tanggal secara manual.
- Jatuh tempo dan unggah bukti opsional.
- Absensi dikesampingkan.
- Lampiran bukti: JPG/PNG, maksimal 2 MB.

### Drawing

- Terikat pada project, dipisah menjadi **In** dan **Out**, berupa galeri untuk dilihat.
- Semua role internal dapat melihat; hanya Owner yang dapat mengunggah atau mengarsipkan.
- Gambar dikompresi, maksimal 4 MB; jika tetap terlalu besar, Owner diminta memilih gambar lain.
- Format mengikuti BR-33 di PRD: JPG/PNG/WebP.

### Dokumen Keluar

- Terikat pada project.
- Owner saja yang dapat melihat dan mengelola.
- Tiap kategori boleh memiliki beberapa file PDF/Word/Excel, maksimal 5 MB per file.
- Daftar menampilkan nama file asli dan tanggal unggah otomatis.
- File dapat dihapus permanen; tidak perlu fitur arsip.

### Comms

- Terikat pada project dan hanya dapat diakses Owner.
- Setiap entri berisi: tanggal, arah Masuk/Keluar, subjek, catatan singkat, dan lampiran opsional.
- Lampiran mengikuti format yang disepakati dan batas 5 MB.

### PDF Bulanan

- Satu project dan satu bulan kalender.
- Berupa ringkasan per area: hari wajib lapor, tepat waktu, terlambat, dan belum lapor. Persentase kepatuhan serta bagian naratif tambahan tidak ditampilkan.

### PDF Rentang Tanggal

- Satu project, maksimal 7 hari kalender per PDF.
- Berisi laporan lengkap beserta foto; area/tanggal tanpa laporan ditandai "Belum lapor".
- Owner dan Admin dapat mengekspor; Supervisor tidak.

---

## Archive Project

- Status `SELESAI` otomatis memasukkan project ke Archive menurut tahun penyelesaian.
- Owner dapat mengarsipkan project secara manual jika berhenti di tengah jalan; folder tahunnya mengikuti tahun pengarsipan.
- Hanya Owner yang dapat menandai project selesai, mengarsipkan manual, dan memulihkan project.
- Archive hanya dapat dilihat Owner/Admin.
- Project arsip bersifat baca saja.
- Saat memulihkan, Owner memilih status **Persiapan** atau **Berjalan**.

---

> Gate 1 disetujui pengguna pada 19 November 2026. Gate 2 (PRD Fase 2) juga telah disetujui; seluruh dokumen Phase 4 & Phase 5 (`03`–`07`) telah disetujui dan siap masuk implementasi mulai shared gate `TASK-10`.
