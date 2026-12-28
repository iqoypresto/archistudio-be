import { describe, expect, it } from "vitest";
import { projectStorageProblem } from "../src/shared/projects/project-storage-problem.helper.js";

describe("Storage error categories exposed to the browser", () => {
  it.each(["folderTrashed", "folderMissing", "folderParentMismatch", "registryPlanMismatch", "duplicateManagedFolders"])("classifies invalid folder state: %s", code => {
    expect(projectStorageProblem(code)).toBe("FOLDER_UNAVAILABLE");
  });
  it.each(["oauthConfigMissing", "400:oauthInvalidGrant", "401:oauthInvalidClient", "403:oauthRejected"])("classifies OAuth failures without forwarding internals: %s", code => {
    expect(projectStorageProblem(code)).toBe("DRIVE_AUTH");
  });
  it.each(["oauthTimeout", "503:oauthUnavailable", "429:rateLimitExceeded", "403:userRateLimitExceeded"])("classifies retryable failures: %s", code => {
    expect(projectStorageProblem(code)).toBe("DRIVE_TEMPORARY");
  });
  it("maps permissions distinctly and treats unknown errors conservatively", () => {
    expect(projectStorageProblem("403:insufficientFilePermissions")).toBe("DRIVE_ACCESS");
    expect(projectStorageProblem("STORAGE_UNAVAILABLE")).toBe("STORAGE_CHECK_REQUIRED");
    expect(projectStorageProblem("credential-or-internal-detail")).toBe("STORAGE_CHECK_REQUIRED");
    expect(projectStorageProblem(null)).toBeNull();
  });
});
