import { Clock } from 'lucide-react';
import { Badge } from './Badge';
import { Card } from './Card';

export function ComingSoonBanner({
  title,
  phaseLabel,
  description,
}: {
  title: string;
  phaseLabel: string;
  description: string;
}) {
  return (
    <Card className="border-dashed border-amber-300 bg-amber-50/60 p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
          <Clock className="h-4 w-4" />
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Coming Soon • {phaseLabel}</Badge>
            <h3 className="text-sm font-bold text-brand-ink">{title}</h3>
          </div>
          <p className="text-xs leading-relaxed text-zinc-600">{description}</p>
        </div>
      </div>
    </Card>
  );
}
