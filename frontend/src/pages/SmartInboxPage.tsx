import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, Inbox, Search, SlidersHorizontal } from 'lucide-react';
import { api } from '@/services/api';
import type { EmailRecord } from '@/types';
import { Card, Input, Select } from '@/components/ui/primitives';
import { ImportanceBadge, StatusPill, importanceAccentBar } from '@/components/StatusBadge';
import { EmailDetailModal } from '@/components/EmailDetailModal';
import { EmptyState } from '@/components/EmptyState';
import { cn, extractSenderName, formatDateTime } from '@/lib/utils';

const IMPORTANCE_TABS = ['all', 'Critical', 'High', 'Medium', 'Low', 'Suspicious'];

export function SmartInboxPage() {
  const [searchParams] = useSearchParams();
  const [emails, setEmails] = useState<EmailRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [importance, setImportance] = useState('all');
  const [folder, setFolder] = useState('all');
  const [sortBy, setSortBy] = useState('received_desc');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getEmails({
        search: search || undefined,
        importance: importance === 'all' ? undefined : importance,
        folder: folder === 'all' ? undefined : folder,
        sort_by: sortBy,
      });
      setEmails(data);
    } finally {
      setLoading(false);
    }
  }, [search, importance, folder, sortBy]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Smart Inbox</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            AI-analyzed Inbox & Spam messages with semantic summaries and extracted event indicators
          </p>
        </div>
        <span className="text-xs font-medium text-slate-400">{emails.length} message(s)</span>
      </div>

      {/* Filter Pills + Search Controls */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {IMPORTANCE_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setImportance(tab)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-all',
                importance === tab
                  ? 'bg-violet-600 text-white shadow-sm shadow-violet-600/30'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#141c31] dark:text-slate-300 dark:hover:bg-white/[0.08]'
              )}
            >
              {tab === 'all' ? 'All Levels' : tab}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by subject, sender, or keywords..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-slate-400" />
            <Select value={folder} onChange={(e) => setFolder(e.target.value)}>
              <option value="all">All Folders</option>
              <option value="inbox">Inbox Only</option>
              <option value="spam">Spam Only</option>
            </Select>
            <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="received_desc">Newest First</option>
              <option value="received_asc">Oldest First</option>
            </Select>
          </div>
        </div>
      </Card>

      {/* Emails List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
          ))}
        </div>
      ) : emails.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No emails match these filters"
          description="Connect Gmail and run a scan in Settings, or adjust your active search filters."
        />
      ) : (
        <div className="space-y-3">
          {emails.map((em) => (
            <Card
              key={em.id}
              onClick={() => setSelectedId(em.id)}
              className={cn(
                'cursor-pointer border-l-4 p-4 transition-all hover:border-violet-500/40 dark:hover:bg-[#131b30]',
                importanceAccentBar(em.analysis?.importance)
              )}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ImportanceBadge importance={em.analysis?.importance} />
                    <StatusPill status={em.processing_status} />
                    {em.is_spam && (
                      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-400">
                        Spam
                      </span>
                    )}
                    {em.events_count > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-300">
                        <Calendar className="h-3 w-3" /> {em.events_count} Event(s)
                      </span>
                    )}
                    {em.is_demo && (
                      <span className="rounded-full border border-blue-500/25 bg-blue-500/10 px-2 py-0.5 text-[10px] text-blue-300">
                        Demo
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{em.subject}</h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {em.analysis?.ai_summary || em.snippet || '(No summary yet)'}
                  </p>
                </div>
                <div className="shrink-0 text-left sm:text-right">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {extractSenderName(em.sender)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{formatDateTime(em.received_at)}</p>
                  {em.analysis && (
                    <p className="mt-1 text-[10px] text-slate-500">
                      Conf: {Math.round(em.analysis.confidence_score * 100)}%
                    </p>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <EmailDetailModal emailId={selectedId} onClose={() => setSelectedId(null)} onUpdated={load} />
    </div>
  );
}
