import { Tent } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/cn';

export function TentKartLogo({
  to = '/',
  dark = false,
  subtitle,
}: {
  to?: string;
  dark?: boolean;
  subtitle?: string;
}) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5 focus:outline-none">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-primary text-white shadow-xs">
        <Tent className="h-5 w-5" />
      </div>
      <div className="leading-none">
        <span
          className={cn(
            'font-display text-lg font-extrabold tracking-tight',
            dark ? 'text-white' : 'text-brand-ink',
          )}
        >
          Tent<span className="text-brand-primary">Kart</span>
        </span>
        {subtitle && (
          <p
            className={cn(
              'mt-0.5 text-[11px] font-medium',
              dark ? 'text-zinc-400' : 'text-zinc-500',
            )}
          >
            {subtitle}
          </p>
        )}
      </div>
    </Link>
  );
}
