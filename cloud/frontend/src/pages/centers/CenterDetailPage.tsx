import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import clsx from "clsx";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Wallet,
  Key,
  Check,
  Copy,
  Receipt,
  CreditCard,
  PlusCircle,
  DownloadSimple,
  LockKeyOpen,
} from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import { formatCentavos, formatDateTime, parsePesosToCentavos } from "../../utils/money";
import CenterOnboardingPanel from "./CenterOnboardingPanel";
import { type LaneCredential, laneCommissioningFile } from "./laneCommissioning";

interface CenterSummary {
  id: string;
  slug: string;
  name: string;
}

interface WalletDetail {
  tenantId: string;
  balanceCentavos: number;
  derivedBalanceCentavos: number;
  balanceMatches: boolean;
  low: boolean;
  negative: boolean;
  blockedCount: number;
  chargePerUploadCentavos: number;
  chargeOverrideCentavos: number | null;
  defaultChargePerUploadCentavos: number;
}

interface LedgerEntry {
  id: number;
  entry_type: string;
  amount_centavos: number;
  balance_after: number;
  submission_id: string | null;
  acceptance_seq: number | null;
  created_by: string | null;
  note: string | null;
  provider: string | null;
  external_reference: string | null;
  created_at: string;
}

interface Lane {
  id: string;
  laneNumber: number;
  active: boolean;
  dailyUploadLimit: number;
  createdAt: string;
  updatedAt: string;
  today: {
    businessDate: string;
    accepted: number;
    reserved: number;
    limit: number;
    remaining: number;
  };
  credentialId?: string | null;
  credentialLastUsedAt?: string | null;
}

interface LaneCredentialResponse {
  id: string;
  rawKey: string;
  centerSlug?: string;
  laneNumber?: number;
}

interface UnlockKeyResponse {
  unlockKey: string;
  expiresAt: string;
}

interface BillingProfile {
  mode: "PREPAID" | "POSTPAID";
  revision: number;
  timezone: string;
  paymentTermsDays: number;
  creditLimitCentavos: number | null;
}

interface BillingInvoice {
  id: string;
  invoice_number: string;
  period_start: string;
  period_end: string;
  due_at: string;
  total_centavos: number;
  amount_paid_centavos: number;
  status: string;
}

interface UnbilledUsage {
  id: string;
  test_id: string;
  cec_number: string | null;
  amount_centavos: number;
  accepted_at: string;
}

const TYPE_STYLES: Record<string, string> = {
  TOPUP: "text-emerald-700",
  CHARGE: "text-red-600",
  ADJUSTMENT: "text-sky-700",
};

export default function CenterDetailPage() {
  const { tenantId = "" } = useParams();
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [useDefaultCharge, setUseDefaultCharge] = useState(true);
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeInitialized, setChargeInitialized] = useState(false);
  const [chargeError, setChargeError] = useState<string | null>(null);
  const [billingMode, setBillingMode] = useState<"PREPAID" | "POSTPAID">("PREPAID");
  const [paymentTermsDays, setPaymentTermsDays] = useState("7");
  const [billingError, setBillingError] = useState<string | null>(null);

  const { data: centers = [] } = useQuery<CenterSummary[]>({
    queryKey: ["centers"],
    queryFn: () => api.get<CenterSummary[]>("/tenants").then((r) => r.data),
  });
  const currentCenter = centers.find((c) => c.id === tenantId);

  const { data: lanes = [], isPending: lanesLoading, isError: lanesError } = useQuery<Lane[]>({
    queryKey: ["lanes", tenantId],
    queryFn: () => api.get<Lane[]>(`/tenants/${tenantId}/lanes`).then((r) => r.data),
    refetchInterval: 15_000,
  });

  const { data: wallet } = useQuery<WalletDetail>({
    queryKey: ["wallet", tenantId],
    queryFn: () => api.get<WalletDetail>(`/wallet/centers/${tenantId}`).then((r) => r.data),
    refetchInterval: 15_000,
  });

  const { data: ledger = [] } = useQuery<LedgerEntry[]>({
    queryKey: ["ledger", tenantId],
    queryFn: () => api.get<LedgerEntry[]>(`/wallet/centers/${tenantId}/ledger?limit=100`).then((r) => r.data),
  });

  const { data: profile } = useQuery<BillingProfile>({
    queryKey: ["billing-profile", tenantId],
    queryFn: () => api.get<BillingProfile>(`/admin/billing/centers/${tenantId}/profile`).then((r) => r.data),
  });

  const { data: invoices = [] } = useQuery<BillingInvoice[]>({
    queryKey: ["billing-invoices", tenantId],
    queryFn: () => api.get<BillingInvoice[]>(`/admin/billing/centers/${tenantId}/invoices`).then((r) => r.data),
    enabled: profile?.mode === "POSTPAID",
  });

  const { data: unbilledUsage = [] } = useQuery<UnbilledUsage[]>({
    queryKey: ["billing-usage", tenantId],
    queryFn: () => api.get<UnbilledUsage[]>(`/admin/billing/centers/${tenantId}/usage`).then((r) => r.data),
    enabled: profile?.mode === "POSTPAID",
  });

  useEffect(() => {
    if (!profile) return;
    setBillingMode(profile.mode);
    setPaymentTermsDays(String(profile.paymentTermsDays));
  }, [profile]);

  const updateBilling = useMutation({
    mutationFn: () =>
      api.put<BillingProfile>(`/admin/billing/centers/${tenantId}/profile`, {
        mode: billingMode,
        paymentTermsDays: Number(paymentTermsDays),
        creditLimitCentavos: profile?.creditLimitCentavos ?? null,
      }).then((r) => r.data),
    onSuccess: (updated) => {
      qc.setQueryData(["billing-profile", tenantId], updated);
      setBillingError(null);
      qc.invalidateQueries({ queryKey: ["billing-invoices", tenantId] });
    },
    onError: () => setBillingError("Could not change the billing plan. Resolve blocked prepaid submissions first."),
  });

  useEffect(() => {
    if (!wallet || chargeInitialized) return;
    setUseDefaultCharge(wallet.chargeOverrideCentavos === null);
    setChargeAmount(
      wallet.chargeOverrideCentavos === null
        ? ""
        : String(wallet.chargeOverrideCentavos / 100),
    );
    setChargeInitialized(true);
  }, [chargeInitialized, wallet]);

  const updateCharge = useMutation({
    mutationFn: (chargeOverrideCentavos: number | null) =>
      api.put<WalletDetail>(`/wallet/centers/${tenantId}/cec-charge`, {
        chargeOverrideCentavos,
      }).then((response) => response.data),
    onSuccess: (updated) => {
      setUseDefaultCharge(updated.chargeOverrideCentavos === null);
      setChargeAmount(
        updated.chargeOverrideCentavos === null
          ? ""
          : String(updated.chargeOverrideCentavos / 100),
      );
      setChargeError(null);
      qc.setQueryData(["wallet", tenantId], updated);
      qc.invalidateQueries({ queryKey: ["wallet-centers"] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: () => setChargeError("Unable to update the center's CEC price."),
  });

  const topUp = useMutation({
    mutationFn: (body: { amountCentavos: number; reference: string }) =>
      api.post(`/wallet/centers/${tenantId}/topup`, body).then((r) => r.data),
    onSuccess: () => {
      setAmount("");
      setReference("");
      setError(null);
      qc.invalidateQueries({ queryKey: ["wallet", tenantId] });
      qc.invalidateQueries({ queryKey: ["ledger", tenantId] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: () => setError("Top-up failed. Check the amount and try again."),
  });

  const submit = () => {
    const centavos = parsePesosToCentavos(amount);
    if (centavos === null || centavos <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    topUp.mutate({ amountCentavos: centavos, reference });
  };

  const saveCharge = () => {
    if (useDefaultCharge) {
      updateCharge.mutate(null);
      return;
    }
    const centavos = parsePesosToCentavos(chargeAmount);
    if (centavos === null || centavos < 0) {
      setChargeError("Enter a valid price of zero or greater.");
      return;
    }
    updateCharge.mutate(centavos);
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Link to="/centers" className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800">
            <ArrowLeft size={15} weight="bold" />
            <span>Centers</span>
          </Link>
          <span className="text-slate-400">/</span>
          <span className="text-slate-900 font-black">
            {currentCenter?.name ?? "Center Management"}
          </span>
          {currentCenter?.slug && (
            <span className="font-mono text-xs font-bold text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-lg">
              {currentCenter.slug}
            </span>
          )}
        </div>
      </div>

      {/* Billing Contact & LTMS Setup (Matched with main branch) */}
      <CenterOnboardingPanel tenantId={tenantId} />

      {/* Billing plan */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 flex-shrink-0">
            <CreditCard size={18} weight="fill" />
          </div>
          <div>
            <h2 className="font-black text-sm text-slate-800">Billing plan</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Prepaid uses the wallet and QR reloads. Postpaid accrues accepted CECs into semi-monthly statements.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
            Plan
            <select
              value={billingMode}
              onChange={(e) => setBillingMode(e.target.value as "PREPAID" | "POSTPAID")}
              className="block mt-1 border border-slate-300 bg-slate-50/70 rounded-xl px-3.5 py-2 text-sm font-bold text-slate-800 focus:bg-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="PREPAID">Prepaid</option>
              <option value="POSTPAID">Postpaid</option>
            </select>
          </label>
          <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
            Payment terms (days)
            <input
              value={paymentTermsDays}
              onChange={(e) => setPaymentTermsDays(e.target.value)}
              type="number"
              min="0"
              max="365"
              className="block mt-1 border border-slate-300 bg-slate-50/70 rounded-xl px-3.5 py-2 text-sm font-bold text-slate-900 w-32 focus:bg-white focus:border-emerald-500 focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => updateBilling.mutate()}
            disabled={updateBilling.isPending || !profile}
            className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-5 py-2.5 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
          >
            {updateBilling.isPending ? "Saving…" : "Save plan"}
          </button>
        </div>
        {billingError && <p className="text-xs font-bold text-red-600">{billingError}</p>}
      </div>

      {/* Lanes, Commissioning Files & Hardware Unlock Keys */}
      <LaneManagement
        tenantId={tenantId}
        centerSlug={currentCenter?.slug ?? tenantId}
        lanes={lanes}
        loading={lanesLoading}
        error={lanesError}
      />

      {/* Balance */}
      <div id="wallet" className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
            {profile?.mode === "POSTPAID" ? "Legacy prepaid balance" : "Wallet Balance"}
          </p>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <Wallet size={18} weight="fill" />
          </div>
        </div>
        <p
          className={clsx(
            "mt-2 text-3xl sm:text-4xl font-black font-mono num-display tracking-tight",
            wallet?.negative ? "text-red-600" : wallet?.low ? "text-amber-600" : "text-slate-900"
          )}
        >
          {wallet ? formatCentavos(wallet.balanceCentavos) : "…"}
        </p>
        {wallet && (
          <p className="mt-2 text-xs font-semibold text-slate-500">
            {formatCentavos(wallet.chargePerUploadCentavos)} per accepted CEC
            {wallet.chargeOverrideCentavos === null ? " · platform default" : " · center override"}
            {wallet.blockedCount > 0 && (
              <span className="ml-2 inline-flex rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-800 font-bold">
                {wallet.blockedCount} submission{wallet.blockedCount > 1 ? "s" : ""} held
              </span>
            )}
          </p>
        )}
        {wallet && !wallet.balanceMatches && (
          <p className="mt-3 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            Ledger disagrees with the cached balance ({formatCentavos(wallet.derivedBalanceCentavos)} derived). This is a bug — the ledger is authoritative.
          </p>
        )}
      </div>

      {/* Per-center commercial rate */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
        <div>
          <h2 className="font-black text-sm text-slate-800">CEC upload price</h2>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            The platform default is {wallet ? formatCentavos(wallet.defaultChargePerUploadCentavos) : "…"} per accepted CEC. A center override applies only to submissions received after it is saved; queued submissions keep their quoted price.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={useDefaultCharge}
            onChange={(event) => {
              setUseDefaultCharge(event.target.checked);
              setChargeError(null);
            }}
            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          Use platform default
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-52">
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1">
              Center price per CEC (₱)
            </label>
            <input
              value={chargeAmount}
              onChange={(event) => setChargeAmount(event.target.value)}
              disabled={useDefaultCharge}
              placeholder={wallet ? String(wallet.defaultChargePerUploadCentavos / 100) : "80.00"}
              inputMode="decimal"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:bg-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={saveCharge}
            disabled={updateCharge.isPending || !wallet}
            className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-5 py-2.5 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
          >
            {updateCharge.isPending ? "Saving…" : "Save CEC price"}
          </button>
        </div>
        {chargeError && <p className="text-xs font-bold text-red-600">{chargeError}</p>}
      </div>

      {/* Top-up */}
      {profile?.mode !== "POSTPAID" && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
          <div>
            <h2 className="font-black text-sm text-slate-800">Record a top-up</h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Credits are immutable ledger entries recording you as the actor. Held submissions are released automatically, oldest first, as far as the new balance covers them.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1">
                Amount (₱)
              </label>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500.00"
                inputMode="decimal"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-5">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1">
                Payment reference
              </label>
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="GCash ref 12345"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:bg-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={submit}
              disabled={topUp.isPending}
              className="sm:col-span-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-5 py-2.5 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
            >
              {topUp.isPending ? "Recording…" : "Top up"}
            </button>
          </div>
          {error && <p className="text-xs font-bold text-red-600">{error}</p>}
        </div>
      )}

      {profile?.mode === "POSTPAID" && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
          <h2 className="font-black text-sm text-slate-800 px-5 py-3.5 border-b border-slate-100 bg-slate-50/60">
            Current uninvoiced usage
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[520px]">
              <tbody className="divide-y divide-slate-100">
                {unbilledUsage.map((usage) => (
                  <tr key={usage.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono text-xs font-bold text-slate-900">{usage.test_id}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{usage.cec_number ?? "—"}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(usage.accepted_at)}</td>
                    <td className="px-5 py-3 text-right font-mono font-bold text-slate-800 num-display">
                      {formatCentavos(usage.amount_centavos)}
                    </td>
                  </tr>
                ))}
                {unbilledUsage.length === 0 && (
                  <tr>
                    <td className="px-5 py-8 text-center text-slate-400 text-xs font-semibold">
                      No uninvoiced accepted CECs.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {profile?.mode === "POSTPAID" && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
          <h2 className="font-black text-sm text-slate-800 px-5 py-3.5 border-b border-slate-100 bg-slate-50/60 flex items-center gap-2">
            <Receipt size={16} weight="fill" className="text-emerald-600" />
            <span>Postpaid statements</span>
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[520px]">
              <tbody className="divide-y divide-slate-100">
                {invoices.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-bold">
                      <Link className="text-emerald-700 hover:underline font-mono" to={`/centers/${tenantId}/invoices/${invoice.id}`}>
                        {invoice.invoice_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-slate-700">{invoice.status}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(invoice.due_at)}</td>
                    <td className="px-5 py-3 text-right font-mono font-bold text-slate-900 num-display">
                      {formatCentavos(invoice.total_centavos)}
                    </td>
                  </tr>
                ))}
                {invoices.length === 0 && (
                  <tr>
                    <td className="px-5 py-10 text-center text-slate-400 text-xs font-semibold">
                      No finalized statements yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
        <h2 className="font-black text-sm text-slate-800 px-5 py-3.5 border-b border-slate-100 bg-slate-50/60">
          Transaction history
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[620px]">
            <thead className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] text-slate-500 uppercase tracking-wider">
              <tr>
                {["Type", "Detail", "Amount", "Balance", "When"].map((h) => (
                  <th key={h} className="px-5 py-3 text-left font-extrabold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ledger.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/90 transition-colors">
                  <td className={clsx("px-5 py-3 font-extrabold text-xs", TYPE_STYLES[l.entry_type])}>
                    {l.entry_type}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    <span className="font-semibold text-slate-700">{l.note ?? "—"}</span>
                    {l.created_by && <span className="block text-slate-400">{l.created_by}</span>}
                    {l.provider && <span className="block text-slate-400">{l.provider} · {l.external_reference}</span>}
                  </td>
                  <td className={clsx("px-5 py-3 font-mono font-black num-display whitespace-nowrap", TYPE_STYLES[l.entry_type])}>
                    {l.amount_centavos > 0 ? "+" : ""}
                    {formatCentavos(l.amount_centavos)}
                  </td>
                  <td className="px-5 py-3 font-mono font-semibold text-slate-600 num-display whitespace-nowrap">
                    {formatCentavos(l.balance_after)}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(l.created_at)}
                  </td>
                </tr>
              ))}
              {ledger.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-400 text-xs font-semibold">
                    No transactions yet.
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

function LaneManagement({
  tenantId,
  centerSlug,
  lanes,
  loading,
  error,
}: {
  tenantId: string;
  centerSlug: string;
  lanes: Lane[];
  loading: boolean;
  error: boolean;
}) {
  const qc = useQueryClient();
  const [newLimit, setNewLimit] = useState("80");
  const [newLaneNumber, setNewLaneNumber] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [credential, setCredential] = useState<LaneCredential | null>(null);
  const [unlockKey, setUnlockKey] = useState<(UnlockKeyResponse & { laneId: string; laneNumber: number; centerSlug: string }) | null>(null);
  const [unlockCopied, setUnlockCopied] = useState(false);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["lanes", tenantId] });
    qc.invalidateQueries({ queryKey: ["centers"] });
    qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
  };

  const addLane = useMutation({
    mutationFn: ({ laneNumber, dailyUploadLimit }: { laneNumber: number; dailyUploadLimit: number }) =>
      api.post<Lane>(`/tenants/${tenantId}/lanes`, { laneNumber, dailyUploadLimit }).then((r) => r.data),
    onSuccess: (lane) => {
      setNewLimit("80");
      setNewLaneNumber("");
      setMessage(`Lane ${lane.laneNumber} added. Issue its desktop credential before use.`);
      refresh();
    },
    onError: () => setMessage("Unable to add the lane. Check the daily limit and try again."),
  });

  const updateLane = useMutation({
    mutationFn: ({ laneId, body }: { laneId: string; body: { active?: boolean; dailyUploadLimit?: number } }) =>
      api.patch<Lane>(`/tenants/${tenantId}/lanes/${laneId}`, body).then((r) => r.data),
    onSuccess: () => { setMessage(null); refresh(); },
    onError: () => setMessage("Unable to update this lane. Try again."),
  });

  const issueCredential = useMutation({
    gcTime: 0,
    mutationFn: (laneId: string) =>
      api.post<LaneCredentialResponse>(`/tenants/${tenantId}/lanes/${laneId}/credentials`).then((r) => r.data),
    onSuccess: (result, laneId) => {
      const lane = lanes.find((item) => item.id === laneId);
      setCredential({
        id: result.id,
        rawKey: result.rawKey,
        centerSlug: result.centerSlug ?? centerSlug,
        laneNumber: result.laneNumber ?? lane?.laneNumber ?? 1,
      });
      refresh();
    },
    onError: () => setMessage("Unable to issue the credential. Try again."),
  });

  const revokeCredential = useMutation({
    mutationFn: ({ laneId, credentialId }: { laneId: string; credentialId: string }) =>
      api.delete(`/tenants/${tenantId}/lanes/${laneId}/credentials/${credentialId}`),
    onSuccess: () => { setMessage("Credential revoked. The lane cannot upload until a new credential is issued."); refresh(); },
    onError: () => setMessage("Unable to revoke the credential. Try again."),
  });

  const issueUnlockKey = useMutation({
    gcTime: 0,
    mutationFn: (lane: Lane) =>
      api.post<UnlockKeyResponse>(`/hardware-lock/lanes/${lane.id}/unlock-keys`).then((r) => ({
        ...r.data,
        laneId: lane.id,
        laneNumber: lane.laneNumber,
        centerSlug,
      })),
    onSuccess: (data) => {
      setUnlockCopied(false);
      setUnlockKey(data);
    },
    onError: () => setMessage("Unable to issue the hardware unlock key. Try again."),
  });

  const createLane = () => {
    const laneNumber = Number(newLaneNumber);
    const limit = Number(newLimit);
    if (!Number.isInteger(laneNumber) || laneNumber < 1) {
      setMessage("Lane number must be a whole number of at least 1.");
      return;
    }
    if (lanes.some((lane) => lane.laneNumber === laneNumber)) {
      setMessage(`Lane ${laneNumber} already exists.`);
      return;
    }
    if (!Number.isInteger(limit) || limit < 1) {
      setMessage("Daily accepted-CEC limit must be a whole number of at least 1.");
      return;
    }
    addLane.mutate({ laneNumber, dailyUploadLimit: limit });
  };

  const copyUnlockKey = async () => {
    if (!unlockKey) return;
    await navigator.clipboard.writeText(unlockKey.unlockKey);
    setUnlockCopied(true);
  };

  const downloadUnlockKey = () => {
    if (!unlockKey) return;
    const contents = `${JSON.stringify({
      format: "DIGIFLASH_HARDWARE_UNLOCK_KEY",
      version: 1,
      centerSlug: unlockKey.centerSlug,
      laneId: unlockKey.laneId,
      laneNumber: unlockKey.laneNumber,
      expiresAt: unlockKey.expiresAt,
      unlockKey: unlockKey.unlockKey,
    }, null, 2)}\n`;
    const url = URL.createObjectURL(new Blob([contents], { type: "application/json;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${unlockKey.centerSlug}-lane-${unlockKey.laneNumber}-hardware-unlock.digiflash-unlock.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
      <div className="p-5 border-b border-slate-100 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-black text-sm text-slate-800">Lanes</h2>
          <p className="mt-1 text-xs text-slate-500">
            Each lane is one desktop app with one active credential. Its daily limit counts only LTMS-accepted CECs and resets at midnight Philippine time.
          </p>
        </div>
        <a href="#wallet" className="shrink-0 text-xs font-extrabold text-emerald-700 hover:underline">
          Center wallet ↓
        </a>
      </div>

      <div className="p-5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1">
            Lane number
          </label>
          <input
            aria-label="New lane number"
            value={newLaneNumber}
            onChange={(event) => setNewLaneNumber(event.target.value)}
            inputMode="numeric"
            type="number"
            min="1"
            className="w-28 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1">
            Daily accepted-CEC limit
          </label>
          <input
            aria-label="New lane daily accepted-CEC limit"
            value={newLimit}
            onChange={(event) => setNewLimit(event.target.value)}
            inputMode="numeric"
            type="number"
            min="1"
            className="w-40 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={createLane}
          disabled={addLane.isPending}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-4 py-2 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
        >
          <PlusCircle size={16} weight="bold" />
          <span>{addLane.isPending ? "Adding…" : "Add lane"}</span>
        </button>
        {message && <p role="status" className="text-xs font-semibold text-slate-600">{message}</p>}
      </div>

      {/* Hardware Unlock Key Banner */}
      <AnimatePresence>
        {unlockKey && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-b border-amber-200 bg-amber-50/90"
          >
            <div className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-700 flex-shrink-0">
                    <LockKeyOpen size={18} weight="fill" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-amber-950">
                      {centerSlug} · Lane {unlockKey.laneNumber} Hardware Unlock Key
                    </h3>
                    <p className="text-xs font-semibold text-amber-800 mt-0.5">
                      One-time hardware-unlock key. Give it only to the authorized technician; it expires in 7 days and a replacement invalidates it.
                    </p>
                  </div>
                </div>
              </div>
              <code className="block break-all rounded-xl bg-slate-950 text-amber-300 p-3.5 text-xs sm:text-sm font-mono select-all border border-slate-800">
                {unlockKey.unlockKey}
              </code>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-bold text-amber-900">
                  Expires: {new Date(unlockKey.expiresAt).toLocaleString()}
                </p>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={copyUnlockKey}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-3.5 py-2 text-xs font-extrabold text-white transition-colors cursor-pointer"
                  >
                    {unlockCopied ? <Check size={14} weight="bold" /> : <Copy size={14} weight="bold" />}
                    <span>{unlockCopied ? "Copied" : "Copy unlock key"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={downloadUnlockKey}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-extrabold text-white transition-colors cursor-pointer"
                  >
                    <DownloadSimple size={14} weight="bold" />
                    <span>Download key file</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockKey(null);
                      issueUnlockKey.reset();
                    }}
                    className="rounded-xl border border-amber-300 bg-white hover:bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 transition-colors cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {loading ? (
        <p className="px-5 py-8 text-center text-sm font-semibold text-slate-400">Loading lanes…</p>
      ) : error ? (
        <p role="alert" className="m-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-bold text-red-800">
          Unable to load lanes from the cloud backend.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] text-slate-500 uppercase tracking-wider">
              <tr>
                {["Lane", "Today", "Last activity", "Status", "Desktop credential", ""].map((heading) => (
                  <th key={heading} className="px-5 py-3 text-left font-extrabold">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lanes.map((lane) => (
                <LaneRow
                  key={lane.id}
                  lane={lane}
                  saving={
                    updateLane.isPending ||
                    issueCredential.isPending ||
                    revokeCredential.isPending ||
                    issueUnlockKey.isPending
                  }
                  onSetActive={(active) => updateLane.mutate({ laneId: lane.id, body: { active } })}
                  onSetLimit={(dailyUploadLimit) => updateLane.mutate({ laneId: lane.id, body: { dailyUploadLimit } })}
                  onIssue={() => issueCredential.mutate(lane.id)}
                  onRotate={() => issueCredential.mutate(lane.id)}
                  onRevoke={() => lane.credentialId && revokeCredential.mutate({ laneId: lane.id, credentialId: lane.credentialId })}
                  onUnlockKey={() => issueUnlockKey.mutate(lane)}
                />
              ))}
              {lanes.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-400 text-xs font-semibold">
                    No lanes yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <AnimatePresence>
        {credential && (
          <CredentialDialog
            credential={credential}
            onClose={() => {
              setCredential(null);
              issueCredential.reset();
            }}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

function LaneRow({
  lane,
  saving,
  onSetActive,
  onSetLimit,
  onIssue,
  onRotate,
  onRevoke,
  onUnlockKey,
}: {
  lane: Lane;
  saving: boolean;
  onSetActive: (active: boolean) => void;
  onSetLimit: (limit: number) => void;
  onIssue: () => void;
  onRotate: () => void;
  onRevoke: () => void;
  onUnlockKey: () => void;
}) {
  const [limit, setLimit] = useState(String(lane.dailyUploadLimit));
  useEffect(() => setLimit(String(lane.dailyUploadLimit)), [lane.dailyUploadLimit]);
  const saveLimit = () => {
    const parsed = Number(limit);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed !== lane.dailyUploadLimit) onSetLimit(parsed);
    else setLimit(String(lane.dailyUploadLimit));
  };
  const isAtLimit = lane.today.accepted >= lane.today.limit;

  return (
    <tr className={clsx("hover:bg-slate-50/90 transition-colors", !lane.active && "bg-slate-50/60")}>
      <td className="px-5 py-4 font-bold text-slate-900">Lane {lane.laneNumber}</td>
      <td className={clsx("px-5 py-4 font-mono num-display", isAtLimit ? "text-amber-700 font-black" : "text-slate-700 font-semibold")}>
        {lane.today.accepted} / {lane.today.limit}
        {isAtLimit && <span className="block text-[11px] font-sans font-bold">Limit reached</span>}
      </td>
      <td className="px-5 py-4 text-xs text-slate-500">{formatDateTime(lane.credentialLastUsedAt)}</td>
      <td className="px-5 py-4">
        <button
          type="button"
          onClick={() => onSetActive(!lane.active)}
          disabled={saving}
          className={clsx(
            "rounded-lg border px-2.5 py-1 text-xs font-extrabold disabled:opacity-50 transition-colors cursor-pointer",
            lane.active
              ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
              : "bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200"
          )}
        >
          {lane.active ? "Active" : "Inactive"}
        </button>
      </td>
      <td className="px-5 py-4">
        {lane.credentialId ? (
          <div className="space-y-0.5">
            <span className="block text-xs font-bold text-emerald-700">Active</span>
            <span className="block text-[11px] text-slate-400">Last used {formatDateTime(lane.credentialLastUsedAt)}</span>
          </div>
        ) : (
          <span className="text-xs font-semibold text-slate-400">Not issued</span>
        )}
      </td>
      <td className="px-5 py-4">
        <div className="flex flex-wrap gap-2 items-center justify-end">
          <label className="sr-only" htmlFor={`lane-${lane.id}-limit`}>Lane {lane.laneNumber} daily limit</label>
          <input
            id={`lane-${lane.id}-limit`}
            aria-label={`Lane ${lane.laneNumber} daily accepted-CEC limit`}
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
            onBlur={saveLimit}
            onKeyDown={(event) => { if (event.key === "Enter") saveLimit(); }}
            type="number"
            min="1"
            inputMode="numeric"
            className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-800"
            title="Daily accepted-CEC limit"
          />
          {lane.credentialId ? (
            <>
              <button
                type="button"
                onClick={onRotate}
                disabled={saving}
                className="rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 text-xs font-bold text-sky-800 disabled:opacity-50 cursor-pointer"
              >
                Rotate key
              </button>
              <button
                type="button"
                onClick={onUnlockKey}
                disabled={saving}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 text-xs font-bold text-amber-800 disabled:opacity-50 cursor-pointer"
              >
                <LockKeyOpen size={13} weight="bold" />
                <span>Hardware unlock key</span>
              </button>
              <button
                type="button"
                onClick={onRevoke}
                disabled={saving}
                className="rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 px-2.5 py-1 text-xs font-bold text-red-700 disabled:opacity-50 cursor-pointer"
              >
                Revoke
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onIssue}
              disabled={saving}
              className="rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              Issue key
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

function CredentialDialog({
  credential,
  onClose,
}: {
  credential: LaneCredential;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(credential.rawKey);
    setCopied(true);
  };

  const download = () => {
    const { filename, contents } = laneCommissioningFile(credential, window.location.origin);
    const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="credential-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 flex-shrink-0">
            <Key size={20} weight="fill" />
          </div>
          <div>
            <h2 id="credential-title" className="font-black text-base text-slate-900 font-mono">
              {credential.centerSlug} · Lane {credential.laneNumber}
            </h2>
            <p className="mt-1 text-xs sm:text-sm font-semibold text-amber-800">
              Download the commissioning file or copy the one-time key before closing.
            </p>
          </div>
        </div>
        <code className="block break-all rounded-xl bg-slate-950 text-emerald-300 p-3.5 text-xs sm:text-sm font-mono select-all border border-slate-800">
          {credential.rawKey}
        </code>
        <div className="flex flex-wrap justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={download}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition-all cursor-pointer"
          >
            <DownloadSimple size={16} weight="bold" />
            <span>Download commissioning file</span>
          </button>
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition-all cursor-pointer"
          >
            {copied ? <Check size={16} weight="bold" /> : <Copy size={16} weight="bold" />}
            <span>{copied ? "Copied" : "Copy key"}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            I saved it
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
