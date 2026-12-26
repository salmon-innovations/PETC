import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { motion, AnimatePresence } from "framer-motion";
import {
  CloudArrowUp,
  CheckCircle,
  XCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  MagnifyingGlass,
  Car,
  WarningCircle,
  Check,
  Printer,
} from "@phosphor-icons/react";
import { isLtmsNonterminalState, isLtmsSuccessState, sidecarClient, sidecarErrorMessage, type AddressDirectoryEntry, type LtmsSubmitResponse, type LtmsTechnicianOption, type VehicleLookupResponse } from "../../api/sidecarClient";
import { useAuthStore } from "../../store/authStore";
import { INSPECTION_PURPOSE_LABELS, type Classification, type DotrVehicleGroup, type EmissionTest, type EmissionTestDetail, type FuelType, type InspectionPurpose, type OwnerInfo, type TestPhoto, type VehicleInfo } from "../../types";
import { evaluateEmission, type EngineFlags } from "../../utils/emissionLimits";
import { CameraStream, type CameraStreamHandle } from "../../components/CameraStream";
import { TestListFilters } from "../../components/TestListFilters";
import { useSearchParams } from "react-router-dom";
import { EMPTY_TEST_FILTERS, filterEmissionTests, type TestListFilterState } from "../../utils/testFilters";
import { triggerAlert } from "../../store/alertStore";
import { VEHICLE_REGISTRY_LOOKUP_ENABLED } from "../../featureFlags";

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;
type PhotoType = TestPhoto["photoType"];

type VehicleForm = {
  plateNo: string;
  mvNo: string;
  engineNo: string;
  chassisNo: string;
  orType: string;
  crDate: string;
  crNo: string;
  districtOffice: string;
  make: string;
  series: string;
  vehicleType: string;
  /** LTMS vehicle body description, for example SEDAN, UTILITY, or VAN. */
  bodyType: string;
  motorcycleConfiguration: "W/O SIDECAR" | "W/ SIDECAR" | "";
  yearModel: number;
  color: string;
  transmission: "M/T" | "A/T";
  fuelType: FuelType;
  classification: Classification;
  dotrVehicleGroup: DotrVehicleGroup;
};

type OwnerForm = OwnerInfo & {
  houseNumber: string;
  streetName: string;
  village: string;
  province: string;
  barangay: string;
  zipCode: string;
};

type TechnicianForm = {
  technicianId: string;
  technicianName: string;
  tesdaCertNo: string;
  certificationNo: string;
  orNo: string;
};

const EMPTY_VEHICLE: VehicleForm = {
  plateNo: "",
  mvNo: "",
  engineNo: "",
  chassisNo: "",
  orType: "MVRR",
  crDate: "",
  crNo: "",
  districtOffice: "",
  make: "",
  series: "",
  vehicleType: "CAR",
  bodyType: "",
  motorcycleConfiguration: "",
  yearModel: new Date().getFullYear(),
  color: "",
  transmission: "A/T",
  fuelType: "GAS",
  classification: "PRIVATE",
  dotrVehicleGroup: "LIGHT",
};

const EMPTY_OWNER: OwnerForm = {
  ownerType: "INDIVIDUAL",
  lastName: "",
  firstName: "",
  middleName: "",
  organization: "",
  address: "",
  city: "",
  houseNumber: "",
  streetName: "",
  village: "",
  province: "",
  barangay: "",
  zipCode: "",
};

const STEP_LABELS = ["Vehicle", "Owner", "Results", "Technician", "Photos", "Review"] as const;

export default function LtmsUploadPage() {
  const [selected, setSelected] = useState<EmissionTest | null>(null);
  const [filters, setFilters] = useState<TestListFilterState>({ ...EMPTY_TEST_FILTERS });
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTestId = searchParams.get("testId");

  const { data: pending = [], isLoading } = useQuery<EmissionTest[]>({
    queryKey: ["tests", "pending-ltms"],
    queryFn: async () => {
      const base = await window.petcBridge.getSidecarUrl();
      // Include uncertain LTMS outcomes. They may be corrected locally for
      // IT reconciliation, but are never replayed automatically.
      const response = await fetch(`${base}/tests?ltms_state=OPEN`);
      if (!response.ok) throw new Error("Unable to load pending tests");
      return response.json();
    },
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (selected || !requestedTestId) return;
    const requestedTest = pending.find((test) => test.id === requestedTestId);
    if (requestedTest) setSelected(requestedTest);
  }, [pending, requestedTestId, selected]);

  const closeWizard = () => {
    setSelected(null);
    if (requestedTestId) setSearchParams({}, { replace: true });
  };

  const openWizard = (test: EmissionTest) => {
    setSelected(test);
    setSearchParams({ testId: test.id }, { replace: true });
  };

  const filteredPending = useMemo(
    () => filterEmissionTests(pending, filters),
    [pending, filters],
  );

  if (selected) {
    return <UploadWizard test={selected} onDone={closeWizard} onCancel={closeWizard} />;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="max-w-5xl mx-auto p-6 md:p-8 space-y-6 text-slate-800"
    >
      {/* Page Header */}
      <div className="flex items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-sm flex-shrink-0">
          <CloudArrowUp size={28} weight="fill" />
        </div>
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">LTMS Upload Queue</h1>
          <p className="text-sm text-slate-500 font-medium">Completed local emission tests queued for official registry submission.</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm">
        <TestListFilters filters={filters} onChange={setFilters} />
      </div>

      {pending.length > 0 && (
        <div className="flex items-center justify-between px-1">
          <p className="text-sm font-semibold text-slate-600">
            Showing <span className="text-blue-600 font-bold">{filteredPending.length}</span> of {pending.length} pending submissions
          </p>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-pulse"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <div className="h-7 w-28 bg-slate-200 rounded-lg" />
                  <div className="h-6 w-16 bg-slate-100 rounded-md" />
                </div>
                <div className="h-4 w-52 bg-slate-100 rounded-md" />
              </div>
              <div className="flex items-center gap-3">
                <div className="h-7 w-20 bg-slate-100 rounded-full" />
                <div className="h-10 w-32 bg-slate-200 rounded-2xl" />
              </div>
            </div>
          ))}
        </div>
      ) : pending.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm px-6 py-16 text-center">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 mx-auto mb-3 shadow-inner">
            <CheckCircle size={32} weight="fill" />
          </div>
          <p className="text-base font-bold text-slate-800">All Tests Submitted</p>
          <p className="text-sm text-slate-400 mt-1 max-w-sm mx-auto">There are no pending tests awaiting LTMS registry upload.</p>
        </div>
      ) : filteredPending.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm px-6 py-16 text-center">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-3 shadow-inner">
            <Car size={32} />
          </div>
          <p className="text-base font-bold text-slate-800">No Matching Pending Tests</p>
          <p className="text-sm text-slate-400 mt-1 max-w-sm mx-auto">Try clearing or adjusting your search filters above.</p>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm divide-y divide-slate-100 overflow-hidden">
          {filteredPending.map((test) => (
            <div key={test.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50/80 transition-colors">
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-lg text-slate-900 tracking-wide font-mono bg-slate-100 px-3 py-0.5 rounded-lg border border-slate-200">
                    {test.plateNumber}
                  </span>
                  <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200 uppercase">
                    {test.fuelType}
                  </span>
                </div>
                <p className="text-sm text-slate-600 font-medium">
                  {INSPECTION_PURPOSE_LABELS[test.inspectionPurpose]} · {test.startedAt ? new Date(test.startedAt).toLocaleString() : "No date"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className={clsx(
                  "rounded-full px-3 py-1 text-xs font-extrabold flex items-center gap-1.5 border shadow-xs",
                  test.passFail
                    ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                    : "bg-red-50 text-red-700 border-red-300"
                )}>
                  {test.passFail ? (
                    <>
                      <CheckCircle size={15} weight="fill" />
                      PASS
                    </>
                  ) : (
                    <>
                      <XCircle size={15} weight="fill" />
                      FAIL
                    </>
                  )}
                </span>
                <button
                  onClick={() => openWizard(test)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition-all shadow-sm cursor-pointer min-h-[42px]"
                >
                  <span>Open Wizard</span>
                  <ArrowRight size={16} weight="bold" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

function UploadWizard({ test, onDone, onCancel }: { test: EmissionTest; onDone: () => void; onCancel: () => void }) {
  const isInitialRegistration = test.inspectionPurpose === "FOR_INIT_REG";
  const lookupEnabled = VEHICLE_REGISTRY_LOOKUP_ENABLED && !isInitialRegistration;
  const [step, setStep] = useState<WizardStep>(1);
  const [vehicle, setVehicle] = useState<VehicleForm>({ ...EMPTY_VEHICLE, plateNo: test.plateNumber, fuelType: test.fuelType });
  const [owner, setOwner] = useState<OwnerForm>(EMPTY_OWNER);
  const [engineFlags, setEngineFlags] = useState<EngineFlags>({
    turbo: "NON_TURBO",
    aspiration: "N_ASPIRATED",
    condition: "CONVENTIONAL",
  });
  const user = useAuthStore((state) => state.user);
  const [technician, setTechnician] = useState<TechnicianForm>({
    technicianId: "",
    technicianName: user?.fullName ?? "Operator",
    tesdaCertNo: user?.tesdaCertNo ?? "",
    certificationNo: user?.certificationNo ?? "",
    orNo: "",
  });
  const [lookup, setLookup] = useState<VehicleLookupResponse | null>(null);
  const [reconciliationReplay, setReconciliationReplay] = useState({ authorized: false, reason: "" });
  const restoredReconciliationSubmission = useRef<string | null>(null);

  const qc = useQueryClient();
  const { data: detail } = useQuery({
    queryKey: ["test-detail", test.id],
    queryFn: () => sidecarClient.getTestDetail(test.id),
  });
  const isReconciling = test.ltmsState === "RECONCILING";
  const isActionRequired = test.ltmsState === "ACTION_REQUIRED";
  const isEditableRetry = isReconciling || isActionRequired;

  useEffect(() => {
    if (!isEditableRetry || !test.submissionId || restoredReconciliationSubmission.current === test.submissionId) return;
    const saved = detail?.submissionPayload;
    if (!saved) return;
    const savedVehicle = saved.vehicle as Partial<VehicleForm> | undefined;
    const savedOwner = saved.owner as Partial<OwnerForm> | undefined;
    const savedTechnician = saved.technician as Partial<TechnicianForm> | undefined;
    const savedFlags = saved.engineFlags as Partial<EngineFlags> | undefined;
    if (savedVehicle) setVehicle({ ...EMPTY_VEHICLE, ...savedVehicle, plateNo: savedVehicle.plateNo ?? test.plateNumber });
    if (savedOwner) setOwner({ ...EMPTY_OWNER, ...savedOwner });
    if (savedTechnician) setTechnician((current) => ({ ...current, ...savedTechnician }));
    if (savedFlags) setEngineFlags((current) => ({ ...current, ...savedFlags }));
    restoredReconciliationSubmission.current = test.submissionId;
  }, [detail?.submissionPayload, isEditableRetry, test.plateNumber, test.submissionId]);
  const techniciansQuery = useQuery<LtmsTechnicianOption[]>({
    queryKey: ["ltms-technicians"],
    queryFn: () => sidecarClient.getLtmsTechnicians(),
    staleTime: 60_000,
  });

  const lookupMutation = useMutation({
    mutationFn: (plate: string) => sidecarClient.lookupVehicle(plate),
    onSuccess: (result) => {
      setLookup(result);
      if (result.vehicle) {
        setVehicle((current) => mapVehicle(result.vehicle!, current.fuelType));
      }
      if (result.owner) setOwner({ ...EMPTY_OWNER, ...result.owner });
    },
  });

  useEffect(() => {
    if (lookupEnabled) lookupMutation.mutate(test.plateNumber);
  }, [lookupEnabled, test.plateNumber]);

  const verdict = useMemo(() => {
    // Step 1 is where the operator supplies the authoritative vehicle class
    // and year for a manual upload.  A test may have started before those
    // details were available, so never show its old default-category verdict
    // here. The sidecar performs the same calculation before submission.
    return evaluateEmission(vehicle.fuelType, detail?.readings ?? {}, engineFlags, vehicle);
  }, [detail?.readings, engineFlags, vehicle]);

  const payload = useMemo(() => ({
    centerName: "PETC Center",
    testId: test.id,
    testDatetime: detail?.testedAt ?? test.completedAt ?? test.startedAt,
    inspection: { purpose: test.inspectionPurpose },
    vehicle,
    owner,
    engineFlags,
    readings: detail?.readings ?? {},
    verdict,
    // The operator is the signed-in DIGIFLASH account that ran the test.
    // It is distinct from the cloud-approved technician selected in Step 4.
    operatorName: user?.fullName ?? "Operator",
    technician,
    orNo: technician.orNo,
    photos: detail?.photos ?? [],
  }), [detail, engineFlags, owner, technician, test, user?.fullName, vehicle, verdict]);

  const submitMutation = useMutation<LtmsSubmitResponse>({
    mutationFn: () => isEditableRetry && test.submissionId
      ? sidecarClient.saveReconciliationDraft(test.submissionId, payload, {
          reupload: isReconciling && reconciliationReplay.authorized,
          retry_action_required: isActionRequired && reconciliationReplay.authorized,
          reason: reconciliationReplay.reason,
        })
      : sidecarClient.submitUpload(payload),
    onSuccess: (res) => {
      if (isEditableRetry) {
        triggerAlert.edit(
          reconciliationReplay.authorized ? "LTMS correction re-upload queued" : "LTMS reconciliation draft saved",
          reconciliationReplay.authorized
            ? "The IT-authorized CEC/OR correction was re-uploaded using the same test record."
            : "The corrected details were saved locally. No LTMS replay was sent.",
        );
      } else if (isLtmsSuccessState(res.state)) {
        triggerAlert.success("LTMS Submission Accepted", `Test record for ${test.plateNumber} was accepted by LTMS.`);
      } else if (isLtmsNonterminalState(res.state)) {
        triggerAlert.edit("LTMS Submission Queued", `Test record for ${test.plateNumber} is awaiting LTMS processing (${res.state}).`);
      } else {
        triggerAlert.error("LTMS Submission Requires Action", res.rejectionReason ?? `LTMS returned ${res.state}. Correct the listed issue before retrying.`);
      }
      qc.invalidateQueries({ queryKey: ["tests", "pending-ltms"] });
      qc.invalidateQueries({ queryKey: ["test-detail", test.id] });
      qc.invalidateQueries({ queryKey: ["tests", "all"] });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to transmit test record";
      triggerAlert.error("LTMS Upload Failed", msg);
    },
  });

  const goNext = () => setStep((current) => Math.min(6, current + 1) as WizardStep);
  const goBack = () => setStep((current) => Math.max(1, current - 1) as WizardStep);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="max-w-5xl mx-auto p-6 md:p-8 space-y-6 text-slate-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
        <div className="flex items-center gap-3.5">
          <button
            onClick={onCancel}
            className="flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer shadow-xs min-h-[42px]"
          >
            <ArrowLeft size={18} weight="bold" />
            <span>Back to Queue</span>
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">LTMS Upload</h1>
              <span className="font-mono font-extrabold text-base bg-blue-50 text-blue-800 border border-blue-200 px-3 py-0.5 rounded-lg">
                {test.plateNumber}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {INSPECTION_PURPOSE_LABELS[test.inspectionPurpose]} · {lookupEnabled
                ? lookupStatusText(lookup, lookupMutation.isPending)
                : "Enter vehicle and owner details manually."}
            </p>
          </div>
        </div>

        {!lookupEnabled ? (
          <span className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2 text-xs font-bold text-amber-800">
            Manual Encoding Mode
          </span>
        ) : (
          <button
            onClick={() => lookupMutation.mutate(vehicle.plateNo)}
            disabled={lookupMutation.isPending}
            className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors shadow-xs cursor-pointer min-h-[42px]"
          >
            <MagnifyingGlass size={16} weight="bold" />
            <span>{lookupMutation.isPending ? "Looking up…" : "Re-query Registry"}</span>
          </button>
        )}
      </div>

      {/* Step Indicator Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 bg-slate-100/80 p-2 rounded-2xl border border-slate-200">
        {STEP_LABELS.map((label, index) => {
          const number = (index + 1) as WizardStep;
          const isActive = step === number;
          const isDone = number < step;

          return (
            <button
              key={label}
              onClick={() => setStep(number)}
              className={clsx(
                "flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs font-bold transition-all min-h-[40px] cursor-pointer",
                isActive
                  ? "bg-blue-600 text-white shadow-md"
                  : isDone
                    ? "bg-emerald-100 text-emerald-800 border border-emerald-200 hover:bg-emerald-200/60"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              )}
            >
              {isDone && <Check size={14} weight="bold" />}
              <span>{number}. {label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -8 }}
          transition={{ duration: 0.2 }}
        >
          {step === 1 && (
            <VehicleStep
              vehicle={vehicle}
              lookup={lookup}
              isInitialRegistration={isInitialRegistration}
              lookupEnabled={lookupEnabled}
              onChange={setVehicle}
              onNext={goNext}
            />
          )}
          {step === 2 && <OwnerStep owner={owner} onChange={setOwner} onBack={goBack} onNext={goNext} />}
          {step === 3 && (
            <ResultsStep
              fuelType={vehicle.fuelType}
              readings={detail?.readings ?? {}}
              flags={engineFlags}
              verdict={verdict}
              onChange={setEngineFlags}
              onBack={goBack}
              onNext={goNext}
            />
          )}
          {step === 4 && (
            <TechnicianStep
              technician={technician}
              technicians={techniciansQuery.data ?? []}
              loading={techniciansQuery.isLoading}
              error={techniciansQuery.isError}
              onChange={setTechnician}
              onBack={goBack}
              onNext={goNext}
            />
          )}
          {step === 5 && (
            <PhotosStep
              testId={test.id}
              photos={detail?.photos ?? []}
              onBack={goBack}
              onNext={goNext}
            />
          )}
          {step === 6 && (
            <ReviewStep
              payload={payload}
              result={submitMutation.data}
              isPending={submitMutation.isPending}
              isError={submitMutation.isError}
              error={submitMutation.error}
              isReconciling={isEditableRetry}
              isActionRequired={isActionRequired}
              reconciliationReplay={reconciliationReplay}
              onReconciliationReplayChange={setReconciliationReplay}
              onBack={goBack}
              onDone={onDone}
              onSubmit={() => submitMutation.mutate()}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

function VehicleStep({ vehicle, lookup, isInitialRegistration, lookupEnabled, onChange, onNext }: {
  vehicle: VehicleForm;
  lookup: VehicleLookupResponse | null;
  isInitialRegistration: boolean;
  lookupEnabled: boolean;
  onChange: (vehicle: VehicleForm) => void;
  onNext: () => void;
}) {
  const set = <K extends keyof VehicleForm>(key: K, value: VehicleForm[K]) => onChange({ ...vehicle, [key]: value });
  const isMotorcycle = ["MOTORCYCLE", "TRICYCLE"].includes(vehicle.vehicleType) || vehicle.dotrVehicleGroup === "MOTORCYCLE";
  const valid = vehicle.mvNo && vehicle.make && vehicle.series && vehicle.engineNo && vehicle.chassisNo
    && (isInitialRegistration || vehicle.plateNo) && (!isMotorcycle || vehicle.motorcycleConfiguration);

  return (
    <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-7 space-y-6">
      <StepHeading title={lookupEnabled ? "Step 1 - Plate Verification & Vehicle Specs" : "Step 1 - Manual Vehicle Encoding"} />
      {isInitialRegistration && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 font-medium leading-relaxed">
          <WarningCircle size={20} weight="fill" className="text-amber-600 flex-shrink-0 mt-0.5" />
          <span>Initial registration is treated as not yet available in LTMS or Stradcom. Encode the vehicle details manually. The fuel type remains as tested.</span>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
        <TextField label="Plate No" value={vehicle.plateNo} onChange={(value) => set("plateNo", value.toUpperCase())} />
        <TextField label="MV File No" value={vehicle.mvNo} onChange={(value) => set("mvNo", value.toUpperCase())} badge={badgeFor("mvNo", vehicle.mvNo, lookup?.vehicle?.mvNo)} />
        <TextField label="Engine No" value={vehicle.engineNo} onChange={(value) => set("engineNo", value.toUpperCase())} badge={badgeFor("engineNo", vehicle.engineNo, lookup?.vehicle?.engineNo)} />
        <TextField label="Chassis No" value={vehicle.chassisNo} onChange={(value) => set("chassisNo", value.toUpperCase())} badge={badgeFor("chassisNo", vehicle.chassisNo, lookup?.vehicle?.chassisNo)} />
        <SelectField label="OR Type" value={vehicle.orType} options={["MVRR", "MVRS"]} onChange={(value) => set("orType", value)} badge={badgeFor("orType", vehicle.orType, lookup?.vehicle?.orType)} />
        <TextField label="CR Date" type="date" value={vehicle.crDate} onChange={(value) => set("crDate", value)} badge={badgeFor("crDate", vehicle.crDate, lookup?.vehicle?.crDate)} />
        <TextField label="CR No" value={vehicle.crNo} onChange={(value) => set("crNo", value.toUpperCase())} badge={badgeFor("crNo", vehicle.crNo, lookup?.vehicle?.crNo)} />
        <SelectField label="District Office" value={vehicle.districtOffice} options={["1368 - PASAY CITY DISTRICT OFFICE", "1301 - QUEZON CITY DISTRICT OFFICE", "1401 - MAKATI DISTRICT OFFICE"]} onChange={(value) => set("districtOffice", value)} badge={badgeFor("districtOffice", vehicle.districtOffice, lookup?.vehicle?.districtOffice)} />
        <TextField label="Make" value={vehicle.make} onChange={(value) => set("make", value.toUpperCase())} badge={badgeFor("make", vehicle.make, lookup?.vehicle?.make)} />
        <TextField label="Series" value={vehicle.series} onChange={(value) => set("series", value.toUpperCase())} badge={badgeFor("series", vehicle.series, lookup?.vehicle?.series)} />
        <SelectField label="Vehicle Type" value={vehicle.vehicleType} options={["CAR", "UV", "SUV", "MOTORCYCLE", "TRICYCLE", "TRUCK", "BUS", "JEEPNEY", "OTHERS"]} onChange={(value) => {
          const isTwoOrThreeWheel = value === "MOTORCYCLE" || value === "TRICYCLE";
          onChange({
            ...vehicle,
            vehicleType: value,
            dotrVehicleGroup: isTwoOrThreeWheel ? "MOTORCYCLE" : vehicle.dotrVehicleGroup === "MOTORCYCLE" ? "LIGHT" : vehicle.dotrVehicleGroup,
            fuelType: isTwoOrThreeWheel ? "GAS" : vehicle.fuelType,
            motorcycleConfiguration: isTwoOrThreeWheel ? vehicle.motorcycleConfiguration : "",
          });
        }} badge={badgeFor("vehicleType", vehicle.vehicleType, lookup?.vehicle?.vehicleType)} />
        {!isMotorcycle && <TextField label="Body Type" value={vehicle.bodyType} onChange={(value) => set("bodyType", value.toUpperCase())} />}
        {isMotorcycle && <Segment label="Motorcycle Configuration" value={vehicle.motorcycleConfiguration} options={["W/O SIDECAR", "W/ SIDECAR"]} onChange={(value) => set("motorcycleConfiguration", value as VehicleForm["motorcycleConfiguration"])} />}
        <TextField label="Year Model" type="number" value={String(vehicle.yearModel)} onChange={(value) => set("yearModel", Number(value || 0))} badge={badgeFor("yearModel", String(vehicle.yearModel), lookup?.vehicle ? String(lookup.vehicle.yearModel) : undefined)} />
        <TextField label="Color" value={vehicle.color} onChange={(value) => set("color", value.toUpperCase())} badge={badgeFor("color", vehicle.color, lookup?.vehicle?.color)} />
        <Segment label="Transmission" value={vehicle.transmission} options={["M/T", "A/T"]} onChange={(value) => set("transmission", value as VehicleForm["transmission"])} />
        <Segment label="Fuel Type" value={vehicle.fuelType} options={["GAS", "DIESEL"]} onChange={(value) => set("fuelType", value as FuelType)} />
        <Segment label="DOTr Vehicle Group" value={vehicle.dotrVehicleGroup} options={["LIGHT", "HEAVY", "MOTORCYCLE"]} onChange={(value) => {
          const group = value as DotrVehicleGroup;
          onChange({ ...vehicle, dotrVehicleGroup: group, fuelType: group === "MOTORCYCLE" ? "GAS" : vehicle.fuelType });
        }} />
        <Segment label="Classification" value={vehicle.classification} options={["PRIVATE", "FOR_HIRE", "GOVERNMENT", "EXEMPT", "DIPLOMATIC"]} onChange={(value) => set("classification", value as Classification)} />
      </div>
      <FooterNav nextDisabled={!valid} onNext={onNext} />
    </section>
  );
}

const CITY_ZIP_CODES: Record<string, string> = { "MARILAO": "3019", "MANILA": "1000", "QUEZON CITY": "1100", "MAKATI": "1200", "PASAY": "1300", "PASIG": "1600", "TAGUIG": "1630", "PARAÑAQUE": "1700", "LAS PIÑAS": "1740", "MUNTINLUPA": "1770", "CALOOCAN": "1400", "VALENZUELA": "1440" };

function formatOwnerAddress(owner: OwnerForm): string {
  return [owner.houseNumber, owner.streetName, owner.village, owner.barangay, owner.city, owner.province, owner.zipCode]
    .map((value) => (value ?? "").trim()).filter(Boolean).join(", ");
}

const BULACAN_CITY_ZIP_CODES: Record<string, string> = {
  "ANGAT": "3012", "BALAGTAS": "3016", "BALIUAG": "3006", "BOCAUE": "3018",
  "BULAKAN": "3017", "BUSTOS": "3007", "CALUMPIT": "3003", "DOÑA REMEDIOS TRINIDAD": "3009",
  "GUIGUINTO": "3015", "HAGONOY": "3002", "MALOLOS": "3000", "MARILAO": "3019",
  "MEYCAUAYAN": "3020", "NORZAGARAY": "3013", "OBANDO": "3021", "PANDI": "3014",
  "PAOMBONG": "3001", "PLARIDEL": "3004", "PULILAN": "3005", "SAN ILDEFONSO": "3010",
  "SAN JOSE DEL MONTE": "3023", "SANTA MARIA": "3022",
};

function displayAddressName(name: string): string {
  return name.trim().toUpperCase();
}

function zipForCity(city: string): string {
  const normalized = displayAddressName(city).replace(/^CITY OF\s+/, "");
  return BULACAN_CITY_ZIP_CODES[normalized] ?? CITY_ZIP_CODES[normalized] ?? "";
}

function OwnerStep({ owner, onChange, onBack, onNext }: {
  owner: OwnerForm;
  onChange: (owner: OwnerForm) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const set = <K extends keyof OwnerForm>(key: K, value: OwnerForm[K]) => onChange({ ...owner, [key]: value });
  const [provinces, setProvinces] = useState<AddressDirectoryEntry[]>([]);
  const [cities, setCities] = useState<AddressDirectoryEntry[]>([]);
  const [barangays, setBarangays] = useState<AddressDirectoryEntry[]>([]);
  const [addressDirectoryError, setAddressDirectoryError] = useState(false);
  useEffect(() => {
    sidecarClient.getAddressProvinces()
      .then((rows) => { setProvinces(rows); setAddressDirectoryError(false); })
      .catch(() => setAddressDirectoryError(true));
  }, []);
  const updateAddress = (changes: Partial<OwnerForm>) => {
    const next = { ...owner, ...changes };
    onChange({ ...next, address: formatOwnerAddress(next) });
  };
  const selectProvince = (province: string) => {
    const selected = provinces.find((item) => displayAddressName(item.name) === province);
    updateAddress({ province: displayAddressName(province), city: "", barangay: "", zipCode: "" });
    setCities([]); setBarangays([]);
    if (!selected) return;
    sidecarClient.getAddressCities(selected.code)
      .then((rows) => { setCities(rows); setAddressDirectoryError(false); })
      .catch(() => setAddressDirectoryError(true));
  };
  const selectCity = (city: string) => {
    const selected = cities.find((item) => displayAddressName(item.name) === city);
    updateAddress({ city: displayAddressName(city), barangay: "", zipCode: zipForCity(city) });
    setBarangays([]);
    if (!selected) return;
    sidecarClient.getAddressBarangays(selected.code)
      .then((rows) => { setBarangays(rows); setAddressDirectoryError(false); })
      .catch(() => setAddressDirectoryError(true));
  };
  const valid = owner.ownerType === "ORGANIZATION"
    ? owner.organization && owner.address && owner.province && owner.city
    : owner.lastName && owner.firstName && owner.address && owner.province && owner.city;

  return (
    <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-7 space-y-6">
      <StepHeading title="Step 2 - Registered Vehicle Owner" />
      <Segment label="Owner Type" value={owner.ownerType} options={["INDIVIDUAL", "ORGANIZATION"]} onChange={(value) => set("ownerType", value as OwnerForm["ownerType"])} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {owner.ownerType === "INDIVIDUAL" ? (
          <>
            <TextField label="Last Name" value={owner.lastName} onChange={(value) => set("lastName", value.toUpperCase())} />
            <TextField label="First Name" value={owner.firstName} onChange={(value) => set("firstName", value.toUpperCase())} />
            <TextField label="Middle Name" value={owner.middleName} onChange={(value) => set("middleName", value.toUpperCase())} />
          </>
        ) : (
          <TextField label="Organization / Entity Name" value={owner.organization} onChange={(value) => set("organization", value.toUpperCase())} />
        )}
        <TextField label="House / Block / Lot No." value={owner.houseNumber} onChange={(value) => updateAddress({ houseNumber: value.toUpperCase() })} />
        <TextField label="Street Name" value={owner.streetName} onChange={(value) => updateAddress({ streetName: value.toUpperCase() })} />
        <TextField label="Village / Subdivision" value={owner.village} onChange={(value) => updateAddress({ village: value.toUpperCase() })} />
        <AddressSuggestionField label="Province" value={owner.province} options={provinces.map((item) => displayAddressName(item.name))} onChange={(province) => updateAddress({ province: province.toUpperCase() })} onOptionSelected={selectProvince} />
        <AddressSuggestionField label="City / Municipality" value={owner.city} options={cities.map((item) => displayAddressName(item.name))} onChange={(city) => updateAddress({ city: city.toUpperCase() })} onOptionSelected={selectCity} />
        <AddressSuggestionField label="Barangay (optional)" value={owner.barangay} options={barangays.map((item) => displayAddressName(item.name))} placeholder="Leave blank if not shown on the OR/CR" onChange={(barangay) => updateAddress({ barangay: barangay.toUpperCase() })} />
      </div>
      {addressDirectoryError && <p className="text-xs font-medium text-amber-700">The Philippine address directory is unavailable. Enter the owner address manually.</p>}
      {!addressDirectoryError && <p className="text-xs font-medium text-slate-600">Type to search the Philippine address directory, then choose a suggestion when available. Barangay may be left blank when it is not on the OR/CR.</p>}
      <FooterNav nextDisabled={!valid} onBack={onBack} onNext={onNext} />
    </section>
  );
}

function ResultsStep({ fuelType, readings, flags, verdict, onChange, onBack, onNext }: {
  fuelType: FuelType;
  readings: EmissionTestDetail["readings"];
  flags: EngineFlags;
  verdict: ReturnType<typeof evaluateEmission>;
  onChange: (flags: EngineFlags) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const set = <K extends keyof EngineFlags>(key: K, value: EngineFlags[K]) => onChange({ ...flags, [key]: value });

  return (
    <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-7 space-y-6">
      <StepHeading title="Step 3 - Engine Flags & Emission Test Results" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <Segment label="Turbo Setup" value={flags.turbo} options={["TURBO", "NON_TURBO"]} onChange={(value) => set("turbo", value as EngineFlags["turbo"])} />
        <Segment label="Aspiration" value={flags.aspiration} options={["ELEVATION", "N_ASPIRATED"]} onChange={(value) => set("aspiration", value as EngineFlags["aspiration"])} />
        <Segment label="Condition" value={flags.condition} options={["REBUILT", "CONVENTIONAL"]} onChange={(value) => set("condition", value as EngineFlags["condition"])} />
      </div>
      <ReadingsGrid readings={readings} />
      <div className={clsx("rounded-2xl border px-5 py-4", verdict.pass ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-red-50 border-red-200 text-red-900")}>
        <div className="flex items-center gap-2">
          {verdict.pass ? <CheckCircle size={20} weight="fill" className="text-emerald-600" /> : <XCircle size={20} weight="fill" className="text-red-600" />}
          <p className="font-extrabold text-base">{fuelType} Verdict: {verdict.label}</p>
        </div>
        {verdict.reasons.length > 0 && <p className="text-sm mt-1 font-medium text-slate-700">{verdict.reasons.join("; ")}</p>}
      </div>
      <FooterNav onBack={onBack} onNext={onNext} />
    </section>
  );
}

function TechnicianStep({ technician, technicians, loading, error, onChange, onBack, onNext }: {
  technician: TechnicianForm;
  technicians: LtmsTechnicianOption[];
  loading: boolean;
  error: boolean;
  onChange: (technician: TechnicianForm) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const select = (id: string) => {
    const selected = technicians.find((item) => item.id === id);
    if (selected) onChange({ ...technician, technicianId: selected.id, technicianName: selected.fullName, tesdaCertNo: selected.tesdaCertNo, certificationNo: "" });
  };
  const valid = technician.technicianId && technician.technicianName && /^[0-9]{1,10}$/.test(technician.orNo);

  return (
    <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-7 space-y-6">
      <StepHeading title="Step 4 - Authorized Testing Technician" />
      <div className="space-y-2">
        <label className="block text-sm font-bold text-slate-700">Approved technician</label>
        <select value={technician.technicianId} onChange={(event) => select(event.target.value)} disabled={loading || error}
          className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 disabled:bg-slate-100">
          <option value="">{loading ? "Loading approved technicians…" : "Select technician"}</option>
          {technicians.map((item) => <option key={item.id} value={item.id}>{item.fullName} — TESDA valid until {item.tesdaExpDate}</option>)}
        </select>
        {error && <p className="text-sm font-semibold text-red-600">Could not load the approved technician list. Reconnect to the cloud and try again.</p>}
        {!loading && !error && technicians.length === 0 && <p className="text-sm font-semibold text-amber-700">No active technician is configured for this center. Ask a Super Admin to add one in LTMS setup.</p>}
        <p className="text-xs text-slate-500">The TESDA credential comes from the selected cloud-approved technician and is printed on the CEC.</p>
      </div>
      <TextField label="OR No." value={technician.orNo} onChange={(value) => onChange({ ...technician, orNo: value.replace(/\D/g, "").slice(0, 10) })} placeholder="1 to 10 digit center-issued OR number" />
      {technician.orNo && !/^[0-9]{1,10}$/.test(technician.orNo) && <p className="text-sm font-semibold text-red-600">Enter an OR number using 1 to 10 digits.</p>}
      <p className="text-xs text-slate-500">The CEC number uses the center prefix followed by this OR number.</p>
      <FooterNav nextDisabled={!valid} onBack={onBack} onNext={onNext} />
    </section>
  );
}

function PhotosStep({ testId, photos, onBack, onNext }: {
  testId: string;
  photos: TestPhoto[];
  onBack: () => void;
  onNext: () => void;
}) {
  const qc = useQueryClient();
  const cameraRef = useRef<CameraStreamHandle>(null);
  const [status, setStatus] = useState<string | null>(null);

  const captureMutation = useMutation({
    mutationFn: async (photoType: PhotoType) => {
      const capture = await cameraRef.current?.captureVerificationSet();
      if (!capture) throw new Error("Camera preview not ready");
      return sidecarClient.uploadTestPhoto({
        testId, blob: capture.visible, photoType, irdsEvidence: capture.composite,
      });
    },
    onSuccess: () => {
      setStatus("Photo saved ✓");
      triggerAlert.success("Photo Uploaded", "Vehicle photo saved and linked to test");
      qc.invalidateQueries({ queryKey: ["test-detail", testId] });
    },
    onError: (err: any) => {
      const msg = err?.message ?? "Upload error";
      setStatus(`Failed: ${msg}`);
      triggerAlert.error("Photo Upload Error", msg);
    },
  });

  const visiblePhoto = photos.filter((photo) => photo.photoType === "FRONT")
    .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt)).at(-1);
  const hasFront = !!visiblePhoto;

  return (
    <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-7 space-y-6">
      <StepHeading title="Step 5 - Vehicle Verification Photos" />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        <div className="space-y-4">
          <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
            <CameraStream ref={cameraRef} />
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => captureMutation.mutate("FRONT")}
              disabled={captureMutation.isPending}
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 text-white px-5 py-3 text-sm font-bold hover:bg-blue-700 disabled:opacity-50 min-h-[44px] shadow-sm cursor-pointer"
            >
              <Camera size={18} weight="bold" />
              <span>{captureMutation.isPending ? "Capturing…" : hasFront ? "Retake Vehicle Photo" : "Capture Photo"}</span>
            </button>
            {status && (
              <span className={clsx("text-xs font-bold", status.startsWith("Failed") ? "text-red-600" : "text-emerald-700")}>
                {status}
              </span>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-bold text-slate-800">Attached Verification Photos</p>
          {!visiblePhoto ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center">
              <Camera size={32} className="text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-600">No vehicle photo recorded</p>
              <p className="text-xs text-slate-400 mt-0.5">Use the live camera preview to snap the vehicle rear and license plate.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <PhotoThumb key={visiblePhoto.id} photoId={visiblePhoto.id} />
            </div>
          )}
        </div>
      </div>

      <FooterNav nextDisabled={!hasFront} onBack={onBack} onNext={onNext} />
    </section>
  );
}

function PhotoThumb({ photoId }: { photoId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    sidecarClient.photoUrl(photoId).then((u) => { if (!cancelled) setSrc(u); });
    return () => { cancelled = true; };
  }, [photoId]);
  return (
    <div className="aspect-square rounded-2xl border border-slate-200 bg-slate-100 overflow-hidden shadow-xs">
      {src ? (
        <img src={src} alt="Captured photo" className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">Loading…</div>
      )}
    </div>
  );
}

function ReviewStep({ payload, result, isPending, isError, error, isReconciling, isActionRequired, reconciliationReplay, onReconciliationReplayChange, onBack, onDone, onSubmit }: {
  payload: Record<string, unknown>;
  result?: LtmsSubmitResponse;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  isReconciling: boolean;
  isActionRequired: boolean;
  reconciliationReplay: { authorized: boolean; reason: string };
  onReconciliationReplayChange: (value: { authorized: boolean; reason: string }) => void;
  onBack: () => void;
  onDone: () => void;
  onSubmit: () => void;
}) {
  const vehicle = payload.vehicle as VehicleForm;
  const owner = payload.owner as OwnerForm;
  const verdict = payload.verdict as ReturnType<typeof evaluateEmission>;
  const purpose = (payload.inspection as { purpose: InspectionPurpose }).purpose;

  if (isPending) {
    return (
      <section className="rounded-lg border border-blue-200 bg-blue-50 p-10 text-center shadow space-y-4">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" />
        <div>
          <p className="text-xl font-bold text-blue-900">Submitting to LTMS…</p>
          <p className="mt-1 text-sm text-blue-700">
            Uploading evidence and waiting for the LTMS result. Keep this screen open.
          </p>
        </div>
      </section>
    );
  }

  if (result) {
    if (isReconciling) {
      return (
        <section className="rounded-3xl shadow-md p-8 text-center space-y-4 bg-purple-50 border border-purple-200">
          <div className="w-16 h-16 rounded-2xl bg-purple-100 flex items-center justify-center text-purple-700 mx-auto shadow-inner">
            <Check size={32} weight="bold" />
          </div>
          <p className="text-xl font-black text-purple-900">{result.state === "RECONCILING" ? "Reconciliation Draft Saved" : "Correction Re-upload Queued"}</p>
          <p className="text-sm text-purple-800 max-w-md mx-auto leading-relaxed">
            {result.statusMessage ?? "The corrected details were saved locally. Complete the CEC correction in LTMS; this record was not resent."}
          </p>
          <button onClick={onDone} className="rounded-2xl bg-purple-700 px-8 py-3 text-sm font-bold text-white hover:bg-purple-600 min-h-[44px] cursor-pointer shadow-md">
            Return to Queue
          </button>
        </section>
      );
    }
    if (isLtmsSuccessState(result.state)) {
      if (result.submissionId) {
        return <CecPreviewAndPrint submissionId={result.submissionId} certificateNo={result.certificateNo} onDone={onDone} />;
      }
      return (
        <section className="rounded-3xl shadow-md p-8 text-center space-y-4 bg-emerald-50 border border-emerald-200">
          <div className="w-16 h-16 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-600 mx-auto shadow-inner">
            <Check size={32} weight="bold" />
          </div>
          <p className="text-xl font-black text-emerald-900">LTMS Submission Passed</p>
          <p className="text-sm text-emerald-800 max-w-md mx-auto leading-relaxed">
            {result.statusMessage ?? "The test record was accepted by LTMS."}
          </p>
          <button onClick={onDone} className="rounded-2xl bg-emerald-600 px-8 py-3 text-sm font-bold text-white hover:bg-emerald-500 min-h-[44px] cursor-pointer shadow-md">
            Go to Test History
          </button>
        </section>
      );
    }
    if (isLtmsNonterminalState(result.state)) {
      return (
        <section className="rounded-3xl shadow-md p-8 text-center space-y-4 bg-blue-50 border border-blue-200">
          <div className="w-16 h-16 rounded-2xl bg-blue-100 flex items-center justify-center text-blue-600 mx-auto shadow-inner">
            <CloudArrowUp size={32} weight="fill" />
          </div>
          <p className="text-xl font-black text-blue-900">{result.state} — Awaiting LTMS Registry</p>
          <p className="text-sm text-blue-700 max-w-md mx-auto leading-relaxed">
            {result.statusMessage ?? "The test has been transmitted to cloud sync. LTMS is validating the transaction. The official CEC certificate will appear in Test History once confirmed."}
          </p>
          <button onClick={onDone} className="rounded-2xl bg-blue-600 px-8 py-3 text-sm font-bold text-white hover:bg-blue-700 min-h-[44px] cursor-pointer shadow-md">
            Go to Test History
          </button>
        </section>
      );
    }
    if (result.state === "BLOCKED") {
      return (
        <section className="rounded-lg border border-amber-300 bg-amber-50 p-8 text-center shadow space-y-3">
          <p className="text-xl font-bold text-amber-900">Submission held for wallet funding</p>
          <p className="text-sm text-amber-800">
            {result.statusMessage ?? "The cloud will submit this test automatically after the center wallet is funded."}
          </p>
          <button onClick={onDone} className="rounded-md bg-amber-700 px-6 py-2 text-sm font-medium text-white hover:bg-amber-800">Go to History</button>
        </section>
      );
    }
    return (
      <section className="rounded-3xl shadow-md p-8 text-center space-y-4 bg-red-50 border border-red-200">
        <div className="w-16 h-16 rounded-2xl bg-red-100 flex items-center justify-center text-red-600 mx-auto shadow-inner">
          <WarningCircle size={32} weight="fill" />
        </div>
        <p className="text-xl font-black text-red-900">{result.state.replaceAll("_", " ")}</p>
        {result.rejectionReason && <p className="text-sm text-red-700 max-w-md mx-auto">{result.rejectionReason}</p>}
        <button onClick={onDone} className="rounded-2xl bg-blue-600 px-8 py-3 text-sm font-bold text-white hover:bg-blue-700 min-h-[44px] cursor-pointer shadow-md">
          Return to Queue
        </button>
      </section>
    );
  }

  return (
    <section className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-7 space-y-6">
      <StepHeading title={isReconciling ? "Step 6 - Review LTMS Correction" : "Step 6 - Review Summary & Confirm Transmission"} />
      {isReconciling && (
        <div className="rounded-2xl border border-purple-200 bg-purple-50 px-4 py-3 text-sm text-purple-900">
          {isActionRequired ? "Correct the registration details, then retry this same rejected test record. Its existing CEC/OR is retained; do not create another test." : "This LTMS result is uncertain. You can save a draft, or re-upload the corrected CEC/OR only after LTMS IT has authorized it. The re-upload keeps this same test record and does not run another test."}
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
        <SummaryBlock title="Vehicle Specifications" rows={[
          ["Purpose", INSPECTION_PURPOSE_LABELS[purpose]],
          ["Plate No", vehicle.plateNo],
          ["Vehicle", `${vehicle.yearModel} ${vehicle.make} ${vehicle.series}`],
          ["Body Type", vehicle.bodyType || "—"],
          ["Fuel Type", vehicle.fuelType],
          ["DOTr Group", vehicle.dotrVehicleGroup],
          ["Classification", vehicle.classification],
          ["Engine / Chassis", `${vehicle.engineNo} / ${vehicle.chassisNo}`],
        ]} />
        <SummaryBlock title="Owner Information" rows={[
          ["Type", owner.ownerType],
          ["Name", owner.ownerType === "ORGANIZATION" ? owner.organization : `${owner.firstName} ${owner.middleName} ${owner.lastName}`],
          ["Address", `${owner.address}, ${owner.city}`],
        ]} />
        <SummaryBlock title="Inspection Result" rows={[
          ["Overall Verdict", verdict.label],
          ["Evaluation Basis", verdict.reasons.length ? verdict.reasons.join("; ") : "Within regulatory emission thresholds"],
        ]} />
        <SummaryBlock title="Attached Media" rows={[
          ["Photos Attached", `${(payload.photos as TestPhoto[]).length} file(s)`],
        ]} />
      </div>
      {isError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
          {sidecarErrorMessage(error)}
        </div>
      )}
      {isReconciling && (
        <div className="rounded-2xl border border-purple-200 bg-purple-50 p-4 space-y-3">
          <label className="flex items-start gap-3 text-sm font-semibold text-purple-950 cursor-pointer">
            <input
              type="checkbox"
              checked={reconciliationReplay.authorized}
              onChange={(event) => onReconciliationReplayChange({ ...reconciliationReplay, authorized: event.target.checked })}
              className="mt-1 h-4 w-4"
            />
            {isActionRequired ? "I corrected the registration details and want to retry this same test record." : "LTMS IT authorized this corrected CEC/OR to be uploaded again using the same test record."}
          </label>
          {reconciliationReplay.authorized && (
            <textarea
              value={reconciliationReplay.reason}
              onChange={(event) => onReconciliationReplayChange({ ...reconciliationReplay, reason: event.target.value })}
              placeholder={isActionRequired ? "Correction made to the registration details" : "LTMS IT authorization or correction reference"}
              className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-sm"
              rows={2}
            />
          )}
        </div>
      )}
      <div className="flex justify-between items-center pt-2">
        <button
          onClick={onBack}
          disabled={isPending || (isReconciling && reconciliationReplay.authorized && !reconciliationReplay.reason.trim())}
          className="rounded-2xl border border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 min-h-[44px] cursor-pointer"
        >
          Back
        </button>
        <button
          onClick={onSubmit}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-8 py-3 text-base font-black text-white hover:bg-emerald-500 disabled:opacity-50 min-h-[48px] shadow-lg cursor-pointer"
        >
          <CloudArrowUp size={20} weight="fill" />
          <span>{isPending ? "Saving…" : isReconciling ? (reconciliationReplay.authorized ? "Re-upload corrected CEC to LTMS" : "Save reconciliation draft") : "Transmit to LTMS"}</span>
        </button>
      </div>
    </section>
  );
}

export function CecPreviewAndPrint({ submissionId, certificateNo, onDone }: {
  submissionId: string;
  certificateNo: string | null;
  onDone: () => void;
}) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const printMutation = useMutation({
    mutationFn: () => sidecarClient.printCec(submissionId),
    onSuccess: () => triggerAlert.success("CEC sent to printer", "The certificate was sent to the Windows default printer."),
    onError: (error: unknown) => triggerAlert.error("CEC print failed", sidecarErrorMessage(error)),
  });

  useEffect(() => {
    let cancelled = false;
    void window.petcBridge.setNativeDialogMode(true);
    sidecarClient.cecPdfUrl(submissionId).then((url) => {
      if (!cancelled) setPdfUrl(url);
    });
    return () => {
      cancelled = true;
      void window.petcBridge.setNativeDialogMode(false);
    };
  }, [submissionId]);

  return (
    <section className="bg-white rounded-3xl border border-slate-200/90 shadow-md overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-emerald-200 bg-emerald-50 px-6 py-4">
        <div>
          <p className="text-base font-black text-emerald-900">Certificate of Emission Compliance Issued</p>
          {certificateNo && (
            <p className="text-xs text-emerald-700 font-bold">Certificate No: {certificateNo}</p>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => printMutation.mutate()}
            disabled={printMutation.isPending}
            className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60 min-h-[40px] cursor-pointer"
          >
            <Printer size={16} weight="bold" />
            <span>{printMutation.isPending ? "Sending to printer…" : "Print CEC"}</span>
          </button>
          <button
            onClick={onDone}
            className="rounded-2xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 min-h-[40px] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
      <div className="h-[70vh] bg-slate-100">
        {pdfUrl ? (
          <iframe
            src={pdfUrl}
            title="CEC preview"
            className="w-full h-full border-0"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm font-semibold text-slate-500">Loading Certificate PDF…</div>
        )}
      </div>
    </section>
  );
}

function StepHeading({ title }: { title: string }) {
  return <h2 className="text-base font-black tracking-tight text-slate-900">{title}</h2>;
}

function TextField({ label, value, type = "text", badge, placeholder, onChange }: {
  label: string;
  value: string;
  type?: string;
  badge?: "From LTMS" | "Edited";
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center justify-between text-sm font-bold text-slate-700">
        <span>{label}</span>
        {badge && (
          <span className={clsx(
            "rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase",
            badge === "Edited" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"
          )}>
            {badge}
          </span>
        )}
      </span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[46px] shadow-xs"
      />
    </label>
  );
}

function SelectField({ label, value, options, badge, onChange }: {
  label: string;
  value: string;
  options: string[];
  badge?: "From LTMS" | "Edited";
  onChange: (value: string) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center justify-between text-sm font-bold text-slate-700">
        <span>{label}</span>
        {badge && (
          <span className={clsx(
            "rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase",
            badge === "Edited" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"
          )}>
            {badge}
          </span>
        )}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[46px] shadow-xs"
      >
        <option value="">Select...</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}

function AddressSuggestionField({ label, value, options, placeholder, onChange, onOptionSelected }: {
  label: string;
  value: string;
  options: string[];
  placeholder?: string;
  onChange: (value: string) => void;
  onOptionSelected?: (value: string) => void;
}) {
  const listId = useId();
  const selectMatchingOption = (value: string) => {
    const normalized = displayAddressName(value);
    onChange(normalized);
    if (options.includes(normalized)) onOptionSelected?.(normalized);
  };
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-bold text-slate-700">{label}</span>
      <input
        type="text"
        list={listId}
        value={value}
        placeholder={placeholder ?? "Type to search..."}
        onChange={(event) => selectMatchingOption(event.target.value)}
        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[46px] shadow-xs"
      />
      <datalist id={listId}>
        {options.map((option) => <option key={option} value={option} />)}
      </datalist>
    </label>
  );
}

function Segment({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-bold text-slate-700">{label}</p>
      <div className="flex flex-wrap gap-1 rounded-xl border border-slate-300 bg-slate-100/70 p-1">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            className={clsx(
              "min-w-[100px] flex-1 rounded-lg px-2.5 py-2 text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap",
              value === option ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
            )}
          >
            {option.replace(/_/g, ".")}
          </button>
        ))}
      </div>
    </div>
  );
}

function FooterNav({ nextDisabled = false, onBack, onNext }: {
  nextDisabled?: boolean;
  onBack?: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex justify-between items-center pt-3 border-t border-slate-100">
      {onBack ? (
        <button
          onClick={onBack}
          className="rounded-2xl border border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 min-h-[44px] cursor-pointer"
        >
          Back
        </button>
      ) : <span />}
      <button
        onClick={onNext}
        disabled={nextDisabled}
        className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-8 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50 min-h-[44px] shadow-sm cursor-pointer"
      >
        <span>Continue</span>
        <ArrowRight size={16} weight="bold" />
      </button>
    </div>
  );
}

function ReadingsGrid({ readings }: { readings: Record<string, number | null | undefined> }) {
  const entries = Object.entries(readings);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {entries.length === 0 ? (
        <p className="col-span-4 text-sm text-slate-500 font-medium">No analyzer readings found for this test.</p>
      ) : entries.map(([key, value]) => (
        <div key={key} className="rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{key.replace(/_/g, " ")}</p>
          <p className="font-mono text-base font-black text-slate-800 mt-0.5">{value ?? "N/A"}</p>
        </div>
      ))}
    </div>
  );
}

function SummaryBlock({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
      <p className="mb-3 text-xs font-black uppercase tracking-wider text-slate-500">{title}</p>
      <dl className="space-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 text-sm">
            <dt className="text-slate-500 font-medium">{label}</dt>
            <dd className="text-right font-bold text-slate-800">{value || "N/A"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function mapVehicle(vehicle: VehicleInfo, fallbackFuelType: FuelType): VehicleForm {
  const motorcycle = vehicle.vehicleType === "MOTORCYCLE" || vehicle.fuelType === "MOTORCYCLE";
  const fuelType = motorcycle ? "GAS" : vehicle.fuelType ?? fallbackFuelType;
  const dotrVehicleGroup = vehicle.dotrVehicleGroup
    ?? (motorcycle ? "MOTORCYCLE" : ["TRUCK", "BUS"].includes(vehicle.vehicleType) ? "HEAVY" : "LIGHT");
  return {
    plateNo: vehicle.plateNo ?? vehicle.plateNumber,
    mvNo: vehicle.mvNo ?? "",
    engineNo: vehicle.engineNo ?? "",
    chassisNo: vehicle.chassisNo ?? "",
    orType: vehicle.orType ?? "MVRR",
    crDate: vehicle.crDate ?? "",
    crNo: vehicle.crNo ?? "",
    districtOffice: vehicle.districtOffice ?? "",
    make: vehicle.make ?? "",
    series: vehicle.series ?? vehicle.model ?? "",
    vehicleType: vehicle.vehicleType ?? "CAR",
    bodyType: vehicle.bodyType ?? "",
    motorcycleConfiguration: "",
    yearModel: vehicle.yearModel ?? vehicle.year ?? new Date().getFullYear(),
    color: vehicle.color ?? "",
    transmission: vehicle.transmission ?? "A/T",
    fuelType,
    classification: normalizeClassification(vehicle.classification),
    dotrVehicleGroup,
  };
}

function normalizeClassification(value?: string | null): Classification {
  const normalized = (value ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (normalized === "PUBLIC" || normalized === "FOR_HIRE") return "FOR_HIRE";
  if (["PRIVATE", "GOVERNMENT", "EXEMPT", "DIPLOMATIC"].includes(normalized)) {
    return normalized as Classification;
  }
  return "PRIVATE";
}

function badgeFor(_field: string, value: string, original?: string | number): "From LTMS" | "Edited" | undefined {
  if (original === undefined || original === null || original === "") return undefined;
  return String(value) === String(original) ? "From LTMS" : "Edited";
}

function lookupStatusText(lookup: VehicleLookupResponse | null, pending: boolean): string {
  if (pending) return "Querying registry database…";
  if (!lookup) return "Lookup pending.";
  if (!lookup.found) return "Record not found in registry. Encode fields manually.";
  if (lookup.source === "LTMS_CACHE") return `Loaded from cache (${lookup.fetchedAt ? new Date(lookup.fetchedAt).toLocaleString() : "cached"})`;
  return "Loaded from LTMS registry.";
}
