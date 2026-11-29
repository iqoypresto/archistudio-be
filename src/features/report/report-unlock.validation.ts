import { z } from "zod";

export const unlockAreaParamsSchema = z.object({
  areaId: z.string().uuid("Format areaId harus UUID"),
});

export const unlockAreaBodySchema = z.object({
  unlockedThroughDate: z.iso.date("Tanggal harus berupa tanggal kalender YYYY-MM-DD."),
  reason: z.string().trim().max(500, "Alasan pembukaan kunci maksimal 500 karakter").optional(),
});

export type UnlockAreaBody = z.infer<typeof unlockAreaBodySchema>;
