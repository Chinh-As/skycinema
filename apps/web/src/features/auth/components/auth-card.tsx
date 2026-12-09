import type { ReactNode } from 'react';

type AuthCardProps = {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
};

export function AuthCard({
  title,
  description,
  children,
  footer,
}: AuthCardProps) {
  return (
    <section className="mx-auto my-6 w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:my-10 sm:p-8">
      <div className="mb-6">
        <h1 className="m-0! text-2xl! leading-snug! font-bold tracking-tight! text-foreground">
          {title}
        </h1>
        <div className="mt-2 text-sm leading-relaxed text-slate-600">
          {description}
        </div>
      </div>

      {children}

      {footer ? (
        <div className="mt-6 border-t border-border pt-4 text-center text-sm text-slate-600">
          {footer}
        </div>
      ) : null}
    </section>
  );
}
