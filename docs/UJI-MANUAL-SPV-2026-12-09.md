# Uji manual perubahan SPV — 9 Desember 2026

Status: **belum dijalankan oleh agen**. Pengguna memilih menjalankan sendiri, termasuk uji Site Manager 15 foto. Keberhasilan unggah 15 foto SPV sebelumnya adalah laporan pengguna, bukan hasil browser agen untuk perubahan baru ini.

## Prasyarat

Gunakan pasangan FE/BE terbaru, akun uji dan project/area yang diketahui. Catat versi kedua repo, waktu WIB, role, data uji, screenshot/hasil, dan issue bila gagal. Jangan catat cookie, token atau kredensial.

| ID | Langkah | Hasil yang diharapkan |
| --- | --- | --- |
| SPV-01 | Buka Home akun dengan kewajiban minggu lampau | Label Tepat Waktu/Terlambat/Belum Dikirim; angka terakhir mencakup seluruh kewajiban sampai hari ini, bukan hanya minggu ini. |
| SPV-02 | Bandingkan seluruh kartu kewajiban belum terkirim lintas pagination | Jumlah sama dengan Belum Dikirim Home. Jangan menghitung kartu laporan yang sudah dikirim terlambat sebagai belum dikirim. |
| SPV-03 | Kirim tanggal tertua, kembali ke Home | Belum Dikirim turun satu; Tepat Waktu/Terlambat naik sesuai waktu server. Tanggal selanjutnya terbuka sesuai aturan existing. |
| SPV-04 | Buka daftar laporan | Tidak ada filter Semua/Terlambat/Belum dikirim; Segarkan dan pagination bekerja. Filter halaman Riwayat tetap ada. |
| SPV-05 | Pilih sampai 15 foto; periksa status pada layar 320/375/430 px | Status selebar kartu di bawah foto; tombol retry/pilih ulang tidak menekan label status. Tidak ada overflow horizontal. |
| SPV-06 | Tambah/edit caption, Simpan; buka kembali | Modal menampilkan foto yang benar; caption tersimpan. Batal/Escape/Tutup tidak mengganti caption yang sebelumnya disimpan. |
| SPV-07 | Edit caption setelah foto lain dihapus atau unggahan diulang | Caption tetap terikat ID foto yang benar. Mengedit caption tidak mengunggah foto ulang. |
| SPV-08 | Gunakan foto HEIC/PNG/JPEG, reload tab sesuai mekanisme draf existing | Preview/status jelas; foto HEIC dapat menunggu hasil konversi; caption tersimpan mengikuti form sementara. |
| SPV-09 | Buka foto detail riwayat; gunakan panah, Escape, tombol Tutup dan keyboard | Viewer bertema SPV, gambar utuh, caption terbaca; fokus dapat diakses. Tidak ada tombol Kembali ke Riwayat di konten detail. |
| SPV-10 | Buka Keuangan | Header utama SPV, total/chart tengah, rincian kiri, font/kartu riwayat terbaca. Info dan Lihat Bukti memakai tema SPV. |
| SPV-11 | Ganti minggu dan konteks historis | Summary dan list memiliki konteks/tanggal yang sama; pagination reset; URL bisa dibuka kembali. Tidak menampilkan data SPV lain. |
| SPV-12 | Catat Pengeluaran | Berpindah ke finance/new, tanpa step. Project/area tetap, tidak ada dropdown area. |
| SPV-13 | Isian kosong/nominal nol/pecahan/tanggal sebelum assignment/masa depan | FE memberi pesan; request langsung juga ditolak BE. Bukti sah wajib untuk simpan. |
| SPV-14 | Simpan transaksi yang sah | Kembali ke keuangan pada minggu transaksi; total dan list diperbarui; tidak ada transaksi ganda setelah retry payload yang sama. |
| SPV-15 | Putus jaringan setelah bukti selesai terunggah; ulangi simpan | Isian tetap; bukti READY dapat digunakan ulang dalam halaman yang sama. Server menolak ID sama dengan isi transaksi berbeda. |
| SPV-16 | Ganti assignment sebelum simpan (lingkungan uji) | Server mengecek ulang dalam transaksi dan menolak konteks yang sudah tidak sah. |
| SPV-17 | SPV tanpa assignment aktif tetapi mempunyai expense lama | Riwayat sendiri masih tersedia; tidak dapat mencatat pengeluaran baru. |
| SPV-18 | Manipulasi ID project/area/expense/file akun lain | Ditolak atau data kosong sesuai endpoint; tidak ada data/bukti akun lain yang terlihat. |
| SPV-19 | Navigasi utama dengan jaringan lambat | Skeleton mengikuti konten; bottom navigation tetap statis setelah autentikasi. Auth awal tidak memakai skeleton bottom navigation. |
| SM-01 | SM area berizin membuka laporan SPV berisi 15 foto | Seluruh foto, urutan dan caption dapat dibaca; area di luar izin ditolak. |
| SM-02 | SM membuat laporan sendiri dengan 15 foto dan caption, kirim lalu buka kembali | Tersimpan lengkap, jumlah/urutan/caption sesuai; weekly/urgent memakai aturan existing. |
| SM-03 | Uji batas SM 20 foto dan unggahan gagal | Batas SM tidak berubah menjadi 15; pesan gagal jelas dan tidak membuat laporan parsial yang dianggap lengkap. |

Untuk uji putus jaringan, retry, dan ganti assignment, periksa hasil server sebelum mencoba transaksi baru. Request yang sudah diterima server dapat tetap selesai meskipun browser membatalkan penantian.

## Tambahan uji perapian terakhir

1. Home tidak memuat catatan "Belum Dikirim mencakup..." maupun ikon metrik; angka tetap sesuai BE.
2. Foto tanpa caption hanya menampilkan Tambah keterangan; caption terisi diringkas maksimal dua baris.
3. Finance tidak memuat judul tambahan Catatan Pengeluaran/info; kartu Project aktif dan Area aktif jelas. Konteks riwayat diberi label riwayat.
4. Nominal: ketik 1500000 -> 1.500.000; sisip/hapus angka di tengah, select-all, paste dan kosongkan. Periksa modal nominal dan transaksi tersimpan tetap Rp1.500.000.
5. Picker: klik Pilih Foto Bukti, batalkan pemilih, pilih file valid, ganti file; filename/thumbnail harus sesuai. JPG/PNG sumber >5 MiB dikompresi lebih dahulu; hasil harus maksimal 5 MiB. Format salah/berkas kosong/gagal kompresi membuat bukti belum siap dan tombol review tidak aktif.
6. Tinjau & Simpan membuka konfirmasi tanpa request upload. Batal tetap di form. Unggah & Simpan menampilkan tunggu/progres, lalu sukses hanya sesudah server berhasil menyimpan.
7. Putus jaringan saat save setelah bukti READY; status gagal tidak menampilkan sukses. Coba Lagi memakai bukti dan ID yang sama. Kembali ke Form mempertahankan isian.
8. Periksa keyboard, focus trap dialog, lebar 320/375/430 px, serta prefers-reduced-motion. Setelah animasi sukses 1,4 detik, otomatis membuka finance pada minggu/area catatan; tidak perlu menekan tombol lanjutan.

Checklist persiapan bukti dan batas verifikasi terbaru ada di [REVISI-BUKTI-PENGELUARAN-SPV-2026-12-09.md](REVISI-BUKTI-PENGELUARAN-SPV-2026-12-09.md).

Skenario terbaru modal layar pendek, tanggal maksimum WIB, dialog bantuan dan nominal: [REVISI-MODAL-DAN-TANGGAL-SPV-2026-12-09.md](REVISI-MODAL-DAN-TANGGAL-SPV-2026-12-09.md).

Checklist terbaru tanggal, Back dan 10 bukti: [IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md](IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md). Migrasi harus selesai sebelum uji multi-bukti pada API sebenarnya.
