# 04 — Basis data dan ERD saat ini

Sumber implementasi adalah `be/prisma/schema.prisma` dan migrasi SQL. Relasi utama:

```mermaid
erDiagram
  User ||--o{ RefreshToken : sessions
  Project ||--o{ Area : contains
  Area ||--o{ AreaAssignment : supervisor_history
  Area ||--o{ SiteManagerAssignment : manager_history
  Area ||--o{ DailyReport : daily
  DailyReport ||--o{ ReportPhoto : photos
  Area ||--o{ SiteManagerReport : weekly_or_urgent
  SiteManagerReport ||--o{ SiteManagerReportPhoto : photos
  Area ||--o{ Expense : expenses
  Project ||--o{ Drawing : drawings
  Project ||--o{ ProjectDocument : documents
  Project ||--o{ CommsEntry : communications
  StoredFile ||--o| DriveUploadSession : upload_process
  ExternalPayee ||--o{ PaymentRecord : freelance
  ExternalPayee ||--o{ AgentContract : agent
  AgentContract ||--o{ AgentPayment : installments
```

Model lain di schema: `RateLimitBucket`, `ReportUploadSession`, `ReportUploadSessionPhoto`, `PaymentIdempotencyRecord`, `AgentPaymentIdempotencyRecord`, `AgentOwnerNote`. `ReportUnlock` **masih ada sebagai model/tabel historis**, tetapi tidak dipanggil source BE dan tidak mempunyai route aktif. Tidak ada `ReportRevision` aktif pada schema saat ini; janji revisi di PRD lama belum terwujud.

Tanggal bisnis (`startDate`, `endDate`, `reportDate`, `routineWeekStart`, `expenseDate`) menggunakan `@db.Date`. Timestamp baru/yang sudah dikonversi menggunakan `@db.Timestamptz(3)`. `DailyReport` unik `(areaId, reportDate)`. Riwayat penugasan area disimpan lewat rentang `startDate/endDate`; pembatasan aktif didukung guard transaksi/indeks parsial di migrasi. Unik weekly SM harus dilihat pada migrasi SQL dan service, bukan diasumsikan dari field Prisma saja.

## Gate migrasi UTC

Migrasi `20261208090000_standardize_utc_instants` tersedia di repo, **belum diterapkan pada DB yang diaudit**. Ia menafsirkan 41 kolom `timestamp without time zone` lama sebagai UTC dan mengubahnya menjadi `TIMESTAMPTZ(3)`, tanpa mengubah kolom `DATE` atau 21 kolom `timestamptz` yang sudah ada. Sebelum deploy: backup, buktikan interpretasi data historis, jalankan pada salinan staging, bandingkan epoch/null/default/index, kemudian lakukan cutover terkoordinasi. Lolosnya test dengan mock tidak membuktikan aman untuk data nyata.
