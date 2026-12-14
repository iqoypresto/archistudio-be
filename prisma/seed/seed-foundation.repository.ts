import type { Prisma } from "@prisma/client";
import { seedAccounts, seedAreas, seedProjects } from "./seed-data.js";
import { seedDate, seedId } from "./seed-config.js";

export async function createSeedFoundation(tx: Prisma.TransactionClient, date: string, passwordHash: string) {
  await tx.user.createMany({ data: seedAccounts.map(account => ({ ...account, id: seedId(`user:${account.username}`), passwordHash })) });
  await tx.project.createMany({ data: seedProjects(date).map(project => ({ ...project,
    timezone: "Asia/Jakarta", routineHolidays: [0] })) });
  for (const area of seedAreas) {
    const id = seedId(`area:${area.key}`);
    const dates = area.project === "completed" ? { startDate: seedDate(date, -61), endDate: seedDate(date, -15) }
      : { startDate: seedDate(date, area.project === "villa" ? 5 : -14) };
    await tx.area.create({ data: { id, projectId: seedId(`project:${area.project}`), code: area.code, name: area.name } });
    await tx.areaAssignment.create({ data: { id: seedId(`assignment:${area.key}`), areaId: id,
      supervisorId: seedId(`user:${area.supervisor}`), assignedById: seedId("user:owner"), ...dates } });
    await tx.siteManagerAssignment.create({ data: { id: seedId(`manager-assignment:${area.key}`), areaId: id,
      siteManagerId: seedId("user:site_manager"), assignedById: seedId("user:owner"), ...dates } });
  }
}
