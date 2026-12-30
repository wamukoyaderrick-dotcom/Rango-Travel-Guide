import type { ReactNode } from 'react';
import { Skeleton } from './Feedback';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  skeletonRows?: number;
  emptyState?: ReactNode;
  caption?: string;
  className?: string;
  toolbar?: ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  skeletonRows = 4,
  emptyState,
  caption,
  className = '',
  toolbar,
}: DataTableProps<T>) {
  return (
    <div className={`bg-rtg-surface border border-rtg-border rounded-[6px] overflow-hidden ${className}`}>
      {toolbar && (
        <div className="px-4 py-3 border-b border-rtg-border bg-rtg-surface-muted flex flex-wrap items-center justify-between gap-3">
          {toolbar}
        </div>
      )}
      <div className="overflow-x-auto rtg-scroll-x">
        <table className="w-full text-left text-xs border-collapse">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="bg-rtg-surface-muted border-b border-rtg-border text-rtg-text-secondary">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`py-3 px-4 font-semibold whitespace-nowrap ${
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                  } ${col.className || ''}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-rtg-border">
            {loading ? (
              Array.from({ length: skeletonRows }).map((_, idx) => (
                <tr key={`sk-${idx}`}>
                  {columns.map((col) => (
                    <td key={col.key} className="py-3.5 px-4">
                      <Skeleton className="h-3.5 w-full max-w-[160px]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-8 px-4">
                  {emptyState || (
                    <p className="text-center text-xs text-rtg-text-muted">No records found.</p>
                  )}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="hover:bg-rtg-surface-muted/80 transition-colors duration-100"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-3 px-4 align-middle ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      } ${col.className || ''}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
