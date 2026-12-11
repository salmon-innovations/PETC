import { WarningCircle, ArrowClockwise, SignIn } from "@phosphor-icons/react";
import { clearTokens } from "../api/webClient";
import { useBackendAvailabilityStore } from "../store/backendAvailabilityStore";

export default function BackendUnavailableDialog() {
  const failure = useBackendAvailabilityStore((state) => state.failure);
  const clearFailure = useBackendAvailabilityStore((state) => state.clearFailure);

  if (!failure) return null;

  const forbidden = failure.kind === "forbidden";

  const retry = () => {
    clearFailure();
    window.location.reload();
  };

  const signInAgain = () => {
    clearTokens();
    clearFailure();
    window.location.href = "/login";
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backend-unavailable-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 shadow-2xl page-enter">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 border border-red-200 text-red-600">
            <WarningCircle size={24} weight="fill" />
          </div>
          <div>
            <h2 id="backend-unavailable-title" className="text-base font-black text-slate-900">
              Cloud backend unavailable
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {forbidden
                ? "The backend refused this request (HTTP 403). Your session may not have super-admin access. No center or submission data will be shown."
                : "The cloud backend could not be reached or returned a server error. No center or submission data will be shown."}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Verify that the Spring Boot service is running, then retry. If access was refused,
              sign in again with a super-admin account.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          {forbidden && (
            <button
              type="button"
              onClick={signInAgain}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <SignIn size={16} weight="bold" />
              <span>Sign in again</span>
            </button>
          )}
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-all"
          >
            <ArrowClockwise size={16} weight="bold" />
            <span>Retry now</span>
          </button>
        </div>
      </div>
    </div>
  );
}
