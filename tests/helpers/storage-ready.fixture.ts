import { vi } from "vitest";
import { DriveFolderReadService } from "../../src/core/storage/drive-folder-read.service.js";
export function mockStorageReady() {
  return vi.spyOn(DriveFolderReadService, "upload").mockResolvedValue("ready-folder");
}
