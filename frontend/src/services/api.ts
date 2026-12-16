import axios from 'axios';
import type {
  AgentLogRecord,
  AgentsStatusResponse,
  AuthTokenResponse,
  AuthUser,
  DashboardOverview,
  EmailDetail,
  EmailRecord,
  ExtractedEvent,
  IntegrationStatus,
  NotificationRecord,
  ReminderRecord,
  ScanProgress,
  SettingsData,
  SetupStatus,
} from '@/types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const TOKEN_STORAGE_KEY = 'mailguard_auth_token';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearAuthToken(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export const http = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
});

http.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

http.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      const reqUrl: string = error?.config?.url || '';
      if (!reqUrl.includes('/api/auth/login') && !reqUrl.includes('/api/auth/register')) {
        clearAuthToken();
        window.dispatchEvent(new Event('mailguard:unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export const api = {
  // User Authentication
  getSetupStatus: () => http.get<SetupStatus>('/api/auth/setup-status').then((r) => r.data),
  register: (payload: { name: string; email: string; password: string }) =>
    http.post<AuthTokenResponse>('/api/auth/register', payload).then((r) => r.data),
  login: (payload: { email: string; password: string }) =>
    http.post<AuthTokenResponse>('/api/auth/login', payload).then((r) => r.data),
  getMe: () => http.get<AuthUser>('/api/auth/me').then((r) => r.data),
  logout: () => http.post('/api/auth/logout').then((r) => r.data),

  // Dashboard & Health
  getDashboardOverview: () => http.get<DashboardOverview>('/api/dashboard/overview').then((r) => r.data),
  getHealth: () => http.get('/api/health').then((r) => r.data),

  // Auth & Gmail
  getAuthStatus: () => http.get<IntegrationStatus>('/api/auth/status').then((r) => r.data),
  getGoogleLoginUrl: () => http.get<{ auth_url: string; scopes: string[] }>('/api/auth/google/login').then((r) => r.data),
  disconnectGmail: () => http.post('/api/auth/disconnect').then((r) => r.data),

  // Monitoring & Demo
  startMonitoring: () => http.post('/api/monitoring/start').then((r) => r.data),
  stopMonitoring: () => http.post('/api/monitoring/stop').then((r) => r.data),
  runDemoMode: () => http.post('/api/demo/run').then((r) => r.data),
  clearDemoMode: () => http.delete('/api/demo/clear').then((r) => r.data),

  // Emails
  getEmails: (params?: { search?: string; importance?: string; status?: string; folder?: string; sort_by?: string }) =>
    http.get<EmailRecord[]>('/api/emails', { params }).then((r) => r.data),
  getEmailDetail: (id: number) => http.get<EmailDetail>(`/api/emails/${id}`).then((r) => r.data),
  getImportantEmails: (priority?: string) =>
    http.get<EmailRecord[]>('/api/emails/important', { params: priority ? { priority } : undefined }).then((r) => r.data),
  getSpamIntelligence: () =>
    http
      .get<{
        summary: { total_spam_analyzed: number; important_rescued_from_spam: number; suspicious_flagged: number };
        emails: EmailRecord[];
      }>('/api/emails/spam')
      .then((r) => r.data),
  triggerScan: (payload?: { days?: number; include_spam?: boolean; max_results?: number }) =>
    http.post('/api/emails/scan', payload || {}).then((r) => r.data),
  getScanStatus: () => http.get<ScanProgress>('/api/emails/scan/status').then((r) => r.data),
  reanalyzeEmail: (id: number) => http.post(`/api/emails/${id}/reanalyze`).then((r) => r.data),

  // Events & Deadlines
  getEvents: (params?: { category?: string; status?: string }) =>
    http.get<ExtractedEvent[]>('/api/events', { params }).then((r) => r.data),
  getUpcomingEvents: () => http.get<ExtractedEvent[]>('/api/events/upcoming').then((r) => r.data),
  getDeadlines: () => http.get<ExtractedEvent[]>('/api/events/deadlines').then((r) => r.data),
  updateEvent: (id: number, payload: Partial<ExtractedEvent>) =>
    http.patch<ExtractedEvent>(`/api/events/${id}`, payload).then((r) => r.data),

  // Notifications
  getNotifications: (status?: string) =>
    http.get<NotificationRecord[]>('/api/notifications', { params: status ? { status } : undefined }).then((r) => r.data),
  getNotificationStatus: () => http.get('/api/notifications/status').then((r) => r.data),
  sendTestNotification: (payload?: { recipient?: string; custom_message?: string; use_template?: boolean }) =>
    http.post<NotificationRecord>('/api/notifications/test', payload || {}).then((r) => r.data),
  retryNotification: (id: number) => http.post<NotificationRecord>(`/api/notifications/${id}/retry`).then((r) => r.data),

  // Agents
  getAgentsStatus: () => http.get<AgentsStatusResponse>('/api/agents/status').then((r) => r.data),
  getAgentLogs: (params?: { agent_name?: string; status?: string; email_id?: number; limit?: number }) =>
    http.get<AgentLogRecord[]>('/api/agents/logs', { params }).then((r) => r.data),

  // Reminders & Daily Digest
  getReminders: (status?: string) =>
    http.get<ReminderRecord[]>('/api/reminders', { params: status ? { status } : undefined }).then((r) => r.data),
  updateReminder: (id: number, payload: { enabled?: boolean; status?: string }) =>
    http.patch<ReminderRecord>(`/api/reminders/${id}`, payload).then((r) => r.data),
  previewDailyDigest: () => http.get('/api/reminders/digest/preview').then((r) => r.data),
  sendDailyDigest: () => http.post('/api/reminders/digest/send').then((r) => r.data),

  // Settings & Live Integration Tests
  getSettings: () => http.get<SettingsData>('/api/settings').then((r) => r.data),
  updateSettings: (payload: SettingsData) => http.put<SettingsData>('/api/settings', payload).then((r) => r.data),
  reloadEnv: () => http.post('/api/settings/reload-env').then((r) => r.data),
  testGeminiApi: () => http.post('/api/settings/test-gemini').then((r) => r.data),
  verifyWhatsAppApi: () => http.post('/api/notifications/verify').then((r) => r.data),
};
