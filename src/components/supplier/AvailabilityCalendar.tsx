import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AvailabilitySlot } from '../../types';
import { WEEKDAY_SHORT } from '../../lib/format';
import { Button } from '../ui';

interface AvailabilityCalendarProps {
  slots: AvailabilitySlot[];
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
}

function toIsoDate(year: number, monthIdx: number, day: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function AvailabilityCalendar({
  slots,
  selectedDate,
  onSelectDate,
}: AvailabilityCalendarProps) {
  const initialDate = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date();
  const [cursor, setCursor] = useState<{ year: number; month: number }>({
    year: initialDate.getFullYear(),
    month: initialDate.getMonth(),
  });

  const slotsByDate = useMemo(() => {
    const map = new Map<
      string,
      { total: number; active: number; booked: number; capacity: number }
    >();
    for (const s of slots) {
      const cur = map.get(s.dateLabel) || { total: 0, active: 0, booked: 0, capacity: 0 };
      cur.total += 1;
      if (s.status === 'active') cur.active += 1;
      cur.booked += s.capacityBooked + s.capacityHeld;
      cur.capacity += s.capacityTotal;
      map.set(s.dateLabel, cur);
    }
    return map;
  }, [slots]);

  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleString('en-AE', {
    month: 'long',
    year: 'numeric',
  });

  const firstDayOfWeek = new Date(cursor.year, cursor.month, 1).getDay();
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const todayIso = new Date().toISOString().slice(0, 10);

  const cells: (number | null)[] = [
    ...Array.from({ length: firstDayOfWeek }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const moveMonth = (delta: number) => {
    setCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  return (
    <div className="bg-rtg-surface border border-rtg-border rounded-[6px] overflow-hidden">
      <div className="px-4 py-3 border-b border-rtg-border bg-rtg-surface-muted flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-rtg-text">{monthLabel}</h2>
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            aria-label="Previous month"
            onClick={() => moveMonth(-1)}
            leftIcon={<ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />}
          >
            Prev
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const now = new Date();
              setCursor({ year: now.getFullYear(), month: now.getMonth() });
              onSelectDate(todayIso);
            }}
          >
            Today
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label="Next month"
            onClick={() => moveMonth(1)}
            rightIcon={<ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
          >
            Next
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-rtg-border bg-rtg-surface-muted/60">
        {WEEKDAY_SHORT.map((day) => (
          <div
            key={day}
            className="py-2 px-1.5 text-center text-[11px] font-semibold text-rtg-text-secondary"
          >
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 divide-x divide-y divide-rtg-border" role="grid" aria-label={`Availability calendar for ${monthLabel}`}>
        {cells.map((day, idx) => {
          if (day === null) {
            return <div key={`empty-${idx}`} className="min-h-[76px] sm:min-h-[86px] bg-rtg-surface-muted/40" aria-hidden="true" />;
          }
          const iso = toIsoDate(cursor.year, cursor.month, day);
          const summary = slotsByDate.get(iso);
          const isSelected = iso === selectedDate;
          const isToday = iso === todayIso;

          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDate(iso)}
              aria-pressed={isSelected}
              aria-label={`${iso}${summary ? `, ${summary.active} active of ${summary.total} slots, ${summary.booked} of ${summary.capacity} booked` : ', no slots'}`}
              className={`min-h-[76px] sm:min-h-[86px] p-2 text-left flex flex-col justify-between transition-colors ${
                isSelected
                  ? 'bg-rtg-accent-soft ring-1 ring-inset ring-rtg-accent'
                  : 'bg-rtg-surface hover:bg-rtg-surface-muted'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isToday
                      ? 'font-semibold text-rtg-primary underline underline-offset-2'
                      : 'text-rtg-text-secondary'
                  }`}
                >
                  {day}
                </span>
                {summary && (
                  <span className="text-[10px] font-mono tabular-nums text-rtg-text-muted">
                    {summary.total} slot{summary.total === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              {summary ? (
                <div className="space-y-0.5 mt-1">
                  <p className="text-[10px] font-medium text-rtg-success truncate">
                    {summary.active} open
                  </p>
                  <p className="text-[10px] font-mono tabular-nums text-rtg-text-secondary truncate">
                    {summary.booked}/{summary.capacity} booked
                  </p>
                </div>
              ) : (
                <span className="text-[10px] text-rtg-text-disabled hidden sm:inline">No slots</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="px-4 py-2.5 border-t border-rtg-border bg-rtg-surface-muted text-[11px] text-rtg-text-muted flex flex-wrap items-center justify-between gap-2">
        <span>Click any date to pre-fill the slot scheduler above.</span>
        <span className="font-mono tabular-nums">Selected: {selectedDate || '—'}</span>
      </div>
    </div>
  );
}
