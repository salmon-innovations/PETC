import { useState, useEffect } from "react";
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
  Buildings,
  CloudArrowUp,
  WarningCircle,
  ArrowRight,
  Clock,
  Broadcast,
  Wallet,
  CheckCircle,
  Sparkle,
} from "@phosphor-icons/react";
import { useAuthStore } from "../../store/authStore";

const schema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});
type FormValues = z.infer<typeof schema>;

const LIVE_BARS = [42, 68, 54, 86, 72, 94, 62, 80, 90, 76, 88, 96];

export default function LoginPage() {
  const login = useAuthStore((s) => s.login);
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [currentTime, setCurrentTime] = useState(() =>
    new Date().toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    })
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(
        new Date().toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        })
      );
    }, 1000);
    return () => clearInterval(timer);
  }, []);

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
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-slate-50 font-sans selection:bg-emerald-500 selection:text-white overflow-x-hidden">
      {/* ══════════════════════════════════════════════════════════════════
          LEFT PANEL — Deep Midnight Slate Cloud Command Stage (Desktop+)
         ══════════════════════════════════════════════════════════════════ */}
      <section className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between bg-[#060b17] text-white p-10 xl:p-14 overflow-hidden">
        {/* Subtle Architectural Grid Lines */}
        <div
          className="absolute inset-0 opacity-[0.14] pointer-events-none"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage: "radial-gradient(ellipse at 35% 45%, rgba(0,0,0,1) 20%, rgba(0,0,0,0) 78%)",
            WebkitMaskImage: "radial-gradient(ellipse at 35% 45%, rgba(0,0,0,1) 20%, rgba(0,0,0,0) 78%)",
          }}
        />

        {/* Floating Emerald & Cyan Aurora Orbs */}
        <div className="absolute -top-28 -left-24 w-[28rem] h-[28rem] rounded-full bg-emerald-500/20 blur-[120px] pointer-events-none animate-aurora-1" />
        <div className="absolute -bottom-32 -right-24 w-[32rem] h-[32rem] rounded-full bg-cyan-500/15 blur-[130px] pointer-events-none animate-aurora-2" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-teal-500/10 blur-[100px] pointer-events-none" />

        {/* Top Brand & Live Status Row */}
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="relative z-10 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-500 via-teal-400 to-cyan-400 flex items-center justify-center text-slate-950 font-black text-2xl shadow-lg shadow-emerald-500/25 ring-2 ring-emerald-400/25">
              P
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-black tracking-tight text-white">PETC</span>
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 rounded-md">
                  OPERATOR PORTAL
                </span>
              </div>
              <p className="text-xs font-medium text-slate-400 mt-0.5">
                Cloud Operations &amp; Fleet Command
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full bg-slate-900/90 border border-slate-800 px-3.5 py-1.5 text-xs font-bold text-emerald-300">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
            <span>ALL SYSTEMS ONLINE</span>
          </div>
        </motion.div>

        {/* Center Hero Copy + Live Cloud Pipeline Visualization */}
        <div className="relative z-10 my-auto py-8 space-y-8 max-w-xl">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="space-y-4"
          >
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-400/25 px-3.5 py-1 text-xs font-bold text-emerald-300">
              <Sparkle size={14} weight="fill" />
              <span>LTO &amp; DENR Accredited Cloud Platform</span>
            </div>
            <h1 className="text-4xl xl:text-5xl font-black tracking-tight leading-[1.12] text-white">
              Command every emission center{" "}
              <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent">
                in real time.
              </span>
            </h1>
            <p className="text-sm xl:text-base text-slate-400 leading-relaxed font-medium">
              Monitor live LTMS filings, manage multi-center lane credentials, and oversee prepaid wallets and postpaid statements from one responsive web console.
            </p>
          </motion.div>

          {/* Animated Dark Glass Cloud Telemetry Widget */}
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.16 }}
            className="relative rounded-3xl bg-slate-900/75 backdrop-blur-xl border border-slate-800/90 p-5 xl:p-6 shadow-2xl shadow-black/40 space-y-5 overflow-hidden"
          >
            {/* Subtle top glow line */}
            <div className="absolute top-0 inset-x-8 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />

            {/* Pipeline Nodes: Lanes -> Cloud -> LTMS */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 bg-slate-950/80 border border-slate-800 rounded-2xl px-3.5 py-2.5">
                <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400">
                  <Buildings size={17} weight="fill" />
                </div>
                <div>
                  <p className="text-[11px] font-extrabold text-white leading-tight">Centers</p>
                  <p className="text-[10px] font-mono text-slate-400">Multi-Lane</p>
                </div>
              </div>

              {/* Animated Shimmer Beam */}
              <div className="flex-1 h-[2px] bg-slate-800 rounded-full relative overflow-hidden">
                <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-emerald-400 to-transparent animate-shimmer-sweep" />
              </div>

              <div className="relative flex items-center gap-2.5 bg-emerald-500/10 border border-emerald-400/35 rounded-2xl px-3.5 py-2.5 shadow-glow-emerald">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-300">
                  <Broadcast size={17} weight="fill" className="animate-pulse" />
                </div>
                <div>
                  <p className="text-[11px] font-extrabold text-emerald-200 leading-tight">Cloud API</p>
                  <p className="text-[10px] font-mono text-emerald-400">99.9% SLA</p>
                </div>
              </div>

              {/* Animated Shimmer Beam */}
              <div className="flex-1 h-[2px] bg-slate-800 rounded-full relative overflow-hidden">
                <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-cyan-400 to-transparent animate-shimmer-sweep" />
              </div>

              <div className="flex items-center gap-2.5 bg-slate-950/80 border border-slate-800 rounded-2xl px-3.5 py-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-500/15 border border-teal-400/30 flex items-center justify-center text-teal-300">
                  <CloudArrowUp size={17} weight="fill" />
                </div>
                <div>
                  <p className="text-[11px] font-extrabold text-white leading-tight">LTO LTMS</p>
                  <p className="text-[10px] font-mono text-slate-400">Encrypted</p>
                </div>
              </div>
            </div>

            {/* Live Throughput Sparkline Bars */}
            <div className="rounded-2xl bg-slate-950/70 border border-slate-800/80 p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-slate-400 uppercase tracking-wider">Live CEC Dispatch Activity</span>
                <span className="font-mono text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle size={13} weight="fill" />
                  SYNCED
                </span>
              </div>
              <div className="flex items-end justify-between gap-2 h-14 pt-1">
                {LIVE_BARS.map((height, idx) => (
                  <motion.div
                    key={idx}
                    initial={{ scaleY: 0.25, opacity: 0.5 }}
                    animate={{
                      scaleY: [0.65, 1, 0.72],
                      opacity: [0.75, 1, 0.8],
                    }}
                    transition={{
                      duration: 2.2 + (idx % 4) * 0.4,
                      repeat: Infinity,
                      ease: "easeInOut",
                      delay: idx * 0.12,
                    }}
                    style={{ height: `${height}%`, originY: 1 }}
                    className="flex-1 rounded-t-md bg-gradient-to-t from-emerald-600/70 via-teal-400/80 to-cyan-300"
                  />
                ))}
              </div>
            </div>

            {/* Capability Chips */}
            <div className="grid grid-cols-3 gap-2.5 text-[11px] font-bold">
              <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 px-3 py-2 flex items-center gap-2 text-slate-300">
                <Wallet size={15} weight="fill" className="text-emerald-400 flex-shrink-0" />
                <span className="truncate">Immutable Ledger</span>
              </div>
              <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 px-3 py-2 flex items-center gap-2 text-slate-300">
                <ShieldCheck size={15} weight="fill" className="text-teal-400 flex-shrink-0" />
                <span className="truncate">TLS 256-Bit</span>
              </div>
              <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 px-3 py-2 flex items-center gap-2 text-slate-300">
                <Buildings size={15} weight="fill" className="text-cyan-400 flex-shrink-0" />
                <span className="truncate">Lane Key Guard</span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Bottom Accreditation & Live Clock */}
        <div className="relative z-10 flex items-center justify-between gap-4 pt-4 border-t border-slate-800/80 text-xs text-slate-400 font-semibold">
          <span>Republic of the Philippines · Clean Air Act Compliance</span>
          <div className="inline-flex items-center gap-1.5 font-mono text-slate-300 bg-slate-900/90 border border-slate-800 px-3 py-1 rounded-lg num-display">
            <Clock size={14} weight="bold" className="text-emerald-400" />
            <span>{currentTime} PHT</span>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          RIGHT PANEL — Crisp Responsive Sign-In Stage
         ══════════════════════════════════════════════════════════════════ */}
      <section className="relative lg:col-span-6 xl:col-span-5 flex flex-col justify-between bg-[#f8fafc] bg-dot-pattern-light min-h-screen">
        {/* Subtle Top-Right Soft Emerald Halo */}
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-emerald-400/15 blur-[90px] pointer-events-none" />

        {/* Mobile / Tablet Dark Brand Header */}
        <div className="lg:hidden bg-[#090f1e] text-white px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-500 via-teal-400 to-cyan-400 flex items-center justify-center text-slate-950 font-black text-lg shadow-md">
              P
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-black text-base tracking-tight">PETC</span>
                <span className="text-[10px] font-extrabold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-1.5 py-0.5 rounded">
                  PORTAL
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Cloud Operations Console</p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
            <Clock size={13} weight="bold" />
            <span>{currentTime}</span>
          </div>
        </div>

        {/* Centered Sign-In Form */}
        <div className="relative z-10 flex-1 flex items-center justify-center px-5 sm:px-8 lg:px-12 py-10">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="w-full max-w-md space-y-7"
          >
            {/* Header */}
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200/90 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                <ShieldCheck size={14} weight="fill" className="text-emerald-600" />
                <span>Portal Authentication</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900">
                Welcome back
              </h2>
              <p className="text-sm font-medium text-slate-500">
                Sign in with your administrator credentials to manage PETC centers and analytics.
              </p>
            </div>

            {/* Clean Elevated Form Card */}
            <div className="rounded-3xl bg-white border border-slate-200/90 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.08)] p-6 sm:p-8">
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
                {/* Email */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="portal-email"
                    className="block text-xs font-extrabold uppercase tracking-wider text-slate-700"
                  >
                    Email Address
                  </label>
                  <div className="relative group">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-emerald-600 transition-colors pointer-events-none">
                      <EnvelopeSimple size={20} weight="bold" />
                    </div>
                    <input
                      {...register("email")}
                      id="portal-email"
                      type="email"
                      autoComplete="email"
                      disabled={isSubmitting}
                      placeholder="admin@petc.ph"
                      className="w-full rounded-xl border-2 border-slate-200 bg-slate-50/70 pl-11 pr-4 py-3 text-sm sm:text-base font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15 transition-all disabled:opacity-50"
                    />
                  </div>
                  {errors.email && (
                    <motion.p
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-xs font-bold text-red-600 flex items-center gap-1.5 pt-0.5"
                      role="alert"
                    >
                      <WarningCircle size={15} weight="fill" />
                      <span>{errors.email.message}</span>
                    </motion.p>
                  )}
                </div>

                {/* Password */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="portal-password"
                    className="block text-xs font-extrabold uppercase tracking-wider text-slate-700"
                  >
                    Password
                  </label>
                  <div className="relative group">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-emerald-600 transition-colors pointer-events-none">
                      <LockKey size={20} weight="bold" />
                    </div>
                    <input
                      {...register("password")}
                      id="portal-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      disabled={isSubmitting}
                      placeholder="••••••••••••"
                      className="w-full rounded-xl border-2 border-slate-200 bg-slate-50/70 pl-11 pr-11 py-3 text-sm sm:text-base font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15 transition-all disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600 p-1.5 rounded-lg transition-colors cursor-pointer"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeSlash size={19} weight="bold" /> : <Eye size={19} weight="bold" />}
                    </button>
                  </div>
                  {errors.password && (
                    <motion.p
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-xs font-bold text-red-600 flex items-center gap-1.5 pt-0.5"
                      role="alert"
                    >
                      <WarningCircle size={15} weight="fill" />
                      <span>{errors.password.message}</span>
                    </motion.p>
                  )}
                </div>

                {/* Error Alert */}
                <AnimatePresence>
                  {errors.root && (
                    <motion.div
                      initial={{ opacity: 0, y: -6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.98 }}
                      className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 p-3 text-xs sm:text-sm text-red-800 font-bold"
                      role="alert"
                    >
                      <WarningCircle size={18} weight="fill" className="text-red-600 flex-shrink-0 mt-0.5" />
                      <span>{errors.root.message}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Shimmer Submit Button */}
                <motion.button
                  type="submit"
                  disabled={isSubmitting}
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.985 }}
                  className="group relative w-full overflow-hidden rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-base py-3.5 shadow-[0_10px_25px_-5px_rgba(16,185,129,0.35)] disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <div className="absolute inset-0 w-1/2 h-full bg-gradient-to-r from-transparent via-white/25 to-transparent animate-shimmer-sweep pointer-events-none" />
                  {isSubmitting ? (
                    <>
                      <CircleNotch size={20} className="animate-spin text-white" />
                      <span>Signing In…</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In to Portal</span>
                      <ArrowRight
                        size={18}
                        weight="bold"
                        className="group-hover:translate-x-1 transition-transform"
                      />
                    </>
                  )}
                </motion.button>
              </form>
            </div>

            {/* Subtle Trust Caption */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500 px-1">
              <span>Protected by encrypted session tokens</span>
              <span className="font-mono text-[11px] font-bold text-emerald-700">v2.0 CLOUD</span>
            </div>
          </motion.div>
        </div>

        {/* Footer */}
        <footer className="relative z-10 px-6 py-4 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-1.5 text-[11px] font-semibold text-slate-500 text-center sm:text-left">
          <span>© 2026 PETC Operator Portal</span>
          <span className="font-mono">DENR AO 2000-81 · LTO MC 2019-014</span>
        </footer>
      </section>
    </div>
  );
}
