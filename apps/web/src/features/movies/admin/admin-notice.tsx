import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

export function AdminNotice({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-start gap-2 rounded-control bg-status-draft-soft px-3 py-2 text-sm leading-6 font-medium text-status-draft">
      <TriangleAlert aria-hidden="true" className="mt-1 size-4 shrink-0" />
      <span>{children}</span>
    </span>
  );
}
