import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EmissionTest } from "../types";
import RunTestPage from "./test/RunTestPage";

const { lookupVehicle, getAddressProvinces, getAddressCities, getAddressBarangays } = vi.hoisted(() => ({
  lookupVehicle: vi.fn(),
  getAddressProvinces: vi.fn(),
  getAddressCities: vi.fn(),
  getAddressBarangays: vi.fn(),
}));

vi.mock("../api/sidecarClient", async (importOriginal) => {
  const api = await importOriginal<typeof import("../api/sidecarClient")>();
  return {
    ...api,
    sidecarClient: {
      ...api.sidecarClient,
      lookupVehicle,
      getAddressProvinces,
      getAddressCities,
      getAddressBarangays,
    },
  };
});

vi.mock("../components/CameraStream", async () => {
  const React = await import("react");
  return {
    CameraStream: React.forwardRef((_props, _ref) => null),
  };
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

beforeEach(() => {
  // Most tests exercise manual entry when the directory is offline.
  getAddressProvinces.mockRejectedValue(new Error("address directory unavailable"));
  getAddressCities.mockRejectedValue(new Error("address directory unavailable"));
  getAddressBarangays.mockRejectedValue(new Error("address directory unavailable"));
});

function renderPage(page: ReactNode, path = "/") {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["analyzer-settings"], { type: "mock" });
  client.setQueryData(["sidecar-status"], {});
  client.setQueryData(["tests", "pending-ltms"], [testRecord]);
  client.setQueryData(["test-detail", testRecord.id], { readings: {}, photos: [] });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        {page}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.unstubAllEnvs();
  vi.resetModules();
  lookupVehicle.mockReset();
  getAddressProvinces.mockReset();
  getAddressCities.mockReset();
  getAddressBarangays.mockReset();
});

it("resets the Run Test screen after navigating away", () => {
  window.sessionStorage.setItem("petc.run-test.completed.v1", JSON.stringify({
    step: "done",
    result: {
      testId: "completed-test",
      sessionToken: "completed-session",
      passFail: true,
      fuelType: "DIESEL",
      readings: { k: 1.2 },
      capturedAt: "2026-12-17T02:00:00Z",
      captureSequence: null,
    },
    captureSequence: null,
  }));

  const firstVisit = renderPage(<RunTestPage />);
  expect(screen.getByText("Opacity Test Complete")).toBeInTheDocument();
  firstVisit.unmount();

  renderPage(<RunTestPage />);
  expect(screen.getByRole("button", { name: "Perform Test" })).toBeInTheDocument();
  expect(screen.queryByText("Opacity Test Complete")).not.toBeInTheDocument();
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
  for (const field of ["Last Name", "First Name", "Street Name", "Province", "City / Municipality"]) {
    const input = await screen.findByLabelText(field);
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "MANUAL" } });
  }
  expect(screen.getByLabelText("Barangay (optional)")).toBeInTheDocument();
  expect(screen.queryByLabelText("ZIP Code")).not.toBeInTheDocument();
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

it("uses uppercase address selectors, loads barangays, and fills Guiguinto ZIP", async () => {
  vi.stubEnv("VITE_VEHICLE_REGISTRY_LOOKUP_ENABLED", undefined);
  getAddressProvinces.mockResolvedValue([{ code: "031400000", name: "Bulacan" }]);
  getAddressCities.mockResolvedValue([{ code: "031409000", name: "Guiguinto" }]);
  getAddressBarangays.mockResolvedValue([{ code: "031409001", name: "Tabe" }]);
  const { default: LtmsUploadPage } = await import("./upload/LtmsUploadPage");
  renderPage(<LtmsUploadPage />, `/?testId=${testRecord.id}`);

  for (const field of ["MV File No", "Engine No", "Chassis No", "Make", "Series"]) {
    fireEvent.change(await screen.findByLabelText(field), { target: { value: "manual" } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByLabelText("Province");

  fireEvent.change(screen.getByLabelText("Last Name"), { target: { value: "CRUZ" } });
  fireEvent.change(screen.getByLabelText("First Name"), { target: { value: "ANA" } });
  fireEvent.change(screen.getByLabelText("Street Name"), { target: { value: "TEST STREET" } });
  expect(screen.getByLabelText("Middle Name")).toHaveValue("");

  fireEvent.change(screen.getByLabelText("Province"), { target: { value: "BULACAN" } });
  await waitFor(() => expect(getAddressCities).toHaveBeenCalledWith("031400000"));
  fireEvent.change(screen.getByLabelText("City / Municipality"), { target: { value: "GUIGUINTO" } });
  await waitFor(() => expect(getAddressBarangays).toHaveBeenCalledWith("031409000"));
  expect(screen.queryByLabelText("ZIP Code")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Barangay (optional)"), { target: { value: "TABE" } });
  expect(screen.getByLabelText("Barangay (optional)")).toHaveValue("TABE");
  expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
});
