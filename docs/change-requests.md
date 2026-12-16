# 08 — Change Request Log: ArchiStudio Internal Office

> Log terstruktur seluruh *Change Request (CR)* sesuai **Hybrid Waterfall–Agile Change Request Protocol (Tier 1–4)**.
> Setiap revisi dicatat secara delta agar jejak perubahan tetap sinkron dengan `docs/02-prd.md`, `docs/05-api-contract.md`, dan `docs/06-ui-design.md`.

| CR-ID | Tanggal | Ringkasan Masukan Klien / User | Tier | Dokumen Terdampak | Branch / Scope | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `CR-01` | 2026-12-04 | Audit & penyempurnaan menyeluruh tabel, grid, filter, sorting, pagination, status, dan tombol aksi ikon pada 13 halaman Internal Office (`OWNER`/`ADMIN`) — tanpa mengubah tema Dark Mode global, tanpa badge pill warna-warni, 0 migrasi DB, dan 0 sentuhan ke UI `(field)` (`SITE_MANAGER`/`SUPERVISOR`). Mencakup Paket 1 (`Members`, `Laporan Harian`, `Laporan Site Manager`), Paket 2 (`Finance Office`, `HR Agent`, `HR Freelance`, `Projects` & `AreaCard`), dan Paket 3 (`Dashboard`, `Comms`, `Document Out`, `Archive`, `Drawings`, `Document In Monthly`). | Tier 3 Ringan *(UI Table/Filter + Query API Sort/Filter, 0 DB Migration)* | `docs/05-api-contract.md`, `docs/06-ui-design.md`, `docs/08-change-requests.md` | BE: `feat/office-table-filter-sort` · FE: `feat/office-table-filter-polish` | `✅ Selesai (QA PASS)` |
| `CR-02` | 2026-12-05 | Restyle menyeluruh lingkup Internal Office (`OWNER`/`ADMIN`) — Opsi B (`Restyle`) · Arah 1 (`Crisp High-Contrast Monochrome`): kunci sistem token OKLCH di `design.md`, naikkan kontras Primary CTA & `variant="link"`, pertahankan sidebar floating `rounded-3xl` sesuai `develop` sambil aktifkan Desktop Topbar + Breadcrumb (hapus FAB desktop), ganti Pie Chart Finance ke Horizontal Proportion Bar + tombol CSV kontekstual, rapikan Master-Detail HR (sticky + hairline metrics + progress bar Agent), seragamkan Detail Laporan 2-kolom (`65ch`), serta tuntaskan temuan Hallmark `sloplint --scope app` pada halaman Office (0 perubahan API/DB, 0 sentuhan `(field)`/`(site-manager)`). | Tier 2 *(UI/UX Revision, 0 API/DB Change)* | `design.md`, `docs/06-ui-design.md`, `docs/08-change-requests.md` | FE: `feat/office-restyle-monochrome` *(base: `feat/office-table-filter-polish`)* | `✅ Selesai (QA PASS)` |
| `CR-03` | 2026-12-14 | Revisi Laporan Keuangan Office (`/office/finance`): tambah filter periode fleksibel **Harian / Mingguan (default) / Bulanan**, sinkronkan kedua section (indikator/diagram kategori di atas & daftar riwayat pengeluaran di bawah), buka dropdown semua status proyek (default `BERJALAN` pertama), tambah filter Area/Kategori/Urutkan, serta tambah ekspor **XLSX** selain **CSV** sesuai periode/filter aktif (0 migrasi DB, 0 sentuhan UI `(fields)`). | Tier 3 *(Kontrak API & UI Delta, 0 DB Migration)* | `be/docs/05-api-contract.md`, `be/docs/change-requests.md`, `fe/docs/06-ui-design.md` | BE & FE: `develop` (Paket 2) | `✅ Selesai (Terverifikasi)` |
| `CR-04` | 2026-12-14 | Hardening & Audit E2E Office Surface (Paket 3–4): perbaikan bug Critical/High (race condition `AuthBootstrap` → `OfficeRouteGuard`, RBAC edit Comms `BR-35`, filter `OfficeSmReportController` + UI/PDF SM, unbounded query Dashboard & `p.deleted_at`, rate limiter `monthly-report-summary`, race condition Reset Filter, `AssignSiteManagerModal`, `AreaFormModal` vs `BR-43`, `managedProjectCount`, double-escaping `LIKE`, `PeriodDailyPreviewPanel`, Agent kontras/confirm/filter, partial upload Document Out) serta polish WCAG 2.1 AA, `CachedAsyncStateView`, timezone WIB, dan test suite Office. | Tier 1–2 *(Bug Fix + A11y/UX Hardening)* | `be/docs/05-api-contract.md`, `be/docs/change-requests.md`, `fe/docs/06-ui-design.md` | BE & FE: `develop` (Paket 3–4) | `✅ Selesai (Terverifikasi)` |
| `CR-05` | 2026-12-16 | Penyelarasan HR Freelance Payment dengan HR Agent Payment (berbasis kontrak, cicilan dengan bukti transfer wajib, tanpa edit pencatatan — hanya void beralasan, catatan pribadi Owner per subjek, nomor HP opsional dengan tampilan `"-"` bila kosong, 0 migrasi DB) serta penyeragaman seluruh komponen `<Select>` Office Surface mengikuti pola `DashboardFilterBar`. | Tier 3 Ringan *(API + UI, 0 DB Migration)* | `be/docs/05-api-contract.md`, `be/docs/change-requests.md`, `fe/docs/06-ui-design.md` | BE & FE: `develop` | `✅ Selesai (Terverifikasi)` |

---

## Detail Cakupan `CR-01` (Disetujui 2026-12-04)

### A. Backend (`archistudio-backend` — 0 Migrasi DB, 100% Backward-Compatible)
1. **Laporan Harian (`GET /api/v1/office/reports`):**
   - Prioritaskan laporan dengan permintaan revisi terbuka (`hasOpenRevisionRequest = true`) di urutan paling atas khusus untuk `OWNER`/`ADMIN`, baru diikuti `sortBy`/`sortOrder`.
   - Tambah query param opsional `statusFilter`: `ALL` | `REVISION_REQUESTED` | `LATE` | `ON_TIME`.
2. **Laporan Site Manager (`GET /api/v1/office/site-manager/reports`):**
   - Tambah query param opsional: `search`, `projectId`, `areaId`, `type` (`WEEKLY` | `URGENT`), `dateFrom`, `dateTo`, `sortOrder` (`desc` | `asc`). Default urutan tetap `submitted_at DESC` (`URGENT` tidak di-pin di atas).
3. **Laporan Keuangan (`GET /api/v1/office/expenses`):**
   - Tambah query param opsional: `category`, `search` (mencari keterangan, nama pengawas, area, atau proyek) melengkapi `projectId`, `areaId`, `dateFrom`, `dateTo`, `page`, `pageSize` yang sudah ada.
4. **Comms In/Out (`GET /api/v1/office/projects/:projectId/comms`):**
   - Tambah query param opsional: `page`, `pageSize`, `sortOrder` (`desc` | `asc`), `hasAttachment` (`true` | `false`), dengan `meta` pagination standar (tetap menjaga backward-compatibility untuk `/field/*` ketika `page`/`pageSize` tidak dikirim).

### B. Frontend (`archistudio-frontend` — Strictly Office `OWNER`/`ADMIN`, 0 Sentuhan `(field)`)
- **Paket 1:**
  - `/office/members`: 3 tombol aksi desktop (`Ubah`, `Reset Sandi`, `Nonaktifkan/Aktifkan`) → tombol ikon kompak (`Pencil`, `KeyRound`, `UserX`/`UserCheck`, dengan `title` + `aria-label`).
  - `/office/reports`: rapikan hierarki kolom `Status` (`Perlu Revisi` di baris pertama pakai `tone="danger"`, `Tepat Waktu`/`Terlambat` & `Direvisi` rapi di bawahnya) + tambah dropdown filter Status (`Semua` / `Perlu Revisi` / `Terlambat` / `Tepat Waktu`).
  - `/office/site-manager-reports`: buat komponen khusus Office (`OfficeSiteManagerReportTable` + `OfficeSiteManagerReportFilters`) berbasis `ServerDataTable` + `ServerPagination`, tampilkan kolom Pengirim (`author.name`), tanpa menyentuh `SiteManagerReportHistory` milik `(field)`.
- **Paket 2:**
  - `/office/finance`: buat tabel khusus `surface="office"` (`ServerDataTable` + `ServerPagination`), tampilkan kolom Pengawas & Status Revisi, aktifkan filter Proyek/Area/Kategori/Tanggal/Search, tombol `Lihat Bukti` → ikon `Eye` (tanpa mengubah `surface="field"`).
  - `/office/hr/agent/payment`: konversi riwayat cicilan ke `ServerDataTable`, ganti 3 pagination manual ke `ServerPagination`, aktifkan dropdown Sort (`remaining desc`, `createdAt`, `name`), tombol baris jadi ikon (`Eye`, `Ban`).
  - `/office/hr/freelance/payment`: migrasi `PaymentRecordRows` ke `ServerDataTable` + `ServerPagination`, prioritaskan urutan `Jatuh Tempo → Belum Dibayar → Lunas` di panel kiri & kanan, tambah filter `Jatuh Tempo`, tombol aksi jadi ikon (`Eye`, `Pencil`).
  - `/office/projects` & `/office/projects/[projectId]`: tombol aksi `ProjectTable` jadi ikon (`Pencil`, `Archive`, `ArrowRight`), hapus kalimat statis berulang, di `AreaCard` jadikan `Riwayat`/`Ubah` ikon (`History`, `Pencil`), tambah search/filter area (`Belum Lengkap` / `Pengawas Nonaktif`) & perjelas status saat SM belum ditugaskan.
- **Paket 3:**
  - `/office/dashboard`: tambah opsi filter `Belum Ditugaskan`, search + Reset di tab Kedisiplinan Pengawas, tampilkan `"Pengawas nonaktif"` di kolom Catatan, seragamkan ke `ServerDataTable`.
  - `/office/projects/[id]/comms/in` & `out`: khusus `surface="office"`, tampilkan sebagai `ServerDataTable` + `ServerPagination` + tombol `Ubah` jadi ikon `Pencil` + sort/filter `Ada Lampiran` (jaga `surface="field"` tetap kartu mobile).
  - `/office/projects/[id]/document-out`: migrasi ke `ServerDataTable` + `ServerPagination` client-side, tambah search & sort, tombol aksi jadi ikon (`Eye`, `Trash2`).
  - `/office/archive`: seragamkan tabel, hapus `"Baca saja"` berulang, tombol aksi jadi ikon (`RotateCcw`, `ArrowRight`), tambah Reset Filter & Sort.
  - `/office/projects/[id]/drawings`: khusus `surface="office"`, tombol `Arsipkan` jadi ikon `Archive`, tambah sort & pagination client-side.
  - `/office/projects/[id]/document-in/reports/monthly`: tambah search area & sort prioritas `Belum Lapor` terbanyak di atas.

---

## Detail Cakupan `CR-02` (Disetujui 2026-12-05 — Tier 2 UI/UX Revision)

- **Kedalaman & Arah Visual:** **Opsi B (`Restyle`) · Arah 1 (`Crisp High-Contrast Monochrome`)**, dikunci di `design.md` dan disinkronkan sebagai Bagian 6 di `docs/06-ui-design.md`.
- **Batasan Mutlak:** 0 perubahan API, 0 migrasi DB, 0 sentuhan ke UI `(field)` / `(site-manager)` (`.supervisor-mobile`, `.report-form-theme`, `.field-bottom-navigation`, `.supervisor-main-menu-panel`), tetap Dark Mode Office tanpa Light Mode toggle, tanpa badge pill warna-warni.
- **Cakupan 3 Paket Frontend (`archistudio-frontend` — branch `feat/office-restyle-monochrome`):**
  - **Paket 1 (Design Tokens & UI Primitives):** Update `:root` di `globals.css` ke tangga OKLCH Obsidian Monochrome (`--primary` kontras tinggi `#f0f1f4` / `--primary-foreground: #0c0d10`, `--surface-elevated`, `--dv-1..5` dark-mode data-viz, `overflow-x: clip`, `text-wrap: balance`, `caret-color`/`scrollbar-color`), fix `variant="link"` & hapus `transition-all` di `button.tsx`/`tabs.tsx`/`badge.tsx`/`accordion.tsx`, hapus `uppercase tracking-wider` di `ServerDataTable.tsx`, tambah prop `bare` pada `EmptyState`/`ErrorState`/`AsyncStateView`, pisahkan fallback token Field di `ServerPagination.tsx`.
  - **Paket 2 (`OfficeAppShell` & Navigasi Desktop):** Sidebar docked/flush (tanpa `rounded-3xl` floating & tanpa card-in-a-card di `SidebarBrandHeader`/`AccountFooter`, seragamkan grup label ke sentence-case, tambah left active indicator), aktifkan Desktop Topbar + `WorkspaceBreadcrumbs` + tombol cepat `+ Proyek Baru`, hapus `FloatingAddProjectButton` di desktop.
  - **Paket 3 (Restyle Halaman Office Terpilih & Kebersihan Hallmark):**
    - `/office/dashboard`: ratakan `DashboardSystemOverviewPanel` ke grid hairline tanpa `bg-canvas/40`, hapus `"WIB"` hardcoded, ganti `transition-all` progress bar, seragamkan aksi `Detail` ke tombol ikon `h-8 w-8` ber-`focus-visible`.
    - `/office/finance`: pindahkan tombol `Ekspor CSV Minggu Ini` ke header kartu ringkasan mingguan, ganti Pie Chart `conic-gradient` neon ke Horizontal Segmented Proportion Bar bertoken `--dv-1..5`, format tanggal Indonesia, buat status normal tenang (`Normal`).
    - `/office/hr/agent/payment` & `/office/hr/freelance/payment`: panel kiri `sticky` dengan active bar kiri tegas, ganti 3 kartu `bg-canvas/40` di `AgentInstallmentList` menjadi hairline metric strip + progress bar pelunasan, hapus middle-dot chain & tracked-caps.
    - `/office/reports`, `/office/reports/[reportId]`, `/office/site-manager-reports/[reportId]`: `font-mono` pada nomor laporan, seragamkan `SiteManagerReportDetail` (`surface="office"`) ke layout 2-kolom lengkap dengan nama pengirim + lightbox foto, rapikan `ReportDetailView` (`max-w-[65ch]`, bebas rantai middle-dot, em-dash `<h1>`, dan tracked-caps).
    - `/office/members`, `/office/projects`, `/office/projects/[projectId]`, `/office/projects/[projectId]/drawings`, `/office/projects/[projectId]/comms/*`, `/office/projects/[projectId]/document-out`, `/office/projects/[projectId]/document-in/reports/*`, `/office/archive`: lengkapi `Reset Filter` (`Members` & `Projects`), hapus override tinggi tombol mobile `< 44px`, hapus hover-zoom pada `OfficeDrawingGrid`, pakai `buttonVariants()` pada tombol upload, naikkan label `10px` di `PeriodMonthlyPreviewPanel` mobile ke `12px`, dan tuntaskan seluruh temuan `sloplint --scope app` (Gate 10a, 19, 48, 63, 67, F2).
