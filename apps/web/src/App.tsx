import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { useAuth } from './contexts/AuthContext';
import { AuditLogPage } from './pages/AuditLogPage';
import { ComingSoonPage } from './pages/ComingSoonPage';
import { DashboardPage } from './pages/DashboardPage';
import { FamilyPage } from './pages/FamilyPage';
import { MedicineFormPage } from './pages/MedicineFormPage';
import { MedicinesPage } from './pages/MedicinesPage';
import { SettingsPage } from './pages/SettingsPage';
import { VitalsPage } from './pages/VitalsPage';
import { AcceptInvitePage } from './pages/auth/AcceptInvitePage';
import { ForceChangePasswordPage } from './pages/auth/ForceChangePasswordPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        Loading...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <>{children}</>;
}

function ChangePasswordGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        Loading...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route
        path="/change-password"
        element={
          <ChangePasswordGuard>
            <ForceChangePasswordPage />
          </ChangePasswordGuard>
        }
      />

      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/vitals" element={<VitalsPage />} />
        <Route path="/trends" element={<ComingSoonPage title="Trends" phase={7} />} />
        <Route path="/medicines" element={<MedicinesPage />} />
        <Route path="/medicines/new" element={<MedicineFormPage />} />
        <Route path="/medicines/:id/edit" element={<MedicineFormPage />} />
        <Route path="/timetable" element={<ComingSoonPage title="Today's Timetable" phase={4} />} />
        <Route path="/stock" element={<ComingSoonPage title="Stock & Restock" phase={5} />} />
        <Route path="/alerts" element={<ComingSoonPage title="Alerts & Notifications" phase={6} />} />
        <Route path="/reports" element={<ComingSoonPage title="PDF Report Builder" phase={8} />} />
        <Route path="/library" element={<ComingSoonPage title="Report Library" phase={8} />} />
        <Route path="/family" element={<FamilyPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/audit" element={<AuditLogPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
