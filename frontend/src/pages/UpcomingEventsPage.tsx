import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  XCircle,
} from 'lucide-react';
import { api } from '@/services/api';
import type { ExtractedEvent } from '@/types';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/primitives';
import { StatusPill } from '@/components/StatusBadge';
import { CalendarWidget } from '@/components/CalendarWidget';
import { EmailDetailModal } from '@/components/EmailDetailModal';
import { EmptyState } from '@/components/EmptyState';
import { cn, formatShortDate } from '@/lib/utils';

export function UpcomingEventsPage() {
  const [events, setEvents] = useState<ExtractedEvent[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedEmailId, setSelectedEmailId] = useState<number | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getEvents({ status: statusFilter === 'all' ? undefined : statusFilter });
      setEvents(res);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStatusChange = async (eventId: number, nextStatus: ExtractedEvent['status']) => {
    setUpdatingId(eventId);
    try {
      await api.updateEvent(eventId, { status: nextStatus });
      await load();
    } finally {
      setUpdatingId(null);
    }
  };

  const visibleEvents = selectedDate
    ? events.filter((e) => e.event_date === selectedDate || e.deadline?.startsWith(selectedDate))
    : events;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Upcoming Events</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Meetings, conferences, interviews, and appointments extracted from your emails
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {['all', 'confirmed', 'updated', 'needs_review', 'cancelled'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-all',
                statusFilter === st
                  ? 'bg-violet-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 dark:border-white/[0.08] dark:bg-[#0e1424] dark:text-slate-300'
              )}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Events List */}
        <div className="space-y-3 xl:col-span-8">
          {selectedDate && (
            <div className="flex items-center justify-between rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2 text-xs text-violet-300">
              <span>Filtering by calendar date: {selectedDate}</span>
              <button type="button" onClick={() => setSelectedDate(null)} className="font-semibold underline">
                Show all dates
              </button>
            </div>
          )}

          {loading ? (
            <div className="h-44 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
          ) : visibleEvents.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No extracted events"
              description="When MailGuard AI detects meetings, conferences, interviews, or presentations in your emails, they will appear here with automatic reminders."
            />
          ) : (
            visibleEvents.map((ev) => (
              <Card
                key={ev.id}
                className={cn(
                  'border-l-4 p-5',
                  ev.status === 'cancelled'
                    ? 'border-l-rose-500 opacity-75'
                    : ev.status === 'updated'
                    ? 'border-l-blue-500'
                    : ev.is_uncertain
                    ? 'border-l-amber-500'
                    : 'border-l-emerald-500'
                )}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill status={ev.status} />
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium capitalize text-slate-600 dark:bg-white/[0.07] dark:text-slate-300">
                        {ev.event_category}
                      </span>
                      {ev.reminder_status && ev.reminder_status !== 'none' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2.5 py-0.5 text-[11px] text-violet-300">
                          <Bell className="h-3 w-3" /> Reminder: {ev.reminder_status}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">{ev.event_title}</h3>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5 text-violet-400" />
                        {formatShortDate(ev.event_date)}
                      </span>
                      {ev.start_time && (
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-blue-400" />
                          {ev.start_time}
                          {ev.end_time ? ` - ${ev.end_time}` : ''} ({ev.timezone})
                        </span>
                      )}
                      {ev.location && (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                          {ev.location}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {ev.status !== 'confirmed' && ev.status !== 'cancelled' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={updatingId === ev.id}
                        onClick={() => handleStatusChange(ev.id, 'confirmed')}
                      >
                        <Check className="h-3.5 w-3.5 text-emerald-400" /> Confirm
                      </Button>
                    )}
                    {ev.status !== 'cancelled' && (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={updatingId === ev.id}
                        onClick={() => handleStatusChange(ev.id, 'cancelled')}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel
                      </Button>
                    )}
                  </div>
                </div>

                {ev.required_action && (
                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Required Action: </span>
                    {ev.required_action}
                  </p>
                )}

                {ev.is_uncertain && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Uncertain extraction: {ev.uncertainty_notes || 'Please verify date/time in source email.'}</span>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => setSelectedEmailId(ev.email_id)}
                    className="inline-flex items-center gap-1.5 font-medium text-slate-500 hover:text-violet-400 dark:text-slate-400"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Source: {ev.source_email_subject || `Email #${ev.email_id}`}
                  </button>
                  {ev.meeting_url && (
                    <a
                      href={ev.meeting_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-violet-400 hover:underline"
                    >
                      Join Meeting <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>

        {/* Calendar Side Panel */}
        <div className="xl:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Interactive Event Calendar</CardTitle>
            </CardHeader>
            <CardContent>
              <CalendarWidget
                events={events}
                selectedDate={selectedDate}
                onSelectDate={(iso) => setSelectedDate((prev) => (prev === iso ? null : iso))}
              />
            </CardContent>
          </Card>
        </div>
      </div>

      <EmailDetailModal emailId={selectedEmailId} onClose={() => setSelectedEmailId(null)} />
    </div>
  );
}
