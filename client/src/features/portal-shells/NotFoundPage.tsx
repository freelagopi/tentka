import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-semibold uppercase tracking-widest text-brand-primary">404</p>
      <h1 className="mt-2 text-3xl font-bold text-brand-ink">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-zinc-500">
        The requested TentKart route does not exist or belongs to an upcoming implementation phase.
      </p>
      <Link to="/" className="mt-6">
        <Button>Return to Marketplace</Button>
      </Link>
    </div>
  );
}
