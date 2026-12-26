import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import HardwareRecoveryPage from "./HardwareRecoveryPage";
import { sidecarClient } from "../../api/sidecarClient";

describe("HardwareRecoveryPage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("applies the imported portal key immediately without requiring sign-in", async () => {
    const key = "PETC-UNLOCK-abcdefghijklmnopqrstuvwxyz";
    vi.spyOn(window.petcBridge, "importHardwareUnlockKey").mockResolvedValue({ imported: true, unlockKey: key });
    const unlock = vi.spyOn(sidecarClient, "unlockHardware").mockResolvedValue();

    render(<MemoryRouter><HardwareRecoveryPage /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Import and unlock" }));

    await waitFor(() => expect(unlock).toHaveBeenCalledWith(key));
    expect(await screen.findByRole("status")).toHaveTextContent("now approved for the lane");
  });
});
