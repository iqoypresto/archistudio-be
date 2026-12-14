# Revisi isi laporan SM dan PDF — 12 Desember 2026

> Editor string/SmartTextarea di dokumen ini telah dibatalkan oleh pengguna. Sumber status aktif adalah [penyelarasan SM–SPV](PENYELARASAN-UPLOAD-SM-SPV-2026-12-12.md). Fitur PDF dipertahankan, dengan data laporan kembali ke bodyBlocks.

Status: kode BE/FE pada branch lokal `feat/site-manager-home-account`; belum commit/push/merge/deploy. Tidak memasang dependency baru dan tidak menjalankan migrasi pada database aplikasi.

## Hasil

- Isi Laporan rutin dan mendesak memakai satu Textarea shadcn dari alias UI proyek `@/shared/components/ui/textarea`, dibungkus `SmartTextarea`. Dropdown tipe dan tombol Tambah Poin dihapus.
- Placeholder sesuai permintaan. Auto-grow menyesuaikan teks serta perubahan lebar; textarea tidak memakai scrollbar internal atau resize manual.
- Enter melanjutkan `- `, `* ` dan nomor berikutnya. Enter pada item kosong menghapus prefix. Shift/Control/Alt/Meta+Enter dan komposisi IME tidak dicegat; selection nonkosong memakai perilaku native. Caret serta teks sesudahnya tetap dipertahankan.
- API/form/draft baru memakai `bodyText: string`, maksimum 50.000 karakter dan bukan whitespace saja. CRLF dinormalisasi ke LF tanpa memangkas newline atau indentasi lainnya. Tidak ada HTML/rich text editor.
- Kolom PostgreSQL existing `body_blocks` bertipe JSONB dipertahankan untuk kompatibilitas. Penulisan baru menyimpan nilai scalar string di kolom tersebut, bukan array blok. Tidak mengklaim perubahan kolom menjadi SQL TEXT. Pembaca mengubah array historis menjadi teks dengan pemisah paragraf dan prefix bullet. Draft lama dipulihkan ke bodyText tanpa mengubah ID sesi.
- Detail SM maupun Office dan modal ringkasan memakai `whitespace-pre-line` serta teks React biasa; teks yang menyerupai HTML tetap literal. Preview SM dibatasi 200 karakter; isi lengkap tidak ditambahkan pada DTO daftar SM.
- Informasi Kewajiban dan Foto Dokumentasi tidak diubah pada revisi ini.
- Batal di header form dihapus. Batal/Konfirmasi di akhir form memakai dua kolom sama lebar, tinggi minimum sama, posisi static setelah isi/foto.

## File utama

- FE `features/reports/components/SmartTextarea.tsx`, `lib/smart-enter.ts`, `components/ManagerReportTextStep.tsx`.
- FE schema, payload submit, penyimpanan draft, modal ringkasan, detail/riwayat SM serta Office diselaraskan dengan bodyText.
- BE `shared/site-manager-reports/site-manager-report-text.ts`, validation, service, submit repository dan read service.
- FE tombol/hook/API PDF dipakai oleh detail SM dan Office sehingga ditempatkan di shared. Tidak menambah library editor atau PDF browser.

## PDF rutin dan mendesak

Tambahan endpoint terautentikasi:

- `GET /api/v1/fields/site-manager/reports/:reportId/pdf`
- `GET /api/v1/office/site-manager/reports/:reportId/pdf`

Tombol Unduh PDF tersedia pada detail. Header request binary, cookie refresh, pembatalan saat logout dan pemeriksaan generasi akun memakai mekanisme existing. Respons berupa `application/pdf`, attachment dengan nama aman dan `private, no-store`.

PDF memakai renderer worker pdfmake yang sudah ada. Mencakup tipe, project/area, penulis, tanggal/periode, isi teks dan dokumentasi/caption. Sebelum mengambil bytes: scope laporan diperiksa, lalu tiap file diotorisasi menggunakan guard file existing. Tidak mengeluarkan Drive ID/credential ke DTO atau template. Foto dinormalisasi menjadi JPEG, maksimum 20 foto, sumber maksimum 5 MB per foto, batas waktu 45 detik, batas hasil renderer 25 MB, dan rate limit PDF existing. Worker menolak akses URL dan file lokal di luar font yang diizinkan. Foto gagal tidak diabaikan secara diam-diam.

## Verifikasi

| Pemeriksaan | Hasil |
| --- | --- |
| FE | 116 tes / 30 suite lulus; typecheck, lint, build lulus |
| BE | 220 tes / 50 file lulus; typecheck, typecheck scripts, lint, audit boundaries, build lulus |
| Smart Enter | Bullet, indentasi, nomor lintas digit/presisi, item kosong, selection, caret tengah dan Unicode |
| Kompatibilitas | Teks literal/newline, batas panjang, penolakan array request baru, pembacaan blok historis dan pemulihan draft lama |
| PDF | Unit kedua tipe laporan; penolakan scope/role/file sebelum unduh; renderer worker menghasilkan PDF nyata dengan gambar |
| PostgreSQL terpisah | Nilai scalar dan newline tersimpan; submit bersamaan tetap satu laporan; perubahan payload conflict; race cancel dan cleaner aman |
| HTTP nyata | Login cookie/CSRF/role/file guard tetap lulus; PDF dummy 200 dan `%PDF-`, teks detail utuh; SM lain dan SPV ditolak |

Uji HTTP memakai port acak dan database `sm_audit_...` lokal terpisah yang dihapus setelah selesai. Fixture PDF HTTP tanpa foto sengaja mewakili data historis agar tidak menghubungi Drive; foto/PDF diuji terpisah melalui worker nyata dan fixture gambar. Ini bukan klaim unggah/unduh Google Drive production sudah diuji. Cluster tes dihentikan; port FE/BE audit 4317/4318 tetap kosong.

Browser tidak dijalankan sesuai instruksi sebelumnya. Uji manual yang tersisa: auto-grow pada perangkat, Smart Enter/IME/undo/redo saat mengetik, modal konfirmasi, preview newline, unduh PDF kedua jenis dengan foto Drive nyata, serta pembukaan hasil PDF dan caption pada perangkat pengguna. BE/FE perlu dipakai berpasangan karena kontrak write baru memerlukan bodyText.
