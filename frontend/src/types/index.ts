export type ImportanceLevel = 'Critical' | 'High' | 'Medium' | 'Low' | 'Suspicious';

export interface EmailAnalysis {
  id: number;
  email_id: number;
  importance: ImportanceLevel;
  category: string;
  purpose: string | null;
  ai_summary: string;
  reasoning: string;
  confidence_score: number;
  is_suspicious: boolean;
  rescued_from_spam: boolean;
  action_required: boolean;
  required_action_summary: string | null;
  key_instructions: string | null;
  analyzed_at: string;
}

export interface AttachmentMeta {
  filename: string;
  mime_type: string;
  size: number;
}

export interface EmailRecord {
  id: number;
  gmail_message_id: string;
  thread_id: string | null;
  sender: string;
  recipient: string | null;
  subject: string;
  snippet: string | null;
  received_at: string;
  labels: string[];
  attachments_metadata: AttachmentMeta[];
  is_spam: boolean;
  is_demo: boolean;
  processing_status: string;
  created_at: string;
  analysis: EmailAnalysis | null;
  events_count: number;
}

export interface EmailDetail extends EmailRecord {
  body: string;
  events: ExtractedEvent[];
}

export interface ExtractedEvent {
  id: number;
  email_id: number;
  event_title: string;
  event_category: string;
  description: string | null;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  timezone: string;
  location: string | null;
  meeting_url: string | null;
  deadline: string | null;
  required_action: string | null;
  important_instructions: string | null;
  is_uncertain: boolean;
  uncertainty_notes: string | null;
  confidence_score: number;
  status: 'confirmed' | 'updated' | 'cancelled' | 'needs_review' | 'completed';
  created_at: string;
  updated_at: string;
  source_email_subject: string | null;
  source_email_sender: string | null;
  reminder_status: string | null;
}

export interface NotificationRecord {
  id: number;
  email_id: number | null;
  event_id: number | null;
  notification_type: string;
  recipient: string;
  message: string;
  provider: string;
  provider_message_id: string | null;
  status: 'pending' | 'sent' | 'failed' | 'skipped' | 'not_configured';
  error_message: string | null;
  retry_count: number;
  sent_at: string | null;
  created_at: string;
  email_subject: string | null;
  email_sender: string | null;
}

export interface ReminderRecord {
  id: number;
  event_id: number;
  reminder_type: string;
  scheduled_at: string;
  status: 'pending' | 'sent' | 'cancelled' | 'skipped' | 'failed';
  enabled: boolean;
  sent_at: string | null;
  created_at: string;
  event_title: string | null;
  event_date: string | null;
  event_start_time: string | null;
  event_location: string | null;
}

export interface AgentLogRecord {
  id: number;
  run_id: string;
  email_id: number | null;
  agent_name: string;
  task: string;
  input_summary: string;
  output_summary: string;
  status: 'success' | 'warning' | 'error' | 'skipped';
  error_message: string | null;
  execution_time: number;
  created_at: string;
}

export interface AgentInfo {
  id: string;
  name: string;
  role: string;
  step: number;
  total_runs: number;
  error_count: number;
  avg_execution_ms: number;
  last_run_at: string | null;
  state: string;
}

export interface AgentsStatusResponse {
  orchestrator: string;
  llm_provider: string;
  llm_model: string;
  llm_configured: boolean;
  monitoring_active: boolean;
  agents: AgentInfo[];
}

export interface IntegrationStatus {
  gmail_oauth_configured: boolean;
  gmail_connected: boolean;
  gmail_email: string | null;
  gmail_last_synced_at: string | null;
  gemini_configured: boolean;
  gemini_model: string;
  whatsapp_configured: boolean;
  whatsapp_api_version: string;
  whatsapp_recipient_masked: string | null;
  monitoring_active: boolean;
  poll_interval_minutes: number;
  has_demo_data: boolean;
}

export interface ScanProgress {
  is_scanning: boolean;
  phase: string;
  total_found: number;
  processed: number;
  skipped_duplicates: number;
  failed: number;
  started_at: string | null;
  completed_at: string | null;
  last_error: string | null;
  message: string;
}

export interface SettingsData {
  monitoring_enabled: boolean;
  poll_interval_minutes: number;
  historical_scan_days: number;
  timezone: string;
  notify_importance_levels: string[];
  notify_suspicious_alerts: boolean;
  notify_rescued_spam: boolean;
  reminders_enabled: boolean;
  reminder_initial_enabled: boolean;
  reminder_one_day_enabled: boolean;
  reminder_one_hour_enabled: boolean;
  daily_digest_enabled: boolean;
  daily_digest_time: string;
  whatsapp_notifications_enabled: boolean;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export interface SetupStatus {
  has_registered_account: boolean;
  workspace_email: string | null;
}

export interface DashboardOverview {
  kpis: {
    total_emails_scanned: number;
    important_emails: number;
    critical_emails: number;
    suspicious_emails: number;
    rescued_from_spam: number;
    upcoming_events: number;
    pending_reminders: number;
    notifications_sent: number;
  };
  status: {
    gmail_connected: boolean;
    gmail_email: string | null;
    gmail_oauth_configured: boolean;
    whatsapp_configured: boolean;
    gemini_configured: boolean;
    gemini_model: string;
    monitoring_active: boolean;
    poll_interval_minutes: number;
    timezone: string;
    today_iso: string;
    has_demo_data: boolean;
    scan_progress: ScanProgress;
  };
  email_activity: Array<{
    date: string;
    label: string;
    total: number;
    important: number;
    suspicious: number;
  }>;
  importance_distribution: Array<{
    name: string;
    value: number;
  }>;
  recent_important_emails: EmailRecord[];
  upcoming_events: ExtractedEvent[];
  recent_notifications: NotificationRecord[];
  recent_agent_logs: AgentLogRecord[];
  upcoming_reminders: Array<{
    id: number;
    event_id: number;
    reminder_type: string;
    scheduled_at: string;
    status: string;
    event_title: string;
    event_date: string | null;
    event_start_time: string | null;
  }>;
  active_automations: Array<{
    name: string;
    active: boolean;
    schedule: string;
    detail: string;
  }>;
}
