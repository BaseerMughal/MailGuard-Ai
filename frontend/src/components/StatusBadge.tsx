import { cn } from '@/lib/utils';

const IMPORTANCE_STYLES: Record<string, string> = {
  Critical:
    'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  High:
    'bg-violet-500/15 text-violet-700 border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300',
  Medium:
    'bg-blue-500/15 text-blue-700 border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300',
  Low:
    'bg-slate-500/15 text-slate-700 border-slate-400/30 dark:bg-slate-500/15 dark:text-slate-300',
  Suspicious:
    'bg-amber-500/15 text-amber-800 border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300',
};

const STATUS_STYLES: Record<string, string> = {
  sent: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-300',
  confirmed: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-300',
  success: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-300',
  processed: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-300',
  completed: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-300',
  updated: 'bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-300',
  pending: 'bg-amber-500/15 text-amber-600 border-amber-500/30 dark:text-amber-300',
  processing: 'bg-violet-500/15 text-violet-600 border-violet-500/30 dark:text-violet-300',
  needs_review: 'bg-amber-500/15 text-amber-600 border-amber-500/30 dark:text-amber-300',
  warning: 'bg-amber-500/15 text-amber-600 border-amber-500/30 dark:text-amber-300',
  not_configured: 'bg-slate-500/15 text-slate-600 border-slate-500/30 dark:text-slate-300',
  skipped: 'bg-slate-500/15 text-slate-500 border-slate-500/25 dark:text-slate-400',
  failed: 'bg-rose-500/15 text-rose-600 border-rose-500/30 dark:text-rose-300',
  error: 'bg-rose-500/15 text-rose-600 border-rose-500/30 dark:text-rose-300',
  cancelled: 'bg-rose-500/15 text-rose-600 border-rose-500/30 dark:text-rose-300',
};

export function ImportanceBadge({ importance }: { importance?: string | null }) {
  const label = importance || 'Unanalyzed';
  const style = IMPORTANCE_STYLES[label] || 'bg-slate-500/15 text-slate-400 border-slate-500/25';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide',
        style
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function StatusPill({ status }: { status?: string | null }) {
  const raw = status || 'unknown';
  const label = raw.replace(/_/g, ' ');
  const style = STATUS_STYLES[raw] || 'bg-slate-500/15 text-slate-400 border-slate-500/25';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize',
        style
      )}
    >
      {label}
    </span>
  );
}

export function importanceAccentBar(importance?: string | null): string {
  switch (importance) {
    case 'Critical':
      return 'border-l-rose-500';
    case 'High':
      return 'border-l-violet-500';
    case 'Medium':
      return 'border-l-blue-500';
    case 'Suspicious':
      return 'border-l-amber-500';
    default:
      return 'border-l-slate-500/60';
  }
}
