import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  EnvelopeSimple,
  LockKey,
  Eye,
  EyeSlash,
  CircleNotch,
  ShieldCheck,
  WarningCircle,
  ArrowRight,
} from "@phosphor-icons/react";
import { useAuthStore } from "../../store/authStore";
import { BrandMark } from "../../components/AppShell";

const schema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});
type FormValues = z.infer<typeof schema>;

const PREVIEW_ROWS = [
  { cec: "20260338800142", center: "Marilao ETC · Lane 2", status: "Accepted", tone: "good", amount: "₱25.00" },
  { cec: "20260338800141", center: "Cubao Main · Lane 1",  status: "In Flight", tone: "info", amount: "₱25.00" },
  { cec: "20260338800140", center: "Calamba ETC · Lane 3", status: "Accepted", tone: "good", amount: "₱25.00" },
];

export default function LoginPage() {
  const login = useAuthStore((s) => s.login);
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async ({ email, password }: FormValues) => {
    try {
      await login(email, password);
      navigate("/dashboard");
    } catch (err: any) {
      const message =
        err?.response?.data?.detail ??
        err?.response?.data?.message ??
        "Invalid email or password. Please verify your credentials.";
      setError("root", { message });
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#F7F8F7] text-[#111827] font-sans selection:bg-[#0F766E] selection:text-white">
      {/* ── Left Column: Clean Editorial Sign-In ── */}
      <section className="lg:col-span-5 bg-white flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-14 xl:px-16 border-b lg:border-b-0 lg:border-r border-[#E6E8E7]">
        {/* Brand Header (Exact match with Sidebar) */}
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="flex items-center gap-3"
        >
          <BrandMark className="w-8 h-8" />
          <div className="leading-tight">
            <span className="block text-[15px] font-semibold tracking-tight text-[#111827]">
              DIGIFLASH PETC
            </span>
            <span className="block text-[12px] text-[#6B7280] mt-0.5">
              Cloud Portal
            </span>
          </div>
        </motion.div>

        {/* Form Container */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-sm mx-auto my-12"
        >
          <h1 className="text-[26px] font-semibold tracking-tight text-[#111827]">
            Sign in to DIGIFLASH PETC Cloud Portal
          </h1>
          <p className="mt-2 text-sm text-[#6B7280] leading-relaxed">
            Inspect LTMS filings, manage emission centers and lanes, and reconcile billing.
          </p>

          <AnimatePresence>
            {errors.root && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                role="alert"
                className="mt-6 flex items-start gap-2.5 rounded-xl bg-[#FDEEEC] border border-red-200/90 px-3.5 py-3 text-xs font-medium text-[#C8322B]"
              >
                <WarningCircle size={16} weight="fill" className="text-[#E5484D] flex-shrink-0 mt-0.5" />
                <span>{errors.root.message}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-7 space-y-5" noValidate>
            <div>
              <label htmlFor="email" className="block text-[13px] font-medium text-slate-700 mb-1.5">
                Email address
              </label>
              <div className="relative">
                <EnvelopeSimple
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.ph"
                  {...register("email")}
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#E6E8E7] bg-[#F9FAF9] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/12 outline-none transition-all"
                />
              </div>
              {errors.email && (
                <p className="mt-1.5 text-xs text-[#C8322B]">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-[13px] font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <LockKey
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  {...register("password")}
                  className="w-full h-11 pl-10 pr-10 rounded-xl border border-[#E6E8E7] bg-[#F9FAF9] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/12 outline-none transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeSlash size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1.5 text-xs text-[#C8322B]">{errors.password.message}</p>
              )}
            </div>

            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              type="submit"
              disabled={isSubmitting}
              className="w-full h-11 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <CircleNotch size={17} className="animate-spin" />
                  <span>Signing in…</span>
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight size={16} />
                </>
              )}
            </motion.button>
          </form>
        </motion.div>

        {/* Quiet Footer */}
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={15} className="text-[#0F766E]" />
          <span>Protected by LTO / PETC Operator Authentication</span>
        </div>
      </section>

      {/* ── Right Column: Clean Operations Preview Surface (Matched to Image 1) ── */}
      <section className="hidden lg:flex lg:col-span-7 flex-col items-center justify-center p-12 xl:p-16 bg-[#F7F8F7] bg-subtle-dots relative overflow-hidden">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-xl space-y-6"
        >
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF6F1] px-3 py-1 text-xs font-medium text-[#0F766E]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
              Live Fleet &amp; Filing Console
            </span>
            <h2 className="text-2xl xl:text-[28px] font-semibold tracking-tight text-[#111827] leading-snug">
              Calm, reliable visibility across every emission lane.
            </h2>
            <p className="text-sm text-[#6B7280] leading-relaxed">
              Review real-time LTMS submissions, issue lane commissioning keys, and track prepaid balances or postpaid statements in one place.
            </p>
          </div>

          {/* Crisp White Table Preview Card matching Image 1 */}
          <motion.div
            whileHover={{ y: -2 }}
            transition={{ duration: 0.2 }}
            className="bg-white rounded-2xl border border-[#E6E8E7] shadow-card-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[#E6E8E7] bg-[#F9FAF9] flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Recent LTMS Filings</span>
              <span className="text-[11px] font-medium text-[#0F766E] bg-[#EAF6F1] px-2.5 py-0.5 rounded-full">
                98.6% Accepted
              </span>
            </div>
            <div className="divide-y divide-[#F0F2F1]">
              {PREVIEW_ROWS.map((row, idx) => (
                <motion.div
                  key={row.cec}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.24, delay: 0.16 + idx * 0.06 }}
                  className={
                    idx === 0
                      ? "px-5 py-3.5 flex items-center justify-between gap-4 bg-[#EEF8F4]/80 border-l-[3px] border-l-[#0F766E]"
                      : "px-5 py-3.5 flex items-center justify-between gap-4 border-l-[3px] border-l-transparent"
                  }
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={
                        row.tone === "good"
                          ? "inline-flex items-center gap-1.5 rounded-full bg-[#E8F7F0] px-2.5 py-0.5 text-[11px] font-medium text-[#0F766E]"
                          : "inline-flex items-center gap-1.5 rounded-full bg-[#EDF4FF] px-2.5 py-0.5 text-[11px] font-medium text-[#2563EB]"
                      }
                    >
                      <span
                        className={
                          row.tone === "good"
                            ? "w-1.5 h-1.5 rounded-full bg-[#10B981]"
                            : "w-1.5 h-1.5 rounded-full bg-[#3B82F6]"
                        }
                      />
                      {row.status}
                    </span>
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-medium text-[#111827] truncate">{row.cec}</p>
                      <p className="text-[11px] text-[#6B7280] truncate">{row.center}</p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-medium text-slate-700 num-display">
                    {row.amount}
                  </span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      </section>
    </div>
  );
}
