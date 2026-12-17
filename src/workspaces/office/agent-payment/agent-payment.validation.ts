import { z } from "zod";
import { DEFAULT_PAGE, MAX_PAGE_SIZE } from "../../../core/http/pagination.constant.js";

const AGENT_DEFAULT_PAGE_SIZE = 20;
const PHONE_REGEX = /^[0-9+\-\s()]{6,25}$/;
const POSITIVE_INT_STRING_REGEX = /^[1-9]\d{0,17}$/;
const isoDateSchema = z.iso.date("Tanggal harus berupa tanggal kalender YYYY-MM-DD.");

const positiveRupiahSchema = z.union([z.string(), z.number()]).transform((raw, ctx) => {
  const normalized = typeof raw === "number"
    ? (Number.isSafeInteger(raw) ? String(raw) : "")
    : raw.trim();
  if (!POSITIVE_INT_STRING_REGEX.test(normalized)) {
    ctx.addIssue({
      code: "custom",
      message: "Nominal rupiah harus berupa bilangan bulat positif.",
    });
    return z.NEVER;
  }
  return BigInt(normalized);
});

const phoneSchema = z
  .string()
  .trim()
  .min(6, "Nomor HP wajib diisi minimal 6 karakter.")
  .max(25, "Nomor HP maksimal 25 karakter.")
  .regex(PHONE_REGEX, "Format nomor HP tidak valid.");

function parseOptionalPhone(raw: string | null | undefined): { ok: true; value: string | null } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length < 6 || trimmed.length > 25 || !PHONE_REGEX.test(trimmed)) return { ok: false };
  return { ok: true, value: trimmed };
}

const createFreelancerPhoneSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((raw, ctx) => {
    const parsed = parseOptionalPhone(raw);
    if (!parsed.ok) {
      ctx.addIssue({ code: "custom", message: "Format nomor HP tidak valid." });
      return z.NEVER;
    }
    return parsed.value;
  });

const updateFreelancerPhoneSchema = z
  .union([z.string(), z.null()])
  .transform((raw, ctx) => {
    const parsed = parseOptionalPhone(raw);
    if (!parsed.ok) {
      ctx.addIssue({ code: "custom", message: "Format nomor HP tidak valid." });
      return z.NEVER;
    }
    return parsed.value;
  })
  .optional();

export class AgentPaymentValidation {
  static readonly HEADER = {
    idempotencyKey: z.string().uuid("Idempotency-Key harus berupa UUID."),
  };

  static readonly PARAMS = {
    agentId: z.object({ agentId: z.string().uuid("ID Agent tidak valid.") }),
    paymentId: z.object({
      agentId: z.string().uuid("ID Agent tidak valid."),
      paymentId: z.string().uuid("ID pembayaran tidak valid."),
    }),
    noteId: z.object({
      agentId: z.string().uuid("ID Agent tidak valid."),
      noteId: z.string().uuid("ID catatan tidak valid."),
    }),
  };

  static readonly QUERY = {
    listAgents: z.object({
      page: z.coerce.number().int().positive().default(DEFAULT_PAGE),
      pageSize: z.coerce.number().int().positive().max(MAX_PAGE_SIZE).default(AGENT_DEFAULT_PAGE_SIZE),
      search: z.string().trim().max(100, "Pencarian maksimal 100 karakter.").optional()
        .transform((val) => (val ? val : undefined)),
      status: z.enum(["UNPAID", "PARTIALLY_PAID", "PAID"]).optional(),
      sortBy: z.enum(["name", "createdAt", "remaining"]).default("createdAt"),
      sortOrder: z.enum(["asc", "desc"]).default("desc"),
    }),
    listPayments: z.object({
      page: z.coerce.number().int().positive().default(DEFAULT_PAGE),
      pageSize: z.coerce.number().int().positive().max(MAX_PAGE_SIZE).default(AGENT_DEFAULT_PAGE_SIZE),
      includeCancelled: z.enum(["true", "false"]).optional().transform((val) => val === "true"),
    }),
    listNotes: z.object({
      page: z.coerce.number().int().positive().default(DEFAULT_PAGE),
      pageSize: z.coerce.number().int().positive().max(MAX_PAGE_SIZE).default(AGENT_DEFAULT_PAGE_SIZE),
    }),
  };

  static readonly BODY = {
    createAgent: z.object({
      name: z.string().trim().min(1, "Nama Agent wajib diisi.").max(120, "Nama maksimal 120 karakter."),
      phone: phoneSchema,
      contractAmount: positiveRupiahSchema,
    }),
    updateAgent: z
      .object({
        name: z.string().trim().min(1, "Nama Agent tidak boleh kosong.").max(120).optional(),
        phone: phoneSchema.optional(),
        contractAmount: positiveRupiahSchema.optional(),
      })
      .refine((data) => Object.keys(data).length > 0, "Setidaknya satu perubahan wajib disertakan."),
    createFreelancer: z.object({
      name: z.string().trim().min(1, "Nama Freelance wajib diisi.").max(120, "Nama maksimal 120 karakter."),
      phone: createFreelancerPhoneSchema,
      contractAmount: positiveRupiahSchema,
    }),
    updateFreelancer: z
      .object({
        name: z.string().trim().min(1, "Nama Freelance tidak boleh kosong.").max(120).optional(),
        phone: updateFreelancerPhoneSchema,
        contractAmount: positiveRupiahSchema.optional(),
      })
      .refine(
        (data) => data.name !== undefined || data.phone !== undefined || data.contractAmount !== undefined,
        "Setidaknya satu perubahan wajib disertakan.",
      ),
    createPayment: z.object({
      amount: positiveRupiahSchema,
      paidAt: isoDateSchema,
      note: z.string().trim().max(500, "Catatan maksimal 500 karakter.").nullable().optional()
        .transform((val) => (val ? val : null)),
      proof: z.object({
        storedFileId: z.string().uuid("ID file bukti transfer tidak valid."),
      }),
    }),
    cancelPayment: z.object({
      reason: z
        .string()
        .trim()
        .min(3, "Alasan pembatalan minimal 3 karakter.")
        .max(500, "Alasan pembatalan maksimal 500 karakter."),
    }),
    upsertNote: z.object({
      content: z
        .string()
        .trim()
        .min(1, "Isi catatan tidak boleh kosong.")
        .max(2000, "Catatan pribadi maksimal 2000 karakter."),
    }),
  };
}
