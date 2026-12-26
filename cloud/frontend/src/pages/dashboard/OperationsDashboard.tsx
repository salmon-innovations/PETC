import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { motion } from "framer-motion";
import {
  CloudArrowUp,
  Wallet,
  Receipt,
  WarningCircle,
  Warning,
  ArrowRight,
  ClockCountdown,
  QrCode,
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

const STATE_META: Record<string, { pill: string; dot: string; bar: string }> = {
  ACCEPTED:          { pill: "bg-emerald-50 text-emerald-800 border-emerald-200/80", dot: "bg-emerald-500", bar: "bg-emerald-500" },
  PASSED:            { pill: "bg-emerald-50 text-emerald-800 border-emerald-200/80", dot: "bg-emerald-500", bar: "bg-emerald-500" },
  PENDING:           { pill: "bg-sky-50 text-sky-800 border-sky-200/80",             dot: "bg-sky-500",     bar: "bg-sky-500" },
  IN_FLIGHT:         { pill: "bg-sky-50 text-sky-800 border-sky-200/80",             dot: "bg-sky-500",     bar: "bg-sky-500" },
  RECONCILING:       { pill: "bg-violet-50 text-violet-800 border-violet-200/80",    dot: "bg-violet-500",  bar: "bg-violet-500" },
  DEFERRED:          { pill: "bg-amber-50 text-amber-800 border-amber-200/80",       dot: "bg-amber-500",   bar: "bg-amber-400" },
  BLOCKED:           { pill: "bg-amber-50 text-amber-800 border-amber-200/80",       dot: "bg-amber-500",   bar: "bg-amber-500" },
  REJECTED:          { pill: "bg-red-50 text-red-800 border-red-200/80",             dot: "bg-red-500",     bar: "bg-red-500" },
  FAILED_EVALUATION: { pill: "bg-red-50 text-red-800 border-red-200/80",             dot: "bg-red-500",     bar: "bg-red-500" },
  ACTION_REQUIRED:   { pill: "bg-red-50 text-red-800 border-red-200/80",             dot: "bg-red-500",     bar: "bg-red-500" },
  AUTH_BLOCKED:      { pill: "bg-red-50 text-red-900 border-red-200",                dot: "bg-red-600",     bar: "bg-red-600" },
  DEAD:              { pill: "bg-slate-100 text-slate-700 border-slate-200",         dot: "bg-slate-400",   bar: "bg-slate-400" },
};

function KpiCard({
  label,
  value,
  subtext,
  tone = "neutral",
  Icon,
  delay = 0,
}: {
  label: string;
  value: string;
  subtext: string;
  tone?: "neutral" | "warn" | "bad" | "good";
  Icon: typeof CloudArrowUp;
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
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <Icon
          size={17}
          className={clsx(
            tone === "bad"
              ? "text-red-500"
              : tone === "warn"
                ? "text-amber-500"
                : tone === "good"
                  ? "text-[#0F766E]"
                  : "text-slate-400"
          )}
        />
      </div>
      <p
        className={clsx(
          "mt-2.5 text-2xl font-semibold num-display tracking-tight truncate",
          tone === "bad"
            ? "text-red-600"
            : tone === "warn"
              ? "text-amber-700"
              : "text-slate-900"
        )}
      >
        {value}
      </p>
      <p className="mt-1.5 text-xs text-slate-500 truncate">{subtext}</p>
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
      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-white border border-slate-200/80 p-5 overflow-hidden relative">
              <div className="h-3 w-24 bg-slate-200/70 rounded mb-4" />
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
  const acceptanceRate =
    data.submissionsToday > 0
      ? `${((data.acceptedToday / data.submissionsToday) * 100).toFixed(1)}% accepted`
      : "No uploads yet today";
  const stranded = data.centersNeedingAttention.filter((c) => c.belowDebtFloor);
  const stateEntries = Object.entries(data.submissionStates).sort((a, b) => b[1] - a[1]);
  const totalStateCount = stateEntries.reduce((sum, [, count]) => sum + count, 0);

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-7 space-y-6">
      {/* Page Intro */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#111827] tracking-tight leading-tight">
            Operations Overview
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Live filing queue, prepaid wallet float, and postpaid receivables · auto-refreshes every 15s
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#6B7280]">
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-[#E6E8E7] px-3.5 py-2 shadow-card">
            <ClockCountdown size={14} className="text-slate-400" />
            <span>Uninvoiced:</span>
            <strong className="font-semibold text-[#111827] num-display">
              {formatCentavos(data.uninvoicedPostpaidCentavos)}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-[#E6E8E7] px-3.5 py-2 shadow-card">
            <QrCode size={14} className="text-slate-400" />
            <span>Pending QR:</span>
            <strong className="font-semibold text-[#111827] num-display">
              {data.pendingPayMongoTopups}
            </strong>
          </span>
        </div>
      </div>

      {/* Critical Alerts */}
      {stranded.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50/80 p-4">
          <div className="flex items-start gap-3">
            <Warning size={20} weight="fill" className="text-red-600 flex-shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-red-900">
                {stranded.length} center{stranded.length > 1 ? "s are" : " is"} past the debt floor
              </p>
              <p className="mt-1 text-xs text-red-800 leading-relaxed">
                Held submissions for these centers will not be auto-released until balance is restored.
              </p>
              <ul className="mt-2 space-y-1">
                {stranded.map((c) => (
                  <li key={c.tenant_id} className="text-xs text-red-900 flex flex-wrap items-center gap-1.5">
                    <Link to={`/centers/${c.tenant_id}`} className="font-semibold underline hover:text-red-700">
                      {c.name}
                    </Link>
                    <span>— {formatCentavos(c.balance_centavos)} ({c.blocked_count} held)</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {data.failedPaymentWebhooks > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm font-medium text-red-800 flex items-center gap-2.5">
          <WarningCircle size={18} weight="fill" className="text-red-600 flex-shrink-0" />
          <span>{data.failedPaymentWebhooks} PayMongo webhook event(s) require reconciliation.</span>
        </div>
      )}

      {data.graceReleasedCount > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900 flex items-start gap-2.5">
          <Info size={18} weight="fill" className="text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">
              {data.graceReleasedCount} submission{data.graceReleasedCount > 1 ? "s" : ""} force-released on grace.
            </span>{" "}
            <span className="text-xs text-amber-800">
              Filed to LTMS to preserve compliance; negative balances recover automatically on the next top-up.
            </span>
          </div>
        </div>
      )}

      {/* 4 High-Signal KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Submissions Today"
          value={data.submissionsToday.toLocaleString()}
          subtext={`${data.acceptedToday.toLocaleString()} accepted · ${acceptanceRate}`}
          tone="good"
          Icon={CloudArrowUp}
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
              ? `${formatCentavos(data.pastDueReceivablesCentavos)} past due (${data.pastDueInvoiceCount})`
              : "No past-due statements"
          }
          tone={data.pastDueInvoiceCount > 0 ? "bad" : "neutral"}
          Icon={Receipt}
          delay={0.06}
        />
        <KpiCard
          label="Queue Attention"
          value={String(queueAttention)}
          subtext={`${blocked} blocked for funds · ${deferred} deferred`}
          tone={queueAttention > 0 ? "warn" : "neutral"}
          Icon={WarningCircle}
          delay={0.09}
        />
      </div>

      {/* Middle 8/4 Asymmetric Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Submission States (8 cols) */}
        <div className="lg:col-span-7 xl:col-span-8 bg-white rounded-xl border border-slate-200/90 shadow-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Submission States</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Current distribution across the LTMS filing pipeline
                </p>
              </div>
              <Link
                to="/submissions"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:text-[#115E59]"
              >
                <span>Open queue</span>
                <ArrowRight size={13} />
              </Link>
            </div>

            {/* Segmented Proportion Bar */}
            {totalStateCount > 0 && (
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex gap-0.5 mb-5">
                {stateEntries.map(([state, count]) => {
                  const pct = (count / totalStateCount) * 100;
                  const meta = STATE_META[state] ?? { bar: "bg-slate-400" };
                  return (
                    <div
                      key={state}
                      style={{ width: `${Math.max(pct, 1.5)}%` }}
                      title={`${state}: ${count}`}
                      className={clsx("h-full transition-all", meta.bar)}
                    />
                  );
                })}
              </div>
            )}

            {stateEntries.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No submissions recorded yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {stateEntries.map(([state, count]) => {
                  const meta = STATE_META[state] ?? {
                    pill: "bg-slate-100 text-slate-700 border-slate-200",
                    dot: "bg-slate-400",
                  };
                  return (
                    <Link
                      key={state}
                      to={`/submissions?state=${state}`}
                      className={clsx(
                        "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium hover:opacity-90 active:scale-[0.98] transition-all",
                        meta.pill
                      )}
                    >
                      <span className={clsx("w-1.5 h-1.5 rounded-full", meta.dot)} />
                      <span>{state.replace(/_/g, " ")}</span>
                      <span className="font-mono num-display font-semibold">{count}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Centers Needing Attention (4 cols) */}
        <div className="lg:col-span-5 xl:col-span-4 bg-white rounded-xl border border-slate-200/90 shadow-card overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Centers Needing Attention</h3>
            <span className="text-xs font-medium text-slate-500 num-display">
              {data.centersNeedingAttention.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {data.centersNeedingAttention.map((c) => (
              <Link
                key={c.tenant_id}
                to={`/centers/${c.tenant_id}`}
                className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors group"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-slate-900 group-hover:text-[#0F766E] truncate transition-colors">
                    {c.name}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5">
                    {c.belowDebtFloor && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200/80 px-2 py-0.5 text-[11px] font-medium text-red-700">
                        Below floor
                      </span>
                    )}
                    {c.blocked_count > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200/80 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        {c.blocked_count} held
                      </span>
                    )}
                  </div>
                </div>
                <span
                  className={clsx(
                    "text-[13px] font-semibold font-mono num-display whitespace-nowrap",
                    c.negative ? "text-red-600" : "text-amber-700"
                  )}
                >
                  {formatCentavos(c.balance_centavos)}
                </span>
              </Link>
            ))}
            {data.centersNeedingAttention.length === 0 && (
              <p className="px-5 py-10 text-center text-xs text-slate-400">
                All centers are funded and healthy.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Full-Width Table: Recent Wallet Top-Ups */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Recent Wallet Top-Ups</h3>
            <p className="text-xs text-slate-500 mt-0.5">Latest prepaid credits across all centers</p>
          </div>
          <Link
            to="/centers"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:text-[#115E59]"
          >
            <span>All centers</span>
            <ArrowRight size={13} />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Center</th>
                <th className="px-5 py-3 text-right">Amount</th>
                <th className="px-5 py-3 text-right">Balance After</th>
                <th className="px-5 py-3">Recorded By</th>
                <th className="px-5 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {data.recentTopUps.map((t, i) => (
                <tr key={i} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-5 py-3.5 font-medium text-slate-900">
                    <Link to={`/centers/${t.tenant_id}`} className="hover:text-[#0F766E] transition-colors">
                      {t.center_name}
                    </Link>
                    {t.note && <span className="block text-xs text-slate-400 font-normal mt-0.5">{t.note}</span>}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono num-display font-semibold text-emerald-700 whitespace-nowrap">
                    +{formatCentavos(t.amount_centavos)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono num-display text-slate-600 whitespace-nowrap">
                    {formatCentavos(t.balance_after)}
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">{t.created_by}</td>
                  <td className="px-5 py-3.5 text-right text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(t.created_at)}
                  </td>
                </tr>
              ))}
              {data.recentTopUps.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-xs text-slate-400">
                    No top-ups recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
