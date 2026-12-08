# 07 — Status pekerjaan, gate dan tindak lanjut

Status kode: kedua repo pada `develop` saat audit 8 Desember 2026. Implementasi arsitektur dan pembersihan sudah di-merge. Dokumen sinkronisasi ini baru tersedia bagi tim setelah commit masing-masing repo di-push. Hindari menganggap status dokumen lama “rencana” sebagai pekerjaan yang belum dimulai atau seluruh AC lama sebagai sudah selesai.

| Area | Status | Langkah berikutnya |
| --- | --- | --- |
| Cookie auth, CSRF, revoke, route role | Implementasi dan tes otomatis ada | Browser HTTPS, refresh antar-tab, disable lintas perangkat dan rollback cutover. |
| Laporan SPV tertua/WIB, weekly/urgent SM | Implementasi dan tes otomatis ada | Uji E2E dengan akun/DB/Drive nyata termasuk submit terlambat dan upload. |
| Revisi laporan SPV `US-37` dan revisi expense | Gap terhadap PRD historis | Putuskan prioritas dan desain alur; bangun API, UI dan tes sebelum klaim AC selesai. |
| Ekspor expense | CSV ada | Jika `.xlsx` benar-benar diperlukan, tetapkan requirement dan implementasi baru. |
| Migrasi UTC 41 kolom | SQL disiapkan, belum diterapkan | Backup, validasi timestamp historis, staging, pemeriksaan epoch/default/index. |
| Security production | Cookie/CSRF dan guard ada, CSP masih Report-Only | Audit XSS/CSP, secret, script development, CORS/proxy/HTTPS, sesi browser nyata. |
| Kasus bisnis penugasan lama | Dua keputusan masih terbuka | Tentukan akses SM sesudah penugasan berakhir dan backlog SPV sesudah pindah. |

## Pemeriksaan sebelum merge/rilis

1. BE: `npm test`, `npm run typecheck`, `npm run typecheck:scripts`, `npm run lint`, `npm run audit:boundaries`, `npm run build`.
2. FE: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
3. Uji HTTP/browser dengan origin HTTPS, akun tiap role, sesi, CSRF, upload, file privat, serta data historis. Jalankan DB staging sebelum migrasi production.
4. Update kedua `docs/` pada commit masing-masing repo. Periksa `git status` agar dokumen yang sebelumnya untracked benar-benar dilacak; push hanya setelah commit.

Tes pada audit ini: BE 146/146 dan FE 76/76 lulus. Ini tidak mencakup PostgreSQL nyata, Google Drive nyata atau browser production.
