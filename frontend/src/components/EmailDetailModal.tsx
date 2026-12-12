import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  Paperclip,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '@/services/api';
import type { EmailDetail } from '@/types';
import { Button } from '@/components/ui/primitives';
import { ImportanceBadge, StatusPill } from '@/components/StatusBadge';
import { formatDateTime } from '@/lib/utils';

interface EmailDetailModalProps {
  emailId: number | null;
  onClose: () => void;
  onUpdated?: () => void;
}

export function EmailDetailModal({ emailId, onClose, onUpdated }: EmailDetailModalProps) {
  const [detail, setDetail] = useState<EmailDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!emailId) {
      setDetail(null);
      return;
    }
    let mounted = true;
    setLoading(true);
    setError(null);
    api
      .getEmailDetail(emailId)
      .then((d) => {
        if (mounted) setDetail(d);
      })
      .catch((err) => {
        if (mounted) setError(err?.response?.data?.detail || 'Failed to load email details.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [emailId]);

  if (!emailId) return null;

  const handleReanalyze = async () => {
    if (!detail) return;
    setReanalyzing(true);
    setError(null);
    try {
      await api.reanalyzeEmail(detail.id);
      const updated = await api.getEmailDetail(detail.id);
      setDetail(updated);
      onUpdated?.();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Re-analysis failed. Check GEMINI_API_KEY configuration.');
    } finally {
      setReanalyzing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-[#0b1020]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200 dark:bg-white/95 dark:ring-white/15">
              <img src="/logo-icon.png" alt="MailGuard AI" className="h-full w-full object-contain" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Email Intelligence Inspector</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Read-only inspection • Source verified by LangGraph
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {detail && (
              <Button size="sm" variant="outline" onClick={handleReanalyze} disabled={reanalyzing}>
                <RefreshCw className={`h-3.5 w-3.5 ${reanalyzing ? 'animate-spin' : ''}`} />
                Re-analyze
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {loading && <p className="text-sm text-slate-400">Loading email intelligence...</p>}
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          {detail && (
            <>
              {/* Header Info */}
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <ImportanceBadge importance={detail.analysis?.importance} />
                  <StatusPill status={detail.processing_status} />
                  {detail.is_spam && (
                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-400">
                      Spam Folder
                    </span>
                  )}
                  {detail.analysis?.rescued_from_spam && (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
                      Rescued from Spam
                    </span>
                  )}
                  {detail.is_demo && (
                    <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-medium text-blue-300">
                      Demo Sample
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                  {detail.subject}
                </h2>
                <div className="mt-2 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <p>
                    <span className="font-medium text-slate-700 dark:text-slate-300">From:</span> {detail.sender}
                  </p>
                  {detail.recipient && (
                    <p>
                      <span className="font-medium text-slate-700 dark:text-slate-300">To:</span> {detail.recipient}
                    </p>
                  )}
                  <p>
                    <span className="font-medium text-slate-700 dark:text-slate-300">Received:</span>{' '}
                    {formatDateTime(detail.received_at)}
                  </p>
                </div>
              </div>

              {/* Suspicious Security Warning */}
              {detail.analysis?.is_suspicious && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                    <p className="font-semibold text-amber-950 dark:text-amber-300">Suspicious / Potential Phishing Alert</p>
                    <p className="mt-1">
                      MailGuard AI flagged this message as potentially malicious. Links and attachments are displayed
                      as plain metadata only and are never executed automatically.
                    </p>
                  </div>
                </div>
              )}

              {/* AI Analysis Card */}
              {detail.analysis && (
                <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-4 space-y-3 dark:border-violet-500/25 dark:bg-violet-500/[0.06]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
                      <Sparkles className="h-4 w-4" />
                      AI Analysis & Reasoning
                    </div>
                    <span className="text-xs font-medium text-slate-400">
                      Confidence: {Math.round(detail.analysis.confidence_score * 100)}%
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {detail.analysis.ai_summary}
                  </p>
                  <div className="rounded-xl bg-black/5 p-3 text-xs text-slate-600 dark:bg-black/25 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Classification Reasoning: </span>
                    {detail.analysis.reasoning}
                  </div>
                  {detail.analysis.action_required && detail.analysis.required_action_summary && (
                    <div className="flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-200">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <div>
                        <span className="font-semibold">Required Action: </span>
                        {detail.analysis.required_action_summary}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Extracted Events */}
              {detail.events.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Extracted Events & Deadlines ({detail.events.length})
                  </h4>
                  {detail.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-[#141c31]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">{ev.event_title}</p>
                        <StatusPill status={ev.status} />
                      </div>
                      <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-300">
                        {ev.event_date && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-violet-400" />
                            {ev.event_date}
                          </span>
                        )}
                        {ev.start_time && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-blue-400" />
                            {ev.start_time}
                            {ev.end_time ? ` - ${ev.end_time}` : ''} ({ev.timezone})
                          </span>
                        )}
                        {ev.deadline && (
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Deadline: {ev.deadline}
                          </span>
                        )}
                      </div>
                      {ev.location && (
                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">Location: {ev.location}</p>
                      )}
                      {ev.meeting_url && !detail.analysis?.is_suspicious && (
                        <a
                          href={ev.meeting_url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-violet-400 hover:underline"
                        >
                          Open Meeting Link <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {ev.is_uncertain && (
                        <p className="mt-2 text-xs text-amber-400">
                          Uncertain details: {ev.uncertainty_notes || 'Please verify date/time from email body.'}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Attachments Metadata (Never executed) */}
              {detail.attachments_metadata.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Attachments Metadata (Not Downloaded)
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {detail.attachments_metadata.map((att, idx) => (
                      <div
                        key={idx}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#141c31] dark:text-slate-300"
                      >
                        <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                        <span>{att.filename}</span>
                        <span className="text-[10px] text-slate-400">
                          ({Math.max(1, Math.round((att.size || 0) / 1024))} KB)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Raw Source Email Body */}
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Original Source Email Content
                </h4>
                <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-700 dark:border-white/[0.08] dark:bg-[#070a12] dark:text-slate-300">
                  {detail.body || detail.snippet || '(No plain-text body)'}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
