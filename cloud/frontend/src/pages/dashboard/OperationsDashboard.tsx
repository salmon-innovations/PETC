import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { motion } from "framer-motion";
import {
  FileText,
  Wallet,
  Cube,
  Users,
  WarningCircle,
  Warning,
  ArrowRight,
  Info,
} from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import { formatCentavos, formatDateTime } from "../../utils/money";

interface CenterAttention {
  tenant_id: string;
  slug: string;
  name: string;
  balance_centavos: number;
  blocked_count: number;
  belowDebtFloor: boolean;
  negative: boolean;
}

interface TopUp {
  tenant_id: string;
  center_name: string;
  amount_centavos: number;
  balance_after: number;
  created_by: string;
  note: string | null;
  created_at: string;
}

interface Summary {
  submissionStates: Record<string, number>;
  submissionsToday: number;
  acceptedToday: number;
  graceReleasedCount: number;
  totalFloatCentavos: number;
  debtFloorCentavos: number;
  centersNeedingAttention: CenterAttention[];
  recentTopUps: TopUp[];
  openReceivablesCentavos: number;
  pastDueReceivablesCentavos: number;
  pastDueInvoiceCount: number;
  uninvoicedPostpaidCentavos: number;
  pendingPayMongoTopups: number;
  failedPaymentWebhooks: number;
}

const CANONICAL_STATES = ["ACCEPTED", "IN_FLIGHT", "DEFERRED", "BLOCKED", "REJECTED"] as const;

const STATE_META: Record<string, { label: string; pill: string; dot: string; bar: string }> = {
  ACCEPTED:          { label: "Accepted",        pill: "bg-[#E8F7F0] text-[#0F766E]", dot: "bg-[#10B981]", bar: "bg-[#0F766E]" },
  PASSED:            { label: "Passed",          pill: "bg-[#E8F7F0] text-[#0F766E]", dot: "bg-[#10B981]", bar: "bg-[#10B981]" },
  PENDING:           { label: "Pending",         pill: "bg-[#EDF4FF] text-[#2563EB]", dot: "bg-[#3B82F6]", bar: "bg-[#60A5FA]" },
  IN_FLIGHT:         { label: "In Flight",       pill: "bg-[#EDF4FF] text-[#2563EB]", dot: "bg-[#3B82F6]", bar: "bg-[#3B82F6]" },
  RECONCILING:       { label: "Reconciling",     pill: "bg-[#F3EEFF] text-[#6D28D9]", dot: "bg-[#8B5CF6]", bar: "bg-[#8B5CF6]" },
  DEFERRED:          { label: "Deferred",        pill: "bg-[#FEF6E7] text-[#B45309]", dot: "bg-[#F59E0B]", bar: "bg-[#F59E0B]" },
  BLOCKED:           { label: "Blocked",         pill: "bg-[#FDEEEC] text-[#C8322B]", dot: "bg-[#E5484D]", bar: "bg-[#E5484D]" },
  REJECTED:          { label: "Rejected",        pill: "bg-slate-100 text-slate-600",  dot: "bg-slate-400", bar: "bg-slate-400" },
  FAILED_EVALUATION: { label: "Failed",          pill: "bg-[#FDEEEC] text-[#C8322B]", dot: "bg-[#E5484D]", bar: "bg-[#E5484D]" },
  ACTION_REQUIRED:   { label: "Action Required", pill: "bg-[#FDEEEC] text-[#C8322B]", dot: "bg-[#E5484D]", bar: "bg-[#E5484D]" },
  AUTH_BLOCKED:      { label: "Auth Blocked",    pill: "bg-[#FDEEEC] text-[#991B1B]", dot: "bg-[#DC2626]", bar: "bg-[#DC2626]" },
  DEAD:              { label: "Dead",            pill: "bg-slate-100 text-slate-600",  dot: "bg-slate-400", bar: "bg-slate-400" },
};

function KpiCard({
  label,
  value,
  subtext,
  subtextTone = "muted",
  Icon,
  delay = 0,
}: {
  label: string;
  value: string;
  subtext: string;
  subtextTone?: "muted" | "good" | "warn";
  Icon: typeof FileText;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.22, delay, ease: [0.16, 1, 0.3, 1] }}
      className="bg-white rounded-2xl border border-[#E6E8E7] p-5 shadow-card hover:shadow-card-hover transition-shadow"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-[#6B7280]">{label}</p>
        <Icon size={18} className="text-slate-400 flex-shrink-0" />
      </div>
      <p className="mt-2.5 text-[26px] font-semibold text-[#111827] num-display tracking-tight leading-tight truncate">
        {value}
      </p>
      <p
        className={clsx(
          "mt-2 text-[12.5px] font-medium truncate",
          subtextTone === "good"
            ? "text-[#0F766E]"
            : subtextTone === "warn"
              ? "text-[#B45309]"
              : "text-[#6B7280]"
        )}
      >
        {subtext}
      </p>
    </motion.div>
  );
}

export default function OperationsDashboard() {
  const { data, isLoading } = useQuery<Summary>({
    queryKey: ["dashboard-summary"],
    queryFn: () => api.get<Summary>("/dashboard/summary").then((r) => r.data),
    refetchInterval: 15_000,
  });

  if (isLoading || !data) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-white border border-[#E6E8E7] p-5 overflow-hidden relative">
              <div className="h-3.5 w-28 bg-slate-200/70 rounded mb-4" />
              <div className="h-7 w-32 bg-slate-200/80 rounded" />
              <div className="absolute inset-0 shimmer-bg pointer-events-none" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const blocked = data.submissionStates.BLOCKED ?? 0;
  const deferred = data.submissionStates.DEFERRED ?? 0;
  const queueAttention = blocked + deferred;
  const acceptancePct =
    data.submissionsToday > 0
      ? ((data.acceptedToday / data.submissionsToday) * 100).toFixed(1)
      : "0.0";
  const stranded = data.centersNeedingAttention.filter((c) => c.belowDebtFloor);

  // Build clean state list: canonical 5 in order + any additional non-zero states
  const extraStates = Object.keys(data.submissionStates).filter(
    (s) => !(CANONICAL_STATES as readonly string[]).includes(s) && (data.submissionStates[s] ?? 0) > 0
  );
  const displayStateRows = [...CANONICAL_STATES, ...extraStates].map((state) => ({
    state,
    count: data.submissionStates[state] ?? 0,
  }));
  const totalStateCount = displayStateRows.reduce((sum, item) => sum + item.count, 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Critical Operational Alerts (only rendered when triggered) */}
      {stranded.length > 0 && (
        <div className="rounded-2xl border border-red-200 bg-[#FDEEEC] p-4">
          <div className="flex items-start gap-3">
            <Warning size={19} weight="fill" className="text-[#E5484D] flex-shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#991B1B]">
                {stranded.length} center{stranded.length > 1 ? "s are" : " is"} past the debt floor
              </p>
              <p className="mt-1 text-xs text-[#C8322B]">
                Held submissions will not be auto-released until balance is restored:{" "}
                {stranded.map((c, idx) => (
                  <span key={c.tenant_id}>
                    {idx > 0 && ", "}
                    <Link to={`/centers/${c.tenant_id}`} className="font-semibold underline">
                      {c.name}
                    </Link>{" "}
                    ({formatCentavos(c.balance_centavos)})
                  </span>
                ))}
              </p>
            </div>
          </div>
        </div>
      )}

      {data.failedPaymentWebhooks > 0 && (
        <div className="rounded-2xl border border-red-200 bg-[#FDEEEC] px-4 py-3 text-xs font-medium text-[#C8322B] flex items-center gap-2">
          <WarningCircle size={17} weight="fill" className="text-[#E5484D] flex-shrink-0" />
          <span>{data.failedPaymentWebhooks} PayMongo webhook event(s) require reconciliation.</span>
        </div>
      )}

      {data.graceReleasedCount > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-[#FEF6E7] px-4 py-3 text-xs text-[#92400E] flex items-center gap-2">
          <Info size={17} weight="fill" className="text-[#F59E0B] flex-shrink-0" />
          <span>
            <strong>{data.graceReleasedCount}</strong> submission{data.graceReleasedCount > 1 ? "s" : ""} force-released on grace.
          </span>
        </div>
      )}

      {/* Row 1: 4 Clean KPI Cards (Matched to Reference Image) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Submissions Today"
          value={data.submissionsToday.toLocaleString()}
          subtext={`${data.acceptedToday.toLocaleString()} accepted · ${acceptancePct}%`}
          subtextTone={data.submissionsToday > 0 ? "good" : "muted"}
          Icon={FileText}
          delay={0}
        />
        <KpiCard
          label="Total Wallet Float"
          value={formatCentavos(data.totalFloatCentavos)}
          subtext={`Debt floor ${formatCentavos(data.debtFloorCentavos)}`}
          Icon={Wallet}
          delay={0.03}
        />
        <KpiCard
          label="Open Receivables"
          value={formatCentavos(data.openReceivablesCentavos)}
          subtext={
            data.pastDueInvoiceCount > 0
              ? `${data.pastDueInvoiceCount} past-due statement${data.pastDueInvoiceCount === 1 ? "" : "s"}`
              : "No past-due statements"
          }
          subtextTone={data.pastDueInvoiceCount > 0 ? "warn" : "muted"}
          Icon={Cube}
          delay={0.06}
        />
        <KpiCard
          label="Queue Attention"
          value={queueAttention.toLocaleString()}
          subtext={`${blocked} blocked · ${deferred} deferred`}
          subtextTone={queueAttention > 0 ? "warn" : "muted"}
          Icon={Users}
          delay={0.09}
        />
      </div>

      {/* Row 2: 7/5 Asymmetric Middle Grid (Submission States + Centers Needing Attention) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Submission States (7 cols) */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: 0.1 }}
          className="lg:col-span-7 bg-white rounded-2xl border border-[#E6E8E7] shadow-card p-5"
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-[15px] font-semibold text-[#111827]">Submission States</h2>
            <Link
              to="/submissions"
              className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1"
            >
              <span>Queue</span>
              <ArrowRight size={12} />
            </Link>
          </div>

          {/* Horizontal Segmented Bar */}
          <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex gap-0.5 mb-4">
            {totalStateCount > 0 ? (
              displayStateRows
                .filter((r) => r.count > 0)
                .map(({ state, count }) => {
                  const pct = (count / totalStateCount) * 100;
                  const meta = STATE_META[state] ?? { bar: "bg-slate-400" };
                  return (
                    <div
                      key={state}
                      style={{ width: `${Math.max(pct, 1.2)}%` }}
                      title={`${state}: ${count}`}
                      className={clsx("h-full transition-all duration-300", meta.bar)}
                    />
                  );
                })
            ) : (
              <div className="h-full w-full bg-slate-100" />
            )}
          </div>

          {/* Clean Hairline-Divided State Rows */}
          <div className="divide-y divide-[#F0F2F1]">
            {displayStateRows.map(({ state, count }) => {
              const meta = STATE_META[state] ?? {
                label: state.replace(/_/g, " "),
                pill: "bg-slate-100 text-slate-600",
                dot: "bg-slate-400",
              };
              const pct = totalStateCount > 0 ? ((count / totalStateCount) * 100).toFixed(1) : "0.0";
              return (
                <Link
                  key={state}
                  to={`/submissions?state=${state}`}
                  className="py-2.5 flex items-center justify-between gap-4 hover:bg-[#F9FAF9] -mx-2 px-2 rounded-lg transition-colors"
                >
                  <span
                    className={clsx(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium",
                      meta.pill
                    )}
                  >
                    <span className={clsx("w-1.5 h-1.5 rounded-full", meta.dot)} />
                    <span>{meta.label}</span>
                  </span>
                  <div className="flex items-center gap-6 num-display text-[13.5px]">
                    <span className="font-semibold text-[#111827] w-14 text-right">
                      {count.toLocaleString()}
                    </span>
                    <span className="text-[#6B7280] w-12 text-right">{pct}%</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </motion.section>

        {/* Centers Needing Attention (5 cols) */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: 0.14 }}
          className="lg:col-span-5 bg-white rounded-2xl border border-[#E6E8E7] shadow-card overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-[#F0F2F1] flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#111827]">Centers Needing Attention</h2>
            <span className="text-xs text-[#6B7280] num-display">
              {data.centersNeedingAttention.length}
            </span>
          </div>

          <div className="divide-y divide-[#F0F2F1] flex-1">
            {data.centersNeedingAttention.map((c) => {
              const badge = c.belowDebtFloor
                ? { label: "Below floor", cls: "bg-[#FDEEEC] text-[#C8322B]" }
                : c.blocked_count > 0
                  ? { label: "Needs review", cls: "bg-[#FEF6E7] text-[#B45309]" }
                  : { label: "Low balance", cls: "bg-[#FEF6E7] text-[#B45309]" };

              return (
                <div
                  key={c.tenant_id}
                  className="px-5 py-4 flex items-center justify-between gap-3 hover:bg-[#F9FAF9] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-[13.5px] text-[#4B5563] truncate">{c.name}</p>
                    <p className="mt-1 text-[14px] font-semibold font-mono num-display text-[#111827]">
                      {c.blocked_count > 0 && !c.negative
                        ? `${c.blocked_count} blocked`
                        : formatCentavos(c.balance_centavos)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <span
                      className={clsx(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap",
                        badge.cls
                      )}
                    >
                      {badge.label}
                    </span>
                    <Link
                      to={`/centers/${c.tenant_id}`}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-[#0F766E] hover:text-[#115E59] whitespace-nowrap"
                    >
                      <span>View</span>
                      <ArrowRight size={13} />
                    </Link>
                  </div>
                </div>
              );
            })}
            {data.centersNeedingAttention.length === 0 && (
              <p className="px-5 py-12 text-center text-xs text-[#6B7280]">
                All centers are funded and operating normally.
              </p>
            )}
          </div>
        </motion.section>
      </div>

      {/* Row 3: Recent Wallet Top-Ups Table (Matched to Reference Image) */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, delay: 0.18 }}
        className="bg-white rounded-2xl border border-[#E6E8E7] shadow-card overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#F0F2F1] flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#111827]">Recent Wallet Top-Ups</h2>
          <Link
            to="/centers"
            className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1"
          >
            <span>All centers</span>
            <ArrowRight size={12} />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-[#E6E8E7] bg-[#FBFBFA] text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
                <th className="px-5 py-3">Center</th>
                <th className="px-5 py-3">Amount</th>
                <th className="px-5 py-3">Balance After</th>
                <th className="px-5 py-3">Recorded By</th>
                <th className="px-5 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F1] text-[13.5px]">
              {data.recentTopUps.map((t, i) => (
                <tr key={i} className="hover:bg-[#F9FAF9] transition-colors">
                  <td className="px-5 py-3.5 font-medium text-[#111827]">
                    <Link to={`/centers/${t.tenant_id}`} className="hover:text-[#0F766E] transition-colors">
                      {t.center_name}
                    </Link>
                  </td>
                  <td className="px-5 py-3.5 font-mono num-display font-medium text-[#0F766E] whitespace-nowrap">
                    +{formatCentavos(t.amount_centavos)}
                  </td>
                  <td className="px-5 py-3.5 font-mono num-display text-[#111827] whitespace-nowrap">
                    {formatCentavos(t.balance_after)}
                  </td>
                  <td className="px-5 py-3.5 text-[#4B5563]">{t.created_by}</td>
                  <td className="px-5 py-3.5 text-right text-xs text-[#6B7280] whitespace-nowrap">
                    {formatDateTime(t.created_at)}
                  </td>
                </tr>
              ))}
              {data.recentTopUps.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-xs text-[#6B7280]">
                    No top-ups recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </motion.section>
    </div>
  );
}
