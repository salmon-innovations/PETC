import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { motion } from "framer-motion";
import {
  X,
  Flag,
  WarningCircle,
  FileXls,
  FilePdf,
  CaretDown,
  CaretLeft,
  CaretRight,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import { formatCentavos, formatDateTime } from "../../utils/money";
import {
  buildXlsxBlob,
  openPdfReportWindow,
  parseCsv,
  triggerBlobDownload,
} from "../../utils/reportExport";
import SlideOverDrawer from "../../components/SlideOverDrawer";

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

interface CenterSuggestion {
  slug: string;
  name: string;
  activeLicenses: number;
  activeLaneCount: number;
}

const PAGE_SIZE = 100;

const STATES = [
  "", "PENDING", "IN_FLIGHT", "RECONCILING", "DEFERRED", "BLOCKED",
  "PASSED", "FAILED_EVALUATION", "ACTION_REQUIRED", "AUTH_BLOCKED",
  "ACCEPTED", "REJECTED", "DEAD",
];

const QUICK_STATES = [
  { value: "", label: "All" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "IN_FLIGHT", label: "In Flight" },
  { value: "BLOCKED", label: "Blocked" },
  { value: "REJECTED", label: "Rejected" },
];

const STATE_META: Record<string, { pill: string; dot: string; label?: string }> = {
  ACCEPTED:          { pill: "bg-[#E8F7F0] text-[#0F766E]", dot: "bg-[#10B981]", label: "Accepted" },
  PASSED:            { pill: "bg-[#E8F7F0] text-[#0F766E]", dot: "bg-[#10B981]", label: "Passed" },
  PENDING:           { pill: "bg-[#EDF4FF] text-[#2563EB]", dot: "bg-[#3B82F6]", label: "Pending" },
  IN_FLIGHT:         { pill: "bg-[#EDF4FF] text-[#2563EB]", dot: "bg-[#3B82F6]", label: "In Flight" },
  RECONCILING:       { pill: "bg-[#F3EEFF] text-[#6D28D9]", dot: "bg-[#8B5CF6]", label: "Reconciling" },
  DEFERRED:          { pill: "bg-[#FEF6E7] text-[#B45309]", dot: "bg-[#F59E0B]", label: "Deferred" },
  BLOCKED:           { pill: "bg-[#FDEEEC] text-[#C8322B]", dot: "bg-[#E5484D]", label: "Blocked" },
  REJECTED:          { pill: "bg-[#FDEEEC] text-[#C8322B]", dot: "bg-[#E5484D]", label: "Rejected" },
  FAILED_EVALUATION: { pill: "bg-[#FDEEEC] text-[#C8322B]", dot: "bg-[#E5484D]", label: "Failed" },
  ACTION_REQUIRED:   { pill: "bg-[#FDEEEC] text-[#C8322B]", dot: "bg-[#E5484D]", label: "Action Required" },
  AUTH_BLOCKED:      { pill: "bg-[#FDEEEC] text-[#991B1B]", dot: "bg-[#DC2626]", label: "Auth Blocked" },
  DEAD:              { pill: "bg-slate-100 text-slate-600",  dot: "bg-slate-400", label: "Dead" },
};

function StateBadge({ state }: { state: string }) {
  const meta = STATE_META[state] ?? {
    pill: "bg-slate-100 text-slate-600",
    dot: "bg-slate-400",
  };
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium whitespace-nowrap",
        meta.pill
      )}
    >
      <span className={clsx("w-1.5 h-1.5 rounded-full flex-shrink-0", meta.dot)} />
      <span>{meta.label ?? state.replace(/_/g, " ")}</span>
    </span>
  );
}

function DetailPanelContent({ id, onClose }: { id: string; onClose: () => void }) {
  const [payloadOpen, setPayloadOpen] = useState(true);
  const { data, isError } = useQuery<SubmissionDetail>({
    queryKey: ["submission", id],
    queryFn: () => api.get<SubmissionDetail>(`/admin/submissions/${id}`).then((r) => r.data),
  });

  const formattedPayload = useMemo(() => {
    if (!data?.payload) return "";
    try {
      return JSON.stringify(JSON.parse(data.payload), null, 2);
    } catch {
      return data.payload;
    }
  }, [data?.payload]);

  return (
    <div className="flex flex-col h-full">
      {/* Drawer Header */}
      <div className="px-6 py-5 border-b border-[#E6E8E7] flex items-center justify-between gap-3 sticky top-0 bg-white z-10">
        <h2 className="text-[15px] font-semibold text-[#111827]">Submission Detail</h2>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
          aria-label="Close detail panel"
        >
          <X size={18} />
        </button>
      </div>

      <div className="p-6 space-y-6 flex-1 overflow-y-auto">
        {isError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-[#FDEEEC] p-3.5 text-sm font-medium text-[#C8322B] flex items-center gap-2">
            <WarningCircle size={18} weight="fill" className="text-[#E5484D] flex-shrink-0" />
            <span>Unable to load submission details from the cloud backend.</span>
          </div>
        )}

        {!data && !isError && (
          <div className="space-y-4">
            <div className="h-7 w-44 rounded-lg bg-slate-100 overflow-hidden relative">
              <div className="absolute inset-0 shimmer-bg" />
            </div>
            <div className="h-32 rounded-xl bg-slate-100 overflow-hidden relative">
              <div className="absolute inset-0 shimmer-bg" />
            </div>
          </div>
        )}

        {data && (
          <>
            {/* CEC / ID & Status */}
            <div className="space-y-2.5">
              <p className="text-[22px] font-semibold font-mono tracking-tight text-[#111827] break-all">
                {data.cec_number ?? data.test_id}
              </p>
              <div className="flex items-center gap-2.5 flex-wrap">
                <StateBadge state={data.state} />
                <span className="text-xs text-[#6B7280] font-mono">
                  {data.attempts} attempt{data.attempts === 1 ? "" : "s"}
                </span>
              </div>
            </div>

            {/* Full 2-Column Metadata Grid (All backend & LTMS fields) */}
            <div className="rounded-xl bg-[#F9FAF9] border border-[#E6E8E7] p-4 grid grid-cols-2 gap-x-5 gap-y-4 text-[13px]">
              <Field label="Center">{data.center_name}</Field>
              <Field label="Lane">{data.lane_number ? `Lane ${data.lane_number}` : "—"}</Field>
              <Field label="Test ID">
                <span className="font-mono text-xs">{data.test_id}</span>
              </Field>
              <Field label="Certificate">
                <span className="font-mono text-xs">{data.certificate_no ?? "—"}</span>
              </Field>
              <Field label="CEC Number">
                <span className="font-mono text-xs">{data.cec_number ?? "—"}</span>
              </Field>
              <Field label="OR No.">
                <span className="font-mono text-xs">{data.or_no ?? "—"}</span>
              </Field>
              <Field label="Quoted Price">
                <span className="font-mono num-display">{formatCentavos(data.charge_snapshot_centavos)}</span>
              </Field>
              <Field label="Price Quoted">{formatDateTime(data.price_snapshotted_at)}</Field>
              <Field label="LTMS Inbox ID">
                <span className="font-mono text-xs">{data.ltms_inbox_id ?? "—"}</span>
              </Field>
              <Field label="LTMS Ref No.">
                <span className="font-mono text-xs">{data.ltms_ref_no ?? "—"}</span>
              </Field>
              <Field label="Created">{formatDateTime(data.created_at)}</Field>
              <Field label="Accepted">{formatDateTime(data.accepted_at)}</Field>
              <Field label="Valid From">{data.valid_from ?? "—"}</Field>
              <Field label="Valid Until">{data.valid_until ?? "—"}</Field>
              <Field label="LTMS Evaluation">{data.ltms_evaluation ?? "—"}</Field>
              <Field label="LTMS Expiry">{data.ltms_expiry_date ?? "—"}</Field>
              <Field label="LTMS Error Code">
                <span className={clsx("font-mono text-xs", data.ltms_error_code !== null && data.ltms_error_code !== undefined && "text-[#C8322B] font-semibold")}>
                  {data.ltms_error_code ?? "—"}
                </span>
              </Field>
              <Field label="Last Attempt">{formatDateTime(data.last_attempt_at)}</Field>
              {data.next_attempt_at && (
                <Field label="Next Attempt">{formatDateTime(data.next_attempt_at)}</Field>
              )}
            </div>

            {data.state === "BLOCKED" && (
              <div className="rounded-xl bg-[#FEF6E7] border border-amber-200/80 p-3.5 text-xs text-[#92400E] leading-relaxed">
                Held since {formatDateTime(data.blocked_at)} — the center's wallet cannot cover this
                filing. It dispatches automatically on top-up, or on grace expiry.
              </div>
            )}

            {data.grace_released_at && (
              <div className="rounded-xl bg-[#FEF6E7] border border-amber-200/80 p-3.5 text-xs text-[#92400E] leading-relaxed">
                Force-released on grace at {formatDateTime(data.grace_released_at)} — filed despite
                insufficient funds so the center stayed compliant.
              </div>
            )}

            {data.rejection_reason && (
              <div className="rounded-xl bg-[#FDEEEC] border border-red-200/80 p-3.5 text-xs text-[#C8322B]">
                <span className="font-semibold">Rejected:</span> {data.rejection_reason}
              </div>
            )}

            {data.ltms_error_message && data.ltms_error_message !== data.rejection_reason && (
              <div className="rounded-xl bg-[#FDEEEC] border border-red-200/80 p-3.5 text-xs text-[#C8322B]">
                <span className="font-semibold">LTMS:</span> {data.ltms_error_message}
              </div>
            )}

            {/* Ledger Activity Vertical Timeline (Matched to Image 1) */}
            <div className="pt-4 border-t border-[#F0F2F1] space-y-3">
              <h3 className="text-[13px] font-semibold text-[#111827]">Ledger Activity</h3>
              {data.ledger.length === 0 ? (
                <p className="text-xs text-[#6B7280]">No charges — this submission was never accepted.</p>
              ) : (
                <ol className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-[#E6E8E7]">
                  {data.ledger.map((l, i) => (
                    <li key={i} className="relative">
                      <span className="absolute -left-[20px] top-1 w-2.5 h-2.5 rounded-full border-2 border-slate-300 bg-white" />
                      <p className="text-[13px] font-medium text-[#111827]">
                        {l.entry_type.replace(/_/g, " ")} ·{" "}
                        <span className="font-mono num-display">{formatCentavos(l.amount_centavos)}</span>
                      </p>
                      <p className="text-[11.5px] text-[#6B7280] mt-0.5 font-mono">
                        {formatDateTime(l.created_at)} · Balance {formatCentavos(l.balance_after)}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* Clean Light-Mode Canonical Payload Box (Matched to Image 1) */}
            <div className="pt-4 border-t border-[#F0F2F1] space-y-2.5">
              <button
                type="button"
                onClick={() => setPayloadOpen((o) => !o)}
                className="w-full flex items-center justify-between text-[13px] font-semibold text-[#111827] hover:text-[#0F766E] transition-colors cursor-pointer"
              >
                <span>Canonical Payload (JSON)</span>
                <CaretDown
                  size={15}
                  className={clsx("text-slate-400 transition-transform duration-200", payloadOpen && "rotate-180")}
                />
              </button>
              {payloadOpen && (
                <pre className="bg-[#F9FAF9] text-[#1F2937] rounded-xl p-4 text-[12px] font-mono leading-relaxed overflow-x-auto max-h-72 border border-[#E6E8E7]">
                  {formattedPayload}
                </pre>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-[#6B7280]">{label}</p>
      <div className="font-medium text-[#111827] mt-0.5 break-words">{children}</div>
    </div>
  );
}

export default function SubmissionsPage() {
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const [quickSearch, setQuickSearch] = useState("");
  const [exporting, setExporting] = useState<"excel" | "pdf" | null>(null);

  const state = params.get("state") ?? "";
  const centerId = params.get("centerId") ?? params.get("center") ?? "";
  const laneNumber = params.get("laneNumber") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const page = Math.max(0, Number.parseInt(params.get("page") ?? "0", 10) || 0);

  const centersQuery = useQuery<CenterSuggestion[]>({
    queryKey: ["active-center-suggestions"],
    queryFn: () => api.get<CenterSuggestion[]>("/tenants").then((r) => r.data),
    staleTime: 60_000,
  });

  const activeCenters = useMemo(
    () => (centersQuery.data ?? []).filter((center) => center.activeLicenses > 0 && center.activeLaneCount > 0),
    [centersQuery.data]
  );

  const submissionsQuery = useQuery<Submission[]>({
    queryKey: ["submissions", state, centerId, laneNumber, from, to, page],
    queryFn: () => {
      const q = new URLSearchParams();
      if (state) q.set("state", state);
      if (centerId) q.set("centerId", centerId);
      if (laneNumber) q.set("laneNumber", laneNumber);
      if (from) q.set("from", from);
      if (to) q.set("to", to);
      q.set("limit", String(PAGE_SIZE + 1));
      q.set("offset", String(page * PAGE_SIZE));
      return api.get<Submission[]>(`/admin/submissions?${q}`).then((r) => r.data);
    },
    refetchInterval: 15_000,
  });

  const rawList = submissionsQuery.data ?? [];
  const hasNextPage = rawList.length > PAGE_SIZE;
  const pageItems = rawList.slice(0, PAGE_SIZE);

  const submissions = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return pageItems;
    return pageItems.filter(
      (s) =>
        s.test_id.toLowerCase().includes(q) ||
        (s.certificate_no ?? "").toLowerCase().includes(q) ||
        s.center_name.toLowerCase().includes(q)
    );
  }, [pageItems, quickSearch]);

  useEffect(() => {
    if (selected && !rawList.some((s) => s.id === selected)) {
      // keep drawer open if user explicitly opened it
    }
  }, [rawList, selected]);

  if (submissionsQuery.isPending) {
    return <PageStatus message="Loading submissions…" />;
  }

  if (submissionsQuery.isError) {
    return <PageStatus error message="Unable to load submissions from the cloud backend." />;
  }

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (key === "centerId") next.delete("center");
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    setParams(next);
  };

  const setPage = (nextPage: number) => {
    const next = new URLSearchParams(params);
    if (nextPage === 0) next.delete("page");
    else next.set("page", String(nextPage));
    setParams(next);
  };

  const buildFilterSummary = () => {
    const parts: string[] = [];
    if (state) parts.push(`State: ${state.replace(/_/g, " ")}`);
    if (centerId) {
      const centerName = activeCenters.find((c) => c.slug === centerId)?.name ?? centerId;
      parts.push(`Center: ${centerName}`);
    }
    if (laneNumber) parts.push(`Lane: ${laneNumber}`);
    if (from || to) parts.push(`Date: ${from || "Any"} to ${to || "Any"}`);
    if (quickSearch.trim()) parts.push(`Search: "${quickSearch.trim()}"`);
    return parts.length > 0 ? parts.join(" · ") : "All submissions (no active filters)";
  };

  const loadExportData = async (): Promise<{ headers: string[]; rows: string[][] }> => {
    const q = new URLSearchParams();
    if (state) q.set("state", state);
    if (centerId) q.set("centerId", centerId);
    if (laneNumber) q.set("laneNumber", laneNumber);
    if (from) q.set("from", from);
    if (to) q.set("to", to);

    const response = await api.get<string>(`/admin/submissions/report.csv?${q}`, {
      responseType: "text",
    });
    const parsed = parseCsv(response.data ?? "");
    const headers = parsed[0] ?? [
      "Test ID",
      "Center",
      "Lane",
      "State",
      "Certificate",
      "OR No.",
      "Created",
      "Accepted",
      "Attempts",
    ];
    let rows = parsed.slice(1);
    const searchTerm = quickSearch.trim().toLowerCase();
    if (searchTerm) {
      rows = rows.filter((r) => r.some((cell) => cell.toLowerCase().includes(searchTerm)));
    }
    return { headers, rows };
  };

  const exportExcel = async () => {
    setExporting("excel");
    try {
      const { headers, rows } = await loadExportData();
      const blob = buildXlsxBlob("LTMS Submissions", headers, rows);
      const dateStamp = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(blob, `ltms-submissions-report-${dateStamp}.xlsx`);
    } catch {
      window.alert("Unable to export Excel report. Please try again.");
    } finally {
      setExporting(null);
    }
  };

  const exportPdf = async () => {
    setExporting("pdf");
    try {
      const { headers, rows } = await loadExportData();
      const opened = openPdfReportWindow({
        title: "LTMS Submissions Report",
        subtitle: "Filter-matched LTMS emission filing records",
        filterSummary: buildFilterSummary(),
        headers,
        rows,
      });
      if (!opened) {
        window.alert("Please allow pop-ups in your browser to export the PDF report.");
      }
    } catch {
      window.alert("Unable to prepare the PDF report. Please try again.");
    } finally {
      setExporting(null);
    }
  };

  const hasFilters = Boolean(state || centerId || laneNumber || from || to || quickSearch);

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-7 space-y-5">
      {/* Header (Exact match to Image 1) */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#111827] tracking-tight leading-tight">
            LTMS Submissions
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Inspect filing states, CEC numbers, payloads, and ledger charges
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.98 }}
            type="button"
            disabled={exporting !== null}
            onClick={() => void exportPdf()}
            className="inline-flex items-center gap-2 rounded-xl bg-white border border-[#E6E8E7] hover:bg-[#F9FAF9] disabled:opacity-50 px-3.5 py-2 text-[13px] font-medium text-[#111827] shadow-card transition-colors cursor-pointer"
          >
            <FilePdf size={16} className="text-[#C8322B]" />
            <span>{exporting === "pdf" ? "Preparing PDF…" : "Export PDF"}</span>
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.98 }}
            type="button"
            disabled={exporting !== null}
            onClick={() => void exportExcel()}
            className="inline-flex items-center gap-2 rounded-xl bg-white border border-[#E6E8E7] hover:bg-[#F9FAF9] disabled:opacity-50 px-3.5 py-2 text-[13px] font-medium text-[#111827] shadow-card transition-colors cursor-pointer"
          >
            <FileXls size={16} className="text-[#0F766E]" />
            <span>{exporting === "excel" ? "Exporting…" : "Export Excel"}</span>
          </motion.button>
        </div>
      </div>

      {/* Single Sleek Filter Card (Matched to Image 1) */}
      <div className="bg-white rounded-2xl border border-[#E6E8E7] shadow-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[200px]">
            <MagnifyingGlass
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="Plate, CEC, or Test ID…"
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E6E8E7] bg-white text-[13px] text-[#111827] placeholder:text-slate-400 focus:border-[#0F766E] outline-none transition-colors"
            />
          </div>

          {/* Center Dropdown */}
          <select
            value={centerId}
            onChange={(e) => setFilter("centerId", e.target.value)}
            aria-label="Filter by center"
            className="h-9 rounded-lg border border-[#E6E8E7] bg-white px-3 text-[13px] text-slate-700 focus:border-[#0F766E] outline-none"
          >
            <option value="">All Centers</option>
            {activeCenters.map((center) => (
              <option key={center.slug} value={center.slug}>
                {center.name}
              </option>
            ))}
          </select>

          {/* Segmented Status Pill Group (Exact match to Image 1) */}
          <div className="inline-flex items-center rounded-lg border border-[#E6E8E7] overflow-x-auto divide-x divide-[#E6E8E7] bg-white">
            {QUICK_STATES.map((tab) => {
              const active = state === tab.value;
              return (
                <button
                  key={tab.value || "all"}
                  type="button"
                  onClick={() => setFilter("state", tab.value)}
                  className={clsx(
                    "relative px-3 h-9 text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer",
                    active
                      ? "bg-[#EAF6F1] text-[#0F766E]"
                      : "text-slate-600 hover:bg-[#F9FAF9] hover:text-[#111827]"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Advanced state / date / lane compact row */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={state}
              onChange={(e) => setFilter("state", e.target.value)}
              aria-label="All states"
              className="h-9 rounded-lg border border-[#E6E8E7] bg-white px-2.5 text-xs text-slate-600 focus:border-[#0F766E] outline-none"
            >
              {STATES.map((s) => (
                <option key={s} value={s}>
                  {s ? s.replace(/_/g, " ") : "More states…"}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              value={laneNumber}
              onChange={(e) => setFilter("laneNumber", e.target.value)}
              placeholder="Lane"
              aria-label="Lane number"
              className="w-20 h-9 rounded-lg border border-[#E6E8E7] bg-white px-2.5 text-xs text-slate-700 placeholder:text-slate-400 focus:border-[#0F766E] outline-none"
            />
            <input
              type="date"
              value={from}
              onChange={(e) => setFilter("from", e.target.value)}
              aria-label="From date"
              className="h-9 rounded-lg border border-[#E6E8E7] bg-white px-2.5 text-xs text-slate-700 focus:border-[#0F766E] outline-none"
            />
            <input
              type="date"
              value={to}
              onChange={(e) => setFilter("to", e.target.value)}
              aria-label="To date"
              className="h-9 rounded-lg border border-[#E6E8E7] bg-white px-2.5 text-xs text-slate-700 focus:border-[#0F766E] outline-none"
            />
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuickSearch("");
                  setParams(new URLSearchParams());
                }}
                className="h-9 px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-[#111827] hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Clean Submissions Table (Exact match to Image 1) */}
      <div className="bg-white rounded-2xl border border-[#E6E8E7] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="border-b border-[#E6E8E7] bg-[#FBFBFA] text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
                <th className="px-5 py-3.5">Status</th>
                <th className="px-4 py-3.5">CEC / Test ID</th>
                <th className="px-4 py-3.5">Center &amp; Lane</th>
                <th className="px-4 py-3.5">Attempts</th>
                <th className="px-4 py-3.5">Charge</th>
                <th className="px-5 py-3.5 text-right">Submitted At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F1] text-[13.5px]">
              {submissions.map((s) => {
                const isSelected = selected === s.id;
                return (
                  <tr
                    key={s.id}
                    onClick={() => setSelected(s.id)}
                    className={clsx(
                      "transition-colors cursor-pointer border-l-[3px]",
                      isSelected
                        ? "bg-[#EEF8F4] border-l-[#0F766E]"
                        : "border-l-transparent hover:bg-[#F9FAF9]"
                    )}
                  >
                    <td className="px-5 py-4">
                      <div className="inline-flex items-center gap-1.5">
                        <StateBadge state={s.state} />
                        {s.grace_released_at && (
                          <span title="Force-released on grace" className="text-amber-600">
                            <Flag size={13} weight="fill" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="font-mono text-[13px] font-medium text-[#111827]">
                        {s.certificate_no ?? s.test_id}
                      </div>
                      <div className="font-mono text-[11.5px] text-[#6B7280] mt-0.5">
                        {s.test_id}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-[#111827]">
                      <span>{s.center_name}</span>
                      {s.lane_number ? (
                        <span className="text-[#6B7280]"> · Lane {s.lane_number}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-4 text-[#111827] num-display">{s.attempts}</td>
                    <td className="px-4 py-4 font-mono num-display text-[#111827] whitespace-nowrap">
                      {formatCentavos(s.charge_snapshot_centavos)}
                    </td>
                    <td className="px-5 py-4 text-right text-[13px] text-[#4B5563] whitespace-nowrap">
                      {formatDateTime(s.created_at)}
                    </td>
                  </tr>
                );
              })}
              {submissions.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-14 text-center text-[#6B7280] text-sm">
                    No submissions match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-5 py-3 border-t border-[#E6E8E7] bg-[#FBFBFA] flex items-center justify-between gap-3">
          <p className="text-xs text-[#6B7280] num-display">
            Showing {page * PAGE_SIZE + (submissions.length ? 1 : 0)}–{page * PAGE_SIZE + submissions.length} · Page {page + 1}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E6E8E7] bg-white disabled:opacity-40 disabled:cursor-not-allowed px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-[#F9FAF9] cursor-pointer"
            >
              <CaretLeft size={13} />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={!hasNextPage}
              onClick={() => setPage(page + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E6E8E7] bg-white disabled:opacity-40 disabled:cursor-not-allowed px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-[#F9FAF9] cursor-pointer"
            >
              <span>Next</span>
              <CaretRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Portal Slide-Over Drawer — Backdrop covers Sidebar & Full Viewport */}
      <SlideOverDrawer open={Boolean(selected)} onClose={() => setSelected(null)} widthClass="max-w-[440px]">
        {selected && <DetailPanelContent key={selected} id={selected} onClose={() => setSelected(null)} />}
      </SlideOverDrawer>
    </div>
  );
}

function PageStatus({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-7 space-y-4">
      <h1 className="text-[26px] font-semibold text-[#111827] tracking-tight">LTMS Submissions</h1>
      <div
        role={error ? "alert" : "status"}
        className={
          error
            ? "rounded-2xl border border-red-200 bg-[#FDEEEC] p-4 text-sm font-medium text-[#C8322B]"
            : "rounded-2xl border border-[#E6E8E7] bg-white p-4 text-sm text-[#6B7280] shadow-card"
        }
      >
        {message}
      </div>
    </div>
  );
}
