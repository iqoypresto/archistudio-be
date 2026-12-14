import { StatusCodes } from "http-status-codes";
export const COMMON_ERRORS = {
PREVIOUS_REPORT_REQUIRED: { code: "PREVIOUS_REPORT_REQUIRED", status: 409,
    message: "Selesaikan laporan tertua yang belum dikirim terlebih dahulu." },
CSRF_INVALID: { code: "CSRF_INVALID", status: 403,
    message: "Verifikasi keamanan permintaan tidak valid. Muat ulang halaman." },
AUTHENTICATION_REQUIRED: {
    code: "AUTHENTICATION_REQUIRED",
    status: StatusCodes.UNAUTHORIZED,
    message: "Anda belum login atau sesi telah berakhir.",
  },
AUTH_SESSION_MISSING: {
    code: "AUTH_SESSION_MISSING",
    status: StatusCodes.UNAUTHORIZED,
    message: "Belum ada sesi login. Silakan masuk.",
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
  }
} as const;
