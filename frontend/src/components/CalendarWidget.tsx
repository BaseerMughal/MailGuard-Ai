import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, MapPin } from 'lucide-react';
import type { ExtractedEvent } from '@/types';
import { cn } from '@/lib/utils';

interface CalendarWidgetProps {
  events: ExtractedEvent[];
  selectedDate?: string | null;
  onSelectDate?: (dateIso: string) => void;
  compact?: boolean;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function CalendarWidget({ events, selectedDate, onSelectDate, compact = false }: CalendarWidgetProps) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [internalSelected, setInternalSelected] = useState<string>(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  );

  const activeDate = selectedDate ?? internalSelected;

  const eventsByDate = useMemo(() => {
    const map: Record<string, ExtractedEvent[]> = {};
    for (const ev of events) {
      if (ev.status === 'cancelled') continue;
      const key = ev.event_date || (ev.deadline ? ev.deadline.slice(0, 10) : null);
      if (!key) continue;
      if (!map[key]) map[key] = [];
      map[key].push(ev);
    }
    return map;
  }, [events]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < startOffset; i++) {
      list.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      list.push({ day: d, iso });
    }
    return list;
  }, [viewYear, viewMonth]);

  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const goPrev = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNext = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handlePick = (iso: string) => {
    setInternalSelected(iso);
    onSelectDate?.(iso);
  };

  const dayEvents = eventsByDate[activeDate] || [];

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={goPrev}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
          aria-label="Previous month"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{monthLabel}</span>
        <button
          type="button"
          onClick={goNext}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
          aria-label="Next month"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-slate-400">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1">
            {w}
          </div>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((cell, idx) => {
          if (!cell.day || !cell.iso) {
            return <div key={`empty-${idx}`} className="h-8" />;
          }
          const hasEvents = Boolean(eventsByDate[cell.iso]?.length);
          const isSelected = cell.iso === activeDate;
          const isToday = cell.iso === todayIso;
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => handlePick(cell.iso!)}
              className={cn(
                'relative flex h-8 flex-col items-center justify-center rounded-lg text-xs font-medium transition-all',
                isSelected
                  ? 'bg-violet-600 text-white shadow-sm shadow-violet-600/30'
                  : isToday
                  ? 'border border-violet-500/50 bg-violet-500/10 text-violet-400'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]'
              )}
            >
              <span>{cell.day}</span>
              {hasEvents && (
                <span
                  className={cn(
                    'absolute bottom-1 h-1 w-1 rounded-full',
                    isSelected ? 'bg-white' : 'bg-violet-400'
                  )}
                />
              )}
            </button>
          );
        })}
      </div>

      {!compact && (
        <div className="mt-4 border-t border-slate-200 pt-3 dark:border-white/[0.07]">
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Events on {activeDate}</span>
            <span>{dayEvents.length}</span>
          </div>
          {dayEvents.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">No events extracted for this date.</p>
          ) : (
            <div className="space-y-2">
              {dayEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-white/[0.07] dark:bg-[#141c31]"
                >
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{ev.event_title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    {ev.start_time && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-violet-400" />
                        {ev.start_time}
                      </span>
                    )}
                    {ev.location && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="h-3 w-3 text-blue-400" />
                        {ev.location}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
