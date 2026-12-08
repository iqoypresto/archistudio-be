# 06 — Spesifikasi UI yang terpasang

Sumber route adalah `fe/src/app`; route group `(auth)`, `(office)`, `(fields)` tidak menjadi bagian URL. FE memakai shell Office, Supervisor, dan Site Manager terpisah. Respons BE menentukan isi daftar, filter, urutan, status, jumlah dan kewajiban; FE hanya menampilkan, mengumpulkan input dan mencegah aksi yang jelas belum boleh sebagai bantuan UX. Seluruh larangan diulangi BE.

| Surface | URL utama | Isi saat ini |
| --- | --- | --- |
| Umum | `/login` | Form login, CSRF/cookie; bootstrap profil `/auth/me`. |
| Office | `/office/dashboard`, `/office/projects`, `/office/projects/[projectId]`, `/office/archive`, `/office/members` | Ringkasan BE, daftar/detail proyek dan area, arsip, manajemen akun. |
| Office | `/office/reports`, `/office/reports/[reportId]`, `/office/site-manager-reports` | Baca laporan dan ekspor PDF sesuai izin. |
| Office | `/office/projects/[projectId]/drawings`, `document-out`, `document-in/reports/{daily,monthly}`, `comms/{in,out}` | Dokumen, drawing, komunikasi dan konteks proyek. |
| Office | `/office/finance`, `/office/hr/freelance/payment`, `/office/hr/agent/payment` | Expense dan pembayaran sesuai role. Ekspor expense berupa CSV. |
| Supervisor | `/fields/supervisor/home`, `projects`, `reports`, `reports/new`, `reports/[reportId]`, `history`, `finance` | Home/daftar berbasis BE, form laporan, foto, riwayat, expense. Form memandu tanggal tertua dari obligation BE. |
| Site Manager | `/fields/site-manager/home`, `projects`, `reports`, `reports/new`, `reports/[reportId]`, `history`, `supervisor-reports`, `finance` | Kewajiban weekly, laporan urgent, baca laporan SPV dalam area aktif, expense. |

Halaman `page.tsx` menghubungkan URL ke komponen workspace. Hook React Query mengambil data lewat API client `src/core/api/http-client.ts` dan modul API fitur. Draf laporan SPV dapat tersimpan di `sessionStorage` agar formulir pulih; itu bukan token auth. `AuthBootstrap` mengarahkan role ke shell yang sesuai. UI tidak boleh menyimpulkan keterlambatan dari jam browser sebagai keputusan akhir.

Dokumen desain layar lama seperti `supervisor-mobile-redesign-plan.md` dan `login-splash-motion.md` mencatat keputusan visual pada masanya. Gunakan route dan alur pada dokumen ini bila path lama seperti `/field/*` muncul di catatan lama. Audit visual responsif/aksesibilitas melalui browser nyata belum dilakukan pada pekerjaan sinkronisasi dokumen ini.
