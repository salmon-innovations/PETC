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
    <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-5 py-4 border-b border-slate-100 last:border-0">
      <div className="sm:w-64 shrink-0">
        <p className="text-sm font-bold text-slate-800">{label}</p>
        {hint && <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{hint}</p>}
      </div>
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">{children}</div>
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
      className="w-full sm:w-48 rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm font-bold text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
      {...props}
    />
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 sm:p-6">
      {section === "billing" ? (
        <>
          <Row label="Default charge per accepted CEC" hint="Used for new centers. Edit an existing center from its wallet page.">
            {input("charge", { inputMode: "decimal" })}
            <span className="text-xs font-semibold text-slate-500">
              {data && formatCentavos(data["wallet.charge_per_upload_centavos"])} currently
            </span>
          </Row>
          <Row label="Default low balance warning" hint="Used for new centers. Each center can override it from its wallet page.">
            {input("lowBalance", { inputMode: "decimal" })}
          </Row>
          <Row
            label="Debt floor"
            hint="Grace release STOPS below this. Held filings stay stranded from LTMS until paid — enter as a negative amount."
          >
            {input("debtFloor", { inputMode: "decimal" })}
          </Row>
          <Row
            label="Grace release window"
            hint="Minutes a held submission waits before being filed anyway, so billing cannot cause a DO 2023-008 breach."
          >
            {input("grace", { inputMode: "numeric" })}
            <span className="text-xs font-semibold text-slate-500">minutes</span>
          </Row>
          <div className="pt-4">
            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={saveBilling}
              disabled={save.isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-5 py-2.5 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
            >
              <FloppyDisk size={17} weight="bold" />
              <span>Save billing settings</span>
            </motion.button>
          </div>
        </>
      ) : (
        <>
          <Row label="Max attempts" hint="Transport failures retried this many times before a submission is marked DEAD.">
            {input("maxAttempts", { inputMode: "numeric" })}
          </Row>
          <Row label="Backoff ladder" hint="Seconds between retries, comma-separated. The last value repeats.">
            <input
              value={form.backoff ?? ""}
              onChange={(e) => setForm({ ...form, backoff: e.target.value })}
              className="w-full max-w-md rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </Row>
          <div className="pt-4">
            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={saveRetries}
              disabled={save.isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-5 py-2.5 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
            >
              <FloppyDisk size={17} weight="bold" />
              <span>Save retry policy</span>
            </motion.button>
          </div>
        </>
      )}
      {error && (
        <p className="mt-3 text-xs font-bold text-red-600 flex items-center gap-1.5">
          <WarningCircle size={16} weight="fill" />
          <span>{error}</span>
        </p>
      )}
      {saved && (
        <p className="mt-3 text-xs font-bold text-emerald-700 flex items-center gap-1.5">
          <CheckCircle size={16} weight="fill" />
          <span>Settings saved successfully.</span>
        </p>
      )}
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
      setMessage(`Release issued for ${release.plateNumber}. It is valid for 15 minutes and is consumed once by the selected lane.`);
      setPlateNumber("");
      setReason("");
    },
    onError: (error: any) => setMessage(error?.response?.data?.detail ?? "Unable to issue the release."),
  });
  const selectCenter = (id: string) => { setTenantId(id); setLaneId(""); setMessage(null); };
  const canIssue = Boolean(tenantId && laneId && plateNumber.trim().length >= 3 && reason.trim().length >= 8);

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 sm:p-6 space-y-5">
      <div>
        <h2 className="text-lg font-black text-slate-900 tracking-tight">Release a failed-test retest lock</h2>
        <p className="mt-1 text-sm text-slate-600 leading-relaxed">
          Use only after reviewing the saved analyzer readings against the correct vehicle type and year-model threshold. This creates a lane-specific, one-time release; it expires in 15 minutes.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-bold text-slate-700">Center
          <select value={tenantId} onChange={(e) => selectCenter(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold">
            <option value="">Select center</option>
            {centers.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-bold text-slate-700">Lane
          <select value={laneId} disabled={!tenantId} onChange={(e) => setLaneId(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold disabled:bg-slate-100">
            <option value="">Select lane</option>
            {lanes.filter((lane) => lane.active).map((lane) => <option key={lane.id} value={lane.id}>Lane {lane.laneNumber}</option>)}
          </select>
        </label>
        <label className="text-sm font-bold text-slate-700">Plate number
          <input value={plateNumber} onChange={(e) => setPlateNumber(e.target.value.toUpperCase())} placeholder="e.g. W2410Z" className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold uppercase" />
        </label>
        <label className="text-sm font-bold text-slate-700">Correction reason
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Incorrect four-wheel threshold used" className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
        </label>
      </div>
      <button type="button" disabled={!canIssue || issue.isPending} onClick={() => issue.mutate()} className="inline-flex items-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-500 px-5 py-2.5 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-50">
        <LockKey size={17} weight="bold" /> Issue one-time lock release
      </button>
      {message && <p className={clsx("text-sm font-semibold", issue.isError ? "text-red-600" : "text-emerald-700")}>{message}</p>}
    </section>
  );
}

export default function SettingsPage() {
  const [section, setSection] = useState<SectionId>("billing");

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Platform Settings</h1>
        <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
          Configure global billing rules, retry policies, centers, keys, and operator access
        </p>
      </div>

      <div className="flex flex-col md:flex-row gap-6">
        {/* Responsive Nav: Horizontal Scroll on Mobile, Vertical Sidebar on Desktop */}
        <nav className="flex md:flex-col gap-1.5 overflow-x-auto pb-1 md:pb-0 md:w-56 shrink-0">
          {SECTIONS.map(({ id, label, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={clsx(
                  "flex items-center gap-2.5 whitespace-nowrap text-left px-3.5 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer border",
                  active
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200/90 shadow-xs"
                    : "bg-white/60 text-slate-600 border-transparent hover:bg-white hover:border-slate-200 hover:text-slate-900"
                )}
              >
                <Icon
                  size={17}
                  weight={active ? "fill" : "bold"}
                  className={active ? "text-emerald-600" : "text-slate-400"}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 min-w-0">
          {(section === "billing" || section === "retries") && <BillingAndRetries section={section} />}
          {section === "centers" && <div className="-m-4 sm:-m-6 lg:-m-8"><CentersPage /></div>}
          {section === "users" && <CenterUsersPage />}
          {section === "retest-locks" && <RetestLockReleases />}
          {section === "it" && (
            <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-6 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                  <Cpu size={18} weight="fill" />
                </div>
                <h2 className="text-base font-black text-slate-900">LTMS Configuration</h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Shared endpoints and upload controls are set in deployment configuration. Per-center LTMS credentials and lane commissioning keys are managed directly on each center's page.
              </p>
              <Link
                to="/centers"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-4 py-2 text-xs font-extrabold text-emerald-800 transition-colors"
              >
                <span>Manage center LTMS credentials</span>
                <ArrowRight size={14} weight="bold" />
              </Link>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
