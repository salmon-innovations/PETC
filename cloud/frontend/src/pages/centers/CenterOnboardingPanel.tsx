import { isAxiosError } from "axios";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  AddressBook,
  ShieldCheck,
  CheckCircle,
  WarningCircle,
  FloppyDisk,
  PlusCircle,
} from "@phosphor-icons/react";
import { api } from "../../api/webClient";
import {
  type BillingContact,
  ContactFields,
  emptyContact,
  emptyLtmsSetup,
  LtmsFields,
  requestMessage,
} from "./OnboardingFields";

interface LtmsStatus {
  enabled: boolean;
  ltmsUsername: string;
  credentialVerificationState: string;
}

interface AccreditationStatus {
  petcAccrExp: string;
  petcAuthExp: string;
  revision: number;
  updatedAt: string;
}

const emptyAccreditation: AccreditationStatus = {
  petcAccrExp: "", petcAuthExp: "", revision: 0, updatedAt: "",
};
interface Technician { id: string; fullName: string; tesdaAccrNo: string; tesdaExpDate: string; active: boolean; }
const emptyTechnician = { fullName: "", tesdaAccrNo: "", tesdaExpDate: "", active: true };

export default function CenterOnboardingPanel({ tenantId }: { tenantId: string }) {
  const qc = useQueryClient();
  const contactPath = `/tenants/${tenantId}/billing-contact`;
  const ltmsPath = `/ltms/centers/${tenantId}`;
  const [contactDraft, setContactDraft] = useState<BillingContact | null>(null);
  const [ltmsDraft, setLtmsDraft] = useState(emptyLtmsSetup);
  const [showSetup, setShowSetup] = useState(false);
  const [accreditationDraft, setAccreditationDraft] = useState<AccreditationStatus | null>(null);
  const [technicianDraft, setTechnicianDraft] = useState(emptyTechnician);
  const contactKey = ["billing-contact", tenantId];
  const ltmsKey = ["ltms-config", tenantId];
  const accreditationKey = ["ltms-accreditation", tenantId];
  const techniciansKey = ["ltms-technicians", tenantId];

  const contact = useQuery({
    queryKey: contactKey,
    queryFn: async () => {
      try {
        return (await api.get<BillingContact>(contactPath)).data;
      } catch (e) {
        if (isAxiosError(e) && e.response?.status === 404) return emptyContact;
        throw e;
      }
    },
  });

  const ltms = useQuery({
    queryKey: ltmsKey,
    queryFn: async () => {
      try {
        const response = await api.get<LtmsStatus>(ltmsPath);
        return response.status === 204 ? null : response.data;
      } catch (e) {
        if (isAxiosError(e) && e.response?.status === 404) return null;
        throw e;
      }
    },
  });

  const accreditation = useQuery({
    queryKey: accreditationKey,
    queryFn: async () => {
      const response = await api.get<AccreditationStatus>(`${ltmsPath}/accreditation`);
      return response.status === 204 ? null : response.data;
    },
  });

  const saveAccreditation = useMutation({
    mutationFn: async (value: AccreditationStatus) =>
      (await api.put<AccreditationStatus>(`${ltmsPath}/accreditation`, value)).data,
    onSuccess: (value) => {
      qc.setQueryData(accreditationKey, value);
      setAccreditationDraft(null);
    },
  });
  const technicians = useQuery({ queryKey: techniciansKey, queryFn: async () => (await api.get<Technician[]>(`${ltmsPath}/technicians`)).data });
  const addTechnician = useMutation({
    mutationFn: async () => (await api.post<Technician>(`${ltmsPath}/technicians`, technicianDraft)).data,
    onSuccess: () => { setTechnicianDraft(emptyTechnician); qc.invalidateQueries({ queryKey: techniciansKey }); },
  });

  const saveContact = useMutation({
    mutationFn: async (value: BillingContact) =>
      (await api.put<BillingContact>(contactPath, value)).data,
    onSuccess: (value) => {
      qc.setQueryData(contactKey, value);
      setContactDraft(null);
    },
  });

  const saveLtms = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      try {
        return (await api.post<LtmsStatus>(`${ltmsPath}/onboarding`, ltmsDraft)).data;
      } catch (e) {
        throw new Error(requestMessage(e, "Unable to set up LTMS."));
      }
    },
    onSuccess: (value) => {
      qc.setQueryData(ltmsKey, value);
      setLtmsDraft(emptyLtmsSetup);
      setShowSetup(false);
    },
  });

  return (
    <>
      {/* Billing Contact */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 flex-shrink-0">
            <AddressBook size={18} weight="fill" />
          </div>
          <div>
            <h2 className="font-black text-sm text-slate-800">Billing contact</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Primary contact person, email, and phone for postpaid statements and wallet alerts.
            </p>
          </div>
        </div>

        {contact.data && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (contactDraft) saveContact.mutate(contactDraft);
            }}
          >
            <ContactFields value={contactDraft ?? contact.data} onChange={setContactDraft} />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-4 py-2.5 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
                disabled={!contactDraft || saveContact.isPending}
              >
                <FloppyDisk size={16} weight="bold" />
                <span>{saveContact.isPending ? "Saving…" : "Save billing contact"}</span>
              </button>
              {saveContact.isSuccess && !contactDraft && (
                <span
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700"
                  role="status"
                >
                  <CheckCircle size={15} weight="fill" />
                  <span>Saved</span>
                </span>
              )}
            </div>
            {saveContact.error && (
              <p role="alert" className="text-xs font-bold text-red-600 flex items-center gap-1.5">
                <WarningCircle size={15} weight="fill" />
                <span>{requestMessage(saveContact.error, "Unable to save the billing contact.")}</span>
              </p>
            )}
          </form>
        )}

        {contact.isError && (
          <p role="alert" className="text-xs font-bold text-red-600">
            Unable to load the billing contact.
          </p>
        )}
      </section>

      {/* LTMS Setup */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600 flex-shrink-0">
              <ShieldCheck size={18} weight="fill" />
            </div>
            <div>
              <h2 className="font-black text-sm text-slate-800">LTMS setup</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Per-center LTO LTMS credentials and upload approval status.
              </p>
            </div>
          </div>

          {ltms.data && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                ltms.data.enabled
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-amber-50 border-amber-200 text-amber-800"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  ltms.data.enabled ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {ltms.data.enabled ? "Uploads enabled" : "Uploads disabled"}
            </span>
          )}
        </div>

        {ltms.data && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 text-xs sm:text-sm font-semibold text-slate-700 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono font-bold text-slate-900">{ltms.data.ltmsUsername}</span>
            <span className="text-slate-300">·</span>
            <span>{ltms.data.credentialVerificationState}</span>
            <span className="text-slate-300">·</span>
            <span>Uploads {ltms.data.enabled ? "enabled for center" : "disabled for center"}</span>
          </div>
        )}

        {ltms.data === null && !showSetup && (
          <button
            type="button"
            onClick={() => setShowSetup(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-4 py-2 text-xs font-extrabold text-emerald-800 transition-colors cursor-pointer"
          >
            <PlusCircle size={15} weight="bold" />
            <span>Set up LTMS credentials</span>
          </button>
        )}

        {ltms.isError && (
          <p role="alert" className="text-xs font-bold text-red-600">
            Unable to load LTMS status.
          </p>
        )}

        <form
          className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveAccreditation.mutate(accreditationDraft ?? accreditation.data ?? emptyAccreditation);
          }}
        >
          <div>
            <h3 className="text-xs font-black text-slate-800">Accreditation</h3>
            <p className="text-xs text-slate-500 mt-0.5">Cloud-approved values sent to LTMS. All dates use YYYY-MM-DD.</p>
          </div>
          {([
            ["petcAccrExp", "DTI certificate expiry", "date"],
            ["petcAuthExp", "DOTr authorization expiry", "date"],
          ] as const).map(([field, label, type]) => {
            const value = accreditationDraft ?? accreditation.data ?? emptyAccreditation;
            return (
              <label key={field} className="block text-xs font-bold text-slate-600">
                {label}
                <input
                  required
                  type={type}
                  value={value[field]}
                  onChange={(e) => setAccreditationDraft({ ...value, [field]: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
                />
              </label>
            );
          })}
          <div className="flex items-center gap-3">
            <button type="submit" disabled={saveAccreditation.isPending}
              className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50">
              {saveAccreditation.isPending ? "Saving…" : "Save accreditation"}
            </button>
            {accreditation.data && <span className="text-xs text-slate-500">Revision {accreditation.data.revision}</span>}
          </div>
          {accreditation.isError && <p role="alert" className="text-xs font-bold text-red-600">Unable to load accreditation.</p>}
          {saveAccreditation.error && <p role="alert" className="text-xs font-bold text-red-600">{requestMessage(saveAccreditation.error, "Unable to save accreditation.")}</p>}
        </form>

        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div><h3 className="text-xs font-black text-slate-800">Authorized testing technicians</h3><p className="text-xs text-slate-500">Add every technician who may perform an LTMS test. Each has an individual TESDA credential.</p></div>
          {technicians.data?.map((item) => <div key={item.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"><span className="font-bold">{item.fullName}</span><span className="text-slate-500"> · {item.tesdaAccrNo} · expires {item.tesdaExpDate}</span></div>)}
          <form className="grid grid-cols-1 sm:grid-cols-3 gap-3" onSubmit={(e) => { e.preventDefault(); addTechnician.mutate(); }}>
            <input required placeholder="Full technician name" value={technicianDraft.fullName} onChange={(e) => setTechnicianDraft({ ...technicianDraft, fullName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input required placeholder="TESDA certificate number" value={technicianDraft.tesdaAccrNo} onChange={(e) => setTechnicianDraft({ ...technicianDraft, tesdaAccrNo: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input required type="date" value={technicianDraft.tesdaExpDate} onChange={(e) => setTechnicianDraft({ ...technicianDraft, tesdaExpDate: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button type="submit" disabled={addTechnician.isPending} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50">{addTechnician.isPending ? "Adding…" : "Add technician"}</button>
          </form>
          {addTechnician.error && <p role="alert" className="text-xs font-bold text-red-600">{requestMessage(addTechnician.error, "Unable to add technician.")}</p>}
        </section>

        <AnimatePresence>
          {showSetup && ltms.data === null && (
            <motion.form
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="space-y-4 pt-1"
              onSubmit={(e) => {
                e.preventDefault();
                saveLtms.mutate();
              }}
            >
              <p className="text-xs font-medium text-slate-500">
                The password is stored in the approved secret store. Uploads stay disabled until separately approved.
              </p>
              <LtmsFields value={ltmsDraft} onChange={setLtmsDraft} />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-5 py-2.5 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
                  disabled={saveLtms.isPending}
                >
                  {saveLtms.isPending ? "Saving…" : "Save LTMS credentials"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSetup(false);
                    setLtmsDraft(emptyLtmsSetup);
                    saveLtms.reset();
                  }}
                  className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-600 transition-colors cursor-pointer"
                  disabled={saveLtms.isPending}
                >
                  Cancel
                </button>
              </div>
              {saveLtms.error && (
                <p role="alert" className="text-xs font-bold text-red-600 flex items-center gap-1.5">
                  <WarningCircle size={15} weight="fill" />
                  <span>{saveLtms.error.message}</span>
                </p>
              )}
            </motion.form>
          )}
        </AnimatePresence>
      </section>
    </>
  );
}
