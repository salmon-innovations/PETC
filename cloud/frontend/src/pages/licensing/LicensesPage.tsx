import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Key, DownloadSimple, LockKeyOpen, Trash, ShieldCheck } from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import clsx from "clsx";

interface License {
  id: string;
  centerName: string;
  tenantId: string;
  laneNumber: number;
  active: boolean;
  issuedAt: string;
  expiresAt: string | null;
}

interface NewLicenseResponse {
  id: string;
  rawKey: string;   // shown once, never stored in plain text again
  tenantId: string;
  centerId: string;
  laneNumber: number;
}
interface UnlockKeyResponse { unlockKey: string; expiresAt: string; }
interface Lane { id: string; tenantId: string; laneNumber: number; active: boolean; }

function downloadCommissioningFile(license: NewLicenseResponse) {
  const uat = window.location.hostname === "localhost" || window.location.hostname.startsWith("uat-");
  const cloudUrl = uat ? "https://uat-api.petc.siiportal.com" : "https://app.petc.siiportal.com";
  const updateUrl = uat
    ? "https://uat-app.petc.siiportal.com/downloads/desktop/uat"
    : "https://petc.siiportal.com/downloads/desktop/stable";
  const profile = uat ? "accreditation-demo" : "production";
  const contents = [
    "# Center-specific PETC commissioning file. Keep this file restricted.",
    `petc.profile=${profile}`,
    `petc.cloud.url=${cloudUrl}`,
    `petc.cloud.key=${license.rawKey}`,
    `petc.expected.center=${license.centerId}`,
    `petc.expected.lane=${license.laneNumber}`,
    `petc.update.url=${updateUrl}`,
    "petc.enforce.hardware=true",
    "petc.desktop.kiosk=true",
    "",
  ].join("\n");

  const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `petc-${license.centerId}.properties`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function LicensesPage() {
  const qc = useQueryClient();
  const [newKey, setNewKey] = useState<NewLicenseResponse | null>(null);
  const [selectedTenant, setSelectedTenant] = useState("");
  const [selectedLane, setSelectedLane] = useState("");
  const [unlockKey, setUnlockKey] = useState<UnlockKeyResponse | null>(null);

  const { data: licenses = [] } = useQuery<License[]>({
    queryKey: ["licenses"],
    queryFn: () => api.get<License[]>("/licenses").then((r) => r.data),
  });

  const { data: tenants = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["tenants-list"],
    queryFn: () => api.get<{ id: string; name: string }[]>("/tenants").then((r) => r.data),
  });

  const issueMutation = useMutation({
    mutationFn: ({ tenantId, laneId }: { tenantId: string; laneId: string }) =>
      api.post<NewLicenseResponse>("/licenses", { tenantId, laneId }).then((r) => r.data),
    onSuccess: (data) => {
      setNewKey(data);
      qc.invalidateQueries({ queryKey: ["licenses"] });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/licenses/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["licenses"] }),
  });

  const { data: lanes = [] } = useQuery<Lane[]>({
    queryKey: ["hardware-lock-lanes", tenants.map((tenant) => tenant.id)],
    queryFn: async () =>
      (await Promise.all(tenants.map((tenant) => api.get<Lane[]>(`/tenants/${tenant.id}/lanes`).then((r) => r.data)))).flat(),
    enabled: tenants.length > 0,
  });

  const unlockMutation = useMutation({
    mutationFn: (laneId: string) =>
      api.post<UnlockKeyResponse>(`/hardware-lock/lanes/${laneId}/unlock-keys`).then((r) => r.data),
    onSuccess: setUnlockKey,
  });

  const laneFor = (tenantId: string) => lanes.find((lane) => lane.tenantId === tenantId && lane.laneNumber === 1);
  const activeLanes = lanes.filter((lane) => lane.tenantId === selectedTenant && lane.active);

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            API Key Licenses
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
            Provision desktop workstation keys, commissioning files, and hardware unlock tokens
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-extrabold text-slate-700 shadow-card">
          <ShieldCheck size={15} weight="fill" className="text-emerald-600" />
          <span className="num-display">{licenses.filter((l) => l.active).length} active</span>
        </span>
      </div>

      {/* Issue new key */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <Key size={17} weight="fill" />
          </div>
          <h2 className="font-black text-sm text-slate-800">Issue New Key</h2>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <select
            value={selectedTenant}
            onChange={(e) => { setSelectedTenant(e.target.value); setSelectedLane(""); }}
            className="flex-1 rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-800 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Select center…</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select value={selectedLane} onChange={(e) => setSelectedLane(e.target.value)} disabled={!selectedTenant}
            className="flex-1 rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-800 disabled:opacity-50">
            <option value="">Select active lane...</option>
            {activeLanes.map((lane) => <option key={lane.id} value={lane.id}>Lane {lane.laneNumber}</option>)}
          </select>
          <motion.button
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            type="button"
            onClick={() => selectedTenant && selectedLane && issueMutation.mutate({ tenantId: selectedTenant, laneId: selectedLane })}
            disabled={!selectedTenant || !selectedLane || issueMutation.isPending}
            className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-6 py-2.5 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
          >
            {issueMutation.isPending ? "Issuing…" : "Issue Key"}
          </motion.button>
        </div>

        <AnimatePresence>
          {newKey && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="rounded-2xl bg-amber-50 border border-amber-300 p-4 space-y-2.5"
            >
              <p className="text-xs font-extrabold text-amber-900">
                Copy this key now — it won't be shown again:
              </p>
              <code className="block rounded-xl bg-white/80 border border-amber-200 p-3 text-xs sm:text-sm font-mono text-amber-950 break-all select-all">
                {newKey.rawKey}
              </code>
              <p className="text-xs font-semibold text-amber-800">
                Center ID: <code className="font-mono">{newKey.centerId}</code>
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => downloadCommissioningFile(newKey)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-3.5 py-2 text-xs font-bold text-white transition-colors"
                >
                  <DownloadSimple size={15} weight="bold" />
                  <span>Download commissioning file</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewKey(null)}
                  className="text-xs font-bold text-amber-800 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {unlockKey && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="rounded-2xl border border-orange-300 bg-orange-50 p-4 space-y-2.5"
            >
              <p className="text-xs font-extrabold text-orange-900">
                One-time hardware-unlock key. Give it only to the authorized technician; it expires in 7 days and a replacement invalidates it.
              </p>
              <code className="block rounded-xl bg-white/80 border border-orange-200 p-3 break-all text-xs sm:text-sm font-mono text-orange-950 select-all">
                {unlockKey.unlockKey}
              </code>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-orange-800">
                  Expires: {new Date(unlockKey.expiresAt).toLocaleString()}
                </p>
                <button
                  type="button"
                  onClick={() => setUnlockKey(null)}
                  className="text-xs font-bold text-orange-800 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Licenses table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] text-slate-500 uppercase tracking-wider">
              <tr>
                {["Center", "Lane", "Issued", "Expires", "Status", ""].map((h) => (
                  <th key={h} className="px-5 py-3.5 text-left font-extrabold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {licenses.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/90 transition-colors">
                  <td className="px-5 py-3.5 font-bold text-slate-900">{l.centerName}</td>
                  <td className="px-5 py-3.5 text-xs font-bold text-slate-700">Lane {l.laneNumber}</td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    {new Date(l.issuedAt).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    {l.expiresAt ? new Date(l.expiresAt).toLocaleDateString() : "Never"}
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={clsx(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-[11px] font-extrabold",
                        l.active
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-slate-100 text-slate-500 border-slate-200"
                      )}
                    >
                      <span
                        className={clsx(
                          "w-1.5 h-1.5 rounded-full",
                          l.active ? "bg-emerald-500" : "bg-slate-400"
                        )}
                      />
                      {l.active ? "Active" : "Revoked"}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {l.active && (
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={!laneFor(l.tenantId) || unlockMutation.isPending}
                          onClick={() => {
                            const lane = laneFor(l.tenantId);
                            if (lane) unlockMutation.mutate(lane.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 text-xs font-bold text-sky-800 disabled:opacity-50 transition-colors"
                        >
                          <LockKeyOpen size={13} weight="bold" />
                          <span>Hardware unlock key</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => revokeMutation.mutate(l.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 px-2.5 py-1 text-xs font-bold text-red-700 transition-colors"
                        >
                          <Trash size={13} weight="bold" />
                          <span>Revoke</span>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {licenses.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400 text-sm font-semibold">
                    No licenses issued.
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
