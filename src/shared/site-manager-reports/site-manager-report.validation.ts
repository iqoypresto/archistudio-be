import { z } from "zod";

const dateOnly = z.iso.date();
const block = z.object({ type: z.enum(["paragraph", "bullet"]), text: z.string().trim().min(1).max(5000) });
const photo = z.object({ storedFileId: z.string().uuid(), caption: z.string().trim().max(500).nullish().transform(value => value ?? ""), position: z.number().int().min(0).max(19) });
const common = z.object({
  sessionId: z.string().uuid(), reportId: z.string().uuid(), areaId: z.string().uuid(),
  bodyBlocks: z.array(block).min(1).max(50), photos: z.array(photo).min(1).max(20),
}).superRefine((value, ctx) => {
  if (value.bodyBlocks.reduce((sum, item) => sum + item.text.length, 0) > 50_000) {
    ctx.addIssue({ code: "custom", path: ["bodyBlocks"], message: "Isi laporan terlalu panjang." });
  }
  if (new Set(value.photos.map((item) => item.storedFileId)).size !== value.photos.length ||
    new Set(value.photos.map((item) => item.position)).size !== value.photos.length) {
    ctx.addIssue({ code: "custom", path: ["photos"], message: "Foto atau urutan foto tidak boleh duplikat." });
  }
});

export class SiteManagerReportValidation {
  static readonly PARAMS = { reportId: z.object({ reportId: z.string().uuid() }) };
  static readonly QUERY = {
    obligations: z.object({
      projectId: z.string().uuid().optional(),
      page: z.coerce.number().int().positive().default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    }),
    list: z
      .object({
        projectId: z.string().uuid().optional(),
        areaId: z.string().uuid().optional(),
        type: z.enum(["WEEKLY", "URGENT"]).optional(),
        dateFrom: dateOnly.optional(),
        dateTo: dateOnly.optional(),
        page: z.coerce.number().int().positive().default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
      })
      .superRefine((value, ctx) => {
        if (value.dateFrom && value.dateTo && value.dateFrom > value.dateTo) {
          ctx.addIssue({
            code: "custom",
            path: ["dateTo"],
            message: "Tanggal akhir tidak boleh lebih awal dari tanggal mulai.",
          });
        }
      }),
  };
  static readonly BODY = {
    weekly: common.extend({ weekStart: dateOnly }),
    urgent: common.extend({ eventDate: dateOnly }),
  };
}
