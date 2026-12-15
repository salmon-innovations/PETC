import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { api } from "../../api/webClient";

type Role = "operator" | "cashier" | "manager" | "tenant_admin";

interface Center {
  id: string;
  name: string;
  slug: string;
  activeLicenses: number;
  activeLaneCount: number;
}

interface CenterUser {
  id: string;
  email: string;
  fullName: string;
  active: boolean;
  roles: Role[];
  createdAt: string;
  lastLoginAt: string | null;
}

interface CenterUsersResponse { eligible: boolean; users: CenterUser[]; }

interface Lane {
  id: string;
  laneNumber: number;
  active: boolean;
}

const roles: Array<{ value: Role; label: string }> = [
  { value: "operator", label: "Operator" },
  { value: "cashier", label: "Cashier" },
  { value: "manager", label: "Manager" },
  { value: "tenant_admin", label: "Center administrator" },
];

function lastLoginLabel(value: string | null): string {
  if (!value) return "Never";
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? "Unavailable" : timestamp.toLocaleString();
}

export default function CenterUsersPage() {
  const qc = useQueryClient();
  const [tenantId, setTenantId] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [role, setRole] = useState<Role>("operator");
  const [laneId, setLaneId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: centers = [] } = useQuery<Center[]>({
    queryKey: ["centers-for-users"],
    queryFn: () => api.get<Center[]>("/tenants").then((r) => r.data),
  });
  const { data: usersData, isFetching } = useQuery<CenterUsersResponse>({
    queryKey: ["center-users", tenantId],
    queryFn: () => api.get<CenterUsersResponse>(`/tenants/${tenantId}/users`).then((r) => r.data),
    enabled: Boolean(tenantId),
  });
  const { data: lanes = [] } = useQuery<Lane[]>({
    queryKey: ["center-user-lanes", tenantId],
    queryFn: () => api.get<Lane[]>(`/tenants/${tenantId}/lanes`).then((r) => r.data),
    enabled: Boolean(tenantId),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["center-users", tenantId] });

  const create = useMutation({
    mutationFn: () => api.post<CenterUser>(`/tenants/${tenantId}/users`, { email, fullName, temporaryPassword, role, laneId }),
    onSuccess: () => { setEmail(""); setFullName(""); setTemporaryPassword(""); setError(null); refresh(); },
    onError: (e: any) => setError(e?.response?.data?.message ?? "Could not create the center user."),
  });
  const update = useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: { active?: boolean; role?: Role } }) =>
      api.put(`/tenants/${tenantId}/users/${userId}`, body),
    onSuccess: refresh,
    onError: (e: any) => setError(e?.response?.data?.message ?? "Could not update the center user."),
  });
  const reset = useMutation({
    mutationFn: ({ userId, password }: { userId: string; password: string }) =>
      api.post(`/tenants/${tenantId}/users/${userId}/reset-password`, { temporaryPassword: password }),
    onSuccess: () => { setError(null); window.alert("Password reset. Give the temporary password to the user securely."); },
    onError: (e: any) => setError(e?.response?.data?.message ?? "Could not reset the password."),
  });

  const selected = centers.find((center) => center.id === tenantId);
  const canProvision = Boolean(usersData?.eligible);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 sm:p-6 space-y-6">
      <div>
        <h2 className="text-lg font-black text-slate-900 tracking-tight">Center Users &amp; Roles</h2>
        <p className="mt-1 text-xs sm:text-sm text-slate-500 leading-relaxed">
          Create and manage operator accounts for one emission-testing center. A center must have an active authorization and active lane API-key license before users can sign in.
        </p>
      </div>

      <label className="block max-w-md text-xs font-extrabold uppercase tracking-wider text-slate-600">
        Emission testing center
        <select
          value={tenantId}
          onChange={(e) => { setTenantId(e.target.value); setLaneId(""); setError(null); }}
          className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-800 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
        >
          <option value="">Select a center</option>
          {centers.map((center) => (
            <option key={center.id} value={center.id}>
              {center.name} ({center.slug})
            </option>
          ))}
        </select>
      </label>

      {selected && (
        <div
          className={`rounded-xl border p-3.5 text-xs sm:text-sm font-semibold flex items-start gap-2.5 ${
            canProvision
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          {canProvision ? (
            <CheckCircle size={18} weight="fill" className="text-emerald-600 flex-shrink-0 mt-0.5" />
          ) : (
            <WarningCircle size={18} weight="fill" className="text-amber-600 flex-shrink-0 mt-0.5" />
          )}
          <span>
            {canProvision
              ? "Center access is active: client users may be created and can sign in."
              : `Client access is blocked. This center has ${selected.activeLaneCount} active lane(s) and ${selected.activeLicenses} active API-key license(s). Activate the center authorization and issue an active lane API key first.`}
          </span>
        </div>
      )}

      {tenantId && (
        <>
          <form
            onSubmit={(e) => { e.preventDefault(); create.mutate(); }}
            className="grid gap-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 md:grid-cols-2"
          >
            <h3 className="col-span-full font-black text-sm text-slate-800 flex items-center gap-2">
              <UserPlus size={17} weight="fill" className="text-emerald-600" />
              <span>Create operator account</span>
            </h3>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full name"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            <input
              required
              minLength={12}
              type="password"
              value={temporaryPassword}
              onChange={(e) => setTemporaryPassword(e.target.value)}
              placeholder="Temporary password (12+ characters)"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              {roles.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
            <label className="col-span-full text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Active lane
              <select
                required
                value={laneId}
                onChange={(e) => setLaneId(e.target.value)}
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold normal-case tracking-normal text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="">Select active lane</option>
                {lanes.filter((lane) => lane.active).map((lane) => (
                  <option key={lane.id} value={lane.id}>Lane {lane.laneNumber}</option>
                ))}
              </select>
            </label>
            <button
              disabled={!canProvision || !laneId || create.isPending}
              className="col-span-full justify-self-start rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50 transition-all cursor-pointer"
            >
              Create user
            </button>
          </form>

          {error && <p className="text-xs sm:text-sm font-bold text-red-600">{error}</p>}

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm min-w-[680px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isFetching ? (
                  <tr>
                    <td className="px-4 py-6 text-center text-slate-400 text-xs font-semibold" colSpan={5}>
                      Loading users…
                    </td>
                  </tr>
                ) : (
                  (usersData?.users ?? []).map((user) => (
                    <tr key={user.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{user.fullName}</div>
                        <div className="text-xs text-slate-500">{user.email}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                        {lastLoginLabel(user.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={user.roles[0] ?? "operator"}
                          onChange={(e) => update.mutate({ userId: user.id, body: { role: e.target.value as Role } })}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
                        >
                          {roles.map((item) => (
                            <option key={item.value} value={item.value}>{item.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            user.active
                              ? "inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-bold text-emerald-700"
                              : "inline-flex items-center gap-1 rounded-lg bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-bold text-slate-500"
                          }
                        >
                          {user.active ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => update.mutate({ userId: user.id, body: { active: !user.active } })}
                          className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700"
                        >
                          {user.active ? "Disable" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const password = window.prompt("Enter a new temporary password (12+ characters):");
                            if (password) reset.mutate({ userId: user.id, password });
                          }}
                          className="rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800"
                        >
                          Reset password
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
