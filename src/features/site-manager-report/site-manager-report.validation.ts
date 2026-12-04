import { SiteManagerReportType } from "@prisma/client";
import { z } from "zod";

const dateOnly = z.iso.date("Tanggal harus berupa tanggal kalender YYYY-MM-DD.");
const searchSchema = z
  .string()
  .trim()
  .max(100, "Pencarian maksimal 100 karakter.")
  .optional()
  .transform((value) => (value ? value : undefined));

const block = z.object({ type: z.enum(["paragraph", "bullet"]), text: z.string().trim().min(1).max(5000) });
const photo = z.object({
  storedFileId: z.string().uuid(),
  caption: z.string().trim().min(1).max(500),
  position: z.number().int().min(0).max(19),
});

const common = z
  .object({
    reportId: z.string().uuid(),
    areaId: z.string().uuid(),
    bodyBlocks: z.array(block).min(1).max(50),
    photos: z.array(photo).min(1).max(20),
  })
  .superRefine((value, ctx) => {
    if (value.bodyBlocks.reduce((sum, item) => sum + item.text.length, 0) > 50_000) {
      ctx.addIssue({ code: "custom", path: ["bodyBlocks"], message: "Isi laporan terlalu panjang." });
    }
    const uniqueFiles = new Set(value.photos.map((item) => item.storedFileId)).size === value.photos.length;
    const uniquePos = new Set(value.photos.map((item) => item.position)).size === value.photos.length;
    if (!uniqueFiles || !uniquePos) {
      ctx.addIssue({ code: "custom", path: ["photos"], message: "Foto atau urutan foto tidak boleh duplikat." });
    }
  });

export class SiteManagerReportValidation {
  static readonly PARAMS = { reportId: z.object({ reportId: z.string().uuid() }) };
  static readonly QUERY = {
    obligations: z.object({}),
    list: z
      .object({
        page: z.coerce.number().int().positive().default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
        search: searchSchema,
        projectId: z.string().uuid().optional(),
        areaId: z.string().uuid().optional(),
        type: z.nativeEnum(SiteManagerReportType).optional(),
        dateFrom: dateOnly.optional(),
        dateTo: dateOnly.optional(),
        sortOrder: z.enum(["desc", "asc"]).default("desc"),
      })
      .refine((query) => !query.dateFrom || !query.dateTo || query.dateFrom <= query.dateTo, {
        message: "Tanggal akhir harus sama atau setelah tanggal awal.",
        path: ["dateTo"],
      }),
  };
  static readonly BODY = {
    weekly: common.extend({ weekStart: dateOnly }),
    urgent: common,
  };
}
