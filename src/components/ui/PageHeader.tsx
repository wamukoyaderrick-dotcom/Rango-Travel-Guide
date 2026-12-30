import type { ReactNode } from 'react';

interface PageHeaderProps {
  breadcrumb?: string[];
  title: string;
  description?: string;
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  breadcrumb,
  title,
  description,
  badge,
  actions,
  className = '',
}: PageHeaderProps) {
  return (
    <div
      className={`flex flex-wrap items-end justify-between gap-4 border-b border-rtg-border pb-4 ${className}`}
    >
      <div className="min-w-0">
        {breadcrumb && breadcrumb.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-1 text-[11px] text-rtg-text-muted flex items-center gap-1.5 flex-wrap">
            {breadcrumb.map((part, idx) => (
              <span key={`${part}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span aria-hidden="true">/</span>}
                <span className={idx === breadcrumb.length - 1 ? 'text-rtg-text-secondary font-medium' : ''}>
                  {part}
                </span>
              </span>
            ))}
          </nav>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-display text-3xl sm:text-4xl text-rtg-text leading-tight">
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="text-xs text-rtg-text-secondary mt-1 max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
