import { isAxiosError } from "axios";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/webClient";
import { type BillingContact, ContactFields, emptyLtmsSetup, LtmsFields, requestMessage } from "./OnboardingFields";

interface LtmsStatus {
  enabled: boolean;
  ltmsUsername: string;
  credentialVerificationState: string;
}

export default function CenterOnboardingPanel({ tenantId }: { tenantId: string }) {
  const qc = useQueryClient();
  const contactPath = `/tenants/${tenantId}/billing-contact`;
  const ltmsPath = `/ltms/centers/${tenantId}`;
  const [contactDraft, setContactDraft] = useState<BillingContact | null>(null);
  const [ltmsDraft, setLtmsDraft] = useState(emptyLtmsSetup);
  const [showSetup, setShowSetup] = useState(false);
  const contactKey = ["billing-contact", tenantId];
  const ltmsKey = ["ltms-config", tenantId];

  const contact = useQuery({ queryKey: contactKey, queryFn: () => api.get<BillingContact>(contactPath).then((r) => r.data) });
  const ltms = useQuery({
    queryKey: ltmsKey,
    queryFn: async () => {
      try {
        return (await api.get<LtmsStatus>(ltmsPath)).data;
      } catch (e) {
        if (isAxiosError(e) && e.response?.status === 404) return null;
        throw e;
      }
    },
  });
  const saveContact = useMutation({
    mutationFn: async (value: BillingContact) => (await api.put<BillingContact>(contactPath, value)).data,
    onSuccess: (value) => { qc.setQueryData(contactKey, value); setContactDraft(null); },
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

  return <>
    <section className="bg-white rounded-xl shadow p-5 space-y-3">
      <h2 className="font-semibold text-sm text-gray-700">Billing contact</h2>
      {contact.data && <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (contactDraft) saveContact.mutate(contactDraft);
      }}>
        <ContactFields value={contactDraft ?? contact.data} onChange={setContactDraft} />
        <button className="rounded-lg bg-blue-600 px-4 py-2 text-white text-sm disabled:opacity-50" disabled={!contactDraft || saveContact.isPending}>Save billing contact</button>
        {saveContact.isSuccess && !contactDraft && <span className="ml-3 text-sm text-green-700" role="status">Saved</span>}
        {saveContact.error && <p role="alert" className="text-xs text-red-700">{requestMessage(saveContact.error, "Unable to save the billing contact.")}</p>}
      </form>}
      {contact.isError && <p role="alert" className="text-xs text-red-700">Unable to load the billing contact.</p>}
    </section>
    <section className="bg-white rounded-xl shadow p-5 space-y-3">
      <h2 className="font-semibold text-sm text-gray-700">LTMS setup</h2>
      {ltms.data && <p className="text-sm text-gray-700">
        {ltms.data.ltmsUsername} · {ltms.data.credentialVerificationState} · Uploads {ltms.data.enabled ? "enabled for center" : "disabled for center"}
      </p>}
      {ltms.data === null && !showSetup && <button type="button" onClick={() => setShowSetup(true)} className="text-sm text-blue-600">Set up LTMS credentials</button>}
      {ltms.isError && <p role="alert" className="text-xs text-red-700">Unable to load LTMS status.</p>}
      {showSetup && ltms.data === null && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveLtms.mutate(); }}>
        <p className="text-xs text-gray-600">Use synthetic credentials in UAT. Uploads stay disabled until separately approved.</p>
        <LtmsFields value={ltmsDraft} onChange={setLtmsDraft} />
        <button className="rounded-lg bg-blue-600 px-4 py-2 text-white text-sm disabled:opacity-50" disabled={saveLtms.isPending}>Save LTMS credentials</button>
        <button type="button" onClick={() => { setShowSetup(false); setLtmsDraft(emptyLtmsSetup); saveLtms.reset(); }} className="ml-3 text-sm text-gray-600" disabled={saveLtms.isPending}>Cancel</button>
        {saveLtms.error && <p role="alert" className="text-xs text-red-700">{saveLtms.error.message}</p>}
      </form>}
    </section>
  </>;
}
