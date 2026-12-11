import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import LoginPage from "./pages/auth/LoginPage";
import CentersPage from "./pages/admin/CentersPage";
import CenterDetailPage from "./pages/centers/CenterDetailPage";
import LicensesPage from "./pages/licensing/LicensesPage";
import OperationsDashboard from "./pages/dashboard/OperationsDashboard";
import SubmissionsPage from "./pages/submissions/SubmissionsPage";
import SettingsPage from "./pages/settings/SettingsPage";
import BackendUnavailableDialog from "./components/BackendUnavailableDialog";
import InvoiceDetailPage from "./pages/centers/InvoiceDetailPage";
import AppShell from "./components/AppShell";
import { useAuthStore } from "./store/authStore";
import { isBackendUnavailableError } from "./store/backendAvailabilityStore";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) =>
        !isBackendUnavailableError(error) && failureCount < 1,
      staleTime: 30_000,
    },
  },
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
}

function Protected({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <AppShell>{children}</AppShell>
    </RequireAuth>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BackendUnavailableDialog />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<Protected><OperationsDashboard /></Protected>} />
          <Route path="/submissions" element={<Protected><SubmissionsPage /></Protected>} />
          <Route path="/centers" element={<Protected><CentersPage /></Protected>} />
          <Route path="/centers/:tenantId" element={<Protected><CenterDetailPage /></Protected>} />
          <Route path="/centers/:tenantId/invoices/:invoiceId" element={<Protected><InvoiceDetailPage /></Protected>} />
          <Route path="/licenses" element={<Protected><LicensesPage /></Protected>} />
          <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
          {/* /analytics was the old landing page. Its endpoints were never
              implemented in cloud/src and it 500'd on every load; the dashboard
              replaces it. Redirect so existing links and bookmarks still work. */}
          <Route path="/analytics" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
