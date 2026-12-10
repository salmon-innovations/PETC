import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import clsx from "clsx";
import { api } from "../../api/webClient";
import { formatCentavos } from "../../utils/money";
import { type BillingContact, ContactFields, emptyContact, emptyLtmsSetup, LtmsFields, requestMessage } from "../centers/OnboardingFields";

interface CenterWallet {
  tenantId: string;
  balanceCentavos: number;
  low: boolean;
  negative: boolean;
  blockedCount: number;
  chargePerUploadCentavos: number;
  lowBalanceThresholdCentavos: number;
}

interface Center {
  id: string;
  slug: string;
  name: string;
  activeLicenses: number;
  activeLaneCount?: number;
  lastSync: string | null;
}

const addSchema = z.object({
  name: z.string().min(2, "Name required"),
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/, "Lowercase letters, numbers, hyphens only"),
});
type AddForm = z.infer<typeof addSchema>;

export default function CentersPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [contact, setContact] = useState<BillingContact>(emptyContact);
  const [ltms, setLtms] = useState(emptyLtmsSetup);
  const [includeLtms, setIncludeLtms] = useState(false);

  const centersQuery = useQuery<Center[]>({
    queryKey: ["centers"],
    queryFn: () => api.get<Center[]>("/tenants").then((r) => r.data),
  });

  const walletsQuery = useQuery<CenterWallet[]>({
    queryKey: ["wallet-centers"],
    queryFn: () => api.get<CenterWallet[]>("/wallet/centers").then((r) => r.data),
  });
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } =
    useForm<AddForm>({ resolver: zodResolver(addSchema) });

  const addMutation = useMutation({
    gcTime: 0,
    mutationFn: async (data: AddForm) => {
      try {
        return (await api.post<Center>("/tenants", { ...data, billingContact: contact, ltms: includeLtms ? ltms : undefined })).data;
      } catch (e) {
        throw new Error(requestMessage(e, "Unable to add the center."));
      }
    },
    onSuccess: (center) => {
      reset();
      setLtms(emptyLtmsSetup);
      void qc.invalidateQueries({ queryKey: ["centers"] });
      navigate(`/centers/${center.id}`);
    },
  });

  if (centersQuery.isPending || walletsQuery.isPending) {
    return <PageStatus message="Loading emission testing centers…" />;
  }

  if (centersQuery.isError || walletsQuery.isError) {
    return <PageStatus error message="Unable to load centers from the cloud backend." />;
  }

  const centers = centersQuery.data;
  const walletByTenant = Object.fromEntries(
    walletsQuery.data.map((wallet) => [wallet.tenantId, wallet])
  );

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <h1 className="text-xl font-bold text-gray-800">Emission Testing Centers</h1>

      {/* Add center form */}
      <form
        onSubmit={handleSubmit((v) => addMutation.mutate(v))}
        className="bg-white rounded-xl shadow p-5 space-y-4"
      >
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="center-name" className="block text-xs font-medium text-gray-600 mb-1">Center Name</label>
            <input id="center-name" {...register("name")} placeholder="Makati ETC" className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
            {errors.name && <p className="mt-0.5 text-xs text-red-600">{errors.name.message}</p>}
          </div>
          <div>
            <label htmlFor="center-slug" className="block text-xs font-medium text-gray-600 mb-1">Slug (URL key)</label>
            <input id="center-slug" {...register("slug")} placeholder="makati-etc" className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
            {errors.slug && <p className="mt-0.5 text-xs text-red-600">{errors.slug.message}</p>}
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Billing contact</legend>
          <ContactFields value={contact} onChange={setContact} />
        </fieldset>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={includeLtms} onChange={(e) => {
          setIncludeLtms(e.target.checked);
          if (!e.target.checked) setLtms(emptyLtmsSetup);
        }} /> Set up LTMS credentials now</label>
        {includeLtms && <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">LTMS setup</legend>
          <p className="text-xs text-gray-600">Use synthetic credentials in UAT. Uploads stay disabled until separately approved.</p>
          <LtmsFields value={ltms} onChange={setLtms} />
        </fieldset>}
        {addMutation.error && <p role="alert" className="text-sm text-red-700">{addMutation.error.message}</p>}
        <button
          type="submit"
          disabled={isSubmitting || addMutation.isPending}
          className="rounded-lg bg-blue-600 px-5 py-2 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          Add Center
        </button>
      </form>

      {/* Centers table */}
      <div className="bg-white rounded-xl shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b text-xs text-gray-500 uppercase tracking-wide">
            <tr>
              {["Name", "Slug", "Price / CEC", "Balance", "Active lanes", "Last Sync", ""].map((h) => (
                <th key={h} className="px-5 py-3 text-left font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {centers.map((c) => {
              const w = walletByTenant[c.id];
              return (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="px-5 py-3 font-medium">
                    <Link to={`/centers/${c.id}`} className="hover:underline">{c.name}</Link>
                  </td>
                  <td className="px-5 py-3 font-mono text-gray-500">{c.slug}</td>
                  <td className="px-5 py-3 text-gray-700">
                    {w ? formatCentavos(w.chargePerUploadCentavos) : "—"}
                  </td>
                  <td className={clsx(
                    "px-5 py-3 font-medium",
                    w?.negative ? "text-red-600" : w?.low ? "text-amber-600" : "text-gray-700"
                  )}>
                    {w ? formatCentavos(w.balanceCentavos) : "—"}
                    {w && w.blockedCount > 0 && (
                      <span className="ml-2 text-xs text-amber-700">{w.blockedCount} held</span>
                    )}
                  </td>
                  <td className="px-5 py-3">{c.activeLaneCount ?? c.activeLicenses}</td>
                  <td className="px-5 py-3 text-gray-500">
                    {c.lastSync ? new Date(c.lastSync).toLocaleString() : "Never"}
                  </td>
                  <td className="px-5 py-3">
                    <Link to={`/centers/${c.id}`} className="text-blue-600 hover:underline text-xs">
                      Manage
                    </Link>
                  </td>
                </tr>
              );
            })}
            {centers.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-gray-400">No centers yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PageStatus({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <h1 className="text-xl font-bold text-gray-800">Emission Testing Centers</h1>
      <div
        role={error ? "alert" : "status"}
        className={error
          ? "rounded-xl border border-red-300 bg-red-50 p-5 text-sm text-red-800"
          : "rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-600"}
      >
        {message}
      </div>
    </div>
  );
}
