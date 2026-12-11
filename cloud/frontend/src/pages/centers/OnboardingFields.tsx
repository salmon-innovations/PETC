import { isAxiosError } from "axios";

export interface BillingContact {
  name: string | null;
  email: string | null;
  phone: string | null;
}

export interface LtmsSetup {
  username: string;
  businessId: string;
  petcCode: string;
  secretReference: string;
}

export const emptyContact: BillingContact = { name: "", email: "", phone: "" };
export const emptyLtmsSetup: LtmsSetup = { username: "", businessId: "", petcCode: "", secretReference: "" };

const inputClass =
  "mt-1.5 block w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder-slate-400 focus:bg-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition-all";

export function requestMessage(error: unknown, fallback: string) {
  if (isAxiosError<{ detail?: string; message?: string }>(error)) {
    return error.response?.data?.detail ?? error.response?.data?.message ?? fallback;
  }
  return fallback;
}

export function ContactFields({
  value,
  onChange,
}: {
  value: BillingContact;
  onChange: (value: BillingContact) => void;
}) {
  return (
    <div className="grid gap-3.5 sm:grid-cols-3">
      <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
        Contact person
        <input
          className={inputClass}
          value={value.name ?? ""}
          maxLength={120}
          placeholder="Juan Dela Cruz"
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
      </label>
      <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
        Billing email
        <input
          className={inputClass}
          type="email"
          value={value.email ?? ""}
          maxLength={254}
          placeholder="billing@center.ph"
          onChange={(e) => onChange({ ...value, email: e.target.value })}
        />
      </label>
      <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
        Contact phone
        <input
          className={inputClass}
          type="tel"
          value={value.phone ?? ""}
          maxLength={40}
          placeholder="+63 917 000 0000"
          onChange={(e) => onChange({ ...value, phone: e.target.value })}
        />
      </label>
    </div>
  );
}

export function LtmsFields({
  value,
  onChange,
}: {
  value: LtmsSetup;
  onChange: (value: LtmsSetup) => void;
}) {
  return (
    <div className="grid gap-3.5 sm:grid-cols-2">
      <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
        LTMS username
        <input
          className={inputClass}
          required
          value={value.username}
          maxLength={256}
          autoComplete="off"
          placeholder="petc_ltms_user"
          onChange={(e) => onChange({ ...value, username: e.target.value })}
        />
      </label>
      <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
        LTMS password secret reference
        <input
          className={inputClass}
          required
          value={value.secretReference}
          maxLength={1024}
          autoComplete="off"
          placeholder="••••••••••••"
          onChange={(e) => onChange({ ...value, secretReference: e.target.value })}
        />
      </label>
      <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
        LTMS business ID
        <input
          className={inputClass}
          required
          value={value.businessId}
          maxLength={256}
          placeholder="BUS-000123"
          onChange={(e) => onChange({ ...value, businessId: e.target.value })}
        />
      </label>
      <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
        PETC code
        <input
          className={inputClass}
          required
          value={value.petcCode}
          maxLength={256}
          placeholder="12345"
          onChange={(e) => onChange({ ...value, petcCode: e.target.value })}
        />
      </label>
    </div>
  );
}
