import {
  Bell,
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
  const { city, locality, eventStartDate, eventEndDate, searchQuery, setSearchQuery } =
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

  const isHome = location.pathname === '/';

  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-brand-ink">
      {/* Top Sticky Marketplace Navbar */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface-card/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-4">
            <div className="rounded-xl bg-brand-forest px-3 py-1.5 shadow-xs">
              <TentKartLogo dark />
            </div>

            <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
              <Link
                to="/"
                className={cn(
                  'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                  isHome
                    ? 'bg-brand-primary text-white shadow-2xs'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-brand-ink',
                )}
              >
                Home
              </Link>
              <Link
                to="/search"
                className={cn(
                  'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                  location.pathname === '/search'
                    ? 'bg-brand-primary text-white'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-brand-ink',
                )}
              >
                Browse Equipment
              </Link>
              <Link
                to="/#featured-packages-heading"
                className="rounded-full px-3 py-1.5 text-xs font-semibold text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-brand-ink"
              >
                Event Packages
              </Link>
              <Link
                to="/search"
                className="rounded-full px-3 py-1.5 text-xs font-semibold text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-brand-ink"
              >
                Vendors
              </Link>
              <Link
                to="/#how-it-works-heading"
                className="hidden rounded-full px-3 py-1.5 text-xs font-semibold text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-brand-ink xl:inline-flex"
              >
                How It Works
              </Link>
            </nav>
          </div>

          {/* Right Utility Actions */}
          <div className="hidden items-center gap-2 md:flex">
            <DemoModeBadge />

            {user?.role === 'CUSTOMER' && (
              <>
                <Link
                  to="/bookings"
                  className={cn(
                    'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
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
                    'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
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
                className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1.5 text-xs font-semibold text-brand-secondary hover:bg-teal-100"
              >
                <Store className="h-3.5 w-3.5" />
                Vendor Hub
              </Link>
            )}

            {user?.role === 'SUPER_ADMIN' && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-full bg-brand-primary-soft px-3 py-1.5 text-xs font-semibold text-brand-primary hover:bg-orange-100"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin
              </Link>
            )}

            <Link
              to="/bookings"
              aria-label="Booking notifications"
              className="hidden rounded-full p-2 text-zinc-500 hover:bg-zinc-100 hover:text-brand-ink xl:inline-flex"
            >
              <Bell className="h-4 w-4" />
            </Link>

            <Link
              to="/cart"
              aria-label={`Cart (${cartItems.length} items)`}
              className={cn(
                'relative inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-canvas px-3 py-1.5 text-xs font-semibold transition-colors hover:border-brand-primary/40',
                location.pathname === '/cart' && 'border-brand-primary bg-brand-primary-soft',
              )}
            >
              <ShoppingCart className="h-4 w-4 text-brand-primary" />
              <span>Cart</span>
              {cartItems.length > 0 && <Badge tone="primary">{cartItems.length}</Badge>}
            </Link>

            {!isAuthenticated ? (
              <div className="flex items-center gap-1.5">
                <Link to="/login">
                  <Button variant="outline" size="sm" className="rounded-full">
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In
                  </Button>
                </Link>
                <Link to="/register">
                  <Button size="sm" className="rounded-full">
                    Register
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  to="/profile"
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-brand-primary-soft/60 px-3 py-1.5 text-xs font-semibold text-brand-ink transition-colors hover:bg-brand-primary-soft',
                    location.pathname === '/profile' && 'border-brand-primary',
                  )}
                >
                  <User className="h-3.5 w-3.5 text-brand-primary" />
                  {user?.fullName.split(' ')[0]}
                </Link>
                <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Logout">
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>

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

        {/* Sub-page Compact Search Bar (hidden on Homepage where hero carries the prominent search bar) */}
        {!isHome && (
          <form
            onSubmit={handleSearchSubmit}
            className="border-t border-border-subtle bg-surface-warm/60 px-4 py-2"
          >
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface-card px-3 py-1.5">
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
              <div className="flex flex-1 min-w-44 items-center gap-2 border-l border-border-subtle pl-3">
                <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                <input
                  type="text"
                  aria-label="Search tents, equipment or vendors"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search tents, chairs, catering, or vendors..."
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
                <Button type="submit" size="sm" className="h-7 px-3 text-xs">
                  Search
                </Button>
              </div>
            </div>
          </form>
        )}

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

      {/* Multi-Column Marketplace Footer */}
      <footer className="border-t border-border-subtle bg-surface-card">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3">
              <div className="inline-block rounded-xl bg-brand-forest px-3 py-1.5">
                <TentKartLogo dark />
              </div>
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
