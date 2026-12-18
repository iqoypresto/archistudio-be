import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectStatus } from "@prisma/client";
import { prisma } from "../src/core/config/prisma.client.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { DriveStorageJobRepository as Jobs } from "../src/shared/storage/drive-storage-job.repository.js";
import * as drive from "../src/core/storage/drive-folder.adapter.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $transaction: vi.fn() } }));
const tx = { project: { create: vi.fn(), update: vi.fn() } };
beforeEach(() => {
  tx.project.create.mockResolvedValue({ id: "project" }); tx.project.update.mockResolvedValue({ id: "project" });
  vi.mocked(prisma.$transaction).mockImplementation((async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) as never);
});
afterEach(() => vi.restoreAllMocks());
describe("Project and durable provisioning are atomic", () => {
  const input = { code: "AS-001", name: "Bandung", location: "Bandung", clientName: "Owner", startDate: new Date(),
    status: ProjectStatus.PERSIAPAN, timezone: "Asia/Jakarta", routineHolidays: [0] };
  it("enqueues through the same transaction without Drive I/O", async () => {
    const enqueue = vi.spyOn(Jobs, "enqueue").mockResolvedValue(1), create = vi.spyOn(drive, "createDriveFolder");
    expect(await ProjectRepository.create(input)).toMatchObject({ id: "project" });
    expect(enqueue).toHaveBeenCalledWith(tx, "project"); expect(create).not.toHaveBeenCalled();
  });
  it("propagates enqueue failure out of the transaction", async () => {
    vi.spyOn(Jobs, "enqueue").mockRejectedValue(new Error("queue unavailable"));
    await expect(ProjectRepository.create(input)).rejects.toThrow("queue unavailable");
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });
  it("queues a name change but not unrelated business fields", async () => {
    const enqueue = vi.spyOn(Jobs, "enqueue").mockResolvedValue(1);
    await ProjectRepository.update("project", { name: "New name" });
    await ProjectRepository.update("project", { location: "New location" });
    expect(enqueue).toHaveBeenCalledOnce();
  });
});
