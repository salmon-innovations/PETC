import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { motion, AnimatePresence } from "framer-motion";
import {
  Funnel,
  X,
  Flag,
  WarningCircle,
  Wallet,
  Code,
  ArrowSquareOut,
} from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import { formatCentavos, formatDateTime } from "../../utils/money";

interface Submission {
  id: string;
  test_id: string;
  center_id: string;
  center_name: string;
  lane_id: string | null;
  lane_number: number | null;
  state: string;
  attempts: number;
  certificate_no: string | null;
  or_no: string | null;
  rejection_reason: string | null;
  created_at: string;
  accepted_at: string | null;
  blocked_at: string | null;
  grace_released_at: string | null;
  acceptance_seq: number;
  charge_snapshot_centavos: number;
  price_snapshotted_at: string;
}

interface LedgerEntry {
  entry_type: string;
  amount_centavos: number;
  balance_after: number;
  acceptance_seq: number | null;
  created_by: string;
  note: string | null;
  created_at: string;
}

interface SubmissionDetail extends Submission {
  tenant_id: string;
  payload: string;
  ltms_ref_no: string | null;
  dermalog_token: string | null;
  valid_from: string | null;
  valid_until: string | null;
  cec_number: string | null;
  ltms_inbox_id: string | null;
  ltms_evaluation: string | null;
  ltms_expiry_date: string | null;
  ltms_error_code: number | null;
  ltms_error_message: string | null;
  last_attempt_at: string | null;
  next_attempt_at: string | null;
  ledger: LedgerEntry[];
}

const STATES = [
  "", "PENDING", "IN_FLIGHT", "RECONCILING", "DEFERRED", "BLOCKED",
  "PASSED", "FAILED_EVALUATION", "ACTION_REQUIRED", "AUTH_BLOCKED",
  "ACCEPTED", "REJECTED", "DEAD",
];

const STATE_STYLES: Record<string, string> = {
  ACCEPTED: "bg-emerald-50 text-emerald-800 border-emerald-200/90",
  PASSED: "bg-emerald-50 text-emerald-800 border-emerald-200/90",
  PENDING: "bg-sky-50 text-sky-800 border-sky-200/90",
  IN_FLIGHT: "bg-sky-50 text-sky-800 border-sky-200/90",
  RECONCILING: "bg-purple-50 text-purple-800 border-purple-200/90",
  DEFERRED: "bg-amber-50 text-amber-800 border-amber-200/90",
  BLOCKED: "bg-amber-50 text-amber-800 border-amber-200/90",
  REJECTED: "bg-red-50 text-red-800 border-red-200/90",
  FAILED_EVALUATION: "bg-red-50 text-red-800 border-red-200/90",
  ACTION_REQUIRED: "bg-red-50 text-red-800 border-red-200/90",
  AUTH_BLOCKED: "bg-red-100 text-red-900 border-red-300",
  DEAD: "bg-slate-100 text-slate-700 border-slate-300",
};

function StateBadge({ state }: { state: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-lg border px-2.5 py-0.5 text-[11px] font-extrabold",
        STATE_STYLES[state] ?? "bg-slate-100 text-slate-600 border-slate-200"
      )}
    >
      {state}
    </span>
  );
}

function DetailPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isError } = useQuery<SubmissionDetail>({
    queryKey: ["submission", id],
    queryFn: () => api.get<SubmissionDetail>(`/admin/submissions/${id}`).then((r) => r.data),
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm flex justify-end z-50"
      onClick={onClose}
    >
      <motion.div
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 360, damping: 34 }}
        className="bg-white w-full max-w-xl h-full overflow-y-auto p-5 sm:p-6 space-y-5 shadow-2xl border-l border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <h2 className="font-black text-lg text-slate-900 truncate">{data?.test_id ?? "Loading…"}</h2>
            <p className="text-xs font-semibold text-slate-500 mt-0.5">{data?.center_name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors flex-shrink-0"
            aria-label="Close detail panel"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {isError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-semibold text-red-800 flex items-center gap-2">
            <WarningCircle size={18} weight="fill" className="text-red-600 flex-shrink-0" />
            <span>Unable to load submission details from the cloud backend.</span>
          </div>
        )}

        {data && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4">
              <Field label="State"><StateBadge state={data.state} /></Field>
              <Field label="Lane">{data.lane_number ? `Lane ${data.lane_number}` : "—"}</Field>
              <Field label="Attempts">{data.attempts}</Field>
              <Field label="Certificate">{data.certificate_no ?? "—"}</Field>
              <Field label="OR No.">{data.or_no ?? "—"}</Field>
              <Field label="Created">{formatDateTime(data.created_at)}</Field>
              <Field label="Accepted">{formatDateTime(data.accepted_at)}</Field>
              <Field label="Quoted price">{formatCentavos(data.charge_snapshot_centavos)}</Field>
              <Field label="Price quoted">{formatDateTime(data.price_snapshotted_at)}</Field>
              <Field label="Valid from">{data.valid_from ?? "—"}</Field>
              <Field label="Valid until">{data.valid_until ?? "—"}</Field>
              <Field label="CEC number">{data.cec_number ?? "—"}</Field>
              <Field label="LTMS inbox ID">{data.ltms_inbox_id ?? "—"}</Field>
              <Field label="LTMS evaluation">{data.ltms_evaluation ?? "—"}</Field>
              <Field label="LTMS expiry">{data.ltms_expiry_date ?? "—"}</Field>
              <Field label="LTMS error code">{data.ltms_error_code ?? "—"}</Field>
            </div>

            {data.state === "BLOCKED" && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs font-medium text-amber-900">
                Held since {formatDateTime(data.blocked_at)} — the center's wallet cannot cover this
                filing. It dispatches automatically on top-up, or on grace expiry.
              </div>
            )}

            {data.grace_released_at && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs font-medium text-amber-900">
                Force-released on grace at {formatDateTime(data.grace_released_at)} — filed despite
                insufficient funds so the center stayed compliant.
              </div>
            )}

            {data.rejection_reason && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-900">
                <span className="font-black">Rejected:</span> {data.rejection_reason}
              </div>
            )}

            {data.ltms_error_message && data.ltms_error_message !== data.rejection_reason && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-900">
                <span className="font-black">LTMS:</span> {data.ltms_error_message}
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-extrabold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                <Wallet size={14} weight="bold" className="text-emerald-600" />
                <span>Wallet activity</span>
              </h3>
              {data.ledger.length === 0 ? (
                <p className="text-xs text-slate-400">No charges — this submission was never accepted.</p>
              ) : (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-slate-100">
                      {data.ledger.map((l, i) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-bold text-slate-800">{l.entry_type}</td>
                          <td className="px-3 py-2 text-slate-500 font-mono">#{l.acceptance_seq}</td>
                          <td className="px-3 py-2 text-right font-bold font-mono text-red-600">
                            {formatCentavos(l.amount_centavos)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-slate-500">
                            {formatCentavos(l.balance_after)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-extrabold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                <Code size={14} weight="bold" className="text-sky-600" />
                <span>Payload</span>
              </h3>
              <pre className="bg-slate-950 text-emerald-300 rounded-xl p-4 text-xs font-mono overflow-x-auto max-h-72 border border-slate-800">
                {JSON.stringify(JSON.parse(data.payload), null, 2)}
              </pre>
            </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <div className="font-bold text-slate-800 mt-0.5 break-words">{children}</div>
    </div>
  );
}

export default function SubmissionsPage() {
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);

  const state = params.get("state") ?? "";
  const centerId = params.get("centerId") ?? "";
  const laneId = params.get("laneId") ?? "";

  const submissionsQuery = useQuery<Submission[]>({
    queryKey: ["submissions", state, centerId, laneId],
    queryFn: () => {
      const q = new URLSearchParams();
      if (state) q.set("state", state);
      if (centerId) q.set("centerId", centerId);
      if (laneId) q.set("laneId", laneId);
      q.set("limit", "100");
      return api.get<Submission[]>(`/admin/submissions?${q}`).then((r) => r.data);
    },
    refetchInterval: 15_000,
  });

  if (submissionsQuery.isPending) {
    return <PageStatus message="Loading submissions…" />;
  }

  if (submissionsQuery.isError) {
    return <PageStatus error message="Unable to load submissions from the cloud backend." />;
  }

  const submissions = submissionsQuery.data;

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Submissions</h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
            Filter and inspect LTMS emission filings across all centers
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-extrabold text-slate-700 shadow-card">
          <Funnel size={14} weight="bold" className="text-emerald-600" />
          <span className="num-display">{submissions.length} shown</span>
        </span>
      </div>

      {/* Filters Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
            State
          </label>
          <select
            value={state}
            onChange={(e) => setFilter("state", e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2.5 text-sm font-semibold text-slate-800 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            {STATES.map((s) => (
              <option key={s} value={s}>
                {s || "All states"}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
            Center slug
          </label>
          <input
            value={centerId}
            onChange={(e) => setFilter("centerId", e.target.value)}
            placeholder="makati-etc"
            className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2.5 text-sm font-semibold text-slate-800 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>
        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
            Lane ID
          </label>
          <input
            value={laneId}
            onChange={(e) => setFilter("laneId", e.target.value)}
            placeholder="Lane UUID"
            className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2.5 text-sm font-semibold text-slate-800 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>
        {(state || centerId || laneId) && (
          <button
            type="button"
            onClick={() => setParams(new URLSearchParams())}
            className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors justify-self-start lg:justify-self-end"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Submissions Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] text-slate-500 uppercase tracking-wider">
              <tr>
                {["Test", "Center", "Lane", "State", "Certificate", "Created", ""].map((h) => (
                  <th key={h} className="px-5 py-3.5 text-left font-extrabold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {submissions.map((s) => (
                <tr
                  key={s.id}
                  className={clsx(
                    "hover:bg-slate-50/90 transition-colors",
                    s.state === "BLOCKED" && "bg-amber-50/40"
                  )}
                >
                  <td className="px-5 py-3.5 font-bold font-mono text-xs text-slate-900">
                    {s.test_id}
                  </td>
                  <td className="px-5 py-3.5 font-semibold text-slate-700">{s.center_name}</td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {s.lane_number ? `Lane ${s.lane_number}` : "—"}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="inline-flex items-center gap-1.5">
                      <StateBadge state={s.state} />
                      {s.grace_released_at && (
                        <span
                          className="inline-flex items-center text-amber-600"
                          title="Force-released on grace"
                        >
                          <Flag size={14} weight="fill" />
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                    {s.certificate_no ?? "—"}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(s.created_at)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => setSelected(s.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 px-2.5 py-1 text-xs font-extrabold text-emerald-800 transition-colors"
                    >
                      <span>Details</span>
                      <ArrowSquareOut size={13} weight="bold" />
                    </button>
                  </td>
                </tr>
              ))}
              {submissions.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-400 text-sm font-semibold">
                    No submissions match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {selected && <DetailPanel id={selected} onClose={() => setSelected(null)} />}
      </AnimatePresence>
    </div>
  );
}

function PageStatus({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Submissions</h1>
      <div
        role={error ? "alert" : "status"}
        className={
          error
            ? "rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-bold text-red-800"
            : "rounded-2xl border border-slate-200 bg-white p-5 text-sm font-semibold text-slate-600 shadow-card"
        }
      >
        {message}
      </div>
    </div>
  );
}
