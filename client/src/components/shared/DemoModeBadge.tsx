import { FlaskConical } from 'lucide-react';
import { useDemoModeStatus } from '@/features/auth/useDemoModeStatus';

export function DemoModeBadge({ dark = false }: { dark?: boolean }) {
  const { data } = useDemoModeStatus();
  const clientEnvFlag = (import.meta.env.VITE_APP_ENV || '').toLowerCase();

  if (
    clientEnvFlag === 'production' ||
    !data?.demoModeEnabled ||
    data.environment === 'production'
  ) {
    return null;
  }

  return (
    <span
      className={
        dark
          ? 'inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200'
          : 'inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900'
      }
      title="TentKart Demo Environment enabled (dev/staging only)"
    >
      <FlaskConical className="h-3 w-3 shrink-0" />
      Demo Environment
    </span>
  );
}
