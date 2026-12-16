import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowsClockwise,
  Camera,
  CaretDown,
  CaretRight,
  CloudArrowUp,
  Cpu,
  FileArrowUp,
  FolderOpen,
  Gauge,
  Gear,
  HardDrives,
  Info,
  PlugsConnected,
  Printer,
  Power,
  ShieldCheck,
  Sliders,
} from "@phosphor-icons/react";
import { sidecarClient, sidecarErrorMessage, type AnalyzerSettings, type AnalyzerType, type PrinterSettings } from "../../api/sidecarClient";
import { triggerAlert } from "../../store/alertStore";

interface AnalyzerOption {
  value: AnalyzerType;
  label: string;
  category: "Simulation" | "Brand";
  description: string;
}

const ANALYZER_TYPES: AnalyzerOption[] = [
  {
    value: "mock",
    label: "Simulation Analyzer",
    category: "Simulation",
    description: "Simulation mode with live demo readings and no hardware required.",
  },
  {
    value: "cartesykj",
    label: "CARTESYKJ",
    category: "Brand",
    description: "Uses MQ-550 for gas tests and MQY-200 for diesel tests based on Run Test fuel selection.",
  },
  {
    value: "koeng",
    label: "KOENG",
    category: "Brand",
    description: "Uses the KOENG gas or diesel adapter based on Run Test fuel selection.",
  },
  {
    value: "fofen",
    label: "FOFEN",
    category: "Brand",
    description: "Uses Fofen petrol gas analyzer for gas and FTY-100 opacimeter for diesel.",
  },
  {
    value: "generic_serial",
    label: "Generic Serial",
    category: "Brand",
    description: "Uses generic ASCII gas or binary diesel serial adapter based on Run Test fuel selection.",
  },
];
const BAUD_OPTIONS = [9600, 19200, 38400, 57600, 115200];
const FIXED_9600_TYPES: AnalyzerType[] = ["cartesykj", "koeng"];
const SERIAL_NUMBER_TYPES: AnalyzerType[] = ["cartesykj", "koeng"];

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { data: status, isFetching: statusRefreshing } = useQuery({
    queryKey: ["sidecar-status"],
    queryFn: sidecarClient.getStatus,
    refetchInterval: 10_000,
  });
  const { data: analyzerSettings } = useQuery({
    queryKey: ["analyzer-settings"],
    queryFn: sidecarClient.getAnalyzerSettings,
  });

  const isMock = analyzerSettings?.type === "mock" || !analyzerSettings;
  const isAnalyzerReady = isMock || (status?.analyzerConnected ?? false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto text-slate-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200/90">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shadow-sm flex-shrink-0">
            <Gear size={26} weight="bold" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">Settings & Configuration</h1>
            <p className="text-sm text-slate-500 font-medium mt-0.5">
              Configure analyzer hardware, COM serial ports, commissioning, and system diagnostics.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-white rounded-2xl px-4 py-2.5 border border-slate-200/90 shadow-sm">
          <span
            className={`w-3 h-3 rounded-full flex-shrink-0 ${
              isAnalyzerReady ? "bg-emerald-500 animate-glow" : "bg-red-500"
            }`}
          />
          <span className="text-sm font-bold text-slate-700">
            {isMock ? "Simulation Mode Active" : isAnalyzerReady ? "Hardware Connected" : "Analyzer Disconnected"}
          </span>
          <button
            type="button"
            title="Refresh hardware status"
            onClick={() => {
              void queryClient.invalidateQueries({ queryKey: ["sidecar-status"] });
              void queryClient.invalidateQueries({ queryKey: ["analyzer-settings"] });
            }}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <ArrowsClockwise size={16} weight="bold" className={statusRefreshing ? "animate-spin text-blue-600" : ""} />
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold text-slate-900">Testing readiness: {status?.readinessReady ? "Ready" : "Not ready"}</p>
            <p className="text-slate-600">{status?.readinessReason ?? "Checking workstation status..."}</p>
          </div>
          <Link to="/commissioning" className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700">
            Open Commissioning
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <WorkstationIdentitySection />
          <HardwareUnlockSection />
          <AnalyzerHardwareSection />
          <CameraHardwareSection />
          <PrinterHardwareSection />
          <CommissioningSection />
          <WorkstationPowerSection />
        </div>

        <div className="lg:col-span-4 space-y-6">
          <DiagnosticsCard status={status} isMock={isMock} isAnalyzerReady={isAnalyzerReady} />
          <DataPathCard />
        </div>
      </div>
    </motion.div>
  );
}

function WorkstationIdentitySection() {
  const { data: identity, isLoading, isError } = useQuery({
    queryKey: ["workstation-identity"],
    queryFn: sidecarClient.getWorkstationIdentity,
    staleTime: 60_000,
  });

  return (
    <Panel icon={<HardDrives size={24} weight="fill" />} title="Workstation Identity & License" subtitle="Hardware identity and the commissioned license for this PETC workstation.">
      {isLoading ? <div className="h-20 rounded-xl bg-slate-100 animate-pulse" /> : isError || !identity ? (
        <p className="text-sm font-semibold text-red-700">Workstation identity could not be read. Restart the sidecar and try again.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <IdentityValue label="Hardware serial" value={identity.hardwareSerial ?? "Not available from Windows"} />
          <IdentityValue label="License key" value={identity.licenseKeyMasked} />
          <IdentityValue label="License status" value={identity.licenseStatus} good={identity.licenseStatus === "Commissioned"} />
          <IdentityValue label="Commissioned lane" value={identity.centerId ? `${identity.centerId} / Lane ${identity.laneNumber ?? "—"}` : "Not commissioned"} />
          <div className="md:col-span-2">
            <IdentityValue label="Hardware lock fingerprint" value={identity.deviceFingerprint} />
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">The license key is intentionally masked. Use the official commissioning file to replace it; do not copy keys between workstations.</p>
    </Panel>
  );
}

function IdentityValue({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 min-w-0"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p><p className={`mt-1 font-mono text-sm font-bold break-all ${good === true ? "text-emerald-700" : "text-slate-800"}`}>{value}</p></div>;
}

function HardwareUnlockSection() {
  const queryClient = useQueryClient();
  const [unlockKey, setUnlockKey] = useState("");
  const [importing, setImporting] = useState(false);
  const unlock = useMutation({
    mutationFn: () => sidecarClient.unlockHardware(unlockKey),
    onSuccess: async () => { setUnlockKey(""); await queryClient.invalidateQueries({ queryKey: ["sidecar-status"] }); triggerAlert.success("Hardware lock removed", "This workstation is approved for this lane."); },
    onError: (error) => triggerAlert.error("Unlock failed", sidecarErrorMessage(error)),
  });
  const importKey = async () => {
    setImporting(true);
    try {
      const result = await window.petcBridge.importHardwareUnlockKey();
      if (!result.imported || !result.unlockKey) {
        if (result.message && result.message !== "Import cancelled.") triggerAlert.error("Unlock key import failed", result.message);
        return;
      }
      setUnlockKey(result.unlockKey);
      triggerAlert.success("Unlock key imported", result.expiresAt ? `The portal key expires ${new Date(result.expiresAt).toLocaleString()}.` : "The portal key is ready to use.");
    } finally {
      setImporting(false);
    }
  };
  return <section className="rounded-2xl border border-orange-200 bg-orange-50 p-5 space-y-3"><div><h2 className="font-bold text-slate-900">Hardware lock recovery</h2><p className="text-sm text-slate-600">Import the one-time key file downloaded from the PETC portal, or paste the key. The file is read once and is never saved by DIGIFLASH.</p></div><div className="flex flex-wrap gap-2"><input type="password" autoComplete="one-time-code" value={unlockKey} onChange={(event) => setUnlockKey(event.target.value)} placeholder="Hardware unlock key" className="min-w-64 flex-1 rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm" /><button type="button" disabled={importing || unlock.isPending} onClick={() => void importKey()} className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300 bg-white px-4 py-2 text-sm font-bold text-orange-800 disabled:opacity-50"><FileArrowUp size={16} weight="bold" />{importing ? "Importing…" : "Import key file (USB)"}</button><button type="button" disabled={!unlockKey || unlock.isPending} onClick={() => unlock.mutate()} className="rounded-xl bg-orange-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{unlock.isPending ? "Unlocking…" : "Unlock workstation"}</button></div></section>;
}

function WorkstationPowerSection() {
  const [pending, setPending] = useState<"restart" | "shutdown" | null>(null);
  const run = async (action: "restart" | "shutdown") => {
    const label = action === "restart" ? "restart" : "shut down";
    if (!window.confirm(`Do you want to ${label} this PETC workstation? Windows will continue in 5 seconds.`)) return;
    setPending(action);
    try {
      await window.petcBridge.requestPower(action);
      triggerAlert.success(`Workstation ${action} scheduled`, `Windows will ${label} in 5 seconds.`);
    } catch (error) {
      triggerAlert.error("Power action unavailable", error instanceof Error ? error.message : "Could not request a Windows power action.");
    } finally {
      setPending(null);
    }
  };

  return <Panel icon={<Power size={24} weight="fill" />} title="Workstation Power" subtitle="Use these controls when PETC Desktop is running in kiosk mode.">
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled={pending !== null} onClick={() => void run("restart")} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50">{pending === "restart" ? "Restarting..." : "Restart Windows"}</button>
      <button type="button" disabled={pending !== null} onClick={() => void run("shutdown")} className="rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">{pending === "shutdown" ? "Shutting down..." : "Shut down Windows"}</button>
    </div>
  </Panel>;
}

function AnalyzerHardwareSection() {
  const queryClient = useQueryClient();
  const { data: saved } = useQuery({
    queryKey: ["analyzer-settings"],
    queryFn: sidecarClient.getAnalyzerSettings,
  });
  const { data: ports, refetch: refetchPorts, isFetching: portsLoading } = useQuery({
    queryKey: ["serial-ports"],
    queryFn: sidecarClient.listSerialPorts,
  });

  const [form, setForm] = useState<AnalyzerSettings | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (saved && form === null) setForm(saved);
  }, [saved, form]);

  const mutation = useMutation({
    mutationFn: (payload: AnalyzerSettings) => sidecarClient.updateAnalyzerSettings(payload),
    onSuccess: (res) => {
      setSavedMsg(res.connected ? "Saved & connected successfully." : "Saved (analyzer offline). Check COM port connection.");
      if (res.connected) {
        triggerAlert.success("Hardware Connected", "Analyzer is online and ready for testing");
      } else {
        triggerAlert.edit("Settings Saved", "Hardware is currently offline on selected COM port");
      }
      queryClient.invalidateQueries({ queryKey: ["analyzer-settings"] });
      queryClient.invalidateQueries({ queryKey: ["sidecar-status"] });
    },
    onError: (err: unknown) => {
      const message = err && typeof err === "object" && "response" in err
        // @ts-expect-error axios error shape
        ? err.response?.data?.detail ?? String(err)
        : String(err);
      setSavedMsg(`Failed: ${message}`);
      triggerAlert.error("Configuration Error", message);
    },
  });

  if (form === null) {
    return (
      <Panel icon={<Cpu size={22} weight="fill" />} title="Analyzer Hardware" subtitle="Loading analyzer configuration...">
        <div className="h-28 rounded-2xl bg-slate-100 animate-pulse" />
      </Panel>
    );
  }

  const selected = ANALYZER_TYPES.find((type) => type.value === form.type);
  const isSerial = form.type !== "mock";
  const isFixed9600 = FIXED_9600_TYPES.includes(form.type);
  const needsSerialNumber = SERIAL_NUMBER_TYPES.includes(form.type);

  return (
    <Panel
      icon={<Cpu size={24} weight="fill" />}
      title="Analyzer Hardware"
      subtitle="Select the active analyzer brand and configure COM port communication."
      action={
        <span
          className={`rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wide border ${
            form.type === "mock"
              ? "bg-amber-50 text-amber-800 border-amber-300"
              : "bg-blue-50 text-blue-700 border-blue-300"
          }`}
        >
          {form.type === "mock" ? "Simulation" : "Hardware"}
        </span>
      }
    >
      <div className="space-y-5">
        <Field label="Analyzer Brand">
          <select
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-xs min-h-[46px]"
            value={form.type}
            onChange={(e) => {
              const type = e.target.value as AnalyzerType;
              const typeChanged = type !== form.type;
              const fixed = FIXED_9600_TYPES.includes(type);
              setForm({
                ...form,
                type,
                baud: fixed ? 9600 : form.baud,
                dataBits: fixed ? 8 : form.dataBits,
                parity: fixed ? "N" : form.parity,
                stopBits: fixed ? 1 : form.stopBits,
                serialNo: typeChanged ? "" : form.serialNo,
              });
            }}
          >
            {ANALYZER_TYPES.map((type) => (
              <option key={type.value} value={type.value}>{type.label}</option>
            ))}
          </select>
          {selected && <p className="text-xs text-slate-500 mt-2 font-medium leading-relaxed">{selected.description}</p>}
        </Field>

        {isSerial ? (
          <>
            <Field label="COM Port">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-3">
                <select
                  className="min-w-0 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-xs min-h-[46px]"
                  value={form.port}
                  onChange={(e) => setForm({ ...form, port: e.target.value })}
                >
                  {!ports?.some((p) => p.device === form.port) && form.port && (
                    <option value={form.port}>{form.port} (not detected)</option>
                  )}
                  {ports?.map((port) => (
                    <option key={port.device} value={port.device}>
                      {port.device}{port.description ? ` - ${port.description}` : ""}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => refetchPorts()}
                  disabled={portsLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 min-h-[46px] cursor-pointer"
                >
                  <ArrowsClockwise size={16} weight="bold" className={portsLoading ? "animate-spin" : ""} />
                  <span>{portsLoading ? "Scanning…" : "Scan Ports"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => mutation.mutate(form)}
                  disabled={mutation.isPending}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50 min-h-[46px] shadow-sm cursor-pointer"
                >
                  <PlugsConnected size={18} weight="bold" />
                  <span>{mutation.isPending ? "Connecting…" : "Connect"}</span>
                </button>
              </div>
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Baud Rate">
                <select
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 min-h-[46px]"
                  value={form.baud}
                  onChange={(e) => setForm({ ...form, baud: Number(e.target.value) })}
                  disabled={isFixed9600}
                >
                  {BAUD_OPTIONS.map((baud) => (
                    <option key={baud} value={baud}>{baud}</option>
                  ))}
                </select>
              </Field>

              {needsSerialNumber && (
                <Field label="Analyzer Serial Number">
                  <input
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[46px]"
                    value={form.serialNo}
                    onChange={(e) => setForm({ ...form, serialNo: e.target.value })}
                    placeholder="From calibration tag"
                  />
                </Field>
              )}
            </div>

            {isFixed9600 && (
              <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-sm text-blue-900">
                <Info size={18} weight="fill" className="mt-0.5 flex-shrink-0 text-blue-600" />
                <span className="font-medium">This model uses fixed 9600 baud, 8N1. Ensure all other serial apps are closed before connecting.</span>
              </div>
            )}

            <button
              type="button"
              className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 hover:text-blue-800 cursor-pointer pt-1"
              onClick={() => setAdvanced(!advanced)}
            >
              {advanced ? <CaretDown size={16} weight="bold" /> : <CaretRight size={16} weight="bold" />}
              <span>{advanced ? "Hide advanced serial parameters" : "Advanced serial parameters (Data bits, parity, stop bits)"}</span>
            </button>

            {advanced && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl bg-slate-50 border border-slate-200 p-4">
                <Field label="Data Bits">
                  <select className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white" value={form.dataBits} onChange={(e) => setForm({ ...form, dataBits: Number(e.target.value) })}>
                    <option value={7}>7</option>
                    <option value={8}>8</option>
                  </select>
                </Field>
                <Field label="Parity">
                  <select className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white" value={form.parity} onChange={(e) => setForm({ ...form, parity: e.target.value as "N" | "E" | "O" })}>
                    <option value="N">None (N)</option>
                    <option value="E">Even (E)</option>
                    <option value="O">Odd (O)</option>
                  </select>
                </Field>
                <Field label="Stop Bits">
                  <select className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white" value={form.stopBits} onChange={(e) => setForm({ ...form, stopBits: Number(e.target.value) })}>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                  </select>
                </Field>
                <Field label="Device Address (hex)">
                  <input className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-mono bg-white" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="01" />
                </Field>
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm font-medium text-amber-900">
            <Info size={20} weight="fill" className="flex-shrink-0 text-amber-600" />
            <span>Simulation mode uses synthetic data for demonstrations. No serial port or hardware connection is needed.</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <span className={`text-sm font-bold ${savedMsg?.startsWith("Failed") ? "text-red-600" : "text-emerald-700"}`}>
            {savedMsg ?? ""}
          </span>
          <button
            type="button"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(form)}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 px-6 py-3.5 text-base font-bold text-white hover:bg-slate-800 disabled:opacity-50 shadow-md cursor-pointer min-h-[48px]"
          >
            <PlugsConnected size={20} weight="bold" />
            <span>{mutation.isPending ? "Applying Configuration…" : "Save & Reconnect"}</span>
          </button>
        </div>
      </div>
    </Panel>
  );
}

function CameraHardwareSection() {
  const queryClient = useQueryClient();
  const { data: saved } = useQuery({ queryKey: ["camera-settings"], queryFn: sidecarClient.getCameraSettings });
  const [type, setType] = useState<"mock" | "opencv">("mock");
  const [device, setDevice] = useState(0);
  useEffect(() => { if (saved) { setType(saved.type); setDevice(saved.device); } }, [saved]);
  const save = useMutation({
    mutationFn: () => sidecarClient.updateCameraSettings({ type, device }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["sidecar-status"] }); triggerAlert.success("Camera connected", "The camera configuration was saved."); },
    onError: () => triggerAlert.error("Camera unavailable", "Check the camera cable and Windows camera permission, then try again."),
  });
  const scan = useMutation({
    mutationFn: sidecarClient.scanCameras,
    onSuccess: (result) => {
      const count = result.cameras.length;
      triggerAlert.success("Camera scan complete", count ? `${count} usable camera${count === 1 ? "" : "s"} found.` : "No usable OpenCV camera was found. Check Device Manager and Windows privacy permissions.");
    },
    onError: () => triggerAlert.error("Camera scan failed", "Windows camera discovery could not be completed. Check the camera driver and permission settings."),
  });
  return (
    <Panel icon={<Camera size={24} weight="fill" />} title="Camera Verification" subtitle="Camera access is used for automated license plate and vehicle photo capture.">
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3"><Field label="Adapter"><select value={type} onChange={(event) => setType(event.target.value as "mock" | "opencv")} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-semibold"><option value="opencv">Windows camera (OpenCV)</option><option value="mock">Simulation camera (demo only)</option></select></Field><Field label="Windows camera index"><input type="number" min="0" value={device} disabled={type === "mock"} onChange={(event) => setDevice(Math.max(0, Number(event.target.value) || 0))} placeholder="0" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-semibold disabled:bg-slate-100" /></Field></div>
        {type === "opencv" && <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => scan.mutate()} disabled={scan.isPending} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50"><ArrowsClockwise size={16} weight="bold" className={scan.isPending ? "animate-spin" : ""} />{scan.isPending ? "Scanning cameras..." : "Scan Camera"}</button><p className="text-xs text-slate-600">Scan reads Windows Device Manager and tests OpenCV camera indices. Cameras use an index, not a COM port.</p></div>{scan.data?.cameras.length ? <Field label="Detected usable camera"><select value={device} onChange={(event) => setDevice(Number(event.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold">{scan.data.cameras.map((camera) => <option key={camera.index} value={camera.index}>{camera.label} ({camera.resolution})</option>)}</select></Field> : null}{scan.data?.device_manager.length ? <div><p className="mb-1 text-xs font-bold text-slate-700">Windows Device Manager cameras</p><ul className="space-y-1 text-xs text-slate-600">{scan.data.device_manager.map((camera) => <li key={camera.instance_id || camera.name} className="rounded bg-white px-2 py-1"><span className="font-semibold text-slate-800">{camera.name}</span> — {camera.status}</li>)}</ul></div> : null}</div>}
        <button type="button" onClick={() => save.mutate()} disabled={save.isPending} className="rounded-xl bg-blue-600 px-4 py-2.5 font-bold text-white hover:bg-blue-700 disabled:opacity-50">{save.isPending ? "Testing camera..." : "Save & Test Camera"}</button>
      </div>
    </Panel>
  );
}

function PrinterHardwareSection() {
  // CECs are A4 PDFs printed by the Windows PDF handler. They are not
  // thermal receipts, so probing a serial ESC/POS COM port here is both
  // unnecessary and misleading for ordinary USB/network printers.
  return <Panel icon={<Printer size={24} weight="fill" />} title="CEC Printer" subtitle="CEC certificates use the Windows default printer.">
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 space-y-2">
      <p className="font-semibold">No COM-port or baud-rate setup is required for CEC printing.</p>
      <p>Select the correct default printer in <span className="font-semibold">Windows Settings → Bluetooth &amp; devices → Printers &amp; scanners</span>. When you click <span className="font-semibold">Print CEC</span>, Windows sends the A4 certificate to that printer.</p>
    </div>
  </Panel>;

  const queryClient = useQueryClient();
  const { data: saved } = useQuery({ queryKey: ["printer-settings"], queryFn: sidecarClient.getPrinterSettings });
  const [form, setForm] = useState<PrinterSettings>({ type: "mock", port: "COM1", baud: 9600 });
  useEffect(() => {
    if (saved && form.type === "mock" && form.port === "COM1") setForm(saved);
  }, [saved, form]);
  const save = useMutation({
    mutationFn: (settings: PrinterSettings) => sidecarClient.updatePrinterSettings(settings),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sidecar-status"] });
      await queryClient.invalidateQueries({ queryKey: ["printer-settings"] });
      triggerAlert.success("Printer connected", "The thermal printer configuration was saved.");
    },
    onError: () => triggerAlert.error("Printer unavailable", "Check the printer cable, COM port, and baud rate, then try again."),
  });
  const scan = useMutation({
    mutationFn: sidecarClient.scanPrinters,
    onSuccess: (ports) => triggerAlert.success("Printer scan complete", ports.length ? `${ports.length} Windows COM port${ports.length === 1 ? "" : "s"} found.` : "No COM ports were found in Windows Device Manager."),
    onError: () => triggerAlert.error("Printer scan failed", "Windows COM port discovery could not be completed."),
  });
  useEffect(() => { scan.mutate(); }, []);
  return <Panel icon={<Printer size={24} weight="fill" />} title="CEC Printer" subtitle="Select the connected printer. DIGIFLASH configures supported serial printers automatically.">
    <div className="space-y-3">
      <Field label="Selected printer">
        <select
          value={form?.type === "serial_escpos" ? form.port : ""}
          onChange={(event) => {
            if (event.target.value) save.mutate({ type: "serial_escpos", port: event.target.value, baud: 9600 });
          }}
          disabled={save.isPending || scan.isPending}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-semibold disabled:bg-slate-100"
        >
          <option value="">{scan.isPending ? "Finding connected printers..." : "Select a connected printer"}</option>
          {scan.data?.map((printer) => <option key={printer.device} value={printer.device}>{printer.description || "Serial printer"} ({printer.device}){printer.manufacturer ? ` — ${printer.manufacturer}` : ""}</option>)}
        </select>
      </Field>
      {!scan.isPending && scan.data?.length === 0 && <p className="text-xs font-semibold text-amber-700">No supported serial printers were detected. Connect and power on the printer, then reopen Settings.</p>}
      <p className="text-xs text-slate-500">The selected printer is saved immediately. COM port, baud rate, and adapter details are configured automatically.</p>
    </div>
  </Panel>;
  if (!form) return <Panel icon={<Printer size={24} weight="fill" />} title="Thermal Printer" subtitle="Loading printer configuration..."><div className="h-12 rounded-xl bg-slate-100 animate-pulse" /></Panel>;
  return <Panel icon={<Printer size={24} weight="fill" />} title="Thermal Printer" subtitle="Type the actual serial COM port, or scan Windows Device Manager and choose a detected port.">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
      <Field label="Adapter"><select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as PrinterSettings["type"] })} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-semibold"><option value="serial_escpos">Serial ESC/POS thermal printer</option><option value="mock">Simulation printer (demo only)</option></select></Field>
      <Field label="COM Port"><input value={form.port} disabled={form.type === "mock"} onChange={(event) => setForm({ ...form, port: event.target.value.toUpperCase().replace(/\s/g, "") })} placeholder="COM4" spellCheck={false} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono font-semibold uppercase disabled:bg-slate-100" /></Field>
      <Field label="Baud Rate"><input type="number" min="1" value={form.baud} disabled={form.type === "mock"} onChange={(event) => setForm({ ...form, baud: Number(event.target.value) })} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-semibold disabled:bg-slate-100" /></Field>
    </div>
    {form.type === "serial_escpos" && <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => scan.mutate()} disabled={scan.isPending} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50"><ArrowsClockwise size={16} weight="bold" className={scan.isPending ? "animate-spin" : ""} />{scan.isPending ? "Scanning ports..." : "Scan Printer"}</button><p className="text-xs text-slate-600">Scanning lists Device Manager COM ports without opening or interrupting the printer.</p></div>{scan.data?.length ? <Field label="Detected Windows COM ports"><select defaultValue="" onChange={(event) => { if (event.target.value) setForm({ ...form, port: event.target.value }); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"><option value="" disabled>Select a detected port (optional)</option>{scan.data?.map((port) => <option key={port.device} value={port.device}>{port.device} — {port.description || "Windows serial device"}{port.manufacturer ? ` (${port.manufacturer})` : ""}</option>)}</select></Field> : null}</div>}
    <button type="button" onClick={() => save.mutate(form)} disabled={save.isPending} className="mt-4 rounded-xl bg-blue-600 px-4 py-2.5 font-bold text-white hover:bg-blue-700 disabled:opacity-50">{save.isPending ? "Testing printer..." : "Save & Test Printer"}</button>
  </Panel>;
}

function CommissioningSection() {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <Panel icon={<FileArrowUp size={24} weight="fill" />} title="Center Commissioning" subtitle="Import official center credentials and cryptographic keys.">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-600 font-medium max-w-md">The testing workstation restarts automatically after importing a center property file.</p>
        <button
          type="button"
          onClick={async () => {
            const result = await window.petcBridge.importCommissioning();
            setMessage(result.message);
            triggerAlert.success("Commissioning Imported", result.message);
          }}
          className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 min-h-[44px] cursor-pointer shadow-xs"
        >
          <FileArrowUp size={18} weight="bold" />
          <span>Import Commissioning File</span>
        </button>
      </div>
      {message && <p className="text-sm font-semibold text-slate-700 mt-2">{message}</p>}
    </Panel>
  );
}

function DiagnosticsCard({
  status,
  isMock,
  isAnalyzerReady,
}: {
  status: Awaited<ReturnType<typeof sidecarClient.getStatus>> | undefined;
  isMock: boolean;
  isAnalyzerReady: boolean;
}) {
  return (
    <Panel icon={<ShieldCheck size={24} weight="fill" />} title="System Diagnostics" subtitle="Real-time local sidecar status.">
      <div className="space-y-2 divide-y divide-slate-100">
        <DiagnosticRow label="Sidecar Agent" value={status?.agentVersion ?? "0.1.0"} icon={<HardDrives size={18} />} />
        <DiagnosticRow
          label="Emission Analyzer"
          value={isMock ? "Ready (Simulation)" : status?.analyzerConnected ? "Connected" : "Offline"}
          icon={<Gauge size={18} />}
          ok={isAnalyzerReady}
        />
        <DiagnosticRow label="Thermal Printer" value={status?.printerStatus.online ? "Online" : "Offline"} icon={<Printer size={18} />} ok={status?.printerStatus.online} />
        <DiagnosticRow label="Thermal Paper" value={status?.printerStatus.paper_ok ? "Paper OK" : "Low / Empty"} icon={<Sliders size={18} />} ok={status?.printerStatus.paper_ok} />
        <DiagnosticRow label="Cloud Outbox" value={`${status?.cloudOutboxPending ?? 0} pending`} icon={<CloudArrowUp size={18} />} />
      </div>
    </Panel>
  );
}

function DataPathCard() {
  const { data: path } = useQuery({
    queryKey: ["userData"],
    queryFn: () => window.petcBridge.getUserDataPath(),
  });

  return (
    <Panel icon={<FolderOpen size={24} weight="fill" />} title="Storage & Logs" subtitle="Local cache and test records.">
      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
        <code className="block text-xs font-mono text-slate-600 break-all select-all bg-white p-2.5 rounded-xl border border-slate-200">{path ?? "Loading directory path..."}</code>
        <button
          type="button"
          onClick={() => path && window.petcBridge.openPath(path)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-xs min-h-[40px]"
        >
          <FolderOpen size={16} weight="bold" />
          <span>Open Folder in Explorer</span>
        </button>
      </div>
    </Panel>
  );
}

function DiagnosticRow({ label, value, icon, ok }: { label: string; value: string; icon: ReactNode; ok?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3.5 first:pt-0 text-sm">
      <div className="flex items-center gap-2 text-slate-500 font-semibold">
        {icon}
        <span>{label}</span>
      </div>
      <div className="flex items-center gap-2 text-right">
        {ok !== undefined && <span className={`w-2.5 h-2.5 rounded-full ${ok ? "bg-emerald-500 shadow-glow-emerald" : "bg-red-500"}`} />}
        <span className={`font-extrabold ${ok === false ? "text-red-600" : ok === true ? "text-emerald-700" : "text-slate-800"}`}>{value}</span>
      </div>
    </div>
  );
}

function Panel({ icon, title, subtitle, action, children }: { icon: ReactNode; title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-white rounded-3xl shadow-sm border border-slate-200/90 p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-700 flex-shrink-0 shadow-inner">
            {icon}
          </div>
          <div className="min-w-0">
            <h2 className="font-black text-lg text-slate-900 tracking-tight">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 font-medium mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-bold text-slate-700">{label}</span>
      {children}
    </label>
  );
}
