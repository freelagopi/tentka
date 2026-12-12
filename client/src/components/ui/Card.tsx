import React from 'react';
import { cn } from '@/lib/cn';

export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-border-subtle bg-surface-card p-5 shadow-xs',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
