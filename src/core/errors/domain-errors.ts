import { StatusCodes } from "http-status-codes";
export const DOMAIN_ERRORS = {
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
    message: "Jumlah foto laporan harus antara 1 sampai 15 foto.",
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
PROJECT_NOT_RUNNING: {
    code: "PROJECT_NOT_RUNNING",
    status: StatusCodes.UNPROCESSABLE_ENTITY,
    message: "Project masih berstatus persiapan dan belum menerima laporan atau pengeluaran baru.",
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
  }
} as const;
