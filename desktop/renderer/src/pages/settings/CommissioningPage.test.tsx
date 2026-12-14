import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios, { AxiosError } from "axios";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createJSONStorage } from "zustand/middleware";
import { sidecarClient } from "../../api/sidecarClient";
import { useAuthStore } from "../../store/authStore";
import type { SidecarStatus, User } from "../../types";
import LoginPage from "../auth/LoginPage";
import CommissioningPage from "./CommissioningPage";

describe("commissioning sign-in", () => {
  afterEach(() => {
    cleanup();
    useAuthStore.getState().logout();
    vi.restoreAllMocks();
  });

  it.each([401, 403])("returns to commissioning with a fresh manager session after %i", async (status) => {
    useAuthStore.persist.setOptions({ storage: createJSONStorage(() => window.sessionStorage) });
    const manager: User = { id: "manager-1", email: "manager@petc.local", fullName: "PETC Manager", role: "manager" };
    useAuthStore.setState({
      user: { ...manager, role: status === 403 ? "operator" : "manager" },
      token: "old-session",
      isAuthenticated: true,
    });
    vi.spyOn(sidecarClient, "getStatus").mockResolvedValue({
      configured: true, commissioningRequired: false,
    } as SidecarStatus);
    const accessError = new AxiosError("Sign in again");
    accessError.response = { status } as AxiosError["response"];
    const checkAccess = vi.spyOn(sidecarClient, "checkCommissioningAccess")
      .mockRejectedValueOnce(accessError)
      .mockResolvedValue(true);
    vi.spyOn(axios, "post").mockResolvedValue({ data: { user: manager, token: "fresh-session" } });

    const queryClient = new QueryClient();
    const controls = userEvent.setup();
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/commissioning"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/commissioning" element={<CommissioningPage />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    if (status === 403) {
      expect(await screen.findByRole("link", { name: "Back to Settings" })).toBeVisible();
      await controls.click(screen.getByRole("link", { name: "Sign in again" }));
    }
    const email = await screen.findByRole("textbox");
    await controls.type(email, manager.email);
    const password = container.querySelector("input[type=password]");
    if (!password) throw new Error("Login password field did not render");
    await controls.type(password, "password");
    await controls.click(screen.getByRole("button", { name: "Unlock Workstation" }));

    expect(await screen.findByLabelText("Issued lane key")).toBeVisible();
    expect(checkAccess).toHaveBeenCalledTimes(2);
    expect(useAuthStore.getState().token).toBe("fresh-session");
  });
});
