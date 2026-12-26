import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuthStore } from "./store/authStore";
import AppShell from "./components/AppShell";
import LoginPage from "./pages/auth/LoginPage";
import HardwareRecoveryPage from "./pages/auth/HardwareRecoveryPage";
import RunTestPage from "./pages/test/RunTestPage";
import LtmsUploadPage from "./pages/upload/LtmsUploadPage";
import HistoryPage from "./pages/history/HistoryPage";
import AnalyticsPage from "./pages/analytics/AnalyticsPage";
import SettingsPage from "./pages/settings/SettingsPage";
import CommissioningPage from "./pages/settings/CommissioningPage";
import { sidecarClient } from "./api/sidecarClient";
import { useQuery } from "@tanstack/react-query";
import BillingPage from "./pages/billing/BillingPage";
import ProfilePage from "./pages/profile/ProfilePage";
import AlertContainer from "./components/AlertContainer";

// HashRouter avoids file:// routing issues when Electron loads the built bundle
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
}

function RequireCommissioning({ children }: { children: React.ReactNode }) {
  const { data: status, isPending, isError, refetch } = useQuery({ queryKey: ["sidecar-status"], queryFn: sidecarClient.getStatus, retry: false });
  // Never render an operational route until a sidecar readiness answer exists.
  if (isPending) return <ReadinessLoading />;
  if (isError || !status) return <ReadinessError onRetry={() => void refetch()} />;
  return status.commissioningRequired ? <Navigate to="/commissioning" replace /> : <>{children}</>;
}

function ReadinessLoading() {
  return <div className="min-h-screen grid place-items-center bg-slate-100 text-sm text-gray-700">Checking PETC readiness…</div>;
}

function ReadinessError({ onRetry }: { onRetry: () => void }) {
  return <div className="min-h-screen grid place-items-center bg-slate-100 p-6 text-center">
    <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
      <h1 className="text-lg font-black text-slate-900">DIGIFLASH service unavailable</h1>
      <p className="mt-2 text-sm text-slate-600">The local hardware service did not start. Close any older DIGIFLASH or PETC Desktop window, then try again.</p>
      <button type="button" onClick={onRetry} className="mt-5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700">Retry connection</button>
    </div>
  </div>;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AlertContainer />
      <HashRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/hardware-recovery" element={<HardwareRecoveryPage />} />
          <Route path="/commissioning" element={<CommissioningPage />} />
          <Route
            element={<RequireAuth><AppShell /></RequireAuth>}
          >
            <Route path="/history"   element={<HistoryPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/settings"  element={<SettingsPage />} />
            <Route element={<RequireCommissioning><RunTestPage /></RequireCommissioning>} path="/test" />
            <Route element={<RequireCommissioning><LtmsUploadPage /></RequireCommissioning>} path="/upload" />
            <Route path="/billing"   element={<BillingPage />} />
            <Route path="/profile"   element={<ProfilePage />} />
          </Route>
          <Route path="*" element={<Navigate to="/test" replace />} />
        </Routes>
      </HashRouter>
    </QueryClientProvider>
  );
}
