import {
  Bell,
  CalendarDays,
  ClipboardList,
  FileSpreadsheet,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Store,
  User,
  X,
} from 'lucide-react';
import { Suspense, useState } from 'react';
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
  const [quickJump, setQuickJump] = useState('');

  const handleLogout = async () => {
    await logoutRequest();
    pushToast({ variant: 'info', title: 'Signed out cleanly' });
    navigate('/login');
  };

  const handleQuickJump = (e: React.FormEvent) => {
    e.preventDefault();
    const term = quickJump.trim().toLowerCase();
    if (!term) return;
    if (term.includes('book')) navigate('/vendor/bookings');
    else if (term.includes('quot')) navigate('/vendor/quotations');
    else if (term.includes('pack')) navigate('/vendor/packages');
    else if (term.includes('cal')) navigate('/vendor/calendar');
    else if (term.includes('kyc')) navigate('/vendor/kyc');
    else navigate('/vendor/equipment');
    setQuickJump('');
  };

  const initials = (vendor?.businessName || user?.fullName || 'TK')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-brand-forest p-4 text-white">
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1.5 pt-1">
          <TentKartLogo to="/vendor" dark subtitle="Vendor Portal" />
          <button
            type="button"
            aria-label="Close vendor sidebar"
            onClick={() => setMobileSidebarOpen(false)}
            className="rounded-lg p-1 text-emerald-200/80 hover:bg-brand-forest-dark hover:text-white lg:hidden cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Store Card inside Sidebar */}
        <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-brand-forest-dark/70 px-3 py-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-primary text-xs font-bold text-white">
            <Store className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {vendor?.businessName || 'Vendor Shop'}
            </p>
            <p className="text-[10px] text-emerald-200/75">{vendor?.approvalStatus || 'PENDING'}</p>
          </div>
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
                  'flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors',
                  isActive
                    ? 'bg-brand-primary text-white shadow-xs'
                    : 'text-emerald-100/85 hover:bg-white/10 hover:text-white',
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.phaseBadge && (
                  <span
                    title={`Coming Soon (${item.phaseBadge})`}
                    className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
                  >
                    Soon · {item.phaseBadge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mt-4 space-y-2.5 pt-3">
        <div className="overflow-hidden rounded-xl border border-white/10 bg-brand-forest-dark">
          <img
            src="/images/sidebar-tent.jpg"
            alt="TentKart Evening Pavilion"
            className="h-24 w-full object-cover opacity-90"
          />
        </div>
        <Link
          to="/"
          className="flex w-full items-center justify-center rounded-xl border border-white/15 px-3 py-2 text-xs font-medium text-emerald-100 hover:bg-white/10"
        >
          ← Customer Marketplace
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/15 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-surface-canvas text-brand-ink">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/50"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-50 w-64 overflow-y-auto">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-3 border-b border-border-subtle bg-surface-card px-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Open vendor menu"
              className="lg:hidden"
              onClick={toggleMobileSidebar}
            >
              <Menu className="h-5 w-5" />
            </Button>

            <form
              onSubmit={handleQuickJump}
              className="hidden max-w-md flex-1 items-center gap-2 rounded-xl border border-border-subtle bg-surface-canvas px-3 py-1.5 sm:flex"
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <input
                type="text"
                value={quickJump}
                onChange={(e) => setQuickJump(e.target.value)}
                placeholder="Jump to bookings, equipment, packages, calendar, kyc..."
                aria-label="Jump to vendor section"
                className="w-full bg-transparent text-xs text-brand-ink placeholder:text-zinc-400 focus:outline-none"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:block">
              <DemoModeBadge />
            </div>
            {vendor && (
              <Badge tone={vendor.approvalStatus === 'APPROVED' ? 'success' : 'warning'}>
                {vendor.approvalStatus}
              </Badge>
            )}
            <Link
              to="/vendor/bookings"
              aria-label="Vendor bookings"
              className="hidden rounded-full p-2 text-zinc-500 hover:bg-zinc-100 hover:text-brand-ink sm:inline-flex"
            >
              <Bell className="h-4 w-4" />
            </Link>
            <div className="flex items-center gap-2 rounded-full border border-border-subtle bg-surface-canvas py-1 pl-2.5 pr-1">
              <span className="hidden max-w-36 truncate text-xs font-semibold text-brand-ink md:inline">
                {vendor?.businessName || user?.fullName}
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-primary text-[11px] font-bold text-white">
                {initials}
              </span>
            </div>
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
