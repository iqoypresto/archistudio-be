import { toBusinessDateString } from "../../helpers/date.helper.js";
import { ProjectStatus } from "@prisma/client";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { evaluateAreaLock } from "./report-lock.helper.js";
import { ReportUnlockRepository } from "./report-unlock.repository.js";
import type { UnlockAreaBody } from "./report-unlock.validation.js";

export class ReportUnlockService {
  /** Memvalidasi ambang tunggakan di server sebelum menyimpan unlock manual (BR-22). */
  static async unlockArea(
    areaId: string,
    unlockedById: string,
    body: UnlockAreaBody,
    now = new Date(),
  ) {
    const area = await ReportUnlockRepository.findAreaLockData(areaId);
    if (!area) {
      throw new ResponseError("RESOURCE_NOT_FOUND");
    }
    if (area.project.status === ProjectStatus.SELESAI || area.project.archivedAt) {
      throw new ResponseError("PROJECT_ALREADY_COMPLETED");
    }
    const todayDate = toBusinessDateString(now, area.project.timezone);
    const assignment = area.assignments.find((candidate) => {
      const start = candidate.startDate.toISOString().slice(0, 10);
      const end = candidate.endDate?.toISOString().slice(0, 10) ?? null;
      return start <= todayDate && (!end || todayDate <= end);
    });
    if (!assignment) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    const { lockState } = evaluateAreaLock({
      projectStartDate: area.project.startDate,
      projectEndDate: area.project.endDate,
      assignmentStartDate: assignment?.startDate ?? area.project.startDate,
      assignmentEndDate: assignment?.endDate ?? null,
      todayDate,
      routineHolidays: area.project.routineHolidays,
      reports: area.reports,
      unlockedThroughDate: area.unlocks[0]?.unlockedThroughDate ?? null,
    });
    if (!lockState.isOverdueMoreThan3Days) {
      throw new ResponseError("UNLOCK_THRESHOLD_NOT_REACHED");
    }
    const requestedDate = body.unlockedThroughDate;
    const assignmentStart = assignment.startDate.toISOString().slice(0, 10);
    const assignmentEnd = assignment.endDate?.toISOString().slice(0, 10) ?? null;
    const projectStart = area.project.startDate.toISOString().slice(0, 10);
    const projectEnd = area.project.endDate?.toISOString().slice(0, 10) ?? null;
    if (
      requestedDate >= todayDate ||
      requestedDate < assignmentStart ||
      (assignmentEnd && requestedDate > assignmentEnd) ||
      requestedDate < projectStart ||
      (projectEnd && requestedDate > projectEnd) ||
      !lockState.pendingDates.includes(requestedDate)
    ) {
      throw new ResponseError("INVALID_UNLOCK_DATE");
    }
    const unlock = await ReportUnlockRepository.createUnlock(areaId, unlockedById, body);
    return {
      ...unlock,
      unlockedThroughDate: unlock.unlockedThroughDate.toISOString().slice(0, 10),
    };
  }
}
