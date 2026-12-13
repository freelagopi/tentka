import {
  CalendarDays,
  ClipboardList,
  FileSpreadsheet,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldCheck,
  Star,
  Store,
  User,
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

interface VendorNavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  phaseBadge?: string;
}

const vendorLinks: VendorNavItem[] = [
  { label: 'Dashboard', to: '/vendor', icon: LayoutDashboard },
  { label: 'Business Profile', to: '/vendor/profile', icon: User },
  { label: 'Equipment Catalogue', to: '/vendor/equipment', icon: Store },
  { label: 'Event Packages', to: '/vendor/packages', icon: Package },
  { label: 'Inventory Calendar', to: '/vendor/calendar', icon: CalendarDays },
  { label: 'Bookings', to: '/vendor/bookings', icon: ClipboardList },
  { label: 'Quotations', to: '/vendor/quotations', icon: FileSpreadsheet },
  { label: 'Earnings', to: '/vendor/earnings', icon: IndianRupee, phaseBadge: 'P7' },
  { label: 'Reviews', to: '/vendor/reviews', icon: Star, phaseBadge: 'P8' },
  { label: 'KYC Verification', to: '/vendor/kyc', icon: ShieldCheck },
  { label: 'Settings', to: '/vendor/settings', icon: Settings },
];

export function VendorLayout() {
  const { mobileSidebarOpen, setMobileSidebarOpen, toggleMobileSidebar } = useUiShellStore();
  const { user, vendor } = useAuthStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logoutRequest();
    pushToast({ variant: 'info', title: 'Signed out cleanly' });
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <TentKartLogo to="/vendor" dark subtitle={vendor?.businessName || 'Vendor Hub'} />
          <button
            type="button"
            aria-label="Close vendor sidebar"
            onClick={() => setMobileSidebarOpen(false)}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white lg:hidden cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Vendor navigation">
          {vendorLinks.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileSidebarOpen(false)}
                className={cn(
                  'flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-primary text-white'
                    : 'text-zinc-300 hover:bg-zinc-800 hover:text-white',
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.phaseBadge && (
                  <span
                    title={`Coming Soon (${item.phaseBadge})`}
                    className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
                  >
                    Soon · {item.phaseBadge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-zinc-800 pt-4">
        <Link
          to="/"
          className="flex w-full items-center justify-center rounded-xl border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
        >
          ← Customer Marketplace
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-surface-canvas text-brand-ink">
      <aside className="hidden w-64 shrink-0 bg-brand-ink text-white lg:block">
        {sidebarContent}
      </aside>

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/50"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-50 w-64 bg-brand-ink text-white">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-border-subtle bg-surface-card px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Open vendor menu"
              className="lg:hidden"
              onClick={toggleMobileSidebar}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <h1 className="text-base font-semibold text-brand-ink sm:text-lg">
              {vendor?.businessName || 'Vendor Operations Portal'}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <DemoModeBadge />
            </div>
            {vendor && (
              <Badge tone={vendor.approvalStatus === 'APPROVED' ? 'success' : 'warning'}>
                {vendor.approvalStatus}
              </Badge>
            )}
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
