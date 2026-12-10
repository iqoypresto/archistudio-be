import { z } from "zod";
const context = z.object({ type: z.enum(["WEEKLY", "URGENT"]), areaId: z.string().uuid(),
  weekStart: z.iso.date().optional(), eventDate: z.iso.date().optional() }).superRefine((value, ctx) => {
  if ((value.type === "WEEKLY" && (!value.weekStart || value.eventDate)) ||
    (value.type === "URGENT" && (!value.eventDate || value.weekStart))) ctx.addIssue({ code: "custom", path: ["type"], message: "Tanggal dan jenis laporan tidak sesuai." });
});
export const managerContextSchema = context;
export const managerSessionSchema = context.extend({ reportId: z.string().uuid() });
export const managerSessionParams = z.object({ sessionId: z.string().uuid() });
