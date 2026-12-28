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
  ShieldCheck,
  MagnifyingGlass,
  CaretDown,
} from "@phosphor-icons/react";
import { useAuthStore } from "../store/authStore";

const NAV = [
  { to: "/dashboard",   label: "Dashboard",   Icon: SquaresFour },
  { to: "/submissions", label: "Submissions", Icon: CloudArrowUp },
  { to: "/centers",     label: "Centers",     Icon: Buildings },
  { to: "/settings",    label: "Settings",    Icon: Gear },
];

function getRouteTitle(pathname: string): string {
  if (pathname.startsWith("/centers/") && pathname.includes("/invoices/")) {
    return "Postpaid Statement";
  }
  if (pathname.startsWith("/centers/")) {
    return "Center Operations";
  }
  switch (pathname) {
    case "/dashboard":
      return "Operations Overview";
    case "/submissions":
      return "LTMS Submissions";
    case "/centers":
      return "Centers & Lanes";
    case "/settings":
      return "Platform Settings";
    default:
      return "Operations Overview";
  }
}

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
  const [sidebarProfileOpen, setSidebarProfileOpen] = useState(false);
  const [navProfileOpen, setNavProfileOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [nowLabel, setNowLabel] = useState("");
  const [updatedSeconds, setUpdatedSeconds] = useState(0);

  const sidebarProfileRef = useRef<HTMLDivElement>(null);
  const navProfileRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMobileNavOpen(false);
    setUpdatedSeconds(0);
  }, [location.pathname]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (sidebarProfileRef.current && !sidebarProfileRef.current.contains(e.target as Node)) {
        setSidebarProfileOpen(false);
      }
      if (navProfileRef.current && !navProfileRef.current.contains(e.target as Node)) {
        setNavProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const datePart = now.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      const timePart = now.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
      setNowLabel(`${datePart} · ${timePart}`);
    };
    updateClock();
    const clockTimer = setInterval(updateClock, 1000);
    const syncTimer = setInterval(() => {
      setUpdatedSeconds((s) => (s >= 14 ? 0 : s + 1));
    }, 1000);
    return () => {
      clearInterval(clockTimer);
      clearInterval(syncTimer);
    };
  }, []);

  const handleLogout = async () => {
    setSidebarProfileOpen(false);
    setNavProfileOpen(false);
    setMobileNavOpen(false);
    await logout();
    navigate("/login");
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    navigate(`/submissions?centerId=${encodeURIComponent(q)}`);
    setSearchQuery("");
  };

  const displayName = user?.fullName || "Portal Admin";
  const displayEmail = user?.email || "admin@petc.ph";
  const displayRole = (user?.role || "super_admin").replace(/_/g, " ");
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "PA";

  const routeTitle = getRouteTitle(location.pathname);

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
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/45"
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
                  isActive ? "text-[#0F766E]" : "text-slate-400"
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
      {/* ── Desktop Left Sidebar ── */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[236px] lg:fixed lg:inset-y-0 lg:left-0 bg-[#F9FAF9] border-r border-[#E6E8E7] z-30 print:hidden">
        {/* Brand Header */}
        <div className="h-16 px-5 flex items-center border-b border-[#E6E8E7]/70">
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
        <div className="flex-1 py-4 overflow-y-auto">
          {renderNavLinks(false)}
        </div>

        {/* Sidebar Footer Profile Dropdown */}
        <div className="px-3 py-3.5 border-t border-[#E6E8E7] relative" ref={sidebarProfileRef}>
          <button
            type="button"
            onClick={() => setSidebarProfileOpen((o) => !o)}
            className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-slate-200/50 transition-colors cursor-pointer outline-none text-left"
            aria-haspopup="true"
            aria-expanded={sidebarProfileOpen}
          >
            <div className="w-8 h-8 rounded-full bg-[#EFEFEF] border border-[#E6E8E7] text-slate-700 font-semibold text-xs flex items-center justify-center flex-shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-[13px] font-medium text-[#111827] truncate">{displayName}</p>
              <p className="text-[11px] text-[#6B7280] capitalize truncate mt-0.5">{displayRole}</p>
            </div>
            <CaretDown
              size={13}
              className={clsx(
                "text-slate-400 transition-transform duration-150 flex-shrink-0",
                sidebarProfileOpen && "rotate-180"
              )}
            />
          </button>

          <AnimatePresence>
            {sidebarProfileOpen && (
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
                    onClick={() => {
                      setSidebarProfileOpen(false);
                      navigate("/settings");
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-700 hover:bg-[#F7F8F7] transition-colors cursor-pointer"
                  >
                    <Gear size={15} className="text-slate-400" />
                    <span>Platform Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-[#C8322B] hover:bg-[#FDEEEC] transition-colors cursor-pointer"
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

      {/* ── Mobile Slide-Over Sidebar (Portal) ── */}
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
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] font-medium text-[#C8322B] hover:bg-[#FDEEEC] transition-colors cursor-pointer"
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
        {/* Crisp Top Navbar (Search, Live Date & Time, and Sign-Out Profile Dropdown) */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-md border-b border-[#E6E8E7] print:hidden">
          <div className="h-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
            {/* Left: Mobile Trigger + Route Title & Sync Status */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                aria-label="Open navigation menu"
              >
                <List size={20} />
              </button>
              <div className="min-w-0 leading-tight">
                <h1 className="text-[16px] sm:text-[17px] font-semibold text-[#111827] tracking-tight truncate">
                  {routeTitle}
                </h1>
                <p className="hidden sm:flex items-center gap-1.5 text-[11.5px] text-[#6B7280] mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                  <span>{updatedSeconds === 0 ? "Updated just now" : `Updated ${updatedSeconds}s ago`}</span>
                </p>
              </div>
            </div>

            {/* Right: Search + Date & Time + Profile Dropdown */}
            <div className="flex items-center gap-3 sm:gap-4 flex-shrink-0">
              {/* Search Bar with ⌘K */}
              <form onSubmit={handleSearch} className="hidden md:block relative">
                <MagnifyingGlass
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search centers, CECs…"
                  aria-label="Search centers or CECs"
                  className="w-52 lg:w-64 h-9 pl-9 pr-11 rounded-xl bg-[#F7F8F7] border border-[#E6E8E7] text-[13px] text-[#111827] placeholder:text-slate-400 focus:bg-white focus:border-[#0F766E] outline-none transition-colors"
                />
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400">
                  ⌘K
                </kbd>
              </form>

              {/* Live Date & Time */}
              {nowLabel && (
                <span className="hidden sm:inline-block text-[13px] text-[#4B5563] num-display whitespace-nowrap">
                  {nowLabel}
                </span>
              )}

              {/* Top Navbar Profile Dropdown (Sign Out & Settings) */}
              <div className="relative" ref={navProfileRef}>
                <button
                  type="button"
                  onClick={() => setNavProfileOpen((o) => !o)}
                  className={clsx(
                    "flex items-center gap-2 rounded-xl border px-2 py-1.5 transition-colors cursor-pointer outline-none",
                    navProfileOpen
                      ? "bg-[#F7F8F7] border-[#D5D9D7]"
                      : "bg-white border-[#E6E8E7] hover:bg-[#F9FAF9]"
                  )}
                  aria-haspopup="true"
                  aria-expanded={navProfileOpen}
                >
                  <div className="w-6 h-6 rounded-full bg-[#EAF6F1] text-[#0F766E] font-semibold text-[11px] flex items-center justify-center flex-shrink-0">
                    {initials}
                  </div>
                  <span className="hidden xl:inline text-[13px] font-medium text-[#111827] max-w-[110px] truncate">
                    {displayName}
                  </span>
                  <CaretDown
                    size={12}
                    className={clsx(
                      "text-slate-400 transition-transform duration-150",
                      navProfileOpen && "rotate-180"
                    )}
                  />
                </button>

                <AnimatePresence>
                  {navProfileOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                      transition={{ duration: 0.14, ease: "easeOut" }}
                      className="absolute right-0 top-[calc(100%+8px)] w-56 bg-white rounded-xl border border-[#E6E8E7] shadow-card-lg z-50 overflow-hidden"
                    >
                      <div className="px-3.5 py-2.5 border-b border-slate-100 bg-[#F9FAF9]">
                        <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{displayEmail}</p>
                      </div>
                      <div className="p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setNavProfileOpen(false);
                            navigate("/settings");
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-700 hover:bg-[#F7F8F7] transition-colors cursor-pointer"
                        >
                          <Gear size={15} className="text-slate-400" />
                          <span>Platform Settings</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-[#C8322B] hover:bg-[#FDEEEC] transition-colors cursor-pointer"
                        >
                          <SignOut size={15} />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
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
