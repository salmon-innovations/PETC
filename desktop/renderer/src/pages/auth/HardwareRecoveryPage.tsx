import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle, CircleNotch, FileArrowUp, LockKey, WarningCircle } from "@phosphor-icons/react";
import { sidecarClient, sidecarErrorMessage } from "../../api/sidecarClient";

/**
 * Available before sign-in because a replacement workstation cannot sign in
 * until its portal-issued, one-time recovery key has rebound the lane.
 */
export default function HardwareRecoveryPage() {
  const [unlockKey, setUnlockKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applyKey = async (key: string) => {
    const trimmed = key.trim();
    if (!trimmed) {
      setError("Import the portal key file or paste the one-time hardware unlock key.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await sidecarClient.unlockHardware(trimmed);
      setUnlockKey("");
      setMessage("This workstation is now approved for the lane. You can sign in.");
    } catch (err) {
      setError(sidecarErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const importAndApply = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await window.petcBridge.importHardwareUnlockKey();
      if (!result.imported || !result.unlockKey) {
        if (result.message && result.message !== "Import cancelled.") setError(result.message);
        return;
      }
      setUnlockKey(result.unlockKey);
      await applyKey(result.unlockKey);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8 sm:p-8 grid place-items-center">
      <section className="w-full max-w-xl rounded-2xl border border-orange-200 bg-white p-6 sm:p-8 shadow-xl space-y-6">
        <div className="flex items-start gap-4">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-orange-100 text-orange-800">
            <LockKey size={26} weight="duotone" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">Recover this workstation</h1>
            <p className="mt-1 text-sm leading-6 text-slate-600">Use the one-time key issued for this lane in the PETC portal after replacing a computer. The key is used once and is not saved by DIGIFLASH.</p>
          </div>
        </div>

        {message && <p role="status" className="flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900"><CheckCircle size={20} weight="fill" aria-hidden="true" />{message}</p>}
        {error && <p role="alert" className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-900"><WarningCircle size={20} weight="fill" aria-hidden="true" />{error}</p>}

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h2 className="font-bold text-slate-900">1. Import the key file</h2>
          <p className="text-sm text-slate-600">Select the <span className="font-mono">.digiflash-unlock.json</span> file downloaded from the portal. Importing applies the key immediately.</p>
          <button type="button" onClick={() => void importAndApply()} disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-orange-700 px-4 py-2 text-sm font-bold text-white hover:bg-orange-800 focus:outline-none focus:ring-4 focus:ring-orange-200 disabled:cursor-not-allowed disabled:opacity-60">
            {busy ? <CircleNotch size={20} className="animate-spin" aria-hidden="true" /> : <FileArrowUp size={20} weight="bold" aria-hidden="true" />}
            {busy ? "Applying key…" : "Import and unlock"}
          </button>
        </div>

        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void applyKey(unlockKey); }}>
          <label htmlFor="hardware-unlock-key" className="block font-bold text-slate-900">Or paste the one-time key</label>
          <input id="hardware-unlock-key" type="password" autoComplete="one-time-code" value={unlockKey} onChange={(event) => setUnlockKey(event.target.value)} placeholder="PETC-UNLOCK-…" disabled={busy} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-orange-700 focus:outline-none focus:ring-4 focus:ring-orange-100 disabled:opacity-60" />
          <button type="submit" disabled={busy || !unlockKey.trim()} className="min-h-11 rounded-xl border border-orange-300 bg-white px-4 py-2 text-sm font-bold text-orange-800 hover:bg-orange-50 focus:outline-none focus:ring-4 focus:ring-orange-100 disabled:cursor-not-allowed disabled:opacity-60">Unlock workstation</button>
        </form>

        <Link to="/login" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-slate-700 underline hover:text-slate-950 focus:outline-none focus:ring-4 focus:ring-slate-200"><ArrowLeft size={18} aria-hidden="true" />Back to sign in</Link>
      </section>
    </main>
  );
}
