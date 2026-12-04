import { ReportType } from "@prisma/client";
import { z } from "zod";
import { DEFAULT_PAGE, MAX_PAGE_SIZE } from "../../constants/pagination.constant.js";

const OFFICE_DEFAULT_PAGE_SIZE = 20;
const reportDateSchema = z.iso.date("Tanggal harus berupa tanggal kalender YYYY-MM-DD.");

function containsControlCharacters(value: string): boolean {
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint <= 0x1f || codePoint === 0x7f) return true;
  }
  return false;
}

const searchSchema = z
  .string()
  .trim()
  .max(100, "Pencarian laporan maksimal 100 karakter.")
  .refine((value) => !containsControlCharacters(value), "Pencarian tidak boleh mengandung karakter kontrol.")
  .optional()
  .transform((value) => (value ? value : undefined));

export class OfficeReportValidation {
  static readonly PARAMS = {
    id: z.object({
      id: z.string().uuid("ID laporan tidak valid."),
    }),
  };

  static readonly QUERY = {
    list: z
      .object({
        page: z.coerce.number().int().positive().default(DEFAULT_PAGE),
        pageSize: z.coerce.number().int().positive().max(MAX_PAGE_SIZE).default(OFFICE_DEFAULT_PAGE_SIZE),
        search: searchSchema,
        projectId: z.string().uuid().optional(),
        areaId: z.string().uuid().optional(),
        supervisorId: z.string().uuid().optional(),
        reportDate: reportDateSchema.optional(),
        dateFrom: reportDateSchema.optional(),
        dateTo: reportDateSchema.optional(),
        reportType: z.nativeEnum(ReportType).optional(),
        statusFilter: z.enum(["ALL", "REVISION_REQUESTED", "LATE", "ON_TIME"]).default("ALL"),
        sortBy: z.enum(["reportDate", "createdAt", "submittedAt"]).default("reportDate"),
        sortOrder: z.enum(["asc", "desc"]).default("desc"),
        // Parameter legacy dipertahankan di schema agar URL lama tidak ditolak 422, lalu diabaikan aman.
        archiveState: z.string().optional(),
        view: z.string().optional(),
      })
      .refine((query) => !query.dateFrom || !query.dateTo || query.dateFrom <= query.dateTo, {
        message: "Tanggal akhir harus sama atau setelah tanggal awal.",
        path: ["dateTo"],
      }),
  };
}
