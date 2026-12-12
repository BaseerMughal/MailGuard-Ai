import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Star } from 'lucide-react';
import { api } from '@/services/api';
import type { EmailRecord } from '@/types';
import { Card } from '@/components/ui/primitives';
import { ImportanceBadge, importanceAccentBar } from '@/components/StatusBadge';
import { EmailDetailModal } from '@/components/EmailDetailModal';
import { EmptyState } from '@/components/EmptyState';
import { cn, extractSenderName, formatDateTime } from '@/lib/utils';

export function ImportantEmailsPage() {
  const [emails, setEmails] = useState<EmailRecord[]>([]);
  const [priority, setPriority] = useState<'all' | 'Critical' | 'High'>('all');
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getImportantEmails(priority === 'all' ? undefined : priority);
      setEmails(res);
    } finally {
      setLoading(false);
    }
  }, [priority]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Important Emails</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            High-value academic, career, and urgent communications curated by MailGuard AI
          </p>
        </div>
        <div className="flex gap-2">
          {(['all', 'Critical', 'High'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setPriority(lvl)}
              className={cn(
                'rounded-full px-4 py-1.5 text-xs font-medium transition-all',
                priority === lvl
                  ? 'bg-violet-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0e1424] dark:text-slate-300'
              )}
            >
              {lvl === 'all' ? 'All Important' : lvl}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
      ) : emails.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No Important emails yet"
          description="Critical and High priority emails from your Inbox and rescued from Spam will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {emails.map((em) => (
            <Card
              key={em.id}
              onClick={() => setSelectedId(em.id)}
              className={cn(
                'flex cursor-pointer flex-col justify-between border-l-4 p-5 transition-all hover:border-violet-500/40',
                importanceAccentBar(em.analysis?.importance)
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImportanceBadge importance={em.analysis?.importance} />
                    {em.analysis?.rescued_from_spam && (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                        From Spam
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">{formatDateTime(em.received_at)}</span>
                </div>
                <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{em.subject}</h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  From: {extractSenderName(em.sender)}
                </p>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {em.analysis?.ai_summary}
                </p>
              </div>

              {em.analysis?.required_action_summary && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-violet-500/20 bg-violet-500/[0.08] p-3 text-xs text-violet-700 dark:text-violet-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
                  <span>{em.analysis.required_action_summary}</span>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <EmailDetailModal emailId={selectedId} onClose={() => setSelectedId(null)} onUpdated={load} />
    </div>
  );
}
