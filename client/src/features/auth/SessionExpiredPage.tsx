import { Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

export function SessionExpiredPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-canvas px-4">
      <Card className="w-full max-w-md p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
          <Clock className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-brand-ink">Session Expired</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Your authentication session has timed out or was revoked for security. Please sign in
          again to continue.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to="/login">
            <Button>Sign In Again</Button>
          </Link>
          <Link to="/">
            <Button variant="outline">Browse Marketplace</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
