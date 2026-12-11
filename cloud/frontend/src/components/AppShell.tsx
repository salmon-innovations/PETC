import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChartLineUp,
  CloudArrowUp,
  Buildings,
  Key,
  Gear,
  SignOut,
  CalendarBlank,
  ShieldCheck,
  CaretRight,
  CaretDown,
  List,
  X,
  Receipt,
  Pulse,
  Broadcast,
} from "@phosphor-icons/react";
import { useAuthStore } from "../store/authStore";

const NAV = [
  { to: "/dashboard",   label: "Operations",  Icon: ChartLineUp,  desc: "Live fleet & metrics" },
  { to: "/submissions", label: "Submissions", Icon: CloudArrowUp, desc: "LTMS filing queue" },
  { to: "/centers",     label: "Centers",     Icon: Buildings,    desc: "Stations & wallets" },
  { to: "/licenses",    label: "API Keys",    Icon: Key,          desc: "Lane credentials" },
  { to: "/settings",    label: "Settings",    Icon: Gear,         desc: "Platform & roles" },
];

function getRouteMeta(pathname: string) {
  if (pathname.startsWith("/centers/") && pathname.includes("/invoices/")) {
    return {
      title: "Postpaid Statement Detail",
      subtitle: "Review accepted CECs, payment settlements, and printable invoice",
      Icon: Receipt,
    };
  }
  if (pathname.startsWith("/centers/")) {
    return {
      title: "Center Operations & Wallet",
      subtitle: "Manage lanes, desktop credentials, billing plan, and ledger entries",
      Icon: Buildings,
    };
  }
  switch (pathname) {
    case "/dashboard":
      return {
        title: "Operations Command",
        subtitle: "Real-time uploads, wallet float, receivables, and centers needing attention",
        Icon: ChartLineUp,
      };
    case "/submissions":
      return {
        title: "LTMS Submissions Queue",
        subtitle: "Inspect filing states, certificates, payloads, and ledger charges",
        Icon: CloudArrowUp,
      };
    case "/centers":
      return {
        title: "Emission Testing Centers",
        subtitle: "Provision centers, monitor balances, and manage active lanes",
        Icon: Buildings,
      };
    case "/licenses":
      return {
        title: "API Key Licenses",
        subtitle: "Issue commissioning files, hardware unlock keys, and revoke credentials",
        Icon: Key,
      };
    case "/settings":
      return {
        title: "Platform Settings",
        subtitle: "Billing defaults, retry policies, center users, and system configuration",
        Icon: Gear,
      };
    default:
      return {
        title: "Operator Portal",
        subtitle: "Periodic Emission Testing Center Cloud Console",
        Icon: ChartLineUp,
      };
  }
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const [currentDateTime, setCurrentDateTime] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const dateStr = now.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      const timeStr = now.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      });
      setCurrentDateTime(`${dateStr} · ${timeStr}`);
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleLogout = async () => {
    setProfileOpen(false);
    setMobileNavOpen(false);
    await logout();
    navigate("/login");
  };

  const displayName = user?.fullName || "Portal Administrator";
  const displayEmail = user?.email || "admin@petc.ph";
  const displayRole = user?.role || "super_admin";

  const currentRouteMeta = getRouteMeta(location.pathname);
  const CurrentIcon = currentRouteMeta.Icon;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 font-sans text-slate-900 selection:bg-emerald-500 selection:text-white">
      <div className="h-[2.5px] w-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 sticky top-0 z-50" />

      <header className="sticky top-[2.5px] z-40 bg-[#090f1e]/95 backdrop-blur-xl border-b border-slate-800/90 shadow-lg shadow-slate-950/15">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <NavLink
            to="/dashboard"
            className="flex items-center gap-3 group outline-none flex-shrink-0"
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-cyan-400 flex items-center justify-center text-white font-black text-xl shadow-md shadow-emerald-950/60 ring-2 ring-emerald-400/20 group-hover:scale-105 transition-transform">
              P
            </div>
            <div className="leading-none">
              <div className="flex items-center gap-1.5">
                <span className="font-black text-lg sm:text-xl tracking-tight text-white">
                  PETC
                </span>
                <span className="text-[10px] font-extrabold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.5 rounded-md">
                  CLOUD
                </span>
              </div>
              <span className="hidden sm:block text-[11px] font-semibold text-slate-400 mt-1">
                Operator Portal
              </span>
            </div>
          </NavLink>

          <nav
            aria-label="Main navigation"
            className="hidden lg:flex items-center gap-1 rounded-2xl bg-slate-900/90 border border-slate-800/90 p-1.5 shadow-inner"
          >
            {NAV.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  clsx(
                    "relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors outline-none",
                    isActive ? "text-white" : "text-slate-400 hover:text-slate-100"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="portal-top-nav-pill"
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-emerald-500/20 via-teal-500/20 to-cyan-500/15 border border-emerald-400/35 shadow-glow-emerald -z-10"
                        transition={{ type: "spring", stiffness: 460, damping: 34 }}
                      />
                    )}
                    <Icon
                      size={16}
                      weight={isActive ? "fill" : "bold"}
                      className={isActive ? "text-emerald-400" : "text-slate-400"}
                    />
                    <span>{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3 flex-shrink-0">
            <div className="hidden xl:flex items-center gap-2 rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-300">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span className="text-emerald-400 font-extrabold">API Live</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400 flex items-center gap-1">
                <Broadcast size={13} className="text-teal-400" />
                LTMS
              </span>
            </div>

            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className={clsx(
                  "flex items-center gap-2.5 rounded-xl border px-2 py-1.5 transition-all cursor-pointer outline-none",
                  profileOpen
                    ? "bg-slate-800 border-slate-700"
                    : "bg-slate-900/80 border-slate-800 hover:bg-slate-800/80 hover:border-slate-700"
                )}
                aria-haspopup="true"
                aria-expanded={profileOpen}
              >
                <div className="relative flex-shrink-0">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-emerald-500 to-teal-500 text-white font-black flex items-center justify-center text-xs shadow-sm">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#090f1e]" />
                </div>
                <div className="text-left hidden sm:block pr-0.5">
                  <p className="text-xs font-extrabold text-white leading-tight max-w-[120px] truncate">
                    {displayName}
                  </p>
                  <p className="text-[10px] font-bold text-emerald-400 leading-tight mt-0.5">
                    {displayRole}
                  </p>
                </div>
                <CaretDown
                  size={13}
                  weight="bold"
                  className={clsx(
                    "hidden sm:block text-slate-400 transition-transform duration-200",
                    profileOpen ? "rotate-180" : "rotate-0"
                  )}
                />
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.96 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    className="absolute right-0 top-[calc(100%+10px)] w-60 bg-white rounded-2xl border border-slate-200 shadow-[0_12px_35px_-6px_rgba(15,23,42,0.2)] z-50 overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/90">
                      <p className="text-xs font-black text-slate-900 truncate">{displayName}</p>
                      <p className="text-[11px] font-medium text-slate-500 truncate">{displayEmail}</p>
                    </div>

                    <div className="p-1.5 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          navigate("/settings");
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer group"
                      >
                        <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 group-hover:bg-slate-200 transition-colors flex-shrink-0">
                          <Gear size={15} weight="fill" />
                        </div>
                        <span>Platform Settings</span>
                      </button>
                    </div>

                    <div className="p-1.5 pt-0 border-t border-slate-100 mt-0.5">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-red-600 hover:bg-red-50 transition-colors cursor-pointer group mt-1"
                      >
                        <div className="w-7 h-7 rounded-lg bg-red-50 flex items-center justify-center text-red-500 group-hover:bg-red-100 transition-colors flex-shrink-0">
                          <SignOut size={15} weight="bold" />
                        </div>
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              className="lg:hidden w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
              aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X size={19} weight="bold" /> : <List size={19} weight="bold" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileNavOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: "easeInOut" }}
              className="lg:hidden overflow-hidden border-t border-slate-800/90 bg-[#090f1e]"
            >
              <nav className="max-w-7xl mx-auto px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-2" aria-label="Mobile navigation">
                {NAV.map(({ to, label, Icon, desc }) => (
                  <NavLink
                    key={to}
                    to={to}
                    className={({ isActive }) =>
                      clsx(
                        "flex items-center gap-3 rounded-xl px-3.5 py-2.5 border transition-all",
                        isActive
                          ? "bg-emerald-500/15 border-emerald-400/35 text-white"
                          : "bg-slate-900/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/80 hover:text-white"
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <div
                          className={clsx(
                            "w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0",
                            isActive
                              ? "bg-emerald-500/20 text-emerald-400"
                              : "bg-slate-800 text-slate-400"
                          )}
                        >
                          <Icon size={18} weight={isActive ? "fill" : "bold"} />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-sm font-extrabold leading-tight">{label}</span>
                          <span className="block text-[11px] text-slate-400 truncate mt-0.5">{desc}</span>
                        </div>
                      </>
                    )}
                  </NavLink>
                ))}
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <div className="bg-white/90 backdrop-blur-md border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-600 flex-shrink-0">
              <CurrentIcon size={18} weight="fill" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  Portal
                </span>
                <CaretRight size={11} className="text-slate-400 flex-shrink-0" />
                <h2 className="text-sm sm:text-base font-black text-slate-900 tracking-tight truncate">
                  {currentRouteMeta.title}
                </h2>
              </div>
              <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">
                {currentRouteMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2.5 flex-shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-800">
              <Pulse size={14} weight="bold" className="text-emerald-600" />
              <span>Cloud Sync</span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-slate-50 border border-slate-200/90 px-3 py-1.5 text-xs font-bold text-slate-700">
              <CalendarBlank size={14} weight="bold" className="text-emerald-600" aria-hidden="true" />
              <span className="font-mono num-display">{currentDateTime || "Loading..."}</span>
            </div>
          </div>
        </div>
      </div>

      <main className="flex-1 bg-slate-50/80 bg-dot-pattern">
        <div key={location.pathname} className="page-enter">
          {children}
        </div>
      </main>

      <footer className="bg-white/90 border-t border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 font-semibold">
          <span className="flex items-center gap-1.5">
            <ShieldCheck size={15} weight="fill" className="text-emerald-600" />
            <span>© 2026 PETC Operator Portal · Cloud Operations Console</span>
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            DENR AO 2000-81 · LTO MC 2019-014 COMPLIANT
          </span>
        </div>
      </footer>
    </div>
  );
}
