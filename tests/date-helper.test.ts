import { describe, expect, it } from "vitest";
import {
  addDaysToDateString,
  computeAreaReportSchedule,
  isPastCutoff,
  isRestDay,
  toBusinessDateString,
} from "../src/core/time/business-date.js";

describe("date.helper — Zona Waktu, Libur Rutin, Cutoff 17:00 & Jadwal Tanpa Kunci", () => {
  it("mengonversi UTC ke tanggal bisnis sesuai timezone IANA project (ADR-04)", () => {
    const utcMoment = new Date("2026-11-12T16:30:00.000Z");
    expect(toBusinessDateString(utcMoment, "Asia/Jakarta")).toBe("2026-11-12");
    expect(toBusinessDateString(utcMoment, "Asia/Makassar")).toBe("2026-11-13");
    expect(addDaysToDateString("2026-11-12", 1)).toBe("2026-11-13");
  });

  it("mengenali hari libur rutin project dengan benar (BR-11)", () => {
    expect(isRestDay("2026-11-08", [0])).toBe(true); // Minggu
    expect(isRestDay("2026-11-09", [0])).toBe(false); // Senin
  });

  it("menandai batas kirim tepat 17:00:00 tepat waktu dan 17:00:01 terlambat (BR-18)", () => {
    const exactCutoffWib = new Date("2026-11-12T10:00:00.000Z"); // 17:00:00 WIB
    const oneSecondLate = new Date("2026-11-12T10:00:01.000Z"); // 17:00:01 WIB
    const nextDayMorning = new Date("2026-11-13T01:00:00.000Z");

    expect(isPastCutoff(exactCutoffWib, "2026-11-12", "Asia/Jakarta")).toBe(false);
    expect(isPastCutoff(oneSecondLate, "2026-11-12", "Asia/Jakarta")).toBe(true);
    expect(isPastCutoff(nextDayMorning, "2026-11-12", "Asia/Jakarta")).toBe(true);
  });

  it("menghitung daftar tanggal belum dilaporkan tanpa mengunci hari ini", () => {
    const state = computeAreaReportSchedule({
      projectStartDate: "2026-11-09",
      assignmentStartDate: "2026-11-09",
      todayDate: "2026-11-12",
      routineHolidays: [0],
      submittedDates: ["2026-11-09"],
    });

    expect(state.pendingDates).toEqual(["2026-11-10", "2026-11-11", "2026-11-12"]);
    expect(state.todayDate).toBe("2026-11-12");
  });

  it("mengecualikan hari libur rutin Minggu saat menghitung jadwal laporan (BR-11)", () => {
    const state = computeAreaReportSchedule({
      projectStartDate: "2026-11-07",
      assignmentStartDate: "2026-11-07",
      todayDate: "2026-11-09", // Senin (2026-11-08 adalah Minggu)
      routineHolidays: [0],
      submittedDates: ["2026-11-07"],
    });

    expect(state.pendingDates).toEqual(["2026-11-09"]);
  });
});
