export const SITE_MANAGER_ERRORS = {
  SM_SESSION_INVALID: { code: "SM_SESSION_INVALID", status: 409, message: "Formulir laporan sudah tidak aktif. Silakan buka kembali halaman laporan." },
  SM_SUBMISSION_CONFLICT: { code: "SM_SUBMISSION_CONFLICT", status: 409, message: "Laporan ini sudah tercatat dengan isi yang berbeda." },
  EXPENSE_EXPORT_PRECISION: { code: "EXPENSE_EXPORT_PRECISION", status: 422, message: "Jumlah data atau nominal terlalu besar untuk file Excel. Pilih rentang waktu yang lebih singkat." },
} as const;
