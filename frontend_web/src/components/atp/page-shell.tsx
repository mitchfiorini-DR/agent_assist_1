import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function PageShell({
  title,
  description,
  meta,
  children,
  className,
}: {
  title: string;
  description?: string;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex h-full min-h-0 min-w-0 flex-col', className)}>
      <header className="shrink-0 border-b bg-gradient-to-r from-muted/50 via-background to-muted/30 px-6 py-5">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {description ? (
              <p className="text-muted-foreground max-w-2xl text-sm">{description}</p>
            ) : null}
          </div>
          {meta ? <div className="text-sm">{meta}</div> : null}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-6 pb-10">
          {children}
        </div>
      </div>
    </div>
  );
}
