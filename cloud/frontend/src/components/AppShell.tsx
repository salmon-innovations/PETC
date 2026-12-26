import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { motion, AnimatePresence } from "framer-motion";
import {
  SquaresFour,
  CloudArrowUp,
  Buildings,
  Gear,
  SignOut,
  List,
  X,
  UserCircle,
  ShieldCheck,
} from "@phosphor-icons/react";
import { useAuthStore } from "../store/authStore";

const NAV = [
  { to: "/dashboard",   label: "Overview",         Icon: SquaresFour },
  { to: "/submissions", label: "Submissions",      Icon: CloudArrowUp },
  { to: "/centers",     label: "Centers & Lanes",  Icon: Buildings },
  { to: "/settings",    label: "Settings",         Icon: Gear },
];

export function BrandMark({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <path
        d="M18 3L31 10.5V25.5L18 33L5 25.5V10.5L18 3Z"
        stroke="#0F766E"
        strokeWidth="2.2"
        fill="#EAF6F1"
      />
      <path
        d="M18 3V18M18 18L31 10.5M18 18L5 10.5M18 18V33"
        stroke="#0F766E"
        strokeWidth="1.6"
        strokeOpacity="0.65"
      />
      <circle cx="18" cy="18" r="3" fill="#0F766E" />
    </svg>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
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

  const handleLogout = async () => {
    setProfileOpen(false);
    setMobileNavOpen(false);
    await logout();
    navigate("/login");
  };

  const displayName = user?.fullName || "Portal Admin";
  const displayEmail = user?.email || "admin@petc.ph";

  const renderNavLinks = (isMobile = false) => (
    <nav aria-label={isMobile ? "Mobile navigation" : "Main navigation"} className="space-y-1 px-3">
      {NAV.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            clsx(
              "relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] font-medium transition-colors outline-none",
              isActive
                ? "text-[#0F766E] font-semibold"
                : "text-slate-700 hover:text-slate-900 hover:bg-slate-200/45"
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <motion.span
                  layoutId={isMobile ? "mobile-nav-indicator" : "sidebar-nav-indicator"}
                  className="absolute inset-0 rounded-xl bg-[#EAF6F1] -z-10"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
              <Icon
                size={19}
                weight={isActive ? "fill" : "regular"}
                className={clsx(
                  "flex-shrink-0 transition-colors",
                  isActive ? "text-[#0F766E]" : "text-slate-500"
                )}
              />
              <span>{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8F7] text-[#111827] font-sans selection:bg-[#0F766E] selection:text-white">
      {/* ── Desktop Left Sidebar (Full Height, Matched to Reference) ── */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[236px] lg:fixed lg:inset-y-0 lg:left-0 bg-[#F9FAF9] border-r border-[#E6E8E7] z-30 print:hidden">
        {/* Brand Header */}
        <div className="px-5 pt-6 pb-5">
          <NavLink to="/dashboard" className="flex items-center gap-3 group outline-none">
            <BrandMark className="w-8 h-8 flex-shrink-0 transition-transform duration-200 group-hover:scale-105" />
            <div className="leading-tight">
              <span className="block text-[15px] font-semibold tracking-tight text-[#111827]">
                DIGIFLASH PETC
              </span>
              <span className="block text-[12px] text-[#6B7280] mt-0.5">
                Cloud Portal
              </span>
            </div>
          </NavLink>
        </div>

        {/* Navigation */}
        <div className="flex-1 py-2 overflow-y-auto">
          {renderNavLinks(false)}
        </div>

        {/* Minimal Footer Operator Row */}
        <div className="px-3 py-3.5 border-t border-[#E6E8E7] relative" ref={profileRef}>
          <div className="flex items-center justify-between gap-2 px-2">
            <button
              type="button"
              onClick={() => setProfileOpen((o) => !o)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-lg py-1 px-1 hover:bg-slate-200/50 transition-colors cursor-pointer outline-none"
              aria-haspopup="true"
              aria-expanded={profileOpen}
            >
              <UserCircle size={22} className="text-slate-500 flex-shrink-0" />
              <span className="text-[13.5px] font-medium text-slate-800 truncate">
                {displayName}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/settings")}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 transition-colors cursor-pointer flex-shrink-0"
              aria-label="Platform settings"
              title="Platform settings"
            >
              <Gear size={18} />
            </button>
          </div>

          <AnimatePresence>
            {profileOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.98 }}
                transition={{ duration: 0.14, ease: "easeOut" }}
                className="absolute left-3 right-3 bottom-[calc(100%+6px)] bg-white rounded-xl border border-[#E6E8E7] shadow-card-lg z-50 overflow-hidden"
              >
                <div className="px-3.5 py-2.5 border-b border-slate-100 bg-[#F9FAF9]">
                  <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{displayEmail}</p>
                </div>
                <div className="p-1">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <SignOut size={15} />
                    <span>Sign Out</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </aside>

      {/* ── Mobile Slide-Over Sidebar (Portal so backdrop covers everything) ── */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {mobileNavOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={() => setMobileNavOpen(false)}
                className="fixed inset-0 bg-slate-950/30 backdrop-blur-[2px] z-[90] lg:hidden"
              >
                <motion.aside
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={{ type: "spring", stiffness: 380, damping: 34 }}
                  onClick={(e) => e.stopPropagation()}
                  className="fixed inset-y-0 left-0 w-72 bg-[#F9FAF9] border-r border-[#E6E8E7] flex flex-col shadow-card-lg"
                >
                  <div className="px-5 py-4 flex items-center justify-between border-b border-[#E6E8E7]">
                    <div className="flex items-center gap-2.5">
                      <BrandMark className="w-7 h-7" />
                      <div className="leading-tight">
                        <span className="block text-[14px] font-semibold tracking-tight text-slate-900">
                          DIGIFLASH PETC
                        </span>
                        <span className="block text-[11px] text-[#6B7280]">
                          Cloud Portal
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileNavOpen(false)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 cursor-pointer"
                      aria-label="Close navigation menu"
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <div className="flex-1 py-4">{renderNavLinks(true)}</div>
                  <div className="p-4 border-t border-[#E6E8E7] space-y-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
                      <p className="text-[11px] text-slate-500 truncate">{displayEmail}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <SignOut size={15} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </motion.aside>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* ── Main Content Column ── */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[236px]">
        {/* Mobile/Tablet Compact Top Bar ONLY (< lg) */}
        <header className="lg:hidden sticky top-0 z-20 h-14 bg-[#F9FAF9]/95 backdrop-blur-md border-b border-[#E6E8E7] px-4 flex items-center justify-between print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <List size={20} />
            </button>
            <NavLink to="/dashboard" className="flex items-center gap-2">
              <BrandMark className="w-6 h-6" />
              <span className="text-sm font-semibold text-slate-900">DIGIFLASH PETC Cloud Portal</span>
            </NavLink>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Live</span>
          </span>
        </header>

        {/* Main Content */}
        <main className="flex-1">
          <div key={location.pathname} className="page-enter">
            {children}
          </div>
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-[#E6E8E7]/80 bg-transparent print:hidden">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-[#0F766E]" />
              <span>DIGIFLASH PETC Cloud Portal</span>
            </span>
            <span className="font-mono text-[11px]">
              DENR AO 2000-81 · LTO MC 2019-014
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
