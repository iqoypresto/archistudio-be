# Pengukuran waktu folder dan layar tunggu Owner

18 Desember 2026. Tiga pengujian integrasi langsung selesai; tambahan BE/FE di source lokal, belum deploy. Seluruh folder tetap dibuat sejak awal, satu folder project lalu enam subfolder berurutan.

## Hasil pengukuran

| Percobaan | Status bisnis saat dibuat | Project tersimpan | Antrean job | Worker sampai DONE | Total teramati sampai 7/7 siap |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | PERSIAPAN | 0,317 dtk | 0,866 dtk | 17,873 dtk | 19,769 dtk |
| 2 | BERJALAN | 0,200 dtk | 0,497 dtk | 17,204 dtk | 18,563 dtk |
| 3 | BERJALAN | 0,203 dtk | 0,395 dtk | 17,033 dtk | 18,591 dtk |

Rata-rata total 18,974 detik; median 18,591 detik. Ketiganya tanpa retry. Folder project sendiri terverifikasi sekitar 3,4–4,3 detik setelah job dibuat; enam subfolder menyusul satu per satu. Semua 21 folder diverifikasi melalui metadata Google Drive setelah interval waktu di atas dihentikan.

Yang diuji: validasi create yang sama, `ProjectService.createProject` dengan aktor OWNER aktif, transaksi project + antrean nyata, entry point `storage-worker.ts` nyata dengan idle polling 5 detik, database Supabase dan Drive yang dikonfigurasi. Ini pengukuran integrasi service/worker/Drive, bukan klik browser, login, atau round-trip HTTP. Pemeriksaan kesiapan benchmark setiap 1 detik; total teramati mencakup pembacaan DB dan keterlambatan deteksi tersebut. Percobaan pertama memakai proses worker baru, berikutnya proses yang sama.

Angka ini bukan SLA. Tiga sampel tanpa antrean project lain tidak mengukur internet buruk, rate limit, retry, atau banyak project bersamaan. FE membaca status setiap 2 detik sehingga deteksi sukses bisa menambah sekitar 0–2 detik ditambah latensi request. Worker idle dapat menambah sekitar 0–5 detik sebelum mulai; antrean dan retry dapat memperpanjangnya lagi.

## Bentuk alur yang diterapkan

```text
Owner menekan Buat Project
  → DB menyimpan project + job secara atomik
  → FE membuka halaman penyiapan project yang sama
  → worker membuat folder project, lalu enam subfolder
  → FE membaca progres dari DB setiap 2 detik
  → setelah seluruh tujuh scope READY, halaman kerja project tampil
```

Contoh layar sementara:

```text
Menyiapkan folder project
Villa Ubud sudah tersimpan. Tunggu sampai seluruh folder siap.

4/7 folder siap
[████████░░░░░░]

Kembali ke daftar project
```

- Sukses POST sekarang memberi pesan "Project tersimpan. Menyiapkan seluruh folder project…"; belum menganggap penyimpanan siap.
- Layar detail Owner/Admin memeriksa seluruh scope ROOT + enam purpose; konten detail baru dipasang setelah READY. ADMIN mengikuti alur create yang sudah diizinkan sebelumnya.
- Polling hanya saat PREPARING. READY dan ATTENTION menghentikan interval. Refocus tetap dapat membaca status; hasil READY yang sudah ada tidak menutup ulang halaman hanya karena pemeriksaan berikutnya mengalami gangguan koneksi.
- Jika pemeriksaan koneksi gagal: tampilkan Cek lagi. Tombol hanya GET status, tidak POST project dan tidak membuat folder.
- Jika lebih dari 60 detik: beri penjelasan bahwa proses lebih lama, tanpa mengklaim gagal atau membatalkan project. Owner boleh kembali; membuka ulang URL detail memeriksa project yang sama. Tidak memerlukan penyimpanan ID di browser.
- ATTENTION berarti folder/job BLOCKED, job hilang, atau job DONE dengan scope belum lengkap. Owner diminta menghubungi pengelola; Cek lagi membaca status setelah perbaikan operator, bukan requeue job secara tersembunyi.
- Membuka daftar/menutup browser tidak menghentikan worker. Upload tetap menolak sebelum semua tujuh folder READY. Status/tanggal bisnis tidak berubah karena status storage.

## Tambahan dan perubahan source

| Layer | Perubahan |
| --- | --- |
| BE repository | Pembacaan job project berdasarkan root dan projectId |
| BE service | `ProjectStorageService.status`: otorisasi Owner/Admin, akses project, hitung tujuh scope, status operasional tanpa Drive I/O |
| BE controller/route | GET `/api/v1/office/projects/:id/storage-status` |
| FE API/type/hook | DTO status, GET abortable, polling setiap 2 detik saat proses berlangsung; query terpisah per akun dan project |
| FE komponen | `ProjectStorageGate` sebelum detail project; progres, retry pemeriksaan, kondisi perlu bantuan |
| FE pesan create | Pesan tersimpan dan sedang disiapkan; mengurangi kesan bahwa folder langsung siap ketika POST selesai |
| Skrip audit | Benchmark tiga fixture, pemeriksaan Drive, cleanup terbatas pada fixture milik skrip |

Tidak ada perubahan schema, generate/migrasi, aturan tanggal, pilihan status bisnis, lazy creation, role Developer, atau backup. Request create tetap singkat; yang menunggu adalah alur layar Owner.

## Operasional dan pembersihan

Worker lokal sebelumnya tidak aktif persisten. Benchmark menyalakan satu worker sementara dan menghentikannya setelah ketiga pengujian. Hosting tetap perlu menjalankan `npm run storage:worker:start` setelah build, terpisah dari proses API; source FE tidak mengaktifkan worker. Tanpa worker, layar akan terus menunjukkan persiapan dan kemudian pesan proses lebih lama.

Ketiga project fixture dihapus dari DB setelah memastikan tidak ada area, dokumen, laporan terhubung melalui area, drawing, expense, comms, atau file dengan target fixture. Folder root fixture dan anak kosongnya dipindahkan ke Trash, tanpa penghapusan permanen. Sebelum dan sesudah: 4 project, 33 folder registry, 5 job, 150 StoredFile. Folder aplikasi, project operasional, dan file operasional tidak menjadi target cleanup.

Bukti lokal privat yang diabaikan Git: `.local-backups/storage-benchmark-2026-12-18T12-41-41-719Z/`: `fixtures.json`, `results.json`, `worker.log`, `cleanup.json`. Benchmark dapat diulang hanya dengan izin operasi live fixture:

```powershell
node --require tsx/cjs scripts/benchmark-project-storage.ts --run-live-fixtures
```

Jika proses terputus, gunakan `fixtures.json` untuk meninjau sisa fixture; jangan membersihkan folder/project berdasarkan kemiripan nama saja. Skrip menolak cleanup bila menemukan isi/relasi yang tidak diharapkan.

## Verifikasi revisi source

- BE: 435 tes pada 87 file lulus, typecheck source/scripts, lint file tambahan, build dan batas core/shared/workspaces lulus.
- FE: 204 tes lulus, typecheck, lint file tambahan dan production build lulus. Build di sandbox awalnya gagal mengunduh Google Fonts; pengulangan dengan jaringan yang diizinkan berhasil. Cache validator route dev yang merujuk halaman archive yang sudah dihapus dipindahkan ke `.next/stale-dev-validator-backup.txt`, lalu tipe route digenerate ulang; ini cache lokal, bukan Prisma generate.
- Tes BE baru memverifikasi tujuh scope persis, folder sebagian, job hilang/DONE tidak lengkap/BLOCKED, retry lambat, role terlarang, dan project tidak ditemukan. Tes FE baru memverifikasi kontrak GET status yang abortable.
- Verifikasi read-only seluruh registry dan file di Drive setelah cleanup kembali menghasilkan `{"issues":{}}`.
- Alur klik browser Owner dan simulasi jaringan putus di browser belum dijalankan. Pengukuran live di atas memakai service/worker asli sebelum penambahan layar tunggu, bukan pengukuran E2E browser atas layar baru.
- Belum commit/push/deploy; tidak menjalankan generate Prisma atau migrasi baru pada revisi ini.
