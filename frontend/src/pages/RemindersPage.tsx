import { useCallback, useEffect, useState } from 'react';
import { Bell, CalendarClock, Send, Sparkles } from 'lucide-react';
import { api } from '@/services/api';
import type { ReminderRecord } from '@/types';
import { Button, Card, CardContent, CardHeader, CardTitle, Switch } from '@/components/ui/primitives';
import { StatusPill } from '@/components/StatusBadge';
import { EmptyState } from '@/components/EmptyState';
import { formatDateTime, formatRelativeTime } from '@/lib/utils';

export function RemindersPage() {
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [digest, setDigest] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [digestFeedback, setDigestFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rems, dig] = await Promise.all([api.getReminders(), api.previewDailyDigest()]);
      setReminders(rems);
      setDigest(dig);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggle = async (r: ReminderRecord) => {
    await api.updateReminder(r.id, { enabled: !r.enabled });
    await load();
  };

  const handleSendDigest = async () => {
    setSendingDigest(true);
    setDigestFeedback(null);
    try {
      const res = await api.sendDailyDigest();
      if (res.status === 'sent') {
        setDigestFeedback(`Daily Digest sent via Meta WhatsApp Cloud API (${res.provider_message_id}).`);
      } else {
        setDigestFeedback(res.error_message || `Digest status: ${res.status || res.reason}`);
      }
    } finally {
      setSendingDigest(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Reminders & Daily Digest
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Automatic 1-day-before and 1-hour-before WhatsApp reminders plus morning intelligence briefings
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Scheduled Reminders List */}
        <div className="space-y-3 xl:col-span-7">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Scheduled Event Reminders ({reminders.length})
          </h2>

          {loading ? (
            <div className="h-44 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
          ) : reminders.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No reminders scheduled"
              description="Reminders are automatically generated for upcoming extracted meetings, conferences, and deadlines (skipping past or cancelled events)."
            />
          ) : (
            reminders.map((r) => (
              <Card key={r.id} className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill status={r.status} />
                      <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-medium capitalize text-violet-300">
                        {r.reminder_type.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {r.event_title || `Event #${r.event_id}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="h-3.5 w-3.5 text-blue-400" />
                        Scheduled: {formatDateTime(r.scheduled_at)} ({formatRelativeTime(r.scheduled_at)})
                      </span>
                      {r.event_date && <span>Event Date: {r.event_date} {r.event_start_time || ''}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">{r.enabled ? 'On' : 'Off'}</span>
                    <Switch
                      checked={r.enabled}
                      disabled={r.status === 'sent' || r.status === 'cancelled'}
                      onChange={() => handleToggle(r)}
                    />
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>

        {/* Daily Digest Preview */}
        <div className="xl:col-span-5">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-violet-400" />
                <CardTitle>Daily Intelligence Digest Preview</CardTitle>
              </div>
              <Button size="sm" onClick={handleSendDigest} disabled={sendingDigest}>
                <Send className="h-3.5 w-3.5" />
                {sendingDigest ? 'Sending...' : 'Send Now'}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {digestFeedback && (
                <div className="rounded-xl border border-violet-300 bg-violet-50 p-3 text-xs text-violet-900 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
                  {digestFeedback}
                </div>
              )}
              {digest ? (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#141c31]">
                      <p className="text-slate-400">Important Today</p>
                      <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                        {digest.important_emails_today}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#141c31]">
                      <p className="text-slate-400">Upcoming (7d)</p>
                      <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                        {digest.upcoming_events_count}
                      </p>
                    </div>
                  </div>
                  <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-700 dark:border-white/[0.08] dark:bg-[#070a12] dark:text-slate-300">
                    {digest.message}
                  </pre>
                </>
              ) : (
                <p className="text-xs text-slate-400">Loading digest preview...</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
