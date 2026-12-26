import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { motion } from "framer-motion";
import {
  Wallet,
  ArrowsClockwise,
  Buildings,
  UsersThree,
  Cpu,
  CheckCircle,
  WarningCircle,
  FloppyDisk,
  ArrowRight,
  LockKey,
} from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import CentersPage from "../admin/CentersPage";
import CenterUsersPage from "../admin/CenterUsersPage";
import { formatCentavos, parsePesosToCentavos } from "../../utils/money";

interface Settings {
  "wallet.charge_per_upload_centavos": number;
  "wallet.low_balance_threshold_centavos": number;
  "wallet.grace_release_minutes": number;
  "wallet.debt_floor_centavos": number;
  "submission.max_attempts": number;
  "submission.backoff_seconds": number[];
}

const SECTIONS = [
  { id: "billing", label: "Billing Defaults", Icon: Wallet },
  { id: "retries", label: "Retry Policy", Icon: ArrowsClockwise },
  { id: "centers", label: "Centers", Icon: Buildings },
  { id: "users", label: "Users & Roles", Icon: UsersThree },
  { id: "retest-locks", label: "Retest Lock Releases", Icon: LockKey },
  { id: "it", label: "IT Configuration", Icon: Cpu },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-6 py-4 border-b border-slate-100 last:border-0">
      <div className="sm:max-w-sm">
        <p className="text-[13px] font-medium text-slate-900">{label}</p>
        {hint && <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{hint}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0">{children}</div>
    </div>
  );
}

function BillingAndRetries({ section }: { section: "billing" | "retries" }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const { data } = useQuery<Settings>({
    queryKey: ["settings"],
    queryFn: () => api.get<Settings>("/settings").then((r) => r.data),
  });

  useEffect(() => {
    if (!data) return;
    setForm({
      charge: String(data["wallet.charge_per_upload_centavos"] / 100),
      lowBalance: String(data["wallet.low_balance_threshold_centavos"] / 100),
      debtFloor: String(data["wallet.debt_floor_centavos"] / 100),
      grace: String(data["wallet.grace_release_minutes"]),
      maxAttempts: String(data["submission.max_attempts"]),
      backoff: data["submission.backoff_seconds"].join(", "),
    });
  }, [data]);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.put("/settings", body).then((r) => r.data),
    onSuccess: () => {
      setError(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      qc.invalidateQueries({ queryKey: ["settings"] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (e: any) =>
      setError(e?.response?.data?.detail ?? "Save failed — check the values."),
  });

  const saveBilling = () => {
    const charge = parsePesosToCentavos(form.charge);
    const low = parsePesosToCentavos(form.lowBalance);
    const floor = parsePesosToCentavos(form.debtFloor);
    if (charge === null || low === null || floor === null) {
      setError("Amounts must be numbers.");
      return;
    }
    save.mutate({
      "wallet.charge_per_upload_centavos": charge,
      "wallet.low_balance_threshold_centavos": low,
      "wallet.debt_floor_centavos": floor,
      "wallet.grace_release_minutes": Number(form.grace),
    });
  };

  const saveRetries = () => {
    const backoff = form.backoff
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    if (backoff.length === 0) {
      setError("Backoff must be a comma-separated list of seconds.");
      return;
    }
    save.mutate({
      "submission.max_attempts": Number(form.maxAttempts),
      "submission.backoff_seconds": backoff,
    });
  };

  const input = (key: string, props: Record<string, unknown> = {}) => (
    <input
      value={form[key] ?? ""}
      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      className="w-full sm:w-44 h-9 rounded-lg border border-slate-200 bg-[#FBFBFA] px-3 text-sm font-mono text-slate-900 focus:bg-white focus:border-[#0F766E] outline-none"
      {...props}
    />
  );

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-card overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-slate-900">
          {section === "billing" ? "Billing Defaults" : "Retry Policy"}
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          {section === "billing"
            ? "Default pricing and prepaid wallet guardrails applied to newly registered centers."
            : "Transport retry attempts and backoff schedule for LTMS submission workers."}
        </p>
      </div>

      <div className="px-6 py-1">
        {section === "billing" ? (
          <>
            <Row
              label="Default charge per accepted CEC"
              hint="Used for new centers. Edit an existing center from its wallet tab."
            >
              {input("charge", { inputMode: "decimal" })}
              <span className="text-xs text-slate-400 num-display">
                {data && formatCentavos(data["wallet.charge_per_upload_centavos"])}
              </span>
            </Row>
            <Row
              label="Low balance warning threshold"
              hint="Default alert threshold for newly provisioned prepaid centers."
            >
              {input("lowBalance", { inputMode: "decimal" })}
            </Row>
            <Row
              label="Prepaid debt floor"
              hint="Grace release stops below this balance (enter as a negative peso amount)."
            >
              {input("debtFloor", { inputMode: "decimal" })}
            </Row>
            <Row
              label="Grace release window"
              hint="Minutes a held submission waits before being filed to preserve DO 2023-008 compliance."
            >
              {input("grace", { inputMode: "numeric" })}
              <span className="text-xs text-slate-500">minutes</span>
            </Row>
          </>
        ) : (
          <>
            <Row
              label="Max retry attempts"
              hint="Transport failures retried this many times before a submission is marked DEAD."
            >
              {input("maxAttempts", { inputMode: "numeric" })}
            </Row>
            <Row
              label="Backoff ladder (seconds)"
              hint="Comma-separated delay intervals between retries. The last value repeats."
            >
              <input
                value={form.backoff ?? ""}
                onChange={(e) => setForm({ ...form, backoff: e.target.value })}
                className="w-full sm:w-64 h-9 rounded-lg border border-slate-200 bg-[#FBFBFA] px-3 text-sm font-mono text-slate-900 focus:bg-white focus:border-[#0F766E] outline-none"
              />
            </Row>
          </>
        )}
      </div>

      <div className="px-6 py-3.5 bg-[#F9FAFB] border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          {error && (
            <span className="text-red-600 font-medium inline-flex items-center gap-1.5">
              <WarningCircle size={15} weight="fill" />
              <span>{error}</span>
            </span>
          )}
          {saved && !error && (
            <span className="text-emerald-700 font-medium inline-flex items-center gap-1.5">
              <CheckCircle size={15} weight="fill" />
              <span>Settings saved successfully.</span>
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={section === "billing" ? saveBilling : saveRetries}
          disabled={save.isPending}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] active:scale-[0.98] disabled:opacity-50 px-4 py-2 text-xs font-medium text-white shadow-sm transition-all cursor-pointer"
        >
          <FloppyDisk size={15} />
          <span>{save.isPending ? "Saving…" : "Save Changes"}</span>
        </button>
      </div>
    </div>
  );
}

interface CenterOption { id: string; name: string; }
interface LaneOption { id: string; laneNumber: number; active: boolean; }

function RetestLockReleases() {
  const [tenantId, setTenantId] = useState("");
  const [laneId, setLaneId] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const { data: centers = [] } = useQuery<CenterOption[]>({
    queryKey: ["centers-for-retest-release"],
    queryFn: () => api.get<CenterOption[]>("/tenants").then((r) => r.data),
  });
  const { data: lanes = [] } = useQuery<LaneOption[]>({
    queryKey: ["lanes-for-retest-release", tenantId],
    queryFn: () => api.get<LaneOption[]>(`/tenants/${tenantId}/lanes`).then((r) => r.data),
    enabled: Boolean(tenantId),
  });
  const issue = useMutation({
    mutationFn: () => api.post<{ plateNumber: string; expiresAt: string }>("/settings/retest-lock-releases", {
      tenantId, laneId, plateNumber, reason,
    }).then((r) => r.data),
    onSuccess: (release) => {
      setMessage(`Release issued for ${release.plateNumber}. Valid for 15 minutes and consumed once by the selected lane.`);
      setPlateNumber("");
      setReason("");
    },
    onError: (error: any) => setMessage(error?.response?.data?.detail ?? "Unable to issue the release."),
  });
  const selectCenter = (id: string) => { setTenantId(id); setLaneId(""); setMessage(null); };
  const canIssue = Boolean(tenantId && laneId && plateNumber.trim().length >= 3 && reason.trim().length >= 8);

  return (
    <section className="bg-white rounded-xl border border-slate-200/90 shadow-card overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-slate-900">Release a Failed-Test Retest Lock</h3>
        <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
          Issue a lane-specific, one-time release (valid 15 minutes) only after verifying analyzer readings against the correct threshold.
        </p>
      </div>
      <div className="p-6 grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-medium text-slate-600">
          Center
          <select value={tenantId} onChange={(e) => selectCenter(e.target.value)} className="mt-1.5 w-full h-9 rounded-lg border border-slate-200 bg-[#FBFBFA] px-3 text-xs font-medium text-slate-800 focus:bg-white focus:border-[#0F766E] outline-none">
            <option value="">Select center</option>
            {centers.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600">
          Lane
          <select value={laneId} disabled={!tenantId} onChange={(e) => setLaneId(e.target.value)} className="mt-1.5 w-full h-9 rounded-lg border border-slate-200 bg-[#FBFBFA] px-3 text-xs font-medium text-slate-800 disabled:bg-slate-100 focus:bg-white focus:border-[#0F766E] outline-none">
            <option value="">Select lane</option>
            {lanes.filter((lane) => lane.active).map((lane) => <option key={lane.id} value={lane.id}>Lane {lane.laneNumber}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600">
          Plate Number
          <input value={plateNumber} onChange={(e) => setPlateNumber(e.target.value.toUpperCase())} placeholder="e.g. W2410Z" className="mt-1.5 w-full h-9 rounded-lg border border-slate-200 bg-[#FBFBFA] px-3 text-xs font-mono font-medium uppercase focus:bg-white focus:border-[#0F766E] outline-none" />
        </label>
        <label className="text-xs font-medium text-slate-600">
          Correction Reason
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Incorrect four-wheel threshold used" className="mt-1.5 w-full h-9 rounded-lg border border-slate-200 bg-[#FBFBFA] px-3 text-xs focus:bg-white focus:border-[#0F766E] outline-none" />
        </label>
      </div>
      <div className="px-6 py-3.5 bg-[#F9FAFB] border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          {message && (
            <span className={clsx("font-medium", issue.isError ? "text-red-600" : "text-emerald-700")}>
              {message}
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={!canIssue || issue.isPending}
          onClick={() => issue.mutate()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed px-4 py-2 text-xs font-medium text-white shadow-sm transition-all cursor-pointer"
        >
          <LockKey size={15} />
          <span>Issue One-Time Release</span>
        </button>
      </div>
    </section>
  );
}

export default function SettingsPage() {
  const [section, setSection] = useState<SectionId>("billing");

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-7 space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold text-[#111827] tracking-tight leading-tight">
          Platform Settings
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">
          Configure global billing defaults, retry policies, roles, and system parameters
        </p>
      </div>

      <div className="flex flex-col md:flex-row gap-6 items-start">
        {/* Clean Left Inner Vertical Navigation */}
        <nav className="flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0 w-full md:w-52 shrink-0">
          {SECTIONS.map(({ id, label, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={clsx(
                  "relative flex items-center gap-2.5 whitespace-nowrap text-left px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer",
                  active
                    ? "text-[#0F766E] font-semibold"
                    : "text-slate-600 hover:bg-slate-200/50 hover:text-slate-900"
                )}
              >
                {active && (
                  <motion.span
                    layoutId="settings-section-indicator"
                    className="absolute inset-0 rounded-lg bg-white border border-slate-200/90 shadow-card -z-10"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
                {active && (
                  <span className="hidden md:block absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[#0F766E]" />
                )}
                <Icon
                  size={16}
                  weight={active ? "fill" : "regular"}
                  className={active ? "text-[#0F766E]" : "text-slate-400"}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 min-w-0 w-full">
          {(section === "billing" || section === "retries") && <BillingAndRetries section={section} />}
          {section === "centers" && <div className="-m-4 sm:-m-6 lg:-m-8"><CentersPage /></div>}
          {section === "users" && <CenterUsersPage />}
          {section === "retest-locks" && <RetestLockReleases />}
          {section === "it" && (
            <section className="bg-white rounded-xl border border-slate-200/90 shadow-card p-6 space-y-3">
              <div className="flex items-center gap-2">
                <Cpu size={18} className="text-[#0F766E]" />
                <h3 className="text-sm font-semibold text-slate-900">LTMS Configuration</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                Shared endpoints and upload controls are set in deployment configuration. Per-center LTMS credentials and lane commissioning keys are managed directly on each center's page.
              </p>
              <Link
                to="/centers"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E]/[0.08] hover:bg-[#0F766E]/[0.14] border border-[#0F766E]/20 px-3.5 py-2 text-xs font-medium text-[#0F766E] transition-colors"
              >
                <span>Manage Center LTMS Credentials</span>
                <ArrowRight size={13} />
              </Link>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
