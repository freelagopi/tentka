import { Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

export function AdminPlaceholderPage({
  title,
  phaseLabel,
  description,
}: {
  title: string;
  phaseLabel: string;
  description: string;
}) {
  return (
    <Card className="mx-auto max-w-2xl p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
        <Clock className="h-6 w-6" />
      </div>
      <div className="mt-4 flex justify-center">
        <Badge tone="warning">Coming Soon • Scheduled for {phaseLabel}</Badge>
      </div>
      <h2 className="mt-3 text-xl font-bold text-brand-ink">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-zinc-600">{description}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link to="/admin">
          <Button variant="outline">Back to Admin Overview</Button>
        </Link>
        <Link to="/admin/vendors/approvals">
          <Button>Review Vendor Approvals</Button>
        </Link>
      </div>
    </Card>
  );
}
