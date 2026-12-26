import axios, { AxiosError } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "./authStore";
import type { User } from "../types";

const operator: User = {
  id: "operator-1", email: "operator@example.com", fullName: "Operator Name", role: "operator",
};

describe("authStore", () => {
  afterEach(() => {
    useAuthStore.getState().logout();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("signs out rather than leaving a stale UI session after profile update receives 401", async () => {
    useAuthStore.setState({ user: operator, token: "expired-sidecar-token", isAuthenticated: true });
    const expired = new AxiosError("Unauthorized");
    expired.response = { status: 401 } as AxiosError["response"];
    vi.spyOn(axios, "put").mockRejectedValue(expired);

    await expect(useAuthStore.getState().updateProfile({ fullName: "Changed Name" }))
      .rejects.toThrow("Your workstation session expired. Please sign in again.");

    expect(useAuthStore.getState()).toMatchObject({ user: null, token: null, isAuthenticated: false });
  });
});
