import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import clsx from "clsx";
import { Printer, ArrowLeft, CheckCircle, Receipt } from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import { formatCentavos, formatDateTime, parsePesosToCentavos } from "../../utils/money";

interface InvoiceDetail {
  id: string;
  invoice_number: string;
  period_start: string;
  period_end: string;
  issued_at: string;
  due_at: string;
  subtotal_centavos: number;
  adjustment_centavos: number;
  total_centavos: number;
  amount_paid_centavos: number;
  status: string;
  center_name_snapshot: string;
  lines: Array<{ description: string; quantity: number; unit_amount_centavos: number; amount_centavos: number }>;
  usage: Array<{ submission_id: string; test_id: string; cec_number: string | null; acceptance_seq: number; amount_centavos: number; accepted_at: string }>;
  payments: Array<{ id: string; amount_centavos: number; method: string; external_reference: string; recorded_by: string; paid_at: string }>;
}

const STATUS_STYLE: Record<string, string> = {
  PAID: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
  OPEN: "bg-amber-50 text-amber-800 border-amber-200/80",
  PAST_DUE: "bg-red-50 text-red-800 border-red-200/80",
  VOID: "bg-slate-100 text-slate-600 border-slate-200",
};

export default function InvoiceDetailPage() {
  const { tenantId = "", invoiceId = "" } = useParams();
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: invoice } = useQuery<InvoiceDetail>({
    queryKey: ["billing-invoice", tenantId, invoiceId],
    queryFn: () =>
      api.get<InvoiceDetail>(`/admin/billing/centers/${tenantId}/invoices/${invoiceId}`).then((r) => r.data),
  });

  const payment = useMutation({
    mutationFn: (amountCentavos: number) =>
      api.post(`/admin/billing/centers/${tenantId}/invoices/${invoiceId}/payments`, {
        amountCentavos,
        method,
        externalReference: reference,
      }),
    onSuccess: () => {
      setAmount("");
      setReference("");
      setError(null);
      qc.invalidateQueries({ queryKey: ["billing-invoice", tenantId, invoiceId] });
      qc.invalidateQueries({ queryKey: ["billing-invoices", tenantId] });
    },
    onError: () =>
      setError("Payment could not be recorded. Check the outstanding amount and unique reference."),
  });

  if (!invoice) {
    return (
      <div className="max-w-7xl mx-auto p-6 text-sm text-slate-400">
        Loading invoice…
      </div>
    );
  }

  const outstanding = invoice.total_centavos - invoice.amount_paid_centavos;
  const submit = () => {
    const centavos = parsePesosToCentavos(amount);
    if (centavos === null || centavos <= 0 || centavos > outstanding || !reference.trim()) {
      setError("Enter an amount up to the outstanding balance and a payment reference.");
      return;
    }
    payment.mutate(centavos);
  };

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-7 space-y-5">
      {/* Top Breadcrumb & Print Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2 text-xs font-medium">
          <Link
            to={`/centers/${tenantId}`}
            className="inline-flex items-center gap-1 text-[#6B7280] hover:text-[#0F766E] transition-colors"
          >
            <ArrowLeft size={14} />
            <span>{invoice.center_name_snapshot || "Center Billing"}</span>
          </Link>
          <span className="text-slate-300">/</span>
          <span className="font-mono text-[#111827]">{invoice.invoice_number}</span>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-white border border-[#E6E8E7] hover:bg-[#F9FAF9] active:scale-[0.98] px-4 py-2 text-[13px] font-medium text-[#111827] shadow-card transition-all cursor-pointer"
        >
          <Printer size={15} className="text-slate-600" />
          <span>Print / Save PDF</span>
        </button>
      </div>

      {/* Editorial 8/4 Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Printable Statement Document (8 cols) */}
        <article className="lg:col-span-8 bg-white rounded-xl border border-slate-200/90 shadow-card overflow-hidden print:border-0 print:shadow-none">
          {/* Statement Header */}
          <div className="p-6 sm:p-7 border-b border-slate-100 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Postpaid Statement
              </p>
              <div className="mt-1 flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xl font-semibold font-mono text-slate-900">
                  {invoice.invoice_number}
                </h2>
                <span
                  className={clsx(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                    STATUS_STYLE[invoice.status] ?? "bg-slate-100 text-slate-700 border-slate-200"
                  )}
                >
                  {invoice.status.replace(/_/g, " ")}
                </span>
              </div>
              <p className="mt-2 text-sm font-medium text-slate-800">
                {invoice.center_name_snapshot}
              </p>
            </div>

            <div className="text-xs text-slate-500 space-y-1 sm:text-right">
              <p>
                Billing Period:{" "}
                <span className="text-slate-800 font-medium">
                  {formatDateTime(invoice.period_start)} – {formatDateTime(invoice.period_end)}
                </span>
              </p>
              <p>
                Due Date:{" "}
                <span className="text-slate-800 font-medium">{formatDateTime(invoice.due_at)}</span>
              </p>
            </div>
          </div>

          {/* 4-Metric Financial Summary Band */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 bg-[#FBFBFA] border-b border-slate-100">
            <SummaryCell label="Subtotal" value={formatCentavos(invoice.subtotal_centavos)} />
            <SummaryCell label="Adjustments" value={formatCentavos(invoice.adjustment_centavos)} />
            <SummaryCell label="Paid" value={formatCentavos(invoice.amount_paid_centavos)} tone="good" />
            <SummaryCell
              label="Outstanding"
              value={formatCentavos(outstanding)}
              tone={outstanding > 0 ? "warn" : "neutral"}
            />
          </div>

          {/* Line Items (when present) */}
          {invoice.lines.length > 0 && (
            <div className="p-6 border-b border-slate-100">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Line Items
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-400">
                      <th className="pb-2">Description</th>
                      <th className="pb-2 text-right">Qty</th>
                      <th className="pb-2 text-right">Unit</th>
                      <th className="pb-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoice.lines.map((line, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 font-medium text-slate-800">{line.description}</td>
                        <td className="py-2.5 text-right font-mono num-display text-slate-600">{line.quantity}</td>
                        <td className="py-2.5 text-right font-mono num-display text-slate-600">
                          {formatCentavos(line.unit_amount_centavos)}
                        </td>
                        <td className="py-2.5 text-right font-mono num-display font-medium text-slate-900">
                          {formatCentavos(line.amount_centavos)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Accepted CEC Usage Table */}
          <div>
            <div className="px-6 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Accepted CEC Usage
              </h3>
              <span className="text-xs text-slate-400 num-display">{invoice.usage.length} items</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left min-w-[520px]">
                <thead>
                  <tr className="bg-slate-50/60 border-b border-slate-100 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    <th className="px-6 py-2.5">Test ID</th>
                    <th className="px-4 py-2.5">CEC Number</th>
                    <th className="px-4 py-2.5">Accepted</th>
                    <th className="px-6 py-2.5 text-right">Charge</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoice.usage.map((usage) => (
                    <tr key={`${usage.submission_id}-${usage.acceptance_seq}`} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900">{usage.test_id}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{usage.cec_number ?? "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(usage.accepted_at)}</td>
                      <td className="px-6 py-3 text-right font-mono num-display font-medium text-slate-800">
                        {formatCentavos(usage.amount_centavos)}
                      </td>
                    </tr>
                  ))}
                  {invoice.usage.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 text-center text-xs text-slate-400">
                        No usage entries attached to this statement.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </article>

        {/* Right: Sticky Settlement & Payment History (4 cols) */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20 print:hidden">
          {outstanding > 0 && invoice.status !== "VOID" && (
            <section className="bg-white rounded-xl border border-slate-200/90 shadow-card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <CheckCircle size={17} className="text-[#0F766E]" />
                <h3 className="text-sm font-semibold text-slate-900">Record Payment</h3>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Amount (₱)
                  </label>
                  <input
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={(outstanding / 100).toFixed(2)}
                    className="w-full h-9 rounded-lg border border-slate-200 bg-[#FBFBFA] px-3 text-sm font-mono text-slate-900 focus:bg-white focus:border-[#0F766E] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-200 bg-[#FBFBFA] px-3 text-xs font-medium text-slate-800 focus:bg-white focus:border-[#0F766E] outline-none"
                  >
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CASH">Cash</option>
                    <option value="CHECK">Check</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    External Reference
                  </label>
                  <input
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="e.g. BDO-REF-88412"
                    className="w-full h-9 rounded-lg border border-slate-200 bg-[#FBFBFA] px-3 text-sm font-mono text-slate-900 focus:bg-white focus:border-[#0F766E] outline-none"
                  />
                </div>
                {error && <p className="text-xs font-medium text-red-600">{error}</p>}
                <button
                  type="button"
                  onClick={submit}
                  disabled={payment.isPending}
                  className="w-full h-9 rounded-lg bg-[#0F766E] hover:bg-[#115E59] active:scale-[0.98] disabled:opacity-50 text-white text-xs font-medium shadow-sm transition-all cursor-pointer"
                >
                  {payment.isPending ? "Recording…" : "Record Payment"}
                </button>
              </div>
            </section>
          )}

          <section className="bg-white rounded-xl border border-slate-200/90 shadow-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Receipt size={15} className="text-slate-400" />
                <span>Payment History</span>
              </h3>
              <span className="text-xs text-slate-400 num-display">{invoice.payments.length}</span>
            </div>
            <div className="divide-y divide-slate-100">
              {invoice.payments.map((row) => (
                <div key={row.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900">{row.method.replace(/_/g, " ")}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">{row.external_reference}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {formatDateTime(row.paid_at)} · {row.recorded_by}
                    </p>
                  </div>
                  <span className="text-xs font-semibold font-mono num-display text-emerald-700 whitespace-nowrap">
                    {formatCentavos(row.amount_centavos)}
                  </span>
                </div>
              ))}
              {invoice.payments.length === 0 && (
                <p className="px-5 py-8 text-center text-xs text-slate-400">
                  No payments recorded yet.
                </p>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function SummaryCell({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "good" | "warn";
}) {
  return (
    <div className="px-5 py-4">
      <p className="text-[11px] font-medium text-slate-400">{label}</p>
      <p
        className={clsx(
          "mt-1 text-base font-semibold font-mono num-display",
          tone === "good" ? "text-emerald-700" : tone === "warn" ? "text-amber-700" : "text-slate-900"
        )}
      >
        {value}
      </p>
    </div>
  );
}
