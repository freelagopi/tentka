import {
  Calendar,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  User,
  X,
} from 'lucide-react';
import { Suspense, lazy, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { DemoModeBadge } from '@/components/shared/DemoModeBadge';
import { RouteLoadingFallback } from '@/components/shared/RouteLoadingFallback';
import { TentKartLogo } from '@/components/shared/TentKartLogo';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { logoutRequest } from '@/features/auth/authApi';
import { cn } from '@/lib/cn';
import { formatPaiseToINR } from '@/lib/format';
import { useAuthStore } from '@/stores/useAuthStore';
import { computeCartEstimate, useCartStore } from '@/stores/useCartStore';
import { useLocationStore } from '@/stores/useLocationStore';
import { useToastStore } from '@/stores/useToastStore';

const LocationPickerModal = lazy(() =>
  import('@/features/marketplace/components/LocationPickerModal').then((m) => ({
    default: m.LocationPickerModal,
  })),
);

export function CustomerLayout() {
  const { city, locality, eventStartDate, eventEndDate, searchQuery, setDates, setSearchQuery } =
    useLocationStore();
  const {
    vendor: cartVendor,
    eventStartDate: cartStart,
    eventEndDate: cartEnd,
    items: cartItems,
  } = useCartStore();
  const { status, user } = useAuthStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const isAuthenticated = status === 'authenticated' && Boolean(user);
  const cartEstimate = computeCartEstimate({
    vendor: cartVendor,
    eventStartDate: cartStart,
    eventEndDate: cartEnd,
    items: cartItems,
  });

  const handleLogout = async () => {
    await logoutRequest();
    setMobileMenuOpen(false);
    pushToast({ variant: 'info', title: 'Signed out cleanly' });
    navigate('/login');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(
      searchQuery.trim() ? `/search?q=${encodeURIComponent(searchQuery.trim())}` : '/search',
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-brand-ink">
      {/* Top Sticky Discovery Header */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface-card/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <TentKartLogo subtitle="Event Infrastructure Marketplace" />
            <div className="hidden sm:block">
              <DemoModeBadge />
            </div>
          </div>

          {/* Desktop Integrated Location | Dates | Search Pill */}
          <form
            onSubmit={handleSearchSubmit}
            className="hidden max-w-xl flex-1 items-center rounded-2xl border border-border-subtle bg-surface-canvas px-3 py-1.5 shadow-2xs transition-colors focus-within:border-brand-primary/60 lg:flex"
          >
            <button
              type="button"
              onClick={() => setLocationModalOpen(true)}
              className="flex items-center gap-1.5 border-r border-border-subtle pr-3 text-left transition-colors hover:text-brand-primary cursor-pointer"
            >
              <MapPin className="h-4 w-4 shrink-0 text-brand-primary" />
              <span className="max-w-28 truncate text-xs font-semibold text-brand-ink">
                {locality}, {city}
              </span>
            </button>

            <div className="flex items-center gap-1.5 border-r border-border-subtle px-3">
              <Calendar className="h-4 w-4 shrink-0 text-zinc-500" />
              <input
                type="date"
                aria-label="Event start date"
                value={eventStartDate}
                onChange={(e) =>
                  setDates(
                    e.target.value,
                    eventEndDate < e.target.value ? e.target.value : eventEndDate,
                  )
                }
                className="bg-transparent text-xs font-medium text-brand-ink focus:outline-none"
              />
              <span className="text-xs text-zinc-400">–</span>
              <input
                type="date"
                aria-label="Event end date"
                min={eventStartDate}
                value={eventEndDate}
                onChange={(e) => setDates(eventStartDate, e.target.value)}
                className="bg-transparent text-xs font-medium text-brand-ink focus:outline-none"
              />
            </div>

            <div className="flex flex-1 items-center gap-2 pl-3">
              <Search className="h-4 w-4 shrink-0 text-zinc-400" />
              <input
                type="text"
                aria-label="Search tents, equipment or vendors"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search pandals, chairs, vendors..."
                className="w-full bg-transparent text-xs text-brand-ink placeholder:text-zinc-400 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-brand-primary px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-brand-primary-hover cursor-pointer"
              >
                Go
              </button>
            </div>
          </form>

          {/* Role-Based Navigation & Cart */}
          <nav className="hidden items-center gap-1.5 md:flex" aria-label="Primary navigation">
            <Link
              to="/search"
              className={cn(
                'rounded-xl px-3 py-1.5 text-sm font-medium transition-colors',
                location.pathname === '/search'
                  ? 'bg-brand-primary-soft text-brand-primary'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-brand-ink',
              )}
            >
              Discover
            </Link>

            <Link
              to="/cart"
              aria-label={`Cart (${cartItems.length} items)`}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition-colors',
                location.pathname === '/cart'
                  ? 'bg-brand-primary-soft text-brand-primary'
                  : 'text-zinc-700 hover:bg-zinc-100',
              )}
            >
              <ShoppingCart className="h-4 w-4" />
              <span>Cart</span>
              {cartItems.length > 0 && <Badge tone="primary">{cartItems.length}</Badge>}
            </Link>

            {!isAuthenticated ? (
              <>
                <Link
                  to="/register/vendor"
                  className="hidden items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-brand-ink xl:inline-flex"
                >
                  <Store className="h-4 w-4" />
                  Partner
                </Link>
                <Link to="/login">
                  <Button variant="outline" size="sm">
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In
                  </Button>
                </Link>
                <Link to="/register">
                  <Button size="sm">Register</Button>
                </Link>
              </>
            ) : (
              <>
                {user?.role === 'CUSTOMER' && (
                  <>
                    <Link
                      to="/bookings"
                      className={cn(
                        'rounded-xl px-2.5 py-1.5 text-sm font-medium transition-colors',
                        location.pathname.startsWith('/bookings')
                          ? 'bg-brand-primary-soft text-brand-primary'
                          : 'text-zinc-700 hover:bg-zinc-100',
                      )}
                    >
                      Bookings
                    </Link>
                    <Link
                      to="/quotations"
                      className={cn(
                        'rounded-xl px-2.5 py-1.5 text-sm font-medium transition-colors',
                        location.pathname.startsWith('/quotations')
                          ? 'bg-brand-primary-soft text-brand-primary'
                          : 'text-zinc-700 hover:bg-zinc-100',
                      )}
                    >
                      Quotes
                    </Link>
                  </>
                )}
                {user?.role === 'VENDOR' && (
                  <Link
                    to="/vendor"
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
                  >
                    <Store className="h-4 w-4 text-brand-secondary" />
                    Vendor Hub
                  </Link>
                )}
                {user?.role === 'SUPER_ADMIN' && (
                  <Link
                    to="/admin"
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
                  >
                    <ShieldCheck className="h-4 w-4 text-brand-primary" />
                    Admin
                  </Link>
                )}
                <Link
                  to="/profile"
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition-colors',
                    location.pathname === '/profile'
                      ? 'bg-brand-primary-soft text-brand-primary'
                      : 'text-zinc-700 hover:bg-zinc-100',
                  )}
                >
                  <User className="h-4 w-4" />
                  {user?.fullName.split(' ')[0]}
                </Link>
                <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Logout">
                  <LogOut className="h-4 w-4" />
                </Button>
              </>
            )}
          </nav>

          {/* Mobile Controls */}
          <div className="flex items-center gap-1.5 md:hidden">
            <Link
              to="/cart"
              aria-label={`Mobile Cart (${cartItems.length} items)`}
              className="relative rounded-xl p-2 text-brand-ink hover:bg-zinc-100"
            >
              <ShoppingCart className="h-5 w-5" />
              {cartItems.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-primary px-1 text-[10px] font-bold text-white">
                  {cartItems.length}
                </span>
              )}
            </Link>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </div>

        {/* Tablet/Mobile Compact Search Bar */}
        <form
          onSubmit={handleSearchSubmit}
          className="border-t border-border-subtle px-4 py-2.5 lg:hidden"
        >
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface-canvas px-3 py-2">
            <button
              type="button"
              onClick={() => setLocationModalOpen(true)}
              className="flex items-center gap-1.5 text-xs font-semibold text-brand-ink cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5 text-brand-primary" />
              {locality}, {city}
            </button>
            <span className="text-zinc-300">|</span>
            <span className="text-xs text-zinc-600">
              {eventStartDate} – {eventEndDate}
            </span>
            <div className="mt-1 flex w-full items-center gap-2 border-t border-border-subtle pt-2 sm:mt-0 sm:w-auto sm:flex-1 sm:border-t-0 sm:pt-0">
              <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <input
                type="text"
                aria-label="Search marketplace mobile"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search equipment or vendors..."
                className="w-full bg-transparent text-xs focus:outline-none"
              />
            </div>
          </div>
        </form>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-border-subtle bg-surface-card px-4 py-3 md:hidden">
            <div className="flex flex-col gap-1.5">
              <div className="pb-1">
                <DemoModeBadge />
              </div>
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
              >
                Home
              </Link>
              <Link
                to="/search"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
              >
                Discover &amp; Filter Vendors
              </Link>
              <Link
                to="/cart"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
              >
                Draft Cart ({cartItems.length})
              </Link>
              {!isAuthenticated ? (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
                  >
                    Create Customer Account
                  </Link>
                  <Link
                    to="/register/vendor"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-xl px-3 py-2 text-sm font-medium text-brand-secondary hover:bg-zinc-100"
                  >
                    Register Tent House (Vendor)
                  </Link>
                </>
              ) : (
                <>
                  {user?.role === 'CUSTOMER' && (
                    <>
                      <Link
                        to="/bookings"
                        onClick={() => setMobileMenuOpen(false)}
                        className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
                      >
                        My Bookings
                      </Link>
                      <Link
                        to="/quotations"
                        onClick={() => setMobileMenuOpen(false)}
                        className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
                      >
                        My Quotations
                      </Link>
                    </>
                  )}
                  {user?.role === 'VENDOR' && (
                    <Link
                      to="/vendor"
                      onClick={() => setMobileMenuOpen(false)}
                      className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
                    >
                      Vendor Hub Portal
                    </Link>
                  )}
                  {user?.role === 'SUPER_ADMIN' && (
                    <Link
                      to="/admin"
                      onClick={() => setMobileMenuOpen(false)}
                      className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
                    >
                      Super Admin Console
                    </Link>
                  )}
                  <Link
                    to="/profile"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-zinc-100"
                  >
                    My Profile ({user?.role})
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="rounded-xl px-3 py-2 text-left text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    Sign Out
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Suspense fallback={<RouteLoadingFallback />}>
          <Outlet />
        </Suspense>
      </main>

      {/* Mobile Sticky Bottom Cart Bar */}
      {cartItems.length > 0 &&
        location.pathname !== '/cart' &&
        location.pathname !== '/checkout' && (
          <div className="sticky bottom-0 z-20 border-t border-border-subtle bg-surface-card/95 px-4 py-3 shadow-lg backdrop-blur-xs md:hidden">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-brand-ink">
                  {cartItems.length} item(s) • Est.{' '}
                  {formatPaiseToINR(cartEstimate.estimatedGrandTotalPaise)}
                </p>
                <p className="truncate text-[11px] text-zinc-500">
                  {cartVendor?.businessName} (Estimate only)
                </p>
              </div>
              <Link to="/cart">
                <Button size="sm">View Cart</Button>
              </Link>
            </div>
          </div>
        )}

      {/* Professional Multi-Column Marketplace Footer */}
      <footer className="border-t border-border-subtle bg-surface-card">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <TentKartLogo subtitle="Event Infrastructure Marketplace" />
              <p className="text-xs leading-relaxed text-zinc-500">
                Connecting Indian households, wedding planners, and corporate organizers with
                verified tent houses, pandals, catering vessels, seating, and lighting partners.
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-bold uppercase tracking-wider text-brand-ink">Marketplace</p>
              <ul className="space-y-2 text-zinc-600">
                <li>
                  <Link to="/" className="hover:text-brand-primary hover:underline">
                    Home Discovery
                  </Link>
                </li>
                <li>
                  <Link to="/search" className="hover:text-brand-primary hover:underline">
                    Search Nearby Tent Houses
                  </Link>
                </li>
                <li>
                  <Link to="/cart" className="hover:text-brand-primary hover:underline">
                    Rental Cart &amp; Checkout
                  </Link>
                </li>
                <li>
                  <Link to="/bookings" className="hover:text-brand-primary hover:underline">
                    Track My Bookings
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-bold uppercase tracking-wider text-brand-ink">Partner Portals</p>
              <ul className="space-y-2 text-zinc-600">
                <li>
                  <Link to="/register/vendor" className="hover:text-brand-primary hover:underline">
                    Become a Tent House Partner
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-brand-primary hover:underline">
                    Vendor &amp; Customer Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/quotations" className="hover:text-brand-primary hover:underline">
                    Custom Event Quotations
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-bold uppercase tracking-wider text-brand-ink">
                Governance &amp; Standards
              </p>
              <ul className="space-y-2 text-zinc-500">
                <li>Currency: INR (₹) integer paise precision</li>
                <li>Default Calendar Timezone: Asia/Kolkata</li>
                <li>Separate refundable security deposit ledger</li>
                <li>Online payments (Razorpay): Phase 7 Coming Soon</li>
              </ul>
            </div>
          </div>

          <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-border-subtle pt-5 text-xs text-zinc-500 sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} TentKart Technologies India. All rights reserved.</p>
            <p>Phases 1–6 Active • Multi-Tenant RBAC &amp; Atomic Inventory Reservations</p>
          </div>
        </div>
      </footer>

      {locationModalOpen && (
        <Suspense fallback={null}>
          <LocationPickerModal
            open={locationModalOpen}
            onClose={() => setLocationModalOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
