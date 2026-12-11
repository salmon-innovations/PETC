import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { motion } from "framer-motion";
import {
  CloudArrowUp,
  CheckCircle,
  PauseCircle,
  Wallet,
  Receipt,
  ClockCountdown,
  WarningCircle,
  QrCode,
  Warning,
  Buildings,
  ArrowUpRight,
  Pulse,
  Sparkle,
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

function Stat({
  label,
  value,
  tone,
  Icon,
  delay = 0,
}: {
  label: string;
  value: string;
  tone?: "warn" | "bad" | "good";
  Icon: typeof CloudArrowUp;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay }}
      whileHover={{ y: -3 }}
      className={clsx(
        "group bg-white rounded-2xl border p-4 sm:p-5 shadow-card hover:shadow-card-lg transition-all",
        tone === "bad"
          ? "border-red-200/90 hover:border-red-300"
          : tone === "warn"
            ? "border-amber-200/90 hover:border-amber-300"
            : "border-slate-200/90 hover:border-emerald-300/80"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider leading-tight">
          {label}
        </p>
        <div
          className={clsx(
            "w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 border transition-colors",
            tone === "bad"
              ? "bg-red-50 border-red-200 text-red-600"
              : tone === "warn"
                ? "bg-amber-50 border-amber-200 text-amber-600"
                : tone === "good"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-600"
                  : "bg-slate-50 border-slate-200 text-slate-600 group-hover:bg-emerald-50 group-hover:border-emerald-200 group-hover:text-emerald-600"
          )}
        >
          <Icon size={18} weight="fill" />
        </div>
      </div>
      <p
        className={clsx(
          "mt-3 text-xl sm:text-2xl font-black num-display tracking-tight truncate",
          tone === "bad"
            ? "text-red-600"
            : tone === "warn"
              ? "text-amber-600"
              : tone === "good"
                ? "text-emerald-700"
                : "text-slate-900"
        )}
      >
        {value}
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
      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200/80 p-5 overflow-hidden relative">
              <div className="h-3 w-24 bg-slate-200 rounded mb-4" />
              <div className="h-7 w-32 bg-slate-200/80 rounded" />
              <div className="absolute inset-0 shimmer-bg pointer-events-none" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const blocked = data.submissionStates.BLOCKED ?? 0;
  const stranded = data.centersNeedingAttention.filter((c) => c.belowDebtFloor);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Top Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Operations</h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
            Live telemetry refreshes automatically every 15 seconds
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl bg-white border border-slate-200/90 px-3.5 py-2 text-xs font-bold text-slate-700 shadow-card">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
          <Pulse size={15} weight="bold" className="text-emerald-600" />
          <span>Live Feed Active</span>
        </div>
      </div>

      {/* Debt Floor Critical Alert */}
      {stranded.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border-2 border-red-200 bg-red-50/90 p-4 sm:p-5 shadow-card"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-100 border border-red-200 flex items-center justify-center text-red-600 flex-shrink-0">
              <Warning size={22} weight="fill" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-black text-red-900">
                {stranded.length} center{stranded.length > 1 ? "s are" : " is"} past the debt floor
              </p>
              <p className="mt-1 text-xs text-red-800 leading-relaxed">
                Held submissions for these centers will not be auto-released. Performed tests are not
                reaching LTMS until the balance is restored.
              </p>
              <ul className="mt-2.5 space-y-1">
                {stranded.map((c) => (
                  <li key={c.tenant_id} className="text-xs font-semibold text-red-900 flex flex-wrap items-center gap-1.5">
                    <Link to={`/centers/${c.tenant_id}`} className="underline font-black hover:text-red-700">
                      {c.name}
                    </Link>
                    <span>— {formatCentavos(c.balance_centavos)}, {c.blocked_count} held</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </motion.div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Uploads today" value={String(data.submissionsToday)} Icon={CloudArrowUp} delay={0.02} />
        <Stat label="Accepted today" value={String(data.acceptedToday)} tone="good" Icon={CheckCircle} delay={0.05} />
        <Stat
          label="Held for funds"
          value={String(blocked)}
          tone={blocked > 0 ? "warn" : undefined}
          Icon={PauseCircle}
          delay={0.08}
        />
        <Stat label="Total float" value={formatCentavos(data.totalFloatCentavos)} Icon={Wallet} delay={0.11} />
      </div>

      {/* Billing & Receivables KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Open receivables" value={formatCentavos(data.openReceivablesCentavos)} Icon={Receipt} delay={0.14} />
        <Stat label="Uninvoiced postpaid" value={formatCentavos(data.uninvoicedPostpaidCentavos)} Icon={ClockCountdown} delay={0.17} />
        <Stat
          label="Past due"
          value={formatCentavos(data.pastDueReceivablesCentavos)}
          tone={data.pastDueInvoiceCount > 0 ? "bad" : undefined}
          Icon={WarningCircle}
          delay={0.2}
        />
        <Stat
          label="Pending QR payments"
          value={String(data.pendingPayMongoTopups)}
          tone={data.failedPaymentWebhooks > 0 ? "warn" : undefined}
          Icon={QrCode}
          delay={0.23}
        />
      </div>

      {data.failedPaymentWebhooks > 0 && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800 flex items-center gap-2.5 shadow-card">
          <WarningCircle size={20} weight="fill" className="text-red-600 flex-shrink-0" />
          <span>{data.failedPaymentWebhooks} PayMongo webhook event(s) require reconciliation.</span>
        </div>
      )}

      {data.graceReleasedCount > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5 shadow-card flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 flex-shrink-0">
            <Sparkle size={18} weight="fill" />
          </div>
          <div>
            <p className="text-sm font-black text-amber-900">
              {data.graceReleasedCount} submission{data.graceReleasedCount > 1 ? "s" : ""} force-released on grace
            </p>
            <p className="mt-1 text-xs text-amber-800 leading-relaxed">
              Filed to LTMS despite insufficient funds to keep the center compliant. The balance went
              negative and is recovered on the next top-up.
            </p>
          </div>
        </div>
      )}

      {/* Submission states */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.25 }}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5"
      >
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <h2 className="font-black text-sm text-slate-800 tracking-tight">Submission states</h2>
          <Link
            to="/submissions"
            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800"
          >
            <span>View queue</span>
            <ArrowUpRight size={14} weight="bold" />
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(data.submissionStates).length === 0 && (
            <span className="text-xs font-medium text-slate-400">No submissions yet.</span>
          )}
          {Object.entries(data.submissionStates).map(([state, count]) => (
            <Link
              key={state}
              to={`/submissions?state=${state}`}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold hover:scale-[1.03] active:scale-[0.98] transition-transform",
                STATE_STYLES[state] ?? "bg-slate-100 text-slate-700 border-slate-200"
              )}
            >
              <span>{state}</span>
              <span className="font-mono num-display opacity-80">· {count}</span>
            </Link>
          ))}
        </div>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Centers needing attention */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.3 }}
          className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
            <h2 className="font-black text-sm text-slate-800 flex items-center gap-2">
              <Buildings size={16} weight="fill" className="text-amber-600" />
              <span>Centers needing attention</span>
            </h2>
            <span className="text-xs font-bold text-slate-500">
              {data.centersNeedingAttention.length} total
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {data.centersNeedingAttention.map((c) => (
                  <tr key={c.tenant_id} className="hover:bg-slate-50/90 transition-colors">
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/centers/${c.tenant_id}`}
                        className="font-bold text-slate-900 hover:text-emerald-700 transition-colors"
                      >
                        {c.name}
                      </Link>
                      {c.blocked_count > 0 && (
                        <span className="ml-2 inline-flex items-center rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          {c.blocked_count} held
                        </span>
                      )}
                    </td>
                    <td
                      className={clsx(
                        "px-5 py-3.5 text-right font-black font-mono num-display whitespace-nowrap",
                        c.negative ? "text-red-600" : "text-amber-600"
                      )}
                    >
                      {formatCentavos(c.balance_centavos)}
                    </td>
                  </tr>
                ))}
                {data.centersNeedingAttention.length === 0 && (
                  <tr>
                    <td className="px-5 py-10 text-center text-slate-400 text-xs font-semibold">
                      All centers funded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </motion.div>

        {/* Recent top-ups */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.34 }}
          className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
            <h2 className="font-black text-sm text-slate-800 flex items-center gap-2">
              <Wallet size={16} weight="fill" className="text-emerald-600" />
              <span>Recent top-ups</span>
            </h2>
            <span className="text-xs font-bold text-slate-500">Latest credits</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {data.recentTopUps.map((t, i) => (
                  <tr key={i} className="hover:bg-slate-50/90 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-900">{t.center_name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {formatDateTime(t.created_at)} · {t.created_by}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-black font-mono num-display text-emerald-700 whitespace-nowrap">
                      +{formatCentavos(t.amount_centavos)}
                    </td>
                  </tr>
                ))}
                {data.recentTopUps.length === 0 && (
                  <tr>
                    <td className="px-5 py-10 text-center text-slate-400 text-xs font-semibold">
                      No top-ups recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
