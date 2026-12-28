# Tes manual berdua — Owner + Supervisor + Site Manager

Ikuti tahap di bawah dari atas ke bawah. Kalian menguji **aplikasi yang sama dan database yang sama**, dari dua komputer. Data yang dibuat teman sebagai Owner akan dipakai oleh Anda di lapangan, lalu diperiksa kembali bersama.

Ini langkah yang **akan kalian jalankan**, bukan laporan bahwa tesnya sudah dilakukan. Panduan berasal dari implementasi FE/BE. Reset database belum dijalankan oleh saya.

## 1. Bagi peran dan siapkan browser

| Orang | Akun | Tugas |
|---|---|---|
| Teman Anda | `owner` | Membuat project/area, memberi penugasan, mengelola dokumen/pembayaran, memeriksa hasil laporan dan keuangan |
| Anda — profil browser 1 | `supervisor` | Membuat laporan harian, foto, dan pengeluaran |
| Anda — profil browser 2 | `site_manager` | Memeriksa laporan Supervisor, membuat laporan Site Manager, memeriksa rekap dan Excel |
| Dipakai sebentar di tahap akhir | `admin`, `supervisor2` | Membuktikan pembatasan hak akses |

**Gunakan profil browser yang berbeda untuk Supervisor dan Site Manager**, misalnya Chrome profil “SPV” dan Edge untuk “SM”. Dua tab pada profil yang sama berbagi login. Dua jendela incognito juga dapat berbagi sesi; jangan mengandalkannya untuk dua akun berbeda.

Username di atas berasal dari seed. Cocokkan dengan akun yang benar-benar tersedia sebelum mulai. Aplikasi memakai **username/nomor HP**, bukan email. Isi password kalian sendiri; jangan tulis password di dokumen yang akan di-commit.

## 2. Persiapan sekali saja

- [x] Kalian membuka URL aplikasi/environment yang sama.
- [x] Persiapan reset/Drive selesai mengikuti [petunjuk teknis persiapan](MANUAL_TEST_TEKNIS.md#persiapan-dan-urutan-pelaksanaan). **Jangan reset di tengah tes.** Root Drive dan lima folder global wajib tetap ada.
- [x] Aplikasi dan worker yang diperlukan sudah berjalan kembali setelah reset.
- [x] Site data aplikasi lama sudah dibersihkan sebelum login; tidak memakai draft lama.
- [x] Siapkan satu foto JPEG/PNG untuk laporan, dua foto nota, satu PDF valid untuk dokumen, satu file Drawing yang didukung picker, dan satu `.txt` untuk uji penolakan. Gunakan file kecil dahulu.
- [x] Tentukan tanggal **H = hari ini di WIB** dan **H-1 = kemarin**. Tulis tanggal sebenarnya di bawah, jangan mengetik “H-1” ke form.

| Catatan bersama | Isi saat tes |
|---|---|
| URL aplikasi | |
| H (YYYY-MM-DD) | |
| H-1 (YYYY-MM-DD) | |
| Project utama | `MT26` — `Project Tes Manual` |
| Area utama | `A` — `Area Tes Manual` |
| Link detail project setelah dibuat | |
| Link laporan Supervisor kemarin / hari ini | |
| Link pengeluaran | |
| Link laporan Site Manager | |

Setiap selesai menyimpan, beri tahu pasangan: **“Sudah tersimpan, silakan refresh.”** Pasangan membuka ulang/refetch halaman bila hasil belum muncul. Jangan langsung membuat data kedua karena daftar belum diperbarui.

## 3. Cara mencatat hasil tanpa ribet

Untuk setiap tahap, pilih **Lulus**, **Gagal**, atau **Belum diuji**. “Belum diuji” dipakai jika belum ada kondisi/data yang diperlukan; jangan menandainya lulus.

Jika gagal, cukup tulis:

> Tahap __ · akun __ · melakukan __ · seharusnya __ · yang muncul __ · screenshot/link __

Developer Tools hanya diperlukan ketika hasil meragukan atau gagal:

1. F12 → **Network** → **Fetch/XHR**, nyalakan **Preserve log**.
2. Lakukan satu aksi, lihat request merah/gagal. Catat URL, status, dan pesan pada **Response**. Bila form ditolak sebelum terkirim, wajar tidak ada request submit.
3. Lihat **Console** jika halaman macet/blank. Screenshot harus menyamarkan password, cookie, dan token.
4. Detail endpoint dan contoh body ada di [panduan teknis](MANUAL_TEST_TEKNIS.md), menggunakan ID skenario yang dicantumkan di setiap tahap. Tidak perlu membaca JSON untuk mengikuti langkah utama di sini.

## 4. Jalankan bersama — dari data kosong sampai hasil terbaca

### Tahap 1 — Login dan lihat keadaan awal

| Teman Anda — Owner | Anda — Supervisor dan Site Manager | Cocokkan bersama |
|---|---|---|
| 1. Login Owner. 2. Buka Dashboard, Project, Anggota Tim, dan Keuangan. 3. Pastikan user lama masih ada. **Belum membuat project.** | 1. Login Supervisor di profil SPV. 2. Buka Home, Laporan, Riwayat, Keuangan. 3. Login SM di profil lain; buka Home, Laporan Area, dan Keuangan. | Transaksi/project masih kosong. Akun tetap bisa login. Halaman kosong tidak blank/error server. Supervisor yang belum ditugaskan melihat `Tidak ada penugasan aktif` saat mencatat pengeluaran. |

Coba password salah sekali dan form login kosong pada satu profil sebelum login valid. Harus ditolak; password salah menampilkan `Nomor HP/username atau kata sandi salah.` Jangan mencoba berkali-kali hingga rate limit menghalangi tes berikutnya.

**Titik tunggu:** lanjut setelah kedua orang selesai memeriksa kondisi kosong.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan teknis: A-01, F-01, C-01.

### Tahap 2 — Owner membuat project dan memberi penugasan

| Teman Anda — Owner | Anda — akun lapangan | Cocokkan bersama |
|---|---|---|
| 1. Buat project `MT26`, nama `Project Tes Manual`, lokasi `Jakarta Selatan`, client `Client Tes Manual`. 2. Pilih status **BERJALAN**, zona `Asia/Jakarta`, tanggal mulai **H-1**, hari libur rutin **kosong**. 3. Tunggu seluruh folder siap. 4. Tambah area `A`, nama `Area Tes Manual`, Supervisor `supervisor`, mulai **H-1**. 5. Tugaskan `site_manager` ke area A mulai **H-1**. | Sambil Owner mengisi, periksa Profil Saya dan Pusat Bantuan. Setelah Owner berkata siap: 1. Refresh Home SPV; buka project MT26. 2. Refresh Home SM; buka project kelolaan MT26. 3. Bandingkan nama project/area dan penugasan. | Project terbuka setelah **7/7 folder siap**. SPV dan SM melihat project/area yang ditugaskan. Di Profil, identitas akun tidak tertukar. Tidak perlu membuat project/area yang sama lagi. |

**Titik tunggu:** jangan upload atau membuat laporan sampai folder siap dan area sudah terlihat di kedua akun. Jika berhenti pada `Menyiapkan folder project`, catat masalah readiness/worker; jangan lanjut seolah upload siap.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: O-02, O-04, F-02, F-17, F-18.

### Tahap 3 — Dokumen Owner dibaca dari lapangan

| Teman Anda — Owner | Anda — akun lapangan | Cocokkan bersama |
|---|---|---|
| 1. Di MT26 unggah satu Drawing valid. 2. Buat Comms In dengan subject `Konfirmasi jadwal manual`, tanggal H, catatan `Pekerjaan mulai besok`, dan satu lampiran valid. 3. Buat satu Comms Out berbeda. 4. Unggah satu dokumen keluar pada jenis Quotation; cek juga tab BAST/Invoice walau kosong. | 1. SPV buka Drawing MT26, cari nama file dan buka preview. 2. Buka Comms In lalu Out; buka lampiran. 3. Ulangi baca Drawing/Comms melalui SM. 4. Cari `zz-tidak-ada-29371` untuk melihat hasil kosong. | File/arah komunikasi cocok dengan yang dibuat Owner. Catatan tanpa lampiran tidak harus muncul pada daftar **file** lapangan. Dokumen keluar bersifat khusus Owner; jangan mengharapkan Quotation terlihat oleh SPV/SM. |

Owner coba memilih `.txt` pada upload yang hanya menerima tipe tertentu. Harus ditolak dan tidak menjadi file bisnis tersimpan. Detail tipe/batas mengikuti picker dan skenario teknis, bukan sekadar mengganti ekstensi file.

**Titik tunggu:** simpan satu Drawing tetap aktif untuk tes baca. Uji arsip satu Drawing lain jika diperlukan; Drawing yang sudah diarsipkan tidak boleh tetap dapat dibuka sebagai file aktif oleh akun lapangan.

Hasil: [x] Lulus [x] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: O-08–O-10, O-UPLOAD, F-16.

### Tahap 4 — Supervisor mengirim laporan kemarin

| Teman Anda — Owner | Anda — Supervisor | Cocokkan bersama |
|---|---|---|
| 1. Buka Laporan Harian. 2. Pilih MT26 dan tanggal H-1. 3. Tunggu pemberitahuan Anda, lalu refresh. | 1. Buka kewajiban laporan area A. 2. Pilih **tanggal tertua yang ditawarkan**, yaitu H-1 pada setup ini. 3. Pilih Ada Pekerjaan. 4. Isi progres `Pemasangan rangka plafon area A selesai 20 persen.`, kendala `Tidak ada`, rencana `Melanjutkan pemasangan rangka plafon.`, cuaca Cerah, pekerja 5. 5. Unggah satu foto dan caption `Kondisi area A sebelum finishing`. 6. Tinjau, lalu kirim sekali. | Anda melihat `Laporan Terkirim`. Owner menemukan **satu** laporan untuk area A/H-1. Buka detail di kedua komputer: tanggal, penulis, isi, foto sama. Status keterlambatan mengikuti waktu server; laporan kemarin yang melewati cutoff bukan bug hanya karena ditandai terlambat. |

**Titik tunggu:** Owner harus sudah bisa membaca laporan sebelum Anda pindah ke tahap berikutnya. Catat link laporan bersama.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: F-03, F-06, O-11.

### Tahap 5 — Supervisor mengirim laporan hari ini; SM memeriksa

| Teman Anda — Owner | Anda — Supervisor, lalu Site Manager | Cocokkan bersama |
|---|---|---|
| 1. Ubah filter laporan ke H. 2. Setelah dikirim, buka detail dan bandingkan dengan laporan kemarin. | 1. SPV pilih kewajiban tanggal H. 2. Pilih Tidak Ada Pekerjaan, isi alasan `Hujan deras sehingga pekerjaan dihentikan.`, unggah satu foto bukti. 3. Tinjau dan kirim. 4. Pindah ke profil SM → Laporan Supervisor → MT26/area A. 5. Buka kedua laporan, preview foto, dan coba PDF dari halaman pembaca SM. | Laporan kemarin berjenis Ada Pekerjaan; hari ini Tidak Ada Pekerjaan dan alasan/fotonya benar. SPV, SM, Owner melihat isi yang konsisten. Foto/PDF dapat dibuka. Tidak ada duplikat untuk area/tanggal sama. |

Uji input kosong/tanpa foto **sebelum** submit valid; jangan membuat laporan ketiga hanya untuk mengulang validasi yang sama. Waktu cutoff SPV adalah 17.00 WIB; uji dua sisi cutoff hanya bila waktu nyata memungkinkan.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: F-04, F-05, F-07, O-11.

### Tahap 6 — Satu pengeluaran, diperiksa dari tiga role

| Teman Anda — Owner | Anda — Supervisor, lalu Site Manager | Cocokkan bersama |
|---|---|---|
| 1. Buka Keuangan Office. 2. Setelah Anda menyimpan, pilih MT26/tanggal H/kategori yang sama; buka transaksi dan bukti. | 1. SPV → Catat Pengeluaran. 2. Tanggal H, kategori konsumsi/MEAL, nominal `60000`, keterangan `Konsumsi lima pekerja area A.` 3. Pilih **dua foto nota**. 4. Tinjau → `Unggah & Simpan`. 5. Buka detail SPV. 6. Pindah SM → Keuangan → pilih MT26, area A, periode berisi H, kategori yang sama. | SPV melihat `Pengeluaran Tersimpan`. Ketiganya melihat **satu transaksi Rp60.000 dengan dua bukti**, bukan dua transaksi. Jumlah dan foto sama. |

Sebelum simpan valid: coba nominal 0, keterangan kosong, dan tanggal besok. Harus ditolak. Setelah valid, jangan mengulang simpan untuk mengejar tampilan daftar; refresh/read-back dahulu.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: F-08, F-09, F-10, O-17.

### Tahap 7 — Ekspor dan dashboard dicek berbarengan

| Teman Anda — Owner | Anda — Site Manager | Cocokkan bersama |
|---|---|---|
| 1. Periksa Dashboard pada H dan H-1. 2. Ekspor PDF harian/rentang/bulanan dari dokumen masuk laporan MT26 sesuai pilihan UI. 3. Ekspor rekap keuangan Office. | 1. Ekspor Excel keuangan SM dengan filter MT26/A/periode yang memuat H. 2. Buka file dan bandingkan dengan tampilan aplikasi. 3. Pastikan laporan Supervisor/foto yang sebelumnya dibaca masih bisa dibuka. | Rekap pengeluaran kedua role sesuai **Rp60.000 / satu transaksi / dua bukti** pada scope yang sama. PDF memuat laporan/tanggal/foto yang dipilih; file tidak rusak. Ekspor tidak membuat transaksi baru. |

Jika PDF ditolak karena laporan wajib belum lengkap, cocokkan area/tanggal yang belum diisi; itu dapat menjadi hasil gagal-alur yang benar, bukan otomatis bug PDF. Batasi filter ke project/tanggal yang sudah lengkap untuk happy path. Jangan membuat data ribuan baris hanya untuk memaksa batas ekspor.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: O-11, O-12, O-17, F-07, F-10.

### Tahap 8 — Site Manager mengirim laporan mendesak

| Teman Anda — Owner | Anda — Site Manager | Cocokkan bersama |
|---|---|---|
| 1. Buka Laporan Site Manager; filter MT26/area A. 2. Setelah dikirim, buka detail/foto. | 1. Buat Laporan Mendesak untuk A, tanggal H. 2. Isi satu paragraf `Terjadi hambatan pengiriman material area A.` dan satu bullet `Penjadwalan ulang dibutuhkan.` 3. Tambahkan satu foto dan caption. 4. Tinjau, kirim, buka riwayat/detail, lalu coba PDF. | SM melihat `Laporan Terkirim!`. Owner menemukan laporan bertipe mendesak dengan penulis, tanggal, paragraf/bullet, dan foto yang sama. PDF sesuai laporan tersebut. |

Sebelum kirim valid, coba tanggal besok dan tanpa foto. Harus ditolak sesuai form/konteks. Laporan terkirim tidak diperlakukan sebagai draft yang boleh diedit.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: F-12, F-13, O-11.

### Tahap 9 — Site Manager mengirim laporan rutin mingguan

**Periksa dulu:** apakah menu Kewajiban SM menawarkan periode yang bisa dibuat untuk area A? Gunakan periode dari aplikasi, bukan memilih minggu secara acak.

| Teman Anda — Owner | Anda — Site Manager | Cocokkan bersama |
|---|---|---|
| Jika A sudah punya kewajiban yang dapat dibuat, tidak perlu data tambahan. Jika belum: siapkan **project kedua khusus mingguan** `MTW26`, BERJALAN, timezone WIB, mulai pada **Sabtu terakhir yang sudah lewat**, hari libur kosong; area `W`, tugaskan `supervisor2` yang belum memiliki area lain dan `site_manager`, keduanya mulai pada Sabtu tersebut. Tunggu folder siap, beri tahu Anda. Jangan mengubah tanggal project MT26 yang sudah diuji. | 1. Refresh Kewajiban SM; pilih area/periode yang ditawarkan sebagai dapat dibuat. 2. Isi paragraf `Kemajuan minggu ini: pekerjaan area selesai 20 persen.` dan bullet `Material tahap berikutnya sudah tiba.` 3. Tambah satu foto. 4. Tinjau → kirim. 5. Buka lagi periode yang sama untuk memeriksa tidak bisa membuat weekly kedua. | Owner membuka laporan mingguan di Office dan mencocokkan area/periode/isi/foto. Periode terkirim tidak kembali dianggap kewajiban kosong. Cutoff mingguan mengikuti Sabtu 18.00 WIB; laporan susulan dapat ditandai terlambat. |

Jika setup tanggal aktual tetap tidak menghasilkan kewajiban yang dapat dibuat, **catat “Belum diuji: periode belum eligible”** beserta tampilan konteks; jangan memaksa database atau menganggap lulus. Project tambahan ini dipisahkan agar kewajiban harian barunya tidak mengganggu PDF project utama pada tahap 7.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: F-11, F-12, O-04.

### Tahap 10 — Pembayaran Agent dan Freelance sambil cek batas akses

| Teman Anda — Owner | Anda — akun lapangan | Cocokkan bersama |
|---|---|---|
| 1. Buat `Agent Manual`, telepon `081234567811`, nilai kontrak Rp1.000.000. 2. Catat cicilan Rp400.000 dengan bukti baru. 3. Coba edit nilai kontrak dan pembayaran Rp600.001. 4. Buat catatan pribadi `Catatan internal tes manual`, lalu ubah catatannya. 5. Batalkan cicilan Rp400.000 dengan alasan `Salah input nominal manual`; coba alasan pendek dulu. 6. Buat `Freelance Manual`, kontrak Rp500.000, bayar Rp200.000 dengan bukti berbeda. | 1. Tetap di sesi SPV/SM. 2. Coba membuka link halaman pembayaran Owner yang diberikan teman. 3. Pastikan tidak bisa membaca kontrak, bukti transfer, atau catatan pribadi Owner. 4. Periksa keuangan lapangan tetap sesuai pengeluaran sebelumnya; jangan menganggap pembayaran HR adalah pengeluaran lapangan Anda. | Setelah cicilan Agent pertama, sisa Rp600.000 dan kontrak terkunci. Pembayaran di atas sisa ditolak. Setelah batal, histori tetap ada, sisa kembali Rp1.000.000, kontrak tetap terkunci. Freelance menyisakan Rp300.000. Role lapangan tidak mendapat data HR Owner. |

Jangan memakai foto/file yang sudah terikat pada transaksi lain untuk pembayaran baru. Uji catatan antar-dua Owner hanya bila memang ada akun Owner kedua; bila tidak, catat belum diuji. Tidak perlu menciptakan Owner melalui database.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: O-13–O-16, C-05.

### Tahap 11 — Anggota, ubah master, dan role Admin

| Teman Anda — Owner, lalu Admin sebentar | Anda — akun lapangan | Cocokkan bersama |
|---|---|---|
| 1. Buat akun uji tambahan `manual_spv`, nama `Supervisor Manual`, phone `081288880099`, role Supervisor, jabatan Supervisor, password tentukan sendiri. Jika username/phone sudah dipakai, pilih nilai baru dan catat. 2. Edit namanya. 3. Reset sandi **akun tambahan itu**, lalu nonaktifkan dan aktifkan lagi. Jangan reset sandi akun inti yang sedang kalian gunakan. 4. Edit nama project menjadi `Project Tes Manual Revisi` dan area menjadi `Area Tes Manual Revisi`; kode/tanggal tetap. 5. Pindah profil Admin: cek anggota/project tersedia, tetapi HR Owner dan dokumen keluar Owner ditolak. | 1. Uji login akun tambahan dengan sandi barunya pada profil sementara, saat aktif lalu saat nonaktif sesuai aba-aba teman. 2. Kembali ke SPV/SM utama; refresh project/area dan cek nama barunya. 3. Pastikan laporan/pengeluaran lama masih ada walau nama master berubah. | Akun baru mengikuti status/sandi yang dikelola Owner. Admin tidak otomatis punya hak Owner. Perubahan nama tidak menghasilkan project/area/laporan duplikat atau menghilangkan relasi lama. |

**Titik tunggu:** uji login akun tambahan setelah Owner selesai mengubah status; jangan menguji di antara klik nonaktif/aktif tanpa tahu state yang sedang berlaku. Password hanya dibagikan secara pribadi, tidak dicatat di Git/screenshot.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: O-01, O-06, O-07, O-19.

## 5. Uji gagal dan aksi bersamaan — lakukan dengan aba-aba

Lakukan setelah alur berhasil di atas agar kalian bisa membedakan masalah data awal dari masalah penanganan kegagalan.

### Tahap 12 — Isolasi akun dan akses URL langsung

| Teman Anda | Anda | Cocokkan bersama |
|---|---|---|
| Owner tetap membuka detail pengeluaran/laporan area A dan mencatat link yang benar. | Login `supervisor2` di profil sementara, buka link laporan/pengeluaran milik `supervisor` area A; coba link Office. Jika supervisor2 dipakai untuk project MTW26, pastikan yang dicoba adalah area A di MT26. Kembali ke akun utama setelahnya. | Tidak ada isi/foto privat area A atau halaman Office yang bocor. Data Owner/akun pertama tidak muncul dari cache setelah berganti akun. Respons penolakan dapat berbeda per fitur; gunakan F-06/F-09/C-05 bila perlu memeriksa Network. |

Hasil: [ ] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______

### Tahap 13 — Putus koneksi dan hasil kirim belum pasti

| Teman Anda | Anda | Cocokkan bersama |
|---|---|---|
| Owner membuka daftar yang menjadi tujuan transaksi uji; siap mengecek apakah data masuk. Jangan membuat/mengubah data yang sama selama percobaan ini. | Pada **kewajiban laporan lain yang masih terbuka** atau form valid baru: isi dahulu, gunakan Network Offline, lalu coba submit/upload. Online kembali. Jika hasil kirim tidak pasti, pakai tombol pemeriksaan status yang tersedia atau baca ulang daftar/detail. **Jangan langsung menekan kirim berulang.** | Loading tidak menggantung tanpa jalan pemulihan. Jika Owner sudah melihat data, jangan membuat ulang. Akhirnya paling banyak satu laporan untuk identitas yang sama; foto/isi yang tersimpan cocok. Jika tidak ada konteks laporan baru yang sah, tandai bagian submit belum diuji; uji offline pada daftar/read saja. |

Lakukan validasi sederhana sekali per jenis form: kosong, nilai nol/tanggal besok bila relevan, tipe file salah. Jangan mengulang seluruh variasi umum pada setiap halaman. Tekan submit cepat dua kali pada satu submit valid; periksa **jumlah record**, bukan hanya jumlah toast.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: C-01, C-03, C-04, F-14.

### Tahap 14 — Dua pembayaran berebut sisa kontrak (opsional lanjutan)

Butuh **dua sesi Owner**, bukan SPV/SM. Anda berpindah sementara ke akun Owner yang diizinkan di profil terpisah; jangan mengubah role akun lapangan. Jika tidak ingin berbagi sesi/kredensial Owner untuk tes ini, tandai belum diuji.

1. Gunakan Agent khusus race: kontrak Rp1.000.000 dan satu pembayaran Rp400.000. Sisa harus tepat Rp600.000.
2. Teman dan Anda masing-masing menyiapkan pembayaran Rp400.000 untuk Agent yang sama, dengan **bukti berbeda**. Jangan submit dulu.
3. Hitung bersama “3, 2, 1”, lalu keduanya submit.
4. Refresh riwayat/saldo di kedua layar. Paling banyak **satu** pembayaran tambahan Rp400.000 boleh berhasil. Total ACTIVE tidak boleh melebihi kontrak Rp1.000.000.
5. Kembali ke sesi role utama. Jangan memakai angka sisa dari Agent tahap 10 karena transaksinya sudah dibatalkan.

Hasil: [x] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: O-14. Ini berbeda dengan double-click satu form yang sudah dicegah tombol pending.

## 6. Penutupan — paling akhir

### Tahap 15 — Ganti Supervisor, selesaikan project, dan cek riwayat

| Teman Anda — Owner | Anda — SPV lama dan SM | Cocokkan bersama |
|---|---|---|
| 1. Pastikan seluruh tes MT26 di atas sudah dicatat. 2. Ganti Supervisor A ke akun aktif yang tidak memegang area lain, misalnya `supervisor3`; tanggal efektif **H** jika awal assignment H-1. Coba tanggal H-1 yang sama dengan awal terlebih dahulu untuk penolakan. 3. Buka riwayat penugasan. 4. Setelah Anda selesai cek, tandai project SELESAI. 5. Coba Admin membuka kembali (harus ditolak), lalu Owner membuka kembali ke BERJALAN. | Setelah ganti Supervisor: refresh SPV lama dan periksa penugasan/aksi baru mengikuti masa tanggung jawab, tetapi riwayat miliknya masih dapat dibaca sesuai aturan. Setelah project selesai: cek project/form tidak tetap menawarkan mutasi yang seharusnya diblokir. SM periksa riwayat/pengeluaran yang sebelumnya ada, lalu refresh setelah project dibuka kembali. | Riwayat assignment lama tidak ditimpa. Laporan/pengeluaran/foto yang sudah ada tidak hilang karena project selesai/reopen. Jangan menuntut SPV lama mendapat assignment A kembali ketika Owner reopen: Supervisor penggantinya masih yang baru. |

**Titik tunggu:** setiap perubahan Owner diberitahukan sebelum Anda memeriksa. Jangan menggabungkan ganti penugasan, selesai, dan reopen dalam satu klik cepat karena hasil tiap keadaan perlu diperiksa terpisah.

Hasil: [ ] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: O-18, F-15.

### Tahap 16 — Menu, bantuan, filter, dan logout

| Teman Anda | Anda | Cocokkan bersama |
|---|---|---|
| Owner/Admin menelusuri semua menu yang tersedia; gunakan search, filter kosong, reset filter, Back dan refresh pada project/laporan/finance. | SPV/SM telusuri Home, Project, Laporan, Riwayat, Keuangan, Profil Saya, Pusat Bantuan. Buka/tutup FAQ, preview foto, drawer/filter; coba Back. Logout dari satu tab, cek tab lain pada **profil yang sama** tidak tetap bisa mengakses data privat. | Tidak ada menu/overlay macet, data tertukar antar-role, atau transaksi bertambah hanya karena navigasi. Kontak support SM saat ini memang ditandai **dummy**; cukup inspeksi link, jangan menelepon/mengirim pesan. Logout SPV tidak harus logout SM di profil lain karena sesinya terpisah. |

Jika jumlah data belum cukup untuk halaman kedua, pagination lanjutan ditandai belum diuji. Jangan membuat banyak transaksi tambahan hanya untuk memenuhi tabel.

Hasil: [ ] Lulus [ ] Gagal [ ] Belum diuji · Catatan: ______
Rujukan: N-01, F-17, F-18, C-02.

## 7. Rekap berdua

| Tahap | Lulus / Gagal / Belum diuji | Catatan / link bukti |
|---|---|---|
| 1. Login dan kosong | | |
| 2. Project dan penugasan | | |
| 3. Drawing, dokumen, Comms | | |
| 4. Laporan kemarin | | |
| 5. Laporan hari ini dan pembaca SM | | |
| 6. Pengeluaran lintas tiga role | | |
| 7. Dashboard dan ekspor | | |
| 8. Laporan mendesak SM | | |
| 9. Laporan rutin SM | | |
| 10. Agent/Freelance dan akses | | |
| 11. Anggota, master, Admin | | |
| 12. Isolasi pengguna | | |
| 13. Offline/retry/double submit | | |
| 14. Race payment opsional | | |
| 15. Penugasan/selesai/reopen | | |
| 16. Navigasi/bantuan/logout | | |

Selesaikan dengan membandingkan catatan kedua orang. Bedakan **bug teramati**, **penolakan yang memang benar**, dan **bagian yang belum sempat diuji**. Kalian tidak perlu reset lagi hanya karena satu skenario gagal.

## Detail teknis dan batas panduan

- [MANUAL_TEST_TEKNIS.md](MANUAL_TEST_TEKNIS.md) menyimpan 45 skenario detail, request/response dari source, efek database, aturan reset, serta inventaris 50 halaman FE. Pakai jika perlu mendiagnosis kegagalan atau melihat variasi batas yang lebih rinci.
- Semua tanggal, ID, keberadaan akun, dan folder Drive nyata harus dicocokkan saat pelaksanaan. Tidak ada password, email buatan, atau pesan error baru yang diasumsikan di panduan ringkas ini.
- Script reset tidak dijalankan; tidak ada perubahan kode aplikasi/database/Drive untuk menyusun panduan ini. Tidak ada perintah untuk menghapus/mengubah Drive dalam langkah tes berdua ini.
