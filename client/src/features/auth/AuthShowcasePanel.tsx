import { CalendarCheck2, CheckCircle2, ShieldCheck, Truck } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';

const HIGHLIGHTS = [
  {
    icon: CalendarCheck2,
    title: 'Date-Checked Stock & Buffers',
    detail: 'Live inventory counts subtract active holds, bookings, setup and pickup buffers.',
  },
  {
    icon: ShieldCheck,
    title: 'Verified Partner Storefronts',
    detail: 'Every listed vendor passes Super Admin review and encrypted KYC verification.',
  },
  {
    icon: Truck,
    title: 'Transparent INR Pricing',
    detail:
      'Server-verified paise pricing separates rental rates from refundable security deposits.',
  },
];

export function AuthShowcasePanel({
  badgeText,
  heading,
  subheading,
}: {
  badgeText: string;
  heading: string;
  subheading: string;
}) {
  return (
    <aside className="hidden flex-col justify-between rounded-3xl border border-border-subtle bg-brand-ink p-8 text-white lg:flex">
      <div className="space-y-6">
        <Badge tone="warning" className="border-amber-400/30 bg-amber-500/15 text-amber-200">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {badgeText}
        </Badge>

        <div className="space-y-3">
          <h2 className="font-display text-2xl font-extrabold leading-snug tracking-tight text-white">
            {heading}
          </h2>
          <p className="text-sm leading-relaxed text-zinc-300">{subheading}</p>
        </div>

        <ul className="space-y-4 pt-2">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <li
                key={item.title}
                className="flex items-start gap-3.5 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-primary/20 text-orange-300">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{item.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <p className="pt-8 text-xs text-zinc-400">
        TentKart India • Asia/Kolkata Calendar Governance • Role-Isolated Portals
      </p>
    </aside>
  );
}
