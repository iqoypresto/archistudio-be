import { StatusCodes } from "http-status-codes";

export interface AppErrorDef {
  readonly code: string;
  readonly status: number;
  readonly message: string;
}

export const AppErrors = {
  AUTHENTICATION_REQUIRED: {
    code: "AUTHENTICATION_REQUIRED",
    status: StatusCodes.UNAUTHORIZED,
    message: "Anda belum login atau sesi telah berakhir.",
  },
  ACCESS_TOKEN_EXPIRED: {
    code: "ACCESS_TOKEN_EXPIRED",
    status: StatusCodes.UNAUTHORIZED,
    message: "Sesi kedaluwarsa. Memperbarui sesi Anda.",
  },
  RATE_LIMITED: {
    code: "RATE_LIMITED",
    status: StatusCodes.TOO_MANY_REQUESTS,
    message: "Terlalu banyak permintaan. Coba lagi setelah beberapa saat.",
  },
  IDEMPOTENCY_KEY_REUSED: {
    code: "IDEMPOTENCY_KEY_REUSED",
    status: StatusCodes.CONFLICT,
    message: "Kunci idempotensi sudah dipakai untuk isi permintaan yang berbeda.",
  },
  CONTRACT_AMOUNT_EXCEEDED: {
    code: "CONTRACT_AMOUNT_EXCEEDED",
    status: StatusCodes.CONFLICT,
    message: "Nominal pembayaran melebihi sisa nilai kontrak Agent.",
  },
  AGENT_CONTRACT_LOCKED: {
    code: "AGENT_CONTRACT_LOCKED",
    status: StatusCodes.CONFLICT,
    message: "Nilai kontrak Agent dikunci permanen setelah pembayaran pertama tercatat.",
  },
  AGENT_PAYMENT_ALREADY_VOIDED: {
    code: "AGENT_PAYMENT_ALREADY_VOIDED",
    status: StatusCodes.CONFLICT,
    message: "Transaksi pembayaran Agent ini sudah dibatalkan sebelumnya.",
  },
  AGENT_PROOF_REQUIRED: {
    code: "AGENT_PROOF_REQUIRED",
    status: StatusCodes.BAD_REQUEST,
    message: "Bukti transfer wajib dilampirkan untuk pembayaran Agent.",
  },
  INVALID_CREDENTIALS: {
    code: "INVALID_CREDENTIALS",
    status: StatusCodes.UNAUTHORIZED,
    message: "Nomor HP/username atau kata sandi salah.",
  },
  REFRESH_TOKEN_INVALID: {
    code: "REFRESH_TOKEN_INVALID",
    status: StatusCodes.UNAUTHORIZED,
    message: "Sesi tidak valid atau telah dicabut. Silakan login ulang.",
  },
  ACCOUNT_INACTIVE: {
    code: "ACCOUNT_INACTIVE",
    status: StatusCodes.FORBIDDEN,
    message: "Akun Anda sedang dinonaktifkan. Hubungi Owner atau Admin.",
  },
  FORBIDDEN: {
    code: "FORBIDDEN",
    status: StatusCodes.FORBIDDEN,
    message: "Anda tidak memiliki akses untuk melakukan aksi ini.",
  },
  AREA_SCOPE_FORBIDDEN: {
    code: "AREA_SCOPE_FORBIDDEN",
    status: StatusCodes.FORBIDDEN,
    message: "Anda hanya dapat mengakses area yang ditugaskan kepada Anda.",
  },
  INVALID_WEEK_START: {
    code: "INVALID_WEEK_START",
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: "Tanggal awal laporan mingguan harus hari Senin.",
  },
  SITE_MANAGER_WEEKLY_REPORT_EXISTS: {
    code: "SITE_MANAGER_WEEKLY_REPORT_EXISTS",
    status: StatusCodes.CONFLICT,
    message: "Laporan rutin Site Manager untuk area dan minggu ini sudah dikirim.",
  },
  SITE_MANAGER_REPORT_PHOTO_INVALID: {
    code: "SITE_MANAGER_REPORT_PHOTO_INVALID",
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: "Foto laporan tidak valid, belum selesai diunggah, atau bukan milik akun Anda.",
  },
  EXPENSE_REVISION_REQUIRED: {
    code: "EXPENSE_REVISION_REQUIRED",
    status: StatusCodes.CONFLICT,
    message: "Supervisor hanya dapat mengubah pengeluaran setelah ada permintaan revisi.",
  },
  EXPENSE_REVISION_REQUEST_EXISTS: {
    code: "EXPENSE_REVISION_REQUEST_EXISTS",
    status: StatusCodes.CONFLICT,
    message: "Masih ada permintaan revisi terbuka untuk pengeluaran ini.",
  },
  EXPENSE_EXPORT_TOO_LARGE: {
    code: "EXPENSE_EXPORT_TOO_LARGE",
    status: StatusCodes.REQUEST_TOO_LONG,
    message: "Ekspor melebihi 5.000 baris. Pilih periode yang lebih pendek.",
  },
  ASSIGNMENT_ENDED: {
    code: "ASSIGNMENT_ENDED",
    status: StatusCodes.FORBIDDEN,
    message: "Masa penugasan Anda pada area ini telah berakhir untuk tanggal laporan tersebut.",
  },
  REPORT_LOCKED_AFTER_SUBMIT: {
    code: "REPORT_LOCKED_AFTER_SUBMIT",
    status: StatusCodes.FORBIDDEN,
    message: "Laporan yang sudah terkirim tidak dapat diubah. Hanya Owner yang berwenang merevisi.",
  },
  REPORT_REVISION_REQUIRED: {
    code: "REPORT_REVISION_REQUIRED",
    status: StatusCodes.CONFLICT,
    message: "Supervisor hanya dapat merevisi laporan setelah ada permintaan revisi yang terbuka.",
  },
  REPORT_REVISION_REQUEST_EXISTS: {
    code: "REPORT_REVISION_REQUEST_EXISTS",
    status: StatusCodes.CONFLICT,
    message: "Masih ada permintaan revisi terbuka untuk laporan ini.",
  },
  RESOURCE_NOT_FOUND: {
    code: "RESOURCE_NOT_FOUND",
    status: StatusCodes.NOT_FOUND,
    message: "Data tidak ditemukan.",
  },
  CONFLICT: {
    code: "CONFLICT",
    status: StatusCodes.CONFLICT,
    message: "Terjadi konflik data.",
  },
  DAILY_REPORTS_INCOMPLETE: {
    code: "DAILY_REPORTS_INCOMPLETE",
    status: StatusCodes.CONFLICT,
    message: "PDF belum dapat dibuat karena masih ada area wajib lapor yang belum mengirim laporan.",
  },
  PDF_EXPORT_TOO_LARGE: {
    code: "PDF_EXPORT_TOO_LARGE",
    status: StatusCodes.REQUEST_TOO_LONG,
    message: "Ukuran total foto terlalu besar untuk dibuat dalam satu PDF. Kurangi rentang atau jumlah foto.",
  },
  PDF_PHOTO_UNAVAILABLE: {
    code: "PDF_PHOTO_UNAVAILABLE",
    status: StatusCodes.SERVICE_UNAVAILABLE,
    message: "Satu atau lebih foto laporan tidak dapat dimuat. PDF belum dibuat; coba lagi setelah file tersedia.",
  },
  AREA_ALREADY_HAS_ACTIVE_SUPERVISOR: {
    code: "AREA_ALREADY_HAS_ACTIVE_SUPERVISOR",
    status: StatusCodes.CONFLICT,
    message: "Area ini sudah memiliki supervisor aktif. Gunakan fitur ganti supervisor untuk menggantinya.",
  },
  REPORT_ALREADY_EXISTS: {
    code: "REPORT_ALREADY_EXISTS",
    status: StatusCodes.CONFLICT,
    message: "Laporan untuk area dan tanggal ini sudah dikirim.",
  },
  DUPLICATE_REPORT_NUMBER: {
    code: "DUPLICATE_REPORT_NUMBER",
    status: StatusCodes.CONFLICT,
    message: "Nomor laporan sudah terdaftar.",
  },
  INVALID_PROJECT_DATES: {
    code: "INVALID_PROJECT_DATES",
    status: StatusCodes.BAD_REQUEST,
    message: "Tanggal selesai project tidak boleh lebih awal dari tanggal mulai.",
  },
  INVALID_ASSIGNMENT_DATE: {
    code: "INVALID_ASSIGNMENT_DATE",
    status: StatusCodes.BAD_REQUEST,
    message: "Tanggal efektif penugasan baru harus lebih baru dari tanggal mulai penugasan aktif saat ini.",
  },
  SUPERVISOR_NOT_ACTIVE: {
    code: "SUPERVISOR_NOT_ACTIVE",
    status: StatusCodes.BAD_REQUEST,
    message: "Supervisor yang dipilih tidak aktif atau bukan peran Supervisor.",
  },
  INVALID_PHOTO_COUNT: {
    code: "INVALID_PHOTO_COUNT",
    status: StatusCodes.BAD_REQUEST,
    message: "Jumlah foto laporan harus antara 1 sampai 10 foto.",
  },
  NO_WORK_REASON_OR_PHOTO_REQUIRED: {
    code: "NO_WORK_REASON_OR_PHOTO_REQUIRED",
    status: StatusCodes.BAD_REQUEST,
    message: "Hari tanpa pekerjaan wajib memilih alasan dan mengunggah minimal 1 foto bukti.",
  },
  UNSUPPORTED_FILE_TYPE: {
    code: "UNSUPPORTED_FILE_TYPE",
    status: StatusCodes.BAD_REQUEST,
    message: "Format file tidak didukung untuk fitur ini.",
  },
  FILE_TOO_LARGE: {
    code: "FILE_TOO_LARGE",
    status: StatusCodes.REQUEST_TOO_LONG,
    message: "Ukuran file melebihi batas untuk fitur ini.",
  },
  DATE_RANGE_TOO_LONG: {
    code: "DATE_RANGE_TOO_LONG",
    status: StatusCodes.BAD_REQUEST,
    message: "Rentang tanggal maksimal 7 hari kalender.",
  },
  INVALID_FILE_REFERENCE: {
    code: "INVALID_FILE_REFERENCE",
    status: StatusCodes.BAD_REQUEST,
    message: "Referensi file tidak valid atau bukan milik sesi/entitas ini.",
  },
  UPLOAD_SESSION_EXPIRED: {
    code: "UPLOAD_SESSION_EXPIRED",
    status: StatusCodes.CONFLICT,
    message: "Sesi upload sudah kedaluwarsa. Pilih kembali file untuk membuat sesi baru.",
  },
  UPLOAD_SESSION_FINALIZING: {
    code: "UPLOAD_SESSION_FINALIZING",
    status: StatusCodes.CONFLICT,
    message: "Laporan sedang diproses. Tunggu sebentar sebelum mencoba kembali.",
  },
  UPLOAD_OFFSET_CONFLICT: {
    code: "UPLOAD_OFFSET_CONFLICT",
    status: StatusCodes.CONFLICT,
    message: "Posisi upload berubah. Periksa status sesi lalu lanjutkan dari byte yang dikonfirmasi server.",
  },
  STORAGE_UNAVAILABLE: {
    code: "STORAGE_UNAVAILABLE",
    status: StatusCodes.SERVICE_UNAVAILABLE,
    message: "Google Drive tidak dapat dijangkau atau kredensial Drive belum disetel. Coba lagi beberapa saat.",
  },
  VALIDATION_ERROR: {
    code: "VALIDATION_ERROR",
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: "Data yang dikirim tidak valid.",
  },
  PROJECT_ALREADY_COMPLETED: {
    code: "PROJECT_ALREADY_COMPLETED",
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: "Project sudah berstatus selesai dan tidak menerima laporan baru.",
  },
  PROJECT_TIMEZONE_INVALID: {
    code: "PROJECT_TIMEZONE_INVALID",
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: "Zona waktu project tidak valid. Periksa pengaturan zona waktu project.",
  },
  REPORT_DATE_INVALID: {
    code: "REPORT_DATE_INVALID",
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: "Tanggal laporan harus berupa tanggal kalender yang valid.",
  },
  REPORT_DATE_OUTSIDE_PROJECT: {
    code: "REPORT_DATE_OUTSIDE_PROJECT",
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: "Tanggal laporan harus berada di dalam periode project.",
  },
  REPORT_DATE_IN_FUTURE: {
    code: "REPORT_DATE_IN_FUTURE",
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: "Laporan tidak dapat dikirim untuk tanggal yang akan datang.",
  },
} as const satisfies Record<string, AppErrorDef>;

export type AppErrorKey = keyof typeof AppErrors;
