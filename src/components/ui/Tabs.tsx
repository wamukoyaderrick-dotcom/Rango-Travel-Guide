import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  icon?: ReactNode;
}

interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  variant?: 'underline' | 'segmented';
  className?: string;
}

export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel,
  variant = 'underline',
  className = '',
}: TabsProps<T>) {
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % items.length;
    if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length;
    if (e.key === 'Home') nextIdx = 0;
    if (e.key === 'End') nextIdx = items.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      onChange(items[nextIdx].id);
      buttonRefs.current[nextIdx]?.focus();
    }
  };

  if (variant === 'segmented') {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`inline-flex items-center gap-1 p-1 bg-rtg-surface-subtle border border-rtg-border rounded-[6px] overflow-x-auto rtg-scroll-x max-w-full ${className}`}
      >
        {items.map((item, idx) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(item.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[4px] whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-rtg-surface text-rtg-text shadow-sm'
                  : 'text-rtg-text-secondary hover:text-rtg-text'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span className="font-mono tabular-nums text-[11px] text-rtg-text-muted">
                  ({item.count})
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex items-center gap-1 border-b border-rtg-border overflow-x-auto rtg-scroll-x ${className}`}
    >
      {items.map((item, idx) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
              active
                ? 'border-rtg-primary text-rtg-text'
                : 'border-transparent text-rtg-text-secondary hover:text-rtg-text hover:border-rtg-border-strong'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span className="font-mono tabular-nums text-[11px] text-rtg-text-muted">
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
