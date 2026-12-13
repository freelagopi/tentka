import {
  Activity,
  BadgeIndianRupee,
  Bell,
  ClipboardCheck,
  FileSearch,
  FolderTree,
  Landmark,
  Lock,
  LogOut,
  Menu,
  MessageSquareWarning,
  RotateCcw,
  Search,
  ShieldCheck,
  Store,
  User,
  Users,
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
  const [quickJump, setQuickJump] = useState('');

  const handleLogout = async () => {
    await logoutRequest();
    pushToast({ variant: 'info', title: 'Admin signed out' });
    navigate('/login');
  };

  const handleQuickJump = (e: React.FormEvent) => {
    e.preventDefault();
    const term = quickJump.trim().toLowerCase();
    if (!term) return;
    if (term.includes('kyc')) navigate('/admin/kyc');
    else if (term.includes('approv')) navigate('/admin/vendors/approvals');
    else if (term.includes('cust')) navigate('/admin/customers');
    else if (term.includes('cat')) navigate('/admin/categories');
    else if (term.includes('book')) navigate('/admin/bookings');
    else if (term.includes('audit') || term.includes('log')) navigate('/admin/audit-logs');
    else if (term.includes('conf') || term.includes('comm')) navigate('/admin/config');
    else navigate('/admin/vendors');
    setQuickJump('');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-brand-forest p-4 text-white">
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1.5 pt-1">
          <TentKartLogo to="/admin" dark subtitle="Super Admin" />
          <button
            type="button"
            aria-label="Close admin sidebar"
            onClick={() => setMobileSidebarOpen(false)}
            className="rounded-lg p-1 text-emerald-200/80 hover:bg-brand-forest-dark hover:text-white lg:hidden cursor-pointer"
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
          <aside className="relative z-50 w-68 overflow-y-auto">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-3 border-b border-border-subtle bg-surface-card px-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Open admin menu"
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
                placeholder="Jump to vendors, approvals, customers, bookings, kyc, audit..."
                aria-label="Jump to admin section"
                className="w-full bg-transparent text-xs text-brand-ink placeholder:text-zinc-400 focus:outline-none"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:block">
              <DemoModeBadge />
            </div>
            <Badge tone="teal">SUPER_ADMIN Verified</Badge>
            <Link
              to="/admin/vendors/approvals"
              aria-label="Vendor approvals queue"
              className="hidden rounded-full p-2 text-zinc-500 hover:bg-zinc-100 hover:text-brand-ink sm:inline-flex"
            >
              <Bell className="h-4 w-4" />
            </Link>
            <div className="hidden items-center gap-2 rounded-full border border-border-subtle bg-surface-canvas px-3 py-1 text-xs md:flex">
              <span className="font-semibold text-brand-ink">Admin</span>
              <span className="text-zinc-500">{user?.email}</span>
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
