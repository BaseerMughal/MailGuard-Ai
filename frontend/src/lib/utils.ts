import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'TBD';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diffMs = Date.now() - d.getTime();
  const diffMin = Math.round(diffMs / 60000);
  if (Math.abs(diffMin) < 1) return 'Just now';
  if (diffMin > 0 && diffMin < 60) return `${diffMin}m ago`;
  if (diffMin < 0 && diffMin > -60) return `In ${Math.abs(diffMin)}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr > 0 && diffHr < 24) return `${diffHr}h ago`;
  if (diffHr < 0 && diffHr > -24) return `In ${Math.abs(diffHr)}h`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay > 0) return `${diffDay}d ago`;
  return `In ${Math.abs(diffDay)}d`;
}

export function extractSenderName(sender: string): string {
  const match = sender.match(/^([^<]+)</);
  if (match && match[1].trim()) {
    return match[1].replace(/["']/g, '').trim();
  }
  return sender.split('@')[0] || sender;
}
