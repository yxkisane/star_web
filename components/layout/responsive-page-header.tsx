"use client";
import * as React from 'react';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';

interface ResponsivePageHeaderProps {
  title: string;
  description?: string | React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function ResponsivePageHeader({ title, description, actions, className }: ResponsivePageHeaderProps) {
  const isMobile = useIsMobile();
  return (
    <div className={cn('w-full', className)}>
      <div className={cn('flex gap-3', isMobile ? 'flex-col items-start' : 'items-center justify-between')}>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold truncate">{title}</h1>
          {description ? (
            <div className="mt-1 text-sm text-muted-foreground leading-snug break-words">
              {description}
            </div>
          ) : null}
        </div>
        {actions ? (
          <div className={cn('flex flex-wrap gap-2', isMobile && 'w-full')}>{actions}</div>
        ) : null}
      </div>
    </div>
  );
}
