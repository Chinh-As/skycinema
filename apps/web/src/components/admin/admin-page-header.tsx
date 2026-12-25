import type { ReactNode } from 'react';
import { Badge } from '../ui/badge';

type AdminPageHeaderProps = {
  title: string;
  sampleData?: boolean;
  actions?: ReactNode;
};

export function AdminPageHeader({
  title,
  sampleData = false,
  actions,
}: AdminPageHeaderProps) {
  return (
    <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
      <div className="grid gap-2">
        {sampleData && (
          <Badge tone="highlight" className="justify-self-start">
            Dữ liệu mẫu
          </Badge>
        )}
        <h1 className="font-display text-[34px] leading-tight text-foreground md:text-[44px]">
          {title}
        </h1>
      </div>
      {actions}
    </div>
  );
}
