export const SITE_MANAGER_ERRORS = {
  SM_SESSION_INVALID: { code: "SM_SESSION_INVALID", status: 409, message: "Sesi laporan tidak aktif atau konteksnya berubah. Buka kembali formulir." },
  SM_SUBMISSION_CONFLICT: { code: "SM_SUBMISSION_CONFLICT", status: 409, message: "ID laporan sudah dipakai dengan isi berbeda." },
  EXPENSE_EXPORT_PRECISION: { code: "EXPENSE_EXPORT_PRECISION", status: 422, message: "Nominal melampaui presisi angka Excel. Persempit cakupan ekspor." },
} as const;
