import { prisma } from "../../../../core/config/prisma.client.js";
import { effectiveProjectStartDate } from "../../../../shared/projects/project.helper.js";

const WEEKDAY_LABELS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"] as const;

function formatHolidayLabels(days: number[]): string[] {
  return [...new Set(days)]
    .filter((day) => day >= 0 && day <= 6)
    .sort((a, b) => a - b)
    .map((day) => WEEKDAY_LABELS[day]!);
}

export class ManagerProjectRepository {
  static async counts(projectId: string) {
    const [drawingCount, commsCount, project] = await Promise.all([
      prisma.drawing.count({ where: { projectId, archivedAt: null, storedFile: { status: "READY" } } }),
      prisma.commsEntry.count({ where: { projectId, attachmentStoredFileId: { not: null }, attachment: { status: "READY" } } }),
      prisma.project.findUnique({
        where: { id: projectId },
        select: { status: true, clientName: true, location: true, startDate: true, operationalStartDate: true, routineHolidays: true },
      }),
    ]);
    const routineHolidays = project?.routineHolidays ?? [];
    const effectiveStart = project && project.status !== "PERSIAPAN"
      ? effectiveProjectStartDate(project).toISOString().slice(0, 10)
      : null;
    return {
      drawingCount,
      commsCount,
      clientName: project?.clientName ?? null,
      location: project?.location ?? null,
      operationalStartDate: effectiveStart,
      routineHolidays,
      routineHolidayLabels: formatHolidayLabels(routineHolidays),
    };
  }
}
