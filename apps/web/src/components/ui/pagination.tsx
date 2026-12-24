import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

type PaginationProps = {
  page: number;
  pageCount: number;
  hrefFor?: (page: number) => string;
  onPageChange?: (page: number) => void;
  label?: string;
  className?: string;
};

type PageItem = number | 'gap-start' | 'gap-end';

export function getPageItems(page: number, pageCount: number): PageItem[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1);
  }
  const start = Math.max(2, page - 1);
  const end = Math.min(pageCount - 1, page + 1);
  const items: PageItem[] = [1];
  if (start > 2) items.push('gap-start');
  for (let current = start; current <= end; current += 1) items.push(current);
  if (end < pageCount - 1) items.push('gap-end');
  items.push(pageCount);
  return items;
}

const itemClasses =
  'inline-flex size-11 items-center justify-center rounded-control border border-border bg-card text-sm font-semibold text-foreground transition-colors duration-150 hover:border-field hover:bg-accent';

export function Pagination({
  page,
  pageCount,
  hrefFor,
  onPageChange,
  label = 'Phân trang',
  className,
}: PaginationProps) {
  if (pageCount <= 1) return null;

  function renderItem(
    target: number,
    content: ReactNode,
    options: { ariaLabel: string; current?: boolean; disabled?: boolean },
  ) {
    const classes = cn(
      itemClasses,
      options.current &&
        'border-primary bg-primary text-primary-foreground hover:border-primary hover:bg-primary',
      options.disabled && 'pointer-events-none opacity-40',
    );
    if (options.disabled) {
      return (
        <button
          type="button"
          disabled
          aria-label={options.ariaLabel}
          className={classes}
        >
          {content}
        </button>
      );
    }
    if (hrefFor) {
      return (
        <Link
          to={hrefFor(target)}
          aria-label={options.ariaLabel}
          aria-current={options.current ? 'page' : undefined}
          className={classes}
        >
          {content}
        </Link>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onPageChange?.(target)}
        aria-label={options.ariaLabel}
        aria-current={options.current ? 'page' : undefined}
        className={classes}
      >
        {content}
      </button>
    );
  }

  return (
    <nav aria-label={label} className={className}>
      <ul className="flex flex-wrap items-center gap-2">
        <li>
          {renderItem(
            page - 1,
            <ChevronLeft aria-hidden="true" className="size-4" />,
            {
              ariaLabel: 'Trang trước',
              disabled: page <= 1,
            },
          )}
        </li>
        {getPageItems(page, pageCount).map((item) => (
          <li key={item}>
            {typeof item === 'number' ? (
              renderItem(item, item, {
                ariaLabel: `Trang ${item}`,
                current: item === page,
              })
            ) : (
              <span aria-hidden="true" className="px-1 text-muted-foreground">
                …
              </span>
            )}
          </li>
        ))}
        <li>
          {renderItem(
            page + 1,
            <ChevronRight aria-hidden="true" className="size-4" />,
            {
              ariaLabel: 'Trang sau',
              disabled: page >= pageCount,
            },
          )}
        </li>
      </ul>
    </nav>
  );
}
