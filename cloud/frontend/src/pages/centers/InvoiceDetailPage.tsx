import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Printer, ArrowLeft, CheckCircle } from "@phosphor-icons/react";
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
      <div className="max-w-5xl mx-auto p-6 text-sm font-semibold text-slate-400">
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
    <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Link
            to={`/centers/${tenantId}`}
            className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800"
          >
            <ArrowLeft size={15} weight="bold" />
            <span>Center billing</span>
          </Link>
          <span className="text-slate-400">/</span>
          <span className="font-mono text-slate-700">{invoice.invoice_number}</span>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 px-3.5 py-2 text-xs font-extrabold text-slate-700 shadow-card transition-colors"
        >
          <Printer size={15} weight="bold" className="text-emerald-600" />
          <span>Print / save PDF</span>
        </button>
      </div>

      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 grid grid-cols-2 md:grid-cols-4 gap-4">
        <Metric label="Status" value={invoice.status} />
        <Metric label="Total" value={formatCentavos(invoice.total_centavos)} />
        <Metric label="Paid" value={formatCentavos(invoice.amount_paid_centavos)} />
        <Metric label="Outstanding" value={formatCentavos(outstanding)} />
        <p className="col-span-2 md:col-span-4 pt-3 border-t border-slate-100 text-xs font-semibold text-slate-500">
          Period {formatDateTime(invoice.period_start)} to {formatDateTime(invoice.period_end)} · due{" "}
          {formatDateTime(invoice.due_at)}
        </p>
      </section>

      {outstanding > 0 && invoice.status !== "VOID" && (
        <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
          <h2 className="font-black text-sm text-slate-800 flex items-center gap-2">
            <CheckCircle size={17} weight="fill" className="text-emerald-600" />
            <span>Record settlement</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <label className="lg:col-span-3 text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Amount (₱)
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 block w-full border border-slate-300 bg-slate-50/70 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <label className="lg:col-span-3 text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Method
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="mt-1 block w-full border border-slate-300 bg-slate-50/70 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-800 focus:bg-white focus:border-emerald-500 focus:outline-none"
              >
                <option>BANK_TRANSFER</option>
                <option>CASH</option>
                <option>CHECK</option>
                <option>OTHER</option>
              </select>
            </label>
            <label className="lg:col-span-4 text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Reference
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="mt-1 block w-full border border-slate-300 bg-slate-50/70 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <button
              type="button"
              onClick={submit}
              disabled={payment.isPending}
              className="lg:col-span-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl px-4 py-2.5 text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
            >
              Record
            </button>
          </div>
          {error && <p className="text-xs font-bold text-red-600">{error}</p>}
        </section>
      )}

      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
        <h2 className="font-black text-sm text-slate-800 px-5 py-3.5 border-b border-slate-100 bg-slate-50/60">
          Accepted CEC detail
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[540px]">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200/80 text-left text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Test</th>
                <th className="px-4 py-3">CEC</th>
                <th className="px-4 py-3">Accepted</th>
                <th className="px-5 py-3 text-right">Charge</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.usage.map((usage) => (
                <tr key={`${usage.submission_id}-${usage.acceptance_seq}`} className="hover:bg-slate-50/80">
                  <td className="px-5 py-3 font-mono text-xs font-bold text-slate-900">{usage.test_id}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{usage.cec_number ?? "—"}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(usage.accepted_at)}</td>
                  <td className="px-5 py-3 text-right font-mono font-bold text-slate-800 num-display">
                    {formatCentavos(usage.amount_centavos)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
        <h2 className="font-black text-sm text-slate-800 px-5 py-3.5 border-b border-slate-100 bg-slate-50/60">
          Payment history
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[540px]">
            <tbody className="divide-y divide-slate-100">
              {invoice.payments.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/80">
                  <td className="px-5 py-3 font-bold text-slate-800">{row.method}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.external_reference}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{row.recorded_by}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(row.paid_at)}</td>
                  <td className="px-5 py-3 text-right font-mono font-black text-emerald-700 num-display">
                    {formatCentavos(row.amount_centavos)}
                  </td>
                </tr>
              ))}
              {invoice.payments.length === 0 && (
                <tr>
                  <td className="p-8 text-center text-slate-400 text-xs font-semibold">
                    No payments recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="text-lg font-black text-slate-900 num-display mt-1">{value}</p>
    </div>
  );
}
