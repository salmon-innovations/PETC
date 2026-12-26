import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import clsx from "clsx";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  ArrowRight,
  AddressBook,
  ShieldCheck,
  WarningCircle,
  MagnifyingGlass,
  X,
} from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import { formatCentavos } from "../../utils/money";
import SlideOverDrawer from "../../components/SlideOverDrawer";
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

type FilterTab = "all" | "healthy" | "attention";

export default function CentersPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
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
      setDrawerOpen(false);
      void qc.invalidateQueries({ queryKey: ["centers"] });
      navigate(`/centers/${center.id}`);
    },
  });

  const centers = centersQuery.data ?? [];
  const walletByTenant = useMemo(
    () => Object.fromEntries((walletsQuery.data ?? []).map((w) => [w.tenantId, w])),
    [walletsQuery.data]
  );

  const totalLanes = useMemo(
    () => centers.reduce((sum, c) => sum + (c.activeLaneCount ?? c.activeLicenses ?? 0), 0),
    [centers]
  );

  const attentionCount = useMemo(
    () =>
      centers.filter((c) => {
        const w = walletByTenant[c.id];
        return Boolean(w && (w.negative || w.low || w.blockedCount > 0));
      }).length,
    [centers, walletByTenant]
  );

  const filteredCenters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return centers.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q) && !c.slug.toLowerCase().includes(q)) {
        return false;
      }
      const w = walletByTenant[c.id];
      const needsAttention = Boolean(w && (w.negative || w.low || w.blockedCount > 0));
      if (filterTab === "attention") return needsAttention;
      if (filterTab === "healthy") return !needsAttention;
      return true;
    });
  }, [centers, walletByTenant, search, filterTab]);

  if (centersQuery.isPending || walletsQuery.isPending) {
    return <PageStatus message="Loading emission testing centers…" />;
  }

  if (centersQuery.isError || walletsQuery.isError) {
    return <PageStatus error message="Unable to load centers from the cloud backend." />;
  }

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-7 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#111827] tracking-tight leading-tight">
            Centers &amp; Lanes
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            Manage accredited emission centers, active lanes, credentials, and wallet balances
          </p>
        </div>
        <motion.button
          whileTap={{ scale: 0.98 }}
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] px-4 py-2 text-[13px] font-medium text-white shadow-sm transition-colors cursor-pointer"
        >
          <Plus size={15} weight="bold" />
          <span>Add Center</span>
        </motion.button>
      </div>

      {/* Compact 3-Metric Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#E6E8E7] px-5 py-4 shadow-card flex items-baseline justify-between">
          <span className="text-xs font-medium text-[#6B7280]">Active Centers</span>
          <span className="text-xl font-semibold text-[#111827] num-display">{centers.length}</span>
        </div>
        <div className="bg-white rounded-2xl border border-[#E6E8E7] px-5 py-4 shadow-card flex items-baseline justify-between">
          <span className="text-xs font-medium text-[#6B7280]">Commissioned Lanes</span>
          <span className="text-xl font-semibold text-[#111827] num-display">{totalLanes}</span>
        </div>
        <div className="bg-white rounded-2xl border border-[#E6E8E7] px-5 py-4 shadow-card flex items-baseline justify-between">
          <span className="text-xs font-medium text-[#6B7280]">Needs Attention</span>
          <span
            className={clsx(
              "text-xl font-semibold num-display",
              attentionCount > 0 ? "text-[#B45309]" : "text-[#111827]"
            )}
          >
            {attentionCount}
          </span>
        </div>
      </div>

      {/* Single Filter Toolbar Card (Matched to Image 1) */}
      <div className="bg-white rounded-2xl border border-[#E6E8E7] shadow-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <MagnifyingGlass
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search center name or slug…"
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E6E8E7] bg-white text-[13px] text-[#111827] placeholder:text-slate-400 focus:border-[#0F766E] outline-none"
          />
        </div>

        <div className="inline-flex items-center rounded-lg border border-[#E6E8E7] overflow-hidden divide-x divide-[#E6E8E7] bg-white">
          {(
            [
              { id: "all", label: "All" },
              { id: "healthy", label: "Funded" },
              { id: "attention", label: `Needs Attention (${attentionCount})` },
            ] as const
          ).map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={clsx(
                  "px-3 h-9 text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer",
                  active
                    ? "bg-[#EAF6F1] text-[#0F766E]"
                    : "text-slate-600 hover:bg-[#F9FAF9] hover:text-[#111827]"
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white rounded-2xl border border-[#E6E8E7] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="border-b border-[#E6E8E7] bg-[#FBFBFA] text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
                <th className="px-5 py-3.5">Center</th>
                <th className="px-4 py-3.5">Lanes</th>
                <th className="px-4 py-3.5 text-right">Price / CEC</th>
                <th className="px-4 py-3.5 text-right">Wallet Balance</th>
                <th className="px-4 py-3.5 text-right">Last Sync</th>
                <th className="px-5 py-3.5 text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F1] text-[13.5px]">
              {filteredCenters.map((c) => {
                const w = walletByTenant[c.id];
                const lanes = c.activeLaneCount ?? c.activeLicenses;
                return (
                  <tr key={c.id} className="hover:bg-[#F9FAF9] transition-colors group border-l-[3px] border-l-transparent hover:border-l-[#0F766E]">
                    <td className="px-5 py-4">
                      <Link
                        to={`/centers/${c.id}`}
                        className="font-medium text-[#111827] group-hover:text-[#0F766E] transition-colors block"
                      >
                        {c.name}
                      </Link>
                      <span className="font-mono text-[11.5px] text-[#6B7280]">{c.slug}</span>
                    </td>
                    <td className="px-4 py-4 text-[#111827] num-display">
                      {lanes} lane{lanes === 1 ? "" : "s"}
                    </td>
                    <td className="px-4 py-4 text-right font-mono num-display text-[#4B5563] whitespace-nowrap">
                      {w ? formatCentavos(w.chargePerUploadCentavos) : "—"}
                    </td>
                    <td className="px-4 py-4 text-right whitespace-nowrap">
                      <span
                        className={clsx(
                          "font-mono num-display font-medium",
                          w?.negative ? "text-[#C8322B]" : w?.low ? "text-[#B45309]" : "text-[#111827]"
                        )}
                      >
                        {w ? formatCentavos(w.balanceCentavos) : "—"}
                      </span>
                      {w && w.blockedCount > 0 && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[#FDEEEC] px-2.5 py-0.5 text-[11px] font-medium text-[#C8322B]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#E5484D]" />
                          {w.blockedCount} held
                        </span>
                      )}
                      {w && w.low && !w.negative && w.blockedCount === 0 && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[#FEF6E7] px-2.5 py-0.5 text-[11px] font-medium text-[#B45309]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
                          Low
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right text-xs text-[#6B7280] whitespace-nowrap">
                      {c.lastSync ? new Date(c.lastSync).toLocaleString() : "Never"}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        to={`/centers/${c.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] group-hover:text-[#0F766E] transition-colors"
                      >
                        <span>Manage</span>
                        <ArrowRight size={13} />
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {filteredCenters.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-14 text-center text-[#6B7280] text-sm">
                    {centers.length === 0 ? "No centers registered yet." : "No centers match your search."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Portal Slide-Over Drawer: Add Center — Backdrop covers Sidebar & Full Viewport */}
      <SlideOverDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} widthClass="max-w-xl">
        <div className="px-6 py-5 border-b border-[#E6E8E7] flex items-center justify-between sticky top-0 bg-white z-10">
          <div>
            <h3 className="text-[15px] font-semibold text-[#111827]">Register New Center</h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Create a station profile, billing contact, and optional LTMS credentials
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Close drawer"
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit((v) => addMutation.mutate(v))}
          className="p-6 space-y-6 flex-1"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="center-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Center Name
              </label>
              <input
                id="center-name"
                {...register("name")}
                placeholder="Makati ETC"
                className="w-full h-10 rounded-lg border border-[#E6E8E7] bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/12 outline-none"
              />
              {errors.name && <p className="mt-1 text-xs text-[#C8322B]">{errors.name.message}</p>}
            </div>
            <div>
              <label htmlFor="center-slug" className="block text-xs font-medium text-slate-700 mb-1.5">
                Slug (URL key)
              </label>
              <input
                id="center-slug"
                {...register("slug")}
                placeholder="makati-etc"
                className="w-full h-10 rounded-lg border border-[#E6E8E7] bg-white px-3 text-sm font-mono text-[#111827] placeholder:text-slate-400 focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/12 outline-none"
              />
              {errors.slug && <p className="mt-1 text-xs text-[#C8322B]">{errors.slug.message}</p>}
            </div>
          </div>

          <fieldset className="space-y-3 pt-4 border-t border-[#F0F2F1]">
            <legend className="text-xs font-semibold text-[#111827] flex items-center gap-1.5">
              <AddressBook size={15} className="text-[#0F766E]" />
              <span>Billing Contact</span>
            </legend>
            <ContactFields value={contact} onChange={setContact} />
          </fieldset>

          <div className="pt-4 border-t border-[#F0F2F1] space-y-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeLtms}
                onChange={(e) => {
                  setIncludeLtms(e.target.checked);
                  if (!e.target.checked) setLtms(emptyLtmsSetup);
                }}
                className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              <span>Set up LTMS credentials now</span>
            </label>

            <AnimatePresence>
              {includeLtms && (
                <motion.fieldset
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.18 }}
                  className="overflow-hidden rounded-xl border border-[#E6E8E7] bg-[#F9FAF9] p-4 space-y-3"
                >
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck size={15} className="text-[#0F766E]" />
                    <legend className="text-xs font-semibold text-[#111827]">LTMS Setup</legend>
                  </div>
                  <p className="text-xs text-[#6B7280]">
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
              className="rounded-lg border border-red-200 bg-[#FDEEEC] px-3.5 py-2.5 text-xs font-medium text-[#C8322B] flex items-center gap-2"
            >
              <WarningCircle size={15} weight="fill" className="text-[#E5484D] flex-shrink-0" />
              <span>{addMutation.error.message}</span>
            </p>
          )}

          <div className="pt-4 border-t border-[#F0F2F1] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-lg border border-[#E6E8E7] bg-white hover:bg-[#F9FAF9] px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || addMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] active:scale-[0.98] disabled:opacity-50 px-4 py-2 text-xs font-medium text-white shadow-sm cursor-pointer"
            >
              <Plus size={14} weight="bold" />
              <span>{addMutation.isPending ? "Registering…" : "Add Center"}</span>
            </button>
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

function PageStatus({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-7 space-y-4">
      <h1 className="text-[26px] font-semibold text-[#111827] tracking-tight">Centers &amp; Lanes</h1>
      <div
        role={error ? "alert" : "status"}
        className={
          error
            ? "rounded-2xl border border-red-200 bg-[#FDEEEC] p-4 text-sm font-medium text-[#C8322B]"
            : "rounded-2xl border border-[#E6E8E7] bg-white p-4 text-sm text-[#6B7280] shadow-card"
        }
      >
        {message}
      </div>
    </div>
  );
}
