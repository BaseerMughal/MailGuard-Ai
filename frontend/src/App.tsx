import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { DashboardLayout } from '@/layouts/DashboardLayout';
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

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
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
      </BrowserRouter>
    </ThemeProvider>
  );
}
