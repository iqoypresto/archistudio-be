import { z } from "zod";
import { toBusinessDateString } from "../../core/time/business-date.js";

/** Evaluate Jakarta's current date for each request, including after midnight. */
export const expenseDateSchema = z.iso.date().refine(
  value => value <= toBusinessDateString(new Date()),
  "Tanggal pengeluaran tidak boleh melewati hari ini (WIB).",
);
