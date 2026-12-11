import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import clsx from "clsx";
import { motion, AnimatePresence } from "framer-motion";
import {
  Buildings,
  PlusCircle,
  ArrowRight,
  AddressBook,
  ShieldCheck,
  WarningCircle,
} from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import { formatCentavos } from "../../utils/money";
import {
  type BillingContact,
  ContactFields,
  emptyContact,
  emptyLtmsSetup,
  LtmsFields,
  requestMessage,
} from "../centers/OnboardingFields";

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

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AddForm>({ resolver: zodResolver(addSchema) });

  const addMutation = useMutation({
    gcTime: 0,
    mutationFn: async (data: AddForm) => {
      try {
        return (
          await api.post<Center>("/tenants", {
            ...data,
            billingContact: contact,
            ltms: includeLtms ? ltms : undefined,
          })
        ).data;
      } catch (e) {
        throw new Error(requestMessage(e, "Unable to add the center."));
      }
    },
    onSuccess: (center) => {
      reset();
      setContact(emptyContact);
      setLtms(emptyLtmsSetup);
      setIncludeLtms(false);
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
    <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Emission Testing Centers
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
            Register accredited stations, configure billing contacts &amp; LTMS, and manage lane keys
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-extrabold text-slate-700 shadow-card">
          <Buildings size={14} weight="fill" className="text-emerald-600" />
          <span className="num-display">{centers.length} centers</span>
        </span>
      </div>

      {/* Add center form */}
      <motion.form
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        onSubmit={handleSubmit((v) => addMutation.mutate(v))}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 sm:p-6 space-y-5"
      >
        {/* Center Name & Slug */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="center-name"
              className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5"
            >
              Center Name
            </label>
            <input
              id="center-name"
              {...register("name")}
              placeholder="Makati ETC"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder-slate-400 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            {errors.name && (
              <p className="mt-1 text-xs font-bold text-red-600">{errors.name.message}</p>
            )}
          </div>
          <div>
            <label
              htmlFor="center-slug"
              className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5"
            >
              Slug (URL key)
            </label>
            <input
              id="center-slug"
              {...register("slug")}
              placeholder="makati-etc"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm font-mono font-semibold text-slate-900 placeholder-slate-400 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            {errors.slug && (
              <p className="mt-1 text-xs font-bold text-red-600">{errors.slug.message}</p>
            )}
          </div>
        </div>

        {/* Billing contact */}
        <fieldset className="space-y-3 pt-4 border-t border-slate-100">
          <legend className="text-sm font-black text-slate-800 flex items-center gap-2">
            <AddressBook size={16} weight="fill" className="text-emerald-600" />
            <span>Billing contact</span>
          </legend>
          <ContactFields value={contact} onChange={setContact} />
        </fieldset>

        {/* Optional LTMS credentials */}
        <div className="pt-2 space-y-3">
          <label className="inline-flex items-center gap-2.5 text-sm font-bold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeLtms}
              onChange={(e) => {
                setIncludeLtms(e.target.checked);
                if (!e.target.checked) setLtms(emptyLtmsSetup);
              }}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Set up LTMS credentials now</span>
          </label>

          <AnimatePresence>
            {includeLtms && (
              <motion.fieldset
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} weight="fill" className="text-emerald-600" />
                  <legend className="text-sm font-black text-slate-800">LTMS setup</legend>
                </div>
                <p className="text-xs font-medium text-slate-600">
                  Use synthetic credentials in UAT. Uploads stay disabled until separately approved.
                </p>
                <LtmsFields value={ltms} onChange={setLtms} />
              </motion.fieldset>
            )}
          </AnimatePresence>
        </div>

        {addMutation.error && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 flex items-center gap-2"
          >
            <WarningCircle size={16} weight="fill" className="text-red-600 flex-shrink-0" />
            <span>{addMutation.error.message}</span>
          </p>
        )}

        <div className="pt-1">
          <motion.button
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={isSubmitting || addMutation.isPending}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-6 py-2.5 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
          >
            <PlusCircle size={18} weight="bold" />
            <span>{addMutation.isPending ? "Adding Center…" : "Add Center"}</span>
          </motion.button>
        </div>
      </motion.form>

      {/* Centers table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] text-slate-500 uppercase tracking-wider">
              <tr>
                {["Name", "Slug", "Price / CEC", "Balance", "Active lanes", "Last Sync", ""].map((h) => (
                  <th key={h} className="px-5 py-3.5 text-left font-extrabold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {centers.map((c) => {
                const w = walletByTenant[c.id];
                return (
                  <tr key={c.id} className="hover:bg-slate-50/90 transition-colors">
                    <td className="px-5 py-3.5 font-bold text-slate-900">
                      <Link
                        to={`/centers/${c.id}`}
                        className="hover:text-emerald-700 transition-colors"
                      >
                        {c.name}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500">{c.slug}</td>
                    <td className="px-5 py-3.5 font-mono font-semibold text-slate-700 num-display">
                      {w ? formatCentavos(w.chargePerUploadCentavos) : "—"}
                    </td>
                    <td
                      className={clsx(
                        "px-5 py-3.5 font-black font-mono num-display whitespace-nowrap",
                        w?.negative ? "text-red-600" : w?.low ? "text-amber-600" : "text-slate-800"
                      )}
                    >
                      {w ? formatCentavos(w.balanceCentavos) : "—"}
                      {w && w.blockedCount > 0 && (
                        <span className="ml-2 inline-flex rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
                          {w.blockedCount} held
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-bold text-slate-700 num-display">
                      {c.activeLaneCount ?? c.activeLicenses}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {c.lastSync ? new Date(c.lastSync).toLocaleString() : "Never"}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        to={`/centers/${c.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 px-2.5 py-1 text-xs font-extrabold text-emerald-800 transition-colors"
                      >
                        <span>Manage</span>
                        <ArrowRight size={13} weight="bold" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {centers.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-400 text-sm font-semibold">
                    No centers yet.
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

function PageStatus({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
        Emission Testing Centers
      </h1>
      <div
        role={error ? "alert" : "status"}
        className={
          error
            ? "rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-bold text-red-800"
            : "rounded-2xl border border-slate-200 bg-white p-5 text-sm font-semibold text-slate-600 shadow-card"
        }
      >
        {message}
      </div>
    </div>
  );
}
