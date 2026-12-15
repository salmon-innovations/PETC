import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import type { EmissionTest } from "../types";
import RunTestPage from "./test/RunTestPage";

const { lookupVehicle } = vi.hoisted(() => ({ lookupVehicle: vi.fn() }));

vi.mock("../api/sidecarClient", async (importOriginal) => {
  const api = await importOriginal<typeof import("../api/sidecarClient")>();
  return { ...api, sidecarClient: { ...api.sidecarClient, lookupVehicle } };
});

const testRecord: EmissionTest = {
  id: "test-1",
  plateNumber: "ABC1234",
  fuelType: "DIESEL",
  inspectionPurpose: "FOR_RENEWAL",
  passFail: true,
  startedAt: null,
  completedAt: null,
  ltmsState: "PENDING",
  certificateNo: null,
  submissionId: null,
  photoCount: 0,
};

function renderPage(page: ReactNode, path = "/") {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["analyzer-settings"], { type: "mock" });
  client.setQueryData(["sidecar-status"], {});
  client.setQueryData(["tests", "pending-ltms"], [testRecord]);
  client.setQueryData(["test-detail", testRecord.id], { readings: {}, photos: [] });

  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        {page}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
  lookupVehicle.mockReset();
});

it("does not look up a plate while registry lookup is disabled", () => {
  lookupVehicle.mockResolvedValue({ found: true, vehicle: { make: "TOYOTA" } });
  renderPage(<RunTestPage />);

  fireEvent.change(screen.getByLabelText("License Plate Number"), {
    target: { value: testRecord.plateNumber },
  });

  expect(lookupVehicle).not.toHaveBeenCalled();
  expect(screen.queryByText("Vehicle")).not.toBeInTheDocument();
  expect(screen.queryByText("Registry Verified")).not.toBeInTheDocument();
});

it("looks up a plate while registry lookup is enabled", async () => {
  vi.stubEnv("VITE_VEHICLE_REGISTRY_LOOKUP_ENABLED", "true");
  lookupVehicle.mockResolvedValue({ found: true, vehicle: { make: "TOYOTA" } });
  const { default: LookupEnabledRunTestPage } = await import("./test/RunTestPage");
  renderPage(<LookupEnabledRunTestPage />);

  fireEvent.change(screen.getByLabelText("License Plate Number"), {
    target: { value: testRecord.plateNumber },
  });

  expect(await screen.findByText("Registry Verified")).toBeInTheDocument();
  expect(lookupVehicle).toHaveBeenCalledWith(testRecord.plateNumber);
});

it("accepts manually entered vehicle and owner details with lookup disabled", async () => {
  vi.stubEnv("VITE_VEHICLE_REGISTRY_LOOKUP_ENABLED", undefined);
  const { default: LtmsUploadPage } = await import("./upload/LtmsUploadPage");
  renderPage(<LtmsUploadPage />, `/?testId=${testRecord.id}`);

  expect(await screen.findByText("Manual Encoding Mode")).toBeInTheDocument();
  expect(lookupVehicle).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Re-query Registry" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Plate No")).toHaveValue(testRecord.plateNumber);
  expect(screen.getByRole("button", { name: "DIESEL" })).toHaveClass("bg-blue-600");
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

  for (const field of ["MV File No", "Engine No", "Chassis No", "Make", "Series"]) {
    const input = screen.getByLabelText(field);
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "MANUAL" } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  for (const field of ["Last Name", "First Name", "Street Name", "City / Municipality"]) {
    const input = await screen.findByLabelText(field);
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "MANUAL" } });
  }
  expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
});

it("fills vehicle and owner details and allows a re-query when lookup is enabled", async () => {
  vi.stubEnv("VITE_VEHICLE_REGISTRY_LOOKUP_ENABLED", "true");
  lookupVehicle.mockResolvedValue({
    found: true,
    vehicle: {
      plateNo: testRecord.plateNumber,
      make: "TOYOTA",
      series: "VIOS",
      mvNo: "MV123",
      engineNo: "ENG123",
      chassisNo: "CH123",
    },
    owner: {
      ownerType: "INDIVIDUAL",
      firstName: "ANA",
      lastName: "CRUZ",
      middleName: "",
      organization: "",
      address: "Test Street",
      city: "Test City",
    },
  });
  const { default: LtmsUploadPage } = await import("./upload/LtmsUploadPage");
  renderPage(<LtmsUploadPage />, `/?testId=${testRecord.id}`);

  expect(await screen.findByDisplayValue("TOYOTA")).toBeInTheDocument();
  expect(lookupVehicle).toHaveBeenCalledOnce();
  expect(lookupVehicle).toHaveBeenCalledWith(testRecord.plateNumber);
  fireEvent.click(screen.getByRole("button", { name: "Re-query Registry" }));
  await waitFor(() => expect(lookupVehicle).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(await screen.findByLabelText("First Name")).toHaveValue("ANA");
});
