import { isAxiosError } from "axios";

export interface BillingContact { name: string | null; email: string | null; phone: string | null }
export interface LtmsSetup { username: string; businessId: string; petcCode: string; password: string }

export const emptyContact = { name: "", email: "", phone: "" };
export const emptyLtmsSetup = { username: "", businessId: "", petcCode: "", password: "" };
const input = "mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm";

export function requestMessage(error: unknown, fallback: string) {
  if (isAxiosError<{ detail?: string }>(error) && error.response?.data?.detail) {
    return error.response.data.detail;
  }
  return fallback;
}

export function ContactFields({ value, onChange }: {
  value: BillingContact;
  onChange: (value: BillingContact) => void;
}) {
  return <div className="grid gap-3 sm:grid-cols-3">
    <label className="text-xs text-gray-600">Contact person<input className={input} value={value.name ?? ""} maxLength={120} onChange={(e) => onChange({ ...value, name: e.target.value })} /></label>
    <label className="text-xs text-gray-600">Billing email<input className={input} type="email" value={value.email ?? ""} maxLength={254} onChange={(e) => onChange({ ...value, email: e.target.value })} /></label>
    <label className="text-xs text-gray-600">Contact phone<input className={input} type="tel" value={value.phone ?? ""} maxLength={40} onChange={(e) => onChange({ ...value, phone: e.target.value })} /></label>
  </div>;
}

export function LtmsFields({ value, onChange }: {
  value: LtmsSetup;
  onChange: (value: LtmsSetup) => void;
}) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <label className="text-xs text-gray-600">LTMS username<input className={input} required value={value.username} maxLength={256} autoComplete="off" onChange={(e) => onChange({ ...value, username: e.target.value })} /></label>
    <label className="text-xs text-gray-600">LTMS password<input className={input} type="password" required value={value.password} maxLength={1024} autoComplete="new-password" onChange={(e) => onChange({ ...value, password: e.target.value })} /></label>
    <label className="text-xs text-gray-600">LTMS business ID<input className={input} required value={value.businessId} maxLength={256} onChange={(e) => onChange({ ...value, businessId: e.target.value })} /></label>
    <label className="text-xs text-gray-600">PETC code<input className={input} required value={value.petcCode} maxLength={256} onChange={(e) => onChange({ ...value, petcCode: e.target.value })} /></label>
  </div>;
}
