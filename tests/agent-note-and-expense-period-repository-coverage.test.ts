import { beforeEach, describe, expect, it, vi } from "vitest";
import { AgentOwnerNoteRepository } from "../src/workspaces/office/agent-payment/agent-owner-note.repository.js";
import { ExpensePeriodRepository } from "../src/workspaces/fields/supervisor/finance/expense-period.repository.js";

const database = vi.hoisted(() => ({
  expenseAggregate: vi.fn(),
  assignmentAggregate: vi.fn(),
  expenseGroupBy: vi.fn(),
  noteFindMany: vi.fn(),
  noteCount: vi.fn(),
  noteCreate: vi.fn(),
  noteFindFirst: vi.fn(),
  noteUpdate: vi.fn(),
  noteDeleteMany: vi.fn(),
}));

vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    expense: { aggregate: database.expenseAggregate, groupBy: database.expenseGroupBy },
    areaAssignment: { aggregate: database.assignmentAggregate },
    agentOwnerNote: {
      findMany: database.noteFindMany, count: database.noteCount, create: database.noteCreate,
      findFirst: database.noteFindFirst, update: database.noteUpdate, deleteMany: database.noteDeleteMany,
    },
  },
}));

beforeEach(() => {
  database.expenseAggregate.mockReset().mockResolvedValue({ _min: { expenseDate: null } });
  database.assignmentAggregate.mockReset().mockResolvedValue({ _min: { startDate: null } });
  database.expenseGroupBy.mockReset().mockResolvedValue([]);
  database.noteFindMany.mockReset().mockResolvedValue([]);
  database.noteCount.mockReset().mockResolvedValue(0);
  database.noteCreate.mockReset().mockResolvedValue({ id: "note-1" });
  database.noteFindFirst.mockReset().mockResolvedValue(null);
  database.noteUpdate.mockReset().mockResolvedValue({ id: "note-1" });
  database.noteDeleteMany.mockReset().mockResolvedValue({ count: 0 });
});

describe("ExpensePeriodRepository", () => {
  it("returns the earliest expense or assignment date, or null without either", async () => {
    const expenseDate = new Date("2026-12-12");
    const startDate = new Date("2026-12-01");
    database.expenseAggregate.mockResolvedValueOnce({ _min: { expenseDate } });
    database.assignmentAggregate.mockResolvedValueOnce({ _min: { startDate } });
    await expect(ExpensePeriodRepository.firstDate("spv-1", "project-1", "area-1")).resolves.toEqual(startDate);
    expect(database.expenseAggregate).toHaveBeenCalledWith({ where: { supervisorId: "spv-1", projectId: "project-1", areaId: "area-1" }, _min: { expenseDate: true } });
    expect(database.assignmentAggregate).toHaveBeenCalledWith({ where: { supervisorId: "spv-1", areaId: "area-1", area: { projectId: "project-1" } }, _min: { startDate: true } });
    await expect(ExpensePeriodRepository.firstDate("spv-1", "project-1", "area-1")).resolves.toBeNull();
  });

  it("aggregates totals for the inclusive requested date window", async () => {
    const start = new Date("2026-12-07");
    const end = new Date("2026-12-13");
    await ExpensePeriodRepository.totals("spv-1", "project-1", "area-1", start, end);
    expect(database.expenseGroupBy).toHaveBeenCalledWith({
      by: ["expenseDate"],
      where: { supervisorId: "spv-1", projectId: "project-1", areaId: "area-1", expenseDate: { gte: start, lte: end } },
      _sum: { amount: true },
    });
  });
});

describe("AgentOwnerNoteRepository", () => {
  it("lists with strict owner and payee scope and creates a selected note", async () => {
    const notes = [{ id: "note-1", ownerId: "owner-1", payeeId: "payee-1", content: "Call back" }];
    database.noteFindMany.mockResolvedValueOnce(notes);
    database.noteCount.mockResolvedValueOnce(1);
    await expect(AgentOwnerNoteRepository.findPaginated("owner-1", "payee-1", 20, 10)).resolves.toEqual([notes, 1]);
    expect(database.noteFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { ownerId: "owner-1", payeeId: "payee-1" }, skip: 20, take: 10,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }));
    expect(database.noteCount).toHaveBeenCalledWith({ where: { ownerId: "owner-1", payeeId: "payee-1" } });
    await AgentOwnerNoteRepository.create("owner-1", "payee-1", "Private note");
    expect(database.noteCreate).toHaveBeenCalledWith(expect.objectContaining({ data: { ownerId: "owner-1", payeeId: "payee-1", content: "Private note" } }));
  });

  it("updates only an owned note and reports whether a scoped delete happened", async () => {
    await expect(AgentOwnerNoteRepository.updateOwned("owner-1", "payee-1", "note-x", "new")).resolves.toBeNull();
    expect(database.noteUpdate).not.toHaveBeenCalled();
    database.noteFindFirst.mockResolvedValueOnce({ id: "note-1" });
    await AgentOwnerNoteRepository.updateOwned("owner-1", "payee-1", "note-1", "new");
    expect(database.noteFindFirst).toHaveBeenLastCalledWith({ where: { id: "note-1", ownerId: "owner-1", payeeId: "payee-1" }, select: { id: true } });
    expect(database.noteUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "note-1" }, data: { content: "new" } }));
    await expect(AgentOwnerNoteRepository.deleteOwned("owner-1", "payee-1", "note-1")).resolves.toBe(false);
    database.noteDeleteMany.mockResolvedValueOnce({ count: 1 });
    await expect(AgentOwnerNoteRepository.deleteOwned("owner-1", "payee-1", "note-1")).resolves.toBe(true);
    expect(database.noteDeleteMany).toHaveBeenLastCalledWith({ where: { id: "note-1", ownerId: "owner-1", payeeId: "payee-1" } });
  });
});
