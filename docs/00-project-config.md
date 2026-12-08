# 00 — Konfigurasi proyek aktif

Status 8 Desember 2026. Repositori Git terpisah berada di `be/` (Express 5, TypeScript, Prisma 6, PostgreSQL) dan `fe/` (Next.js 16 App Router, React 19, TypeScript). Workspace induk dan `docs/` di induk bukan bagian dari kedua repo Git. `package-lock.json` adalah acuan versi terpasang; klaim lama bahwa seluruh dependency `latest` tidak berlaku.

## Struktur dan aturan

- BE: `src/core` (infrastruktur), `src/shared` (auth, files, uploads, policy dan baca bersama), `src/workspaces/office`, `src/workspaces/fields/supervisor`, `src/workspaces/fields/site-manager`.
- FE: `src/app` (route/layout), `src/core` (HTTP/auth/tipe dasar), `src/shared` (UI/presentasi), `src/workspaces` (fitur per role). Kontrak tipe dan controller tiap workspace sengaja tetap terpisah.
- BE memutuskan otorisasi, filter, urutan, kewajiban, status, cutoff dan agregasi. FE menangani interaksi, presentasi, validasi awal, dan draf lokal. Server memvalidasi ulang seluruh input.
- API publik melalui `/api/v1`. Untuk satu origin publik: FE `NEXT_PUBLIC_API_URL=/api/v1`, `API_PROXY_TARGET` hanya di server Next; BE `CORS_ORIGIN` sesuai origin FE. Produksi memerlukan HTTPS.

## Menjalankan dan memeriksa

Gunakan `.env.example` masing-masing repo untuk daftar variabel tanpa menyalin kredensial ke dokumentasi. Jalankan `npm ci`, kemudian dari `be/`: `npm run prisma:generate`, `npm run dev`, `npm test`, `npm run typecheck`, `npm run typecheck:scripts`, `npm run lint`, `npm run audit:boundaries`, `npm run build`. Dari `fe/`: `npm run dev`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. `prisma:migrate` mengubah database dan memiliki gate tersendiri pada [07](07-development-plan.md).

Folder `scripts/` digunakan untuk development/audit; baca README folder tersebut sebelum menjalankan skrip yang menyentuh database atau penyimpanan. Audit keamanan dan data demo perlu ditinjau ulang sebelum production. Jangan commit `.env`, output build, atau kredensial. Update docs lintas repo dalam dua commit yang berkaitan agar tim tidak menerima kontrak berbeda.
