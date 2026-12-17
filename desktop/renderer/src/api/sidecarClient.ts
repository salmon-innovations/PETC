/**
 * Typed HTTP client for the Python sidecar.
 * The base URL is resolved once at startup via window.petcBridge.getSidecarUrl()
 * and cached — it never changes for the lifetime of the window.
 */
import axios, { type AxiosInstance } from "axios";
import { useAuthStore } from "../store/authStore";
import type { SidecarStatus, VehicleInfo, DriverInfo, OwnerInfo, EmissionTestDetail, TestPhoto, InspectionPurpose } from "../types";

let _client: AxiosInstance | null = null;

let _baseUrl: string | null = null;

// The sidecar keeps a foreground LTMS submission open for up to 60 seconds
// while it polls for the final result.  These calls must outlive that wait;
// otherwise the desktop shows a client timeout after the cloud has accepted
// the submission and tempts the operator to create a duplicate retry.
const LTMS_FOREGROUND_REQUEST_TIMEOUT_MS = 75_000;

async function client(): Promise<AxiosInstance> {
  if (!_client) {
    _baseUrl = await window.petcBridge.getSidecarUrl();
    _client = axios.create({ baseURL: _baseUrl, timeout: 30_000 });
  }
  return _client;
}

export async function getSidecarBaseUrl(): Promise<string> {
  await client();
  return _baseUrl!;
}

// ── types ──────────────────────────────────────────────────────────────────
export interface StartTestResponse {
  testId: string;
  sessionToken: string;
  startedAt: string;
}

export interface CaptureSequence {
  simulated?: boolean;
  sample_count?: number;
  invalid_count?: number;
  state: "running" | "complete" | "cancelled" | "error";
  message: string;
  cycle: number;
  countdown: number | null;
  current_k: number | null;
  peaks: number[];
  average: number | null;
  cycles: { cycle: number; samples: number[]; responses: string[]; peak: number }[];
}

export interface TestResultResponse {
  testId: string;
  sessionToken: string;
  passFail: boolean | null;
  fuelType: string;
  readings: Record<string, number | null>;
  capturedAt: string;
  captureSequence?: CaptureSequence | null;
}

export interface LiveResultResponse {
  state: "ready" | "waiting" | "failed";
  message?: string;
  sessionToken?: string;
  passFail?: boolean | null;
  fuelType?: string;
  readings?: Record<string, number | null>;
  capturedAt?: string;
}

export interface PrintReceiptRequest {
  test_id: string;
  plate_number: string;
  vehicle_make: string;
  vehicle_model: string;
  year: number;
  fuel_type: string;
  pass_fail: boolean;
  operator_name: string;
  center_name: string;
  copies?: number;
}

export interface VehicleLookupResponse {
  found: boolean;
  source?: "LTMS" | "LTMS_CACHE" | "OFFLINE_CACHE";
  fetchedAt?: string | null;
  vehicle: VehicleInfo | null;
  owner?: OwnerInfo | null;
}

export interface DriverLookupResponse {
  found: boolean;
  driver: DriverInfo | null;
}

export type LtmsSubmissionState =
  | "PASSED"
  | "SUCCESS"
  | "SUCCEEDED"
  | "COMPLETED"
  | "FAILED_EVALUATION"
  | "ACTION_REQUIRED"
  | "DEFERRED"
  | "AUTH_BLOCKED"
  | "RECONCILING"
  | "PENDING"
  | "IN_FLIGHT"
  | "BLOCKED"
  | "DEAD"
  | "ACCEPTED"
  | "REJECTED"
  | "EXPIRED"
  | "WAITING_FOR_LTMS";

export function isLtmsSuccessState(state: string | null | undefined): boolean {
  return ["PASSED", "ACCEPTED", "SUCCESS", "SUCCEEDED", "COMPLETED"].includes(normalizeLtmsState(state));
}

/** Cloud integrations have historically used several equivalent success words. */
export function normalizeLtmsState(state: string | null | undefined): string {
  return state?.trim().toUpperCase() ?? "";
}

export function isLtmsTerminalState(state: string | null | undefined): boolean {
  const normalized = normalizeLtmsState(state);
  return isLtmsSuccessState(normalized)
    || normalized === "FAILED_EVALUATION" || normalized === "ACTION_REQUIRED"
    || normalized === "AUTH_BLOCKED" || normalized === "DEAD" || normalized === "REJECTED"
    || normalized === "EXPIRED";
}

export function isLtmsNonterminalState(state: string | null | undefined): boolean {
  const normalized = normalizeLtmsState(state);
  return normalized === "PENDING" || normalized === "IN_FLIGHT" || normalized === "BLOCKED"
    || normalized === "DEFERRED" || normalized === "RECONCILING" || normalized === "WAITING_FOR_LTMS";
}

export interface WorkstationIdentity {
  hardwareSerial: string | null;
  deviceFingerprint: string;
  licenseKeyMasked: string;
  licenseStatus: "Commissioned" | "Needs commissioning";
  centerId: string | null;
  laneNumber: number | null;
}

export interface LtmsSubmitResponse {
  state: LtmsSubmissionState;
  certificateNo: string | null;
  rejectionReason: string | null;
  statusMessage?: string | null;
  queued?: boolean;
  submissionId?: string;
}

export interface LtmsTechnicianOption {
  id: string;
  fullName: string;
  tesdaCertNo: string;
  tesdaExpDate: string;
}

export interface AddressDirectoryEntry {
  code: string;
  name: string;
}

export interface SidecarApiError {
  code?: string;
  message?: string;
  used?: number;
  reserved?: number;
  limit?: number;
  remaining?: number;
  resetsAt?: string | null;
}

export interface CommissioningValidation {
  identityValid: boolean;
  ready: boolean;
  reason: string;
  centerId: string;
  centerName: string | null;
  laneId: string;
  laneNumber: number;
  laneActive: boolean;
  billingMode?: "PREPAID" | "POSTPAID";
  billingCurrentEstimateCentavos?: number | null;
  walletBalanceCentavos: number | null;
  walletChargePerUploadCentavos: number;
  walletLow: boolean;
  walletNegative: boolean;
  quotaUsed: number;
  quotaReserved: number;
  quotaLimit: number;
  quotaRemaining: number;
  quotaBusinessDate: string;
}

export function sidecarErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (detail?.message) return detail.message;
  }
  return "The request could not be completed. Check the sidecar and try again.";
}

export type AnalyzerType = "mock" | "cartesykj" | "koeng" | "fofen" | "generic_serial" | "serial_gas" | "serial_diesel" | "fty_opacimeter" | "fofen_gas" | "fofen_ascii" | "koeng_gas" | "koeng_diesel" | "cartesykj_gas" | "cartesykj_diesel" | "cartesykj_desiel";

export interface AnalyzerSettings {
  type: AnalyzerType;
  port: string;
  baud: number;
  dataBits: number;
  parity: "N" | "E" | "O";
  stopBits: number;
  address: string;
  serialNo: string;
}

export interface SerialPortInfo {
  device: string;
  description: string;
  hwid: string;
  manufacturer: string;
}

export type CameraType = "mock" | "opencv";

export interface CameraSettings {
  type: CameraType;
  device: number;
}

export interface CameraInfo {
  index: number;
  label: string;
  resolution: string;
}

export interface WindowsCameraDevice {
  name: string;
  status: string;
  class: string;
  instance_id: string;
}

export interface CameraScanResult {
  cameras: CameraInfo[];
  device_manager: WindowsCameraDevice[];
}

export interface PrinterSettings {
  type: "mock" | "serial_escpos";
  port: string;
  baud: number;
}

export interface BillingSummary {
  mode: "PREPAID" | "POSTPAID";
  chargePerUploadCentavos: number;
  balanceCentavos: number | null;
  low: boolean;
  negative: boolean;
  blockedCount: number;
  currentUsageCount: number | null;
  currentEstimateCentavos: number | null;
  periodStart: string | null;
  nextCutoff: string | null;
  openTotalCentavos: number | null;
  pastDueTotalCentavos: number | null;
  pastDueInvoiceCount: number | null;
}

export interface BillingTopUp {
  id: string;
  clientRequestId: string;
  amountCentavos: number;
  currency: string;
  status: "CREATING" | "AWAITING_PAYMENT" | "PAID" | "EXPIRED" | "FAILED" | "CANCELLED";
  qrImage: string | null;
  testUrl: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  failureMessage: string | null;
}

export interface BillingInvoice {
  id: string;
  invoice_number: string;
  period_start: string;
  period_end: string;
  due_at: string;
  total_centavos: number;
  amount_paid_centavos: number;
  status: string;
}

export interface BillingInvoiceDetail extends BillingInvoice {
  usage: Array<{ submission_id: string; test_id: string; cec_number: string | null; amount_centavos: number; accepted_at: string }>;
  payments: Array<{ id: string; amount_centavos: number; method: string; external_reference: string; paid_at: string }>;
}

// ── API calls ──────────────────────────────────────────────────────────────
export const sidecarClient = {
  async getStatus(): Promise<SidecarStatus> {
    const c = await client();
    const { data } = await c.get("/status");
    return {
      analyzerConnected: data.analyzer_connected,
      printerStatus: data.printer_status,
      cloudOutboxPending: data.cloud_outbox_pending,
      agentVersion: data.agent_version,
      // null when the cloud has never answered — e.g. local-mock mode with no
      // PETC_CLOUD_URL. The UI hides the balance rather than showing a zero.
      walletBalanceCentavos: data.wallet_balance_centavos ?? null,
      walletLow: data.wallet_low ?? false,
      walletNegative: data.wallet_negative ?? false,
      walletBlockedCount: data.wallet_blocked_count ?? 0,
      walletFetchedAt: data.wallet_fetched_at ?? null,
      walletCenterId: data.wallet_center_id ?? null,
      walletChargePerUploadCentavos: data.wallet_charge_per_upload_centavos ?? null,
      walletLowBalanceThresholdCentavos: data.wallet_low_balance_threshold_centavos ?? null,
      walletPricingUpdatedAt: data.wallet_pricing_updated_at ?? null,
      centerId: data.center_id ?? null,
      centerName: data.center_name ?? null,
      laneId: data.lane_id ?? null,
      laneNumber: data.lane_number ?? null,
      laneActive: data.lane_active ?? null,
      laneIdentityConflict: data.lane_identity_conflict ?? false,
      laneQuotaUsed: data.lane_quota_used ?? null,
      laneQuotaReserved: data.lane_quota_reserved ?? null,
      laneQuotaLimit: data.lane_quota_limit ?? null,
      laneQuotaRemaining: data.lane_quota_remaining ?? null,
      laneQuotaBusinessDate: data.lane_quota_business_date ?? null,
      laneQuotaResetsAt: data.lane_quota_resets_at ?? null,
      laneQuotaFetchedAt: data.lane_quota_fetched_at ?? null,
      configured: data.configured ?? false,
      commissioningRequired: data.commissioning_required ?? true,
      config: data.config ?? {},
      readinessReady: data.readiness_ready ?? false,
      readinessReason: data.readiness_reason ?? "PETC commissioning is required",
      billingMode: data.billing_mode ?? null,
      billingCurrentUsageCount: data.billing_current_usage_count ?? null,
      billingCurrentEstimateCentavos: data.billing_current_estimate_centavos ?? null,
      billingNextCutoff: data.billing_next_cutoff ?? null,
      billingOpenTotalCentavos: data.billing_open_total_centavos ?? null,
      billingPastDueTotalCentavos: data.billing_past_due_total_centavos ?? null,
      billingPastDueInvoiceCount: data.billing_past_due_invoice_count ?? null,
    };
  },

  async getWorkstationIdentity(): Promise<WorkstationIdentity> {
    const c = await client();
    const { data } = await c.get("/api/v1/settings/workstation-identity");
    return {
      hardwareSerial: data.hardware_serial ?? null,
      deviceFingerprint: data.device_fingerprint,
      licenseKeyMasked: data.license_key_masked,
      licenseStatus: data.license_status,
      centerId: data.center_id ?? null,
      laneNumber: data.lane_number ?? null,
    };
  },

  async getAddressProvinces(): Promise<AddressDirectoryEntry[]> {
    const c = await client();
    return (await c.get("/api/v1/address-directory/provinces")).data;
  },

  async getAddressCities(provinceCode: string): Promise<AddressDirectoryEntry[]> {
    const c = await client();
    return (await c.get(`/api/v1/address-directory/provinces/${encodeURIComponent(provinceCode)}/cities-municipalities`)).data;
  },

  async getAddressBarangays(cityCode: string): Promise<AddressDirectoryEntry[]> {
    const c = await client();
    return (await c.get(`/api/v1/address-directory/cities-municipalities/${encodeURIComponent(cityCode)}/barangays`)).data;
  },

  async checkCommissioningAccess() {
    const c = await client();
    const token = await window.petcBridge.getCommissioningToken();
    await c.get("/commissioning/access", { headers: commissioningHeaders(token) });
    return true;
  },

  async validateCommissioning(params: { cloudUrl: string; cloudKey: string; expectedCenter: string; expectedLane: string }) {
    const c = await client();
    const token = await window.petcBridge.getCommissioningToken();
    const { data } = await c.post("/commissioning/validate", {
      cloud_url: params.cloudUrl, cloud_key: params.cloudKey,
      expected_center: params.expectedCenter, expected_lane: params.expectedLane,
    }, { headers: commissioningHeaders(token) });
    return data as CommissioningValidation;
  },

  async saveCommissioning(params: { cloudUrl: string; cloudKey: string; expectedCenter: string; expectedLane: string }) {
    const c = await client();
    const token = await window.petcBridge.getCommissioningToken();
    const { data } = await c.post("/commissioning/save", {
      cloud_url: params.cloudUrl, cloud_key: params.cloudKey,
      expected_center: params.expectedCenter, expected_lane: params.expectedLane, confirmed: true,
    }, { headers: commissioningHeaders(token) });
    return data as { saved: boolean; validation: CommissioningValidation };
  },

  async unlockHardware(unlockKey: string): Promise<void> {
    const c = await client();
    const token = await window.petcBridge.getCommissioningToken();
    await c.post("/hardware-lock/unlock", { unlock_key: unlockKey }, { headers: commissioningHeaders(token) });
  },

  async getBillingSummary(): Promise<BillingSummary> {
    const c = await client();
    const { data } = await c.get("/billing/summary");
    return {
      mode: data.mode,
      chargePerUploadCentavos: data.charge_per_upload_centavos,
      balanceCentavos: data.balance_centavos ?? null,
      low: data.low ?? false,
      negative: data.negative ?? false,
      blockedCount: data.blocked_count ?? 0,
      currentUsageCount: data.current_usage_count ?? null,
      currentEstimateCentavos: data.current_estimate_centavos ?? null,
      periodStart: data.period_start ?? null,
      nextCutoff: data.next_cutoff ?? null,
      openTotalCentavos: data.open_total_centavos ?? null,
      pastDueTotalCentavos: data.past_due_total_centavos ?? null,
      pastDueInvoiceCount: data.past_due_invoice_count ?? null,
    };
  },

  async createBillingTopUp(amountCentavos: number, clientRequestId: string): Promise<BillingTopUp> {
    const c = await client();
    const { data } = await c.post("/billing/topups", {
      amount_centavos: amountCentavos,
      client_request_id: clientRequestId,
    });
    return data;
  },

  async getBillingTopUp(id: string): Promise<BillingTopUp> {
    const c = await client();
    return (await c.get(`/billing/topups/${id}`)).data;
  },

  async getBillingInvoices(): Promise<BillingInvoice[]> {
    const c = await client();
    return (await c.get("/billing/invoices?limit=20")).data;
  },

  async getBillingInvoice(id: string): Promise<BillingInvoiceDetail> {
    const c = await client();
    return (await c.get(`/billing/invoices/${id}`)).data;
  },

  async startTest(params: {
    operatorId: string;
    plateNumber: string;
    fuelType: string;
    inspectionPurpose: InspectionPurpose;
    vehicleType?: string;
    yearModel?: number;
  }): Promise<StartTestResponse> {
    const c = await client();
    const { data } = await c.post("/test/start", {
      operator_id: params.operatorId,
      plate_number: params.plateNumber,
      fuel_type: params.fuelType,
      diesel_sequence: params.fuelType === "DIESEL",
      inspection_purpose: params.inspectionPurpose,
      vehicle_type: params.vehicleType,
      year_model: params.yearModel,
    });
    return {
      testId: data.test_id,
      sessionToken: data.session_token,
      startedAt: data.started_at,
    };
  },

  async getResult(
    sessionToken: string,
    onProgress?: (progress: CaptureSequence) => void,
    signal?: AbortSignal,
    onReady?: () => Promise<void>,
  ): Promise<TestResultResponse> {
    const c = await client();
    const deadline = Date.now() + 180_000;
    let response = await c.get(`/test/${sessionToken}/result`, { signal });
    while (response.status === 202) {
      const progress = response.data.capture_sequence as CaptureSequence;
      onProgress?.(progress);
      if (progress.state === "complete") {
        if (!onReady) throw new Error("Press Get Test Result to accept the six-test result.");
        await onReady();
        response = await c.get(`/test/${sessionToken}/result`, {
          signal, params: { accept_result: true },
        });
        break;
      }
      if (Date.now() >= deadline) throw new Error("Six-test capture timed out. Repeat the test.");
      await new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          reject(new Error("Capture cancelled"));
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          reject(new Error("Capture cancelled"));
        };
        const timer = setTimeout(() => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        }, 200);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
      response = await c.get(`/test/${sessionToken}/result`, { signal });
    }
    const { data } = response;
    return {
      testId: data.test_id,
      sessionToken: data.session_token,
      passFail: data.pass_fail,
      fuelType: data.fuel_type,
      readings: data.readings,
      capturedAt: data.captured_at,
      captureSequence: data.capture_sequence,
    };
  },

  async getLiveResult(sessionToken: string): Promise<LiveResultResponse | null> {
    const c = await client();
    const { data, status } = await c.get(`/test/${sessionToken}/live`, {
      validateStatus: (code) => code === 200 || code === 202,
    });
    if (status === 202) return null;
    return {
      state: data.state,
      message: data.message,
      sessionToken: data.session_token,
      passFail: data.pass_fail,
      fuelType: data.fuel_type,
      readings: data.readings,
      capturedAt: data.captured_at,
    };
  },

  async abortTest(sessionToken: string): Promise<void> {
    const c = await client();
    await c.post(`/test/${sessionToken}/abort`);
  },

  async stopAnalyzer(): Promise<{ status: string; message: string }> {
    const c = await client();
    const { data } = await c.post("/api/v1/analyzer/stop");
    return data;
  },

  async capturePhoto(params?: {
    testId?: string;
    photoType?: string;
  }): Promise<{ id: string; testId: string | null; mimeType: string; sizeBytes: number; capturedAt: string; filePath: string | null }> {
    const c = await client();
    const { data } = await c.post("/camera/capture", {
      test_id: params?.testId,
      photo_type: params?.photoType ?? "OTHER",
    });
    return {
      id: data.id,
      testId: data.test_id,
      mimeType: data.mime_type,
      sizeBytes: data.size_bytes,
      capturedAt: data.captured_at,
      filePath: data.file_path,
    };
  },

  async photoUrl(photoId: string): Promise<string> {
    const base = await getSidecarBaseUrl();
    return `${base}/api/v1/photos/${photoId}`;
  },

  async uploadTestPhoto(params: {
    testId: string;
    blob: Blob;
    photoType?: string;
    irdsEvidence?: Blob;
  }): Promise<{ id: string; sizeBytes: number; capturedAt: string }> {
    const c = await client();
    const form = new FormData();
    form.append("file", params.blob, "photo.jpg");
    if (params.irdsEvidence) {
      form.append("irds_evidence", params.irdsEvidence, "irds-evidence.jpg");
    }
    // Do NOT set Content-Type here — the browser/axios needs to generate the
    // multipart boundary automatically. Setting it manually breaks the upload.
    const { data } = await c.post(
      `/api/v1/tests/${params.testId}/photo?photo_type=${params.photoType ?? "FRONT"}`,
      form,
    );
    return {
      id: data.id,
      sizeBytes: data.size_bytes,
      capturedAt: data.captured_at,
    };
  },

  async printReceipt(req: PrintReceiptRequest): Promise<void> {
    const c = await client();
    await c.post("/print/receipt", { ...req, copies: req.copies ?? 2 });
  },

  async lookupVehicle(plateNumber: string): Promise<VehicleLookupResponse> {
    const c = await client();
    const { data } = await c.post("/api/v1/vehicle/lookup", { plate: plateNumber });
    return data;
  },

  async lookupDriver(licenseNo: string): Promise<DriverLookupResponse> {
    const c = await client();
    const { data } = await c.get(`/gov/driver/${licenseNo}`);
    return data;
  },

  async submitLtms(testId: string): Promise<LtmsSubmitResponse> {
    const c = await client();
    const { data } = await c.post(`/gov/submit/${testId}`, {});
    return data;
  },

  async getTestDetail(testId: string): Promise<EmissionTestDetail> {
    const c = await client();
    const { data } = await c.get(`/tests/${testId}`);
    return data;
  },

  async getTestPhotos(testId: string): Promise<TestPhoto[]> {
    const c = await client();
    const { data } = await c.get(`/tests/${testId}/photos`);
    return data;
  },

  async submitUpload(payload: Record<string, unknown>): Promise<LtmsSubmitResponse> {
    const c = await client();
    const { data } = await c.post("/api/v1/upload/submit", { payload }, {
      timeout: LTMS_FOREGROUND_REQUEST_TIMEOUT_MS,
    });
    return data;
  },

  async saveReconciliationDraft(
    submissionId: string,
    payload: Record<string, unknown>,
    options: { reupload?: boolean; retry_action_required?: boolean; reason?: string } = {},
  ): Promise<LtmsSubmitResponse> {
    const c = await client();
    const { data } = await c.put(`/api/v1/upload/reconcile/${submissionId}`, { payload, ...options }, {
      timeout: LTMS_FOREGROUND_REQUEST_TIMEOUT_MS,
    });
    return data;
  },

  async getLtmsTechnicians(): Promise<LtmsTechnicianOption[]> {
    const c = await client();
    return (await c.get("/ltms/technicians")).data;
  },

  async cecPdfUrl(submissionId: string): Promise<string> {
    const base = await getSidecarBaseUrl();
    return `${base}/api/v1/cec/${submissionId}/pdf`;
  },

  async printCec(submissionId: string): Promise<{ printed: boolean; copies: number; printKind: "ORIGINAL" | "REPRINT" }> {
    const c = await client();
    const { data } = await c.post(`/api/v1/cec/${submissionId}/print`);
    return data;
  },

  async listSerialPorts(): Promise<SerialPortInfo[]> {
    const c = await client();
    const { data } = await c.get("/api/v1/ports");
    return data;
  },

  async getAnalyzerSettings(): Promise<AnalyzerSettings> {
    const c = await client();
    const { data } = await c.get("/api/v1/settings/analyzer");
    return data;
  },

  async updateAnalyzerSettings(settings: AnalyzerSettings): Promise<{ applied: boolean; connected: boolean }> {
    const c = await client();
    const { data } = await c.put("/api/v1/settings/analyzer", settings);
    return data;
  },

  async listCameras(): Promise<CameraInfo[]> {
    const c = await client();
    const { data } = await c.get("/api/v1/cameras");
    return data;
  },

  async scanCameras(): Promise<CameraScanResult> {
    const c = await client();
    const { data } = await c.get("/api/v1/cameras/scan");
    return data;
  },

  async scanPrinters(): Promise<SerialPortInfo[]> {
    const c = await client();
    const { data } = await c.get("/api/v1/printers/scan");
    return data;
  },

  async getCameraSettings(): Promise<CameraSettings> {
    const c = await client();
    const { data } = await c.get("/api/v1/settings/camera");
    return data;
  },

  async updateCameraSettings(settings: CameraSettings): Promise<{ applied: boolean }> {
    const c = await client();
    const { data } = await c.put("/api/v1/settings/camera", settings);
    return data;
  },

  async getPrinterSettings(): Promise<PrinterSettings> {
    const c = await client();
    const { data } = await c.get("/api/v1/settings/printer");
    return data;
  },

  async updatePrinterSettings(settings: PrinterSettings): Promise<{ applied: boolean; online: boolean }> {
    const c = await client();
    const { data } = await c.put("/api/v1/settings/printer", settings);
    return data;
  },
};

function commissioningHeaders(capability: string): Record<string, string> {
  const session = useAuthStore.getState().token;
  return { "X-PETC-Commissioning-Token": capability, ...(session ? { Authorization: `Bearer ${session}` } : {}) };
}
