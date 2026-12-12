import { useCallback, useEffect, useState } from 'react';
import { AlarmClock, CheckCircle2, Clock, Mail } from 'lucide-react';
import { api } from '@/services/api';
import type { ExtractedEvent } from '@/types';
import { Button, Card } from '@/components/ui/primitives';
import { StatusPill } from '@/components/StatusBadge';
import { EmailDetailModal } from '@/components/EmailDetailModal';
import { EmptyState } from '@/components/EmptyState';
import { cn, formatShortDate } from '@/lib/utils';

function daysRemaining(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr.length === 10 ? `${dateStr}T23:59:59` : dateStr);
  if (Number.isNaN(target.getTime())) return null;
  return Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

export function DeadlinesPage() {
  const [deadlines, setDeadlines] = useState<ExtractedEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEmailId, setSelectedEmailId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getDeadlines();
      setDeadlines(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markCompleted = async (id: number, currentStatus: string) => {
    setBusyId(id);
    try {
      await api.updateEvent(id, { status: currentStatus === 'completed' ? 'confirmed' : 'completed' });
      await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Deadlines Tracker</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Submission dates, conference camera-ready cutoffs, and time-critical due dates extracted from your emails
        </p>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
      ) : deadlines.length === 0 ? (
        <EmptyState
          icon={AlarmClock}
          title="No active deadlines extracted"
          description="Deadlines identified by the Event Extraction Agent will appear here with countdown badges and required actions."
        />
      ) : (
        <div className="space-y-3">
          {deadlines.map((dl) => {
            const target = dl.deadline || dl.event_date;
            const days = daysRemaining(target);
            const isUrgent = days !== null && days <= 3 && dl.status !== 'completed';
            return (
              <Card
                key={dl.id}
                className={cn(
                  'border-l-4 p-5',
                  dl.status === 'completed'
                    ? 'border-l-emerald-500 opacity-75'
                    : isUrgent
                    ? 'border-l-rose-500'
                    : 'border-l-violet-500'
                )}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill status={dl.status} />
                      {days !== null && dl.status !== 'completed' && (
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                            days < 0
                              ? 'bg-rose-500/20 text-rose-300'
                              : days <= 3
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-blue-500/15 text-blue-300'
                          )}
                        >
                          {days < 0 ? `${Math.abs(days)}d overdue` : days === 0 ? 'Due Today' : `${days}d remaining`}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">{dl.event_title}</h3>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-rose-400" />
                        Due: {dl.deadline || formatShortDate(dl.event_date)} ({dl.timezone})
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedEmailId(dl.email_id)}
                        className="inline-flex items-center gap-1 text-violet-400 hover:underline"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        {dl.source_email_subject || `Email #${dl.email_id}`}
                      </button>
                    </div>
                    {dl.required_action && (
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">Action: </span>
                        {dl.required_action}
                      </p>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant={dl.status === 'completed' ? 'outline' : 'primary'}
                    disabled={busyId === dl.id}
                    onClick={() => markCompleted(dl.id, dl.status)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {dl.status === 'completed' ? 'Completed' : 'Mark Done'}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <EmailDetailModal emailId={selectedEmailId} onClose={() => setSelectedEmailId(null)} />
    </div>
  );
}
