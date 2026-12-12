import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '@/services/api';
import type { EmailRecord } from '@/types';
import { Card } from '@/components/ui/primitives';
import { ImportanceBadge } from '@/components/StatusBadge';
import { EmailDetailModal } from '@/components/EmailDetailModal';
import { EmptyState } from '@/components/EmptyState';
import { cn, extractSenderName, formatDateTime } from '@/lib/utils';

export function SpamIntelligencePage() {
  const [summary, setSummary] = useState({
    total_spam_analyzed: 0,
    important_rescued_from_spam: 0,
    suspicious_flagged: 0,
  });
  const [emails, setEmails] = useState<EmailRecord[]>([]);
  const [filter, setFilter] = useState<'all' | 'rescued' | 'suspicious'>('all');
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSpamIntelligence();
      setSummary(res.summary);
      setEmails(res.emails);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = emails.filter((em) => {
    if (filter === 'rescued') return Boolean(em.analysis?.rescued_from_spam);
    if (filter === 'suspicious') return Boolean(em.analysis?.is_suspicious);
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Spam Intelligence</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          AI forensic analysis of Spam folder emails — rescues misrouted legitimate opportunities and blocks phishing
        </p>
      </div>

      {/* Read-only Security Guarantee Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-blue-500/25 bg-blue-500/10 p-4 text-xs text-blue-700 dark:text-blue-200">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
        <p>
          <span className="font-semibold">Read-Only Gmail Protection:</span> MailGuard AI inspects Spam using{' '}
          <code className="rounded bg-black/20 px-1 py-0.5">gmail.readonly</code> scope. It never moves, deletes, or
          modifies your Gmail messages or executes attachments automatically.
        </p>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Spam Emails Analyzed</span>
            <ShieldCheck className="h-4 w-4 text-blue-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{summary.total_spam_analyzed}</p>
        </Card>
        <Card className="border-emerald-500/25 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-500 dark:text-emerald-300">
              Important Rescued from Spam
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-500 dark:text-emerald-300">
            {summary.important_rescued_from_spam}
          </p>
        </Card>
        <Card className="border-amber-500/25 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-amber-500 dark:text-amber-300">Suspicious / Phishing Flagged</span>
            <ShieldAlert className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-500 dark:text-amber-300">{summary.suspicious_flagged}</p>
        </Card>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'all', label: 'All Spam & Security Findings' },
          { key: 'rescued', label: 'Important Found in Spam' },
          { key: 'suspicious', label: 'Suspicious / Phishing' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key as any)}
            className={cn(
              'rounded-full px-4 py-1.5 text-xs font-medium transition-all',
              filter === t.key
                ? 'bg-violet-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0e1424] dark:text-slate-300'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ShieldAlert}
          title="No Spam or suspicious emails found"
          description="Spam folder emails and detected phishing attempts will appear here with full AI explanations and confidence scores."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((em) => {
            const rescued = em.analysis?.rescued_from_spam;
            const suspicious = em.analysis?.is_suspicious;
            return (
              <Card
                key={em.id}
                onClick={() => setSelectedId(em.id)}
                className={cn(
                  'cursor-pointer border-l-4 p-5 transition-all hover:border-violet-500/40',
                  rescued
                    ? 'border-l-emerald-500'
                    : suspicious
                    ? 'border-l-amber-500'
                    : 'border-l-slate-500'
                )}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <ImportanceBadge importance={em.analysis?.importance} />
                      {rescued && (
                        <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                          Legitimate Email Rescued from Spam
                        </span>
                      )}
                      {suspicious && (
                        <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-400">
                          Suspicious Threat
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{em.subject}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      From: {extractSenderName(em.sender)} • {formatDateTime(em.received_at)}
                    </p>
                  </div>

                  {em.analysis && (
                    <div className="w-40 shrink-0">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>AI Confidence</span>
                        <span className="font-semibold text-slate-200">
                          {Math.round(em.analysis.confidence_score * 100)}%
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                        <div
                          className={cn(
                            'h-full rounded-full',
                            rescued ? 'bg-emerald-500' : suspicious ? 'bg-amber-500' : 'bg-violet-500'
                          )}
                          style={{ width: `${Math.round(em.analysis.confidence_score * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {em.analysis && (
                  <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:bg-black/25 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">AI Explanation: </span>
                    {em.analysis.reasoning}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <EmailDetailModal emailId={selectedId} onClose={() => setSelectedId(null)} onUpdated={load} />
    </div>
  );
}
