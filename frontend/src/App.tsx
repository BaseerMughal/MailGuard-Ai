import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { LoginPage } from '@/pages/LoginPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { SmartInboxPage } from '@/pages/SmartInboxPage';
import { SpamIntelligencePage } from '@/pages/SpamIntelligencePage';
import { ImportantEmailsPage } from '@/pages/ImportantEmailsPage';
import { UpcomingEventsPage } from '@/pages/UpcomingEventsPage';
import { DeadlinesPage } from '@/pages/DeadlinesPage';
import { WhatsAppNotificationsPage } from '@/pages/WhatsAppNotificationsPage';
import { AgentActivityPage } from '@/pages/AgentActivityPage';
import { RemindersPage } from '@/pages/RemindersPage';
import { SettingsPage } from '@/pages/SettingsPage';

function ProtectedRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 dark:bg-[#070a12]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-12 w-12 animate-pulse rounded-2xl bg-white p-2 shadow-md ring-1 ring-violet-200">
            <img src="/logo-icon.png" alt="MailGuard AI" className="h-full w-full object-contain" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Verifying MailGuard AI session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <DashboardLayout>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/inbox" element={<SmartInboxPage />} />
        <Route path="/spam" element={<SpamIntelligencePage />} />
        <Route path="/important" element={<ImportantEmailsPage />} />
        <Route path="/events" element={<UpcomingEventsPage />} />
        <Route path="/deadlines" element={<DeadlinesPage />} />
        <Route path="/notifications" element={<WhatsAppNotificationsPage />} />
        <Route path="/agents" element={<AgentActivityPage />} />
        <Route path="/reminders" element={<RemindersPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </DashboardLayout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/*" element={<ProtectedRoutes />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
