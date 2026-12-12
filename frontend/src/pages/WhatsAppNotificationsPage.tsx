import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Mail,
  MessageSquare,
  RefreshCw,
  Send,
} from 'lucide-react';
import { api } from '@/services/api';
import type { NotificationRecord } from '@/types';
import { Button, Card, CardContent, CardHeader, CardTitle, Input } from '@/components/ui/primitives';
import { StatusPill } from '@/components/StatusBadge';
import { EmailDetailModal } from '@/components/EmailDetailModal';
import { EmptyState } from '@/components/EmptyState';
import { formatDateTime } from '@/lib/utils';

export function WhatsAppNotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [waStatus, setWaStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sendingTest, setSendingTest] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [recipientOverride, setRecipientOverride] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [useTemplate, setUseTemplate] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedEmailId, setSelectedEmailId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, st] = await Promise.all([api.getNotifications(), api.getNotificationStatus()]);
      setNotifications(list);
      setWaStatus(st);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingTest(true);
    setFeedback(null);
    try {
      const res = await api.sendTestNotification({
        recipient: recipientOverride.trim() || undefined,
        custom_message: customMessage.trim() || undefined,
        use_template: useTemplate,
      });
      if (res.status === 'sent') {
        setFeedback({
          type: 'ok',
          text: `WhatsApp message delivered via Meta Cloud API! Message ID: ${res.provider_message_id}`,
        });
      } else {
        setFeedback({
          type: 'err',
          text: res.error_message || `Notification status: ${res.status}`,
        });
      }
      await load();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.response?.data?.detail || 'Test request failed.' });
    } finally {
      setSendingTest(false);
    }
  };

  const handleRetry = async (id: number) => {
    setRetryingId(id);
    setFeedback(null);
    try {
      const res = await api.retryNotification(id);
      if (res.status === 'sent') {
        setFeedback({ type: 'ok', text: `Retry succeeded! Message ID: ${res.provider_message_id}` });
      } else {
        setFeedback({ type: 'err', text: res.error_message || 'Retry failed.' });
      }
      await load();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.response?.data?.detail || 'Retry failed.' });
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">WhatsApp Notifications</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Official Meta WhatsApp Cloud API delivery log, message IDs, error diagnostics, and live test console
        </p>
      </div>

      {/* Meta Cloud API Configuration Banner */}
      {waStatus && !waStatus.configured ? (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-semibold text-amber-950 dark:text-amber-300">Official Meta WhatsApp Cloud API Not Configured</p>
            <p className="mt-1 leading-relaxed">
              Missing environment variables:{' '}
              <code className="rounded bg-amber-200/60 px-1.5 py-0.5 text-amber-950 dark:bg-black/30 dark:text-amber-200">
                {(waStatus.missing_env_vars || []).join(', ')}
              </code>
              . MailGuard AI never simulates delivery — configure your Meta Developer test number in{' '}
              <code className="rounded bg-amber-200/60 px-1 py-0.5 dark:bg-black/30">.env</code> and restart the backend to send real
              WhatsApp messages.
            </p>
          </div>
        </div>
      ) : waStatus ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="font-semibold text-emerald-950 dark:text-emerald-300">
                Meta WhatsApp Cloud API Configured ({waStatus.api_version})
              </p>
              <p className="text-emerald-800 dark:text-emerald-200/80">
                Default Recipient: {waStatus.recipient_masked} • Sent: {waStatus.stats?.sent || 0} • Failed:{' '}
                {waStatus.stats?.failed || 0}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Test Console */}
      <Card>
        <CardHeader>
          <CardTitle>Send Real WhatsApp Test Notification</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSendTest} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Recipient Number (optional override, E.164 digits e.g. 923001234567)
                </label>
                <Input
                  value={recipientOverride}
                  onChange={(e) => setRecipientOverride(e.target.value)}
                  placeholder="Leave blank to use WHATSAPP_RECIPIENT_NUMBER"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Custom Test Message (optional)
                </label>
                <Input
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  placeholder="Leave blank for standard MailGuard AI connection test"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-400">
                <input
                  type="checkbox"
                  checked={useTemplate}
                  onChange={(e) => setUseTemplate(e.target.checked)}
                  className="rounded border-white/20 bg-transparent text-violet-600"
                />
                Use configured Meta template ({waStatus?.template_name || 'WHATSAPP_TEMPLATE_NAME'}) — helpful outside
                24h window
              </label>
              <Button type="submit" disabled={sendingTest}>
                <Send className="h-3.5 w-3.5" />
                {sendingTest ? 'Sending via Meta API...' : 'Send Test Message'}
              </Button>
            </div>
            {feedback && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  feedback.type === 'ok'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                    : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Notification History */}
      {loading ? (
        <div className="h-44 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No WhatsApp notifications logged yet"
          description="Autonomous alerts sent for Critical/High emails, rescued Spam, suspicious threats, and event reminders will appear here."
        />
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <Card key={n.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={n.status} />
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium capitalize text-slate-600 dark:bg-white/[0.07] dark:text-slate-300">
                      {n.notification_type}
                    </span>
                    <span className="text-xs text-slate-400">To: {n.recipient}</span>
                    {n.provider_message_id && (
                      <code className="rounded bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-400">
                        {n.provider_message_id}
                      </code>
                    )}
                  </div>
                  {n.email_id && (
                    <button
                      type="button"
                      onClick={() => setSelectedEmailId(n.email_id)}
                      className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-violet-400 hover:underline"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Source Email: {n.email_subject || `#${n.email_id}`}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">
                    {formatDateTime(n.sent_at || n.created_at)}
                  </span>
                  {(n.status === 'failed' || n.status === 'not_configured') && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={retryingId === n.id}
                      onClick={() => handleRetry(n.id)}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${retryingId === n.id ? 'animate-spin' : ''}`} />
                      Retry ({n.retry_count}/5)
                    </Button>
                  )}
                </div>
              </div>

              <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-sans text-xs leading-relaxed text-slate-700 dark:border-white/[0.07] dark:bg-[#070a12] dark:text-slate-300">
                {n.message}
              </pre>

              {n.error_message && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  <span className="font-semibold">Error Details: </span>
                  {n.error_message}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <EmailDetailModal emailId={selectedEmailId} onClose={() => setSelectedEmailId(null)} />
    </div>
  );
}
