import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { getHomePathForRole, useAuthStore } from '@/stores/useAuthStore';

export function UnauthorizedPage() {
  const user = useAuthStore((s) => s.user);
  const homePath = getHomePathForRole(user?.role);

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-canvas px-4">
      <Card className="w-full max-w-md p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-700">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-brand-ink">Unauthorized Access (403)</h1>
        <p className="mt-2 text-sm text-zinc-600">
          {user
            ? `Your account role (${user.role}) is not authorized to open this portal.`
            : 'You do not have permission to view this resource.'}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to={homePath}>
            <Button>Go to My Portal</Button>
          </Link>
          {!user && (
            <Link to="/login">
              <Button variant="outline">Sign In</Button>
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
