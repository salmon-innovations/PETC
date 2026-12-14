import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { sidecarClient, sidecarErrorMessage, type CommissioningValidation } from "../../api/sidecarClient";
import { useAuthStore } from "../../store/authStore";

const commissioningLogin = "/login?commissioning=1";

/** Shared first-run and administrator re-commissioning wizard. */
export default function CommissioningPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { data: status, isPending: statusPending } = useQuery({
    queryKey: ["sidecar-status"], queryFn: sidecarClient.getStatus,
  });
  const commissioned = Boolean(status?.configured && !status.commissioningRequired);
  const access = useQuery({
    queryKey: ["commissioning-access", user?.id],
    queryFn: sidecarClient.checkCommissioningAccess,
    enabled: commissioned && Boolean(user),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [form, setForm] = useState({ cloudUrl: "", cloudKey: "", expectedCenter: "", expectedLane: "" });
  const [resolved, setResolved] = useState<CommissioningValidation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleError = (err: unknown) => {
    if (sessionExpired(err)) {
      navigate(commissioningLogin, { replace: true });
      return;
    }
    setError(sidecarErrorMessage(err));
  };

  const validate = useMutation({
    mutationFn: () => sidecarClient.validateCommissioning(form),
    onSuccess: (value) => { setResolved(value); setError(null); },
    onError: (err) => { setResolved(null); handleError(err); },
  });
  const save = useMutation({
    mutationFn: () => sidecarClient.saveCommissioning(form),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sidecar-status"] });
      navigate("/test", { replace: true });
    },
    onError: handleError,
  });

  const change = (name: keyof typeof form, value: string) => {
    setForm((old) => ({ ...old, [name]: value }));
    setResolved(null);
  };

  // An unconfigured installation must be commissionable before an operator
  // can sign in. Once configured, this becomes an administrator task reached
  // from Settings; the sidecar also requires its Electron-only capability.
  if (commissioned && (!user || sessionExpired(access.error))) {
    return <Navigate to={commissioningLogin} replace />;
  }
  if (statusPending || (commissioned && (access.isPending || access.isFetching))) {
    return <div className="min-h-screen grid place-items-center text-sm text-gray-700">Checking commissioning access…</div>;
  }
  if (commissioned && access.isError) {
    return (
      <div className="min-h-screen grid place-items-center p-6">
        <section className="space-y-3 text-center text-sm text-gray-700">
          <p>{sidecarErrorMessage(access.error)}</p>
          <div className="flex justify-center gap-4">
            <Link className="font-medium text-blue-700 underline" to="/settings" replace>
              Back to Settings
            </Link>
            <Link className="font-medium text-blue-700 underline" to={commissioningLogin} replace>
              Sign in again
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
      <section className="w-full max-w-2xl rounded-xl bg-white shadow p-7 space-y-5">
        <div>
          <h1 className="text-xl font-bold text-gray-900">PETC commissioning</h1>
          <p className="mt-1 text-sm text-gray-600">Connect this workstation to its issued cloud lane. Testing requires a valid identity, current billing status, and available quota.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cloud URL"><input value={form.cloudUrl} onChange={(e) => change("cloudUrl", e.target.value)} placeholder="https://cloud.example.gov" autoComplete="url" /></Field>
          <Field label="Issued lane key"><input type="password" value={form.cloudKey} onChange={(e) => change("cloudKey", e.target.value)} placeholder="Issued lane key" autoComplete="new-password" /></Field>
          <Field label="Expected center"><input value={form.expectedCenter} onChange={(e) => change("expectedCenter", e.target.value)} placeholder="PETC-001" /></Field>
          <Field label="Expected lane number"><input inputMode="numeric" value={form.expectedLane} onChange={(e) => change("expectedLane", e.target.value)} placeholder="1" /></Field>
        </div>
        {error && <p className="rounded bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button type="button" onClick={() => validate.mutate()} disabled={validate.isPending || !Object.values(form).every(Boolean)} className="rounded bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {validate.isPending ? "Checking cloud…" : "Validate connection"}
        </button>
        {resolved && (
          <div className={resolved.identityValid ? "rounded border border-green-200 bg-green-50 p-4 text-sm" : "rounded border border-red-200 bg-red-50 p-4 text-sm"}>
            <p className="font-semibold">{resolved.identityValid ? "Credential identity resolved" : "Identity cannot be commissioned"}</p>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-gray-700">
              <dt>Center</dt><dd>{resolved.centerName ?? resolved.centerId} ({resolved.centerId})</dd>
              <dt>Lane</dt><dd>{resolved.laneId} / #{resolved.laneNumber}</dd>
              {resolved.billingMode === "POSTPAID" ? (
                <><dt>Postpaid estimate</dt><dd>{pesos(resolved.billingCurrentEstimateCentavos)}</dd></>
              ) : (
                <><dt>Prepaid wallet</dt><dd>{pesos(resolved.walletBalanceCentavos)}</dd></>
              )}
              <dt>Quota</dt><dd>{resolved.quotaUsed} accepted, {resolved.quotaReserved} reserved, {resolved.quotaRemaining} remaining</dd>
            </dl>
            <p className="mt-3 text-xs">{resolved.reason}</p>
            {resolved.identityValid && (
              <div className="mt-4 border-t border-current/10 pt-3">
                <p className="text-xs mb-2">I confirm this is the intended PETC center and lane. Saving replaces this workstation’s cloud credential.</p>
                <button type="button" onClick={() => save.mutate()} disabled={save.isPending} className="rounded bg-green-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                  {save.isPending ? "Saving…" : "Confirm and save commissioning"}
                </button>
              </div>
            )}
          </div>
        )}
        <p className="text-xs text-gray-500">The lane key is masked in diagnostics and is never displayed or written to logs. <Link className="underline" to="/login?diagnostics=1">Open diagnostics / sign in</Link></p>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm font-medium text-gray-700 space-y-1"><span>{label}</span>{children}</label>;
}

function sessionExpired(error: unknown) {
  return isAxiosError(error) && error.response?.status === 401;
}

function pesos(centavos: number | null | undefined) {
  return centavos == null ? "Unavailable" : `₱${(centavos / 100).toFixed(2)}`;
}
