import { z } from "zod";

export const dashboardSummaryQuerySchema = z.object({
  projectId: z.string().uuid("Format projectId harus UUID").optional(),
  date: z.iso.date("Tanggal harus berupa tanggal kalender YYYY-MM-DD.").optional(),
  search: z.string().trim().max(200).optional(),
  statusFilter: z
    .enum(["ALL", "UNREPORTED", "LATE"])
    .default("ALL")
    .optional(),
});

export const supervisorLatenessQuerySchema = z.object({
  projectId: z.string().uuid("Format projectId harus UUID").optional(),
  tier: z.enum(["ALL", "GOOD", "FAIR", "LOW"]).optional(),
  dateFrom: z.iso.date("Tanggal mulai harus berupa tanggal kalender YYYY-MM-DD.").optional(),
  dateTo: z.iso.date("Tanggal akhir harus berupa tanggal kalender YYYY-MM-DD.").optional(),
}).refine((query) => !query.dateFrom || !query.dateTo || query.dateFrom <= query.dateTo, {
  message: "Tanggal akhir harus sama atau setelah tanggal awal.",
  path: ["dateTo"],
});

export type DashboardSummaryQuery = z.infer<typeof dashboardSummaryQuerySchema>;
export type SupervisorLatenessQuery = z.infer<typeof supervisorLatenessQuerySchema>;
