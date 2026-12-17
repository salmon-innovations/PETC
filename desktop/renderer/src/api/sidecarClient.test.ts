import { beforeEach, describe, expect, it, vi } from "vitest";
import axios, { type AxiosInstance } from "axios";

vi.mock("axios", () => ({
  default: { create: vi.fn() },
}));

describe("LTMS foreground requests", () => {
  const post = vi.fn();
  const put = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    post.mockReset().mockResolvedValue({ data: { state: "WAITING_FOR_LTMS" } });
    put.mockReset().mockResolvedValue({ data: { state: "WAITING_FOR_LTMS" } });
    vi.mocked(axios.create).mockReset().mockReturnValue({ post, put } as unknown as AxiosInstance);
  });

  it("waits longer than the sidecar's foreground LTMS poll for initial submissions and retries", async () => {
    const { sidecarClient } = await import("./sidecarClient");

    await sidecarClient.submitUpload({ testId: "test-1" });
    await sidecarClient.saveReconciliationDraft("submission-1", { testId: "test-1" }, { reupload: true, reason: "LTMS authorized retry" });

    expect(post).toHaveBeenCalledWith(
      "/api/v1/upload/submit",
      { payload: { testId: "test-1" } },
      { timeout: 75_000 },
    );
    expect(put).toHaveBeenCalledWith(
      "/api/v1/upload/reconcile/submission-1",
      { payload: { testId: "test-1" }, reupload: true, reason: "LTMS authorized retry" },
      { timeout: 75_000 },
    );
  });
});
