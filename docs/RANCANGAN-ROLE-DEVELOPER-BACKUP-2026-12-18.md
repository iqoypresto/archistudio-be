# Rancangan terpisah: role Developer khusus backup

Tanggal: 18 Desember 2026. Status: arah kebutuhan disetujui; spesifikasi fitur tahap berikutnya. Tidak termasuk implementasi paket folder/penamaan file.

## 1. Keputusan yang sudah ada

- Backup saat ini hanya oleh Owner melalui akun Google/email yang dipegang Owner.
- Pengguna menginginkan role DEVELOPER yang bertujuan backup saja, dengan pekerjaan FE dan BE dipisahkan ke dokumen ini.
- Developer tidak otomatis menjadi administrator aplikasi, tidak menerima password Google Owner, dan tidak memperoleh akses root melalui perubahan folder.
- Tidak menambah enum Role sebelum seluruh otorisasi, route, dan permukaan frontend siap. Tidak membuat akun Developer atau memberi izin eksternal dalam tahap perancangan.

## 2. Bentuk fitur yang diusulkan

```text
Login DEVELOPER
└── Backup
    ├── Pilih cakupan yang telah diizinkan
    ├── Buat backup
    ├── Lihat status/hasil pekerjaan backup
    └── Unduh hasil backup yang masih berlaku
```

Menu project, laporan, pembayaran, pengaturan pengguna, dan pengubahan data bisnis tidak tersedia bagi Developer. Backend wajib menolak endpoint tersebut meskipun dipanggil langsung. Tidak ada bypass Owner melalui inheritance role atau role allowlist yang terlalu luas.

## 3. Matriks akses target

| Kemampuan | OWNER | DEVELOPER | ADMIN/SPV/SM |
| --- | --- | --- | --- |
| Membuat backup dalam cakupan yang ditetapkan | Ya | Ya | Tidak |
| Melihat status backup | Sesuai cakupan | Sesuai cakupan | Tidak |
| Mengunduh artefak backup | Ya | Dalam cakupan | Tidak |
| Membaca API data bisnis biasa | Izin Owner existing | Tidak | Izin existing masing-masing |
| Mengubah/menghapus data bisnis | Izin Owner existing | Tidak | Izin existing masing-masing |
| Membuat akun/mengganti role | Izin pengelolaan existing, ditinjau khusus saat menambah Developer | Tidak | Tidak mendapat hak baru |
| Restore/import backup | Belum menjadi fitur tahap ini | Tidak | Tidak |
| Melihat token OAuth/session URI/secret DB | Tidak melalui UI/API | Tidak | Tidak |

Backup dapat berisi isi laporan/dokumen/pembayaran. Pembatasan menu tidak menghilangkan akses membaca data melalui arsip backup. Cakupan data sensitif harus disepakati eksplisit sebelum fitur diaktifkan.

## 4. Dua jenis backup yang perlu dibedakan

| Jenis | Isi dan kegunaan |
| --- | --- |
| Arsip file Drive | File project/HR yang dipilih + manifest identitas dan metadata; bukan pemulihan database lengkap |
| Backup aplikasi lengkap | Database, file, konsistensi referensi, metadata versi dan prosedur restore; secret tidak dicampur sembarangan ke unduhan |

Tahap folder saat ini hanya menata file dan memudahkan backup manual Owner. Tidak menjanjikan ZIP/backup aplikasi otomatis yang belum diimplementasikan.

## 5. Cakupan BE tahap berikutnya

- Tambah role DEVELOPER beserta migration, autentikasi yang sama, dan pengujian seluruh route default-deny.
- Audit validasi role di user management, auth session, service guard, file content, export, dan frontend route guard. Jangan menganggap role baru selalu berarti Office.
- Modul backup sendiri: route/controller/service/repository/validation/type; kontrak endpoint ditentukan setelah jenis dan cakupan backup final.
- Job backup persisten, manifest, batas ukuran/waktu, quota per akun, idempotency request dan status.
- Unduhan lewat backend terotorisasi atau mekanisme privat yang ditetapkan; tidak memberi tautan publik Drive atau secret.
- Audit log: actor, cakupan, waktu, hasil, unduhan, kegagalan; penyimpanan hasil dan TTL.
- Snapshot/konsistensi: perubahan data selama backup dicatat sesuai strategi, tidak mengklaim backup atomik tanpa mekanisme.
- Revoke/disable memutus akses request/unduhan baru. Tentukan penghentian pekerjaan yang sedang berjalan.

## 6. Cakupan FE tahap berikutnya

- Landing dan guard khusus Developer; hanya navigasi Backup.
- Pemilihan cakupan, konfirmasi berisi jenis data yang dapat terbaca, status pekerjaan dan unduhan.
- Loading/error/empty/success, retry sesuai status server, tanpa token Google/DB.
- Entry backup Owner dengan izin yang sama atau lebih luas sesuai keputusan.
- Validasi UI tidak menjadi pengganti RBAC BE; jangan menambahkan badge/menu Developer pada paket folder sekarang.

## 7. Kandidat file dan modul

Nama baru adalah usulan, perlu dicocokkan ulang saat pengerjaan:

| Bagian | Perubahan |
| --- | --- |
| BE Prisma/role | Enum Role dan model BackupJob/BackupArtifact/audit sesuai kebutuhan final |
| BE auth/guards/user management | Allowlist sempit, onboarding Developer, disable/revoke dan scope unduhan |
| BE surface backup | Modul tersendiri; placement mengikuti audit boundary saat implementasi |
| FE auth/role routing | Tambah tipe role, guard dan tujuan login, tanpa akses Office otomatis |
| FE backup | Halaman/hook/API/tabel status/unduhan terpisah dari data bisnis |
| Dokumentasi | PRD delta, arsitektur, ERD, kontrak API, UI dan runbook backup/retensi |

## 8. Keputusan yang masih diperlukan untuk tahap backup

1. Apakah Developer boleh memperoleh seluruh isi file, termasuk HR dan dokumen khusus Owner, atau hanya project tertentu?
2. Apakah backup pertama berupa arsip Drive saja atau mencakup database aplikasi?
3. Siapa yang membuat/menonaktifkan akun Developer dan berapa masa aksesnya?
4. Apakah setiap pekerjaan backup memerlukan persetujuan Owner, atau cukup izin akun yang telah diberikan?
5. Lokasi hasil, enkripsi bila diperlukan, TTL, batas ukuran dan frekuensi.

Ini keputusan untuk pekerjaan backup berikutnya; tidak menghambat penyiapan folder yang sudah disetujui. Tidak menganggap persetujuan arah role sebagai jawaban atas cakupan data sensitif.

## 9. Kriteria penerimaan tahap berikutnya

- Developer hanya dapat membuat/membaca/mengunduh backup dalam scope final; seluruh mutasi dan endpoint bisnis langsung ditolak.
- Backup dan audit tidak mengandung kredensial; hasil tidak publik.
- Job dapat dilanjutkan/dilaporkan setelah restart tanpa membuat arsip berulang tanpa batas.
- Manifest dapat diuji terhadap file/data sumber; jika backup lengkap, restore diuji di lingkungan terisolasi.
- Non-Owner/non-Developer tidak mendapat hak backup baru.
- Scope file sensitif, retensi, dan revoke diuji di BE dan browser.

Lihat [rancangan folder dan penamaan file](RANCANGAN-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md) untuk pekerjaan yang sedang dipersiapkan sekarang.
