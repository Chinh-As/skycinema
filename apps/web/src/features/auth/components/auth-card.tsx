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
    <div className="page-container py-8 sm:py-12">
      <section className="mx-auto w-full max-w-md rounded-panel border border-border bg-card p-6 shadow-panel sm:p-8">
        <div className="mb-6">
          <h1 className="font-display text-3xl leading-tight font-semibold text-foreground">
            {title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>

        {children}

        {footer ? (
          <div className="mt-6 border-t border-border pt-4 text-center text-sm text-muted-foreground">
            {footer}
          </div>
        ) : null}
      </section>
    </div>
  );
}
