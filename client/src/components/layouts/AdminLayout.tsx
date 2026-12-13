import {
  Activity,
  BadgeIndianRupee,
  ClipboardCheck,
  FileSearch,
  FolderTree,
  Landmark,
  Lock,
  LogOut,
  Menu,
  MessageSquareWarning,
  RotateCcw,
  ShieldCheck,
  Store,
  User,
  Users,
  X,
} from 'lucide-react';
import { Suspense } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { DemoModeBadge } from '@/components/shared/DemoModeBadge';
import { RouteLoadingFallback } from '@/components/shared/RouteLoadingFallback';
import { TentKartLogo } from '@/components/shared/TentKartLogo';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { logoutRequest } from '@/features/auth/authApi';
import { cn } from '@/lib/cn';
import { useAuthStore } from '@/stores/useAuthStore';
import { useToastStore } from '@/stores/useToastStore';
import { useUiShellStore } from '@/stores/useUiShellStore';

interface AdminNavItem {
  label: string;
  to: string;
  icon: typeof Activity;
  phaseBadge?: string;
}

const adminLinks: AdminNavItem[] = [
  { label: 'Dashboard', to: '/admin', icon: Activity },
  { label: 'Vendor Approvals', to: '/admin/vendors/approvals', icon: ShieldCheck },
  { label: 'All Vendors', to: '/admin/vendors', icon: Store },
  { label: 'KYC Review Queue', to: '/admin/kyc', icon: Lock },
  { label: 'Customers', to: '/admin/customers', icon: Users },
  { label: 'Equipment Categories', to: '/admin/categories', icon: FolderTree },
  { label: 'Platform & Commissions', to: '/admin/config', icon: Landmark },
  { label: 'Audit Logs', to: '/admin/audit-logs', icon: FileSearch },
  { label: 'My Admin Profile', to: '/profile', icon: User },
  { label: 'Booking Monitor', to: '/admin/bookings', icon: ClipboardCheck },
  { label: 'Payments & Webhooks', to: '/admin/payments', icon: BadgeIndianRupee, phaseBadge: 'P7' },
  { label: 'Vendor Settlements', to: '/admin/settlements', icon: Landmark, phaseBadge: 'P7' },
  { label: 'Refunds', to: '/admin/refunds', icon: RotateCcw, phaseBadge: 'P7' },
  { label: 'Complaints', to: '/admin/complaints', icon: MessageSquareWarning, phaseBadge: 'P8' },
];

export function AdminLayout() {
  const { mobileSidebarOpen, setMobileSidebarOpen, toggleMobileSidebar } = useUiShellStore();
  const user = useAuthStore((s) => s.user);
  const pushToast = useToastStore((s) => s.pushToast);
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logoutRequest();
    pushToast({ variant: 'info', title: 'Admin signed out' });
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between border-r border-border-subtle bg-surface-card p-4">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <TentKartLogo to="/admin" subtitle="Super Admin Governance" />
          <button
            type="button"
            aria-label="Close admin sidebar"
            onClick={() => setMobileSidebarOpen(false)}
            className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 lg:hidden cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Admin navigation">
          {adminLinks.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.to === '/admin'
                ? location.pathname === '/admin'
                : location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileSidebarOpen(false)}
                className={cn(
                  'flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-primary-soft text-brand-primary'
                    : 'text-zinc-700 hover:bg-zinc-100',
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.phaseBadge && (
                  <span
                    title={`Coming Soon (${item.phaseBadge})`}
                    className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                  >
                    Soon · {item.phaseBadge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-border-subtle pt-4">
        <Link
          to="/"
          className="flex w-full items-center justify-center rounded-xl border border-border-subtle px-3 py-2 text-xs font-medium text-brand-ink hover:bg-zinc-50"
        >
          ← Customer Marketplace
        </Link>
        <Button variant="outline" size="sm" className="w-full" onClick={handleLogout}>
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-surface-canvas text-brand-ink">
      <aside className="hidden w-68 shrink-0 lg:block">{sidebarContent}</aside>

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/40"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-50 w-72">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-border-subtle bg-surface-card px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Open admin menu"
              className="lg:hidden"
              onClick={toggleMobileSidebar}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <h1 className="text-base font-semibold text-brand-ink sm:text-lg">
              Super Admin Console
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <DemoModeBadge />
            </div>
            <Badge tone="teal">SUPER_ADMIN Verified</Badge>
            <span className="hidden text-xs text-zinc-500 md:inline">{user?.email}</span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Suspense fallback={<RouteLoadingFallback />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
