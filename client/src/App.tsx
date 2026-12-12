import { QueryClientProvider } from '@tanstack/react-query';
import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { GuestOnlyRoute, ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { RouteLoadingFallback } from '@/components/shared/RouteLoadingFallback';
import { Toaster } from '@/components/ui/Toaster';
import { initializeAuthSession } from '@/features/auth/authApi';
import { appQueryClient } from '@/lib/queryClient';

// Layouts (lazy-loaded per portal so customers never download vendor/admin portal code)
const CustomerLayout = lazy(() =>
  import('@/components/layouts/CustomerLayout').then((m) => ({ default: m.CustomerLayout })),
);
const VendorLayout = lazy(() =>
  import('@/components/layouts/VendorLayout').then((m) => ({ default: m.VendorLayout })),
);
const AdminLayout = lazy(() =>
  import('@/components/layouts/AdminLayout').then((m) => ({ default: m.AdminLayout })),
);

// Auth routes
const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const ProfilePage = lazy(() =>
  import('@/features/auth/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const RegisterCustomerPage = lazy(() =>
  import('@/features/auth/RegisterCustomerPage').then((m) => ({
    default: m.RegisterCustomerPage,
  })),
);
const RegisterVendorPage = lazy(() =>
  import('@/features/auth/RegisterVendorPage').then((m) => ({ default: m.RegisterVendorPage })),
);
const SessionExpiredPage = lazy(() =>
  import('@/features/auth/SessionExpiredPage').then((m) => ({ default: m.SessionExpiredPage })),
);
const UnauthorizedPage = lazy(() =>
  import('@/features/auth/UnauthorizedPage').then((m) => ({ default: m.UnauthorizedPage })),
);

// Customer marketplace routes
const CustomerHomePage = lazy(() =>
  import('@/features/marketplace/CustomerHomePage').then((m) => ({
    default: m.CustomerHomePage,
  })),
);
const SearchDiscoveryPage = lazy(() =>
  import('@/features/marketplace/SearchDiscoveryPage').then((m) => ({
    default: m.SearchDiscoveryPage,
  })),
);
const VendorStorefrontPage = lazy(() =>
  import('@/features/marketplace/VendorStorefrontPage').then((m) => ({
    default: m.VendorStorefrontPage,
  })),
);
const CartPage = lazy(() =>
  import('@/features/marketplace/CartPage').then((m) => ({ default: m.CartPage })),
);
const CheckoutPage = lazy(() =>
  import('@/features/bookings/CheckoutPage').then((m) => ({ default: m.CheckoutPage })),
);
const CustomerBookingsPage = lazy(() =>
  import('@/features/bookings/CustomerBookingsPage').then((m) => ({
    default: m.CustomerBookingsPage,
  })),
);
const BookingDetailPage = lazy(() =>
  import('@/features/bookings/BookingDetailPage').then((m) => ({ default: m.BookingDetailPage })),
);
const CustomerQuotationsPage = lazy(() =>
  import('@/features/bookings/CustomerQuotationsPage').then((m) => ({
    default: m.CustomerQuotationsPage,
  })),
);

// Vendor portal routes
const VendorDashboardPage = lazy(() =>
  import('@/features/vendor/VendorDashboardPage').then((m) => ({
    default: m.VendorDashboardPage,
  })),
);
const VendorProfilePage = lazy(() =>
  import('@/features/vendor/VendorProfilePage').then((m) => ({ default: m.VendorProfilePage })),
);
const VendorEquipmentPage = lazy(() =>
  import('@/features/vendor/VendorEquipmentPage').then((m) => ({
    default: m.VendorEquipmentPage,
  })),
);
const VendorPackagesPage = lazy(() =>
  import('@/features/vendor/VendorPackagesPage').then((m) => ({ default: m.VendorPackagesPage })),
);
const VendorCalendarPage = lazy(() =>
  import('@/features/vendor/VendorCalendarPage').then((m) => ({ default: m.VendorCalendarPage })),
);
const VendorKycPage = lazy(() =>
  import('@/features/vendor/VendorKycPage').then((m) => ({ default: m.VendorKycPage })),
);
const VendorBookingsPage = lazy(() =>
  import('@/features/vendor/VendorBookingsPage').then((m) => ({ default: m.VendorBookingsPage })),
);
const VendorQuotationsPage = lazy(() =>
  import('@/features/vendor/VendorQuotationsPage').then((m) => ({
    default: m.VendorQuotationsPage,
  })),
);
const VendorPlaceholderPage = lazy(() =>
  import('@/features/vendor/VendorPlaceholderPage').then((m) => ({
    default: m.VendorPlaceholderPage,
  })),
);

// Super Admin portal routes
const AdminDashboardPage = lazy(() =>
  import('@/features/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminVendorsPage = lazy(() =>
  import('@/features/admin/AdminVendorsPage').then((m) => ({ default: m.AdminVendorsPage })),
);
const AdminVendorDetailPage = lazy(() =>
  import('@/features/admin/AdminVendorDetailPage').then((m) => ({
    default: m.AdminVendorDetailPage,
  })),
);
const AdminKycPage = lazy(() =>
  import('@/features/admin/AdminKycPage').then((m) => ({ default: m.AdminKycPage })),
);
const AdminCustomersPage = lazy(() =>
  import('@/features/admin/AdminCustomersPage').then((m) => ({ default: m.AdminCustomersPage })),
);
const AdminCategoriesPage = lazy(() =>
  import('@/features/admin/AdminCategoriesPage').then((m) => ({
    default: m.AdminCategoriesPage,
  })),
);
const AdminConfigPage = lazy(() =>
  import('@/features/admin/AdminConfigPage').then((m) => ({ default: m.AdminConfigPage })),
);
const AdminAuditLogsPage = lazy(() =>
  import('@/features/admin/AdminAuditLogsPage').then((m) => ({ default: m.AdminAuditLogsPage })),
);
const AdminBookingsPage = lazy(() =>
  import('@/features/admin/AdminBookingsPage').then((m) => ({ default: m.AdminBookingsPage })),
);
const AdminPlaceholderPage = lazy(() =>
  import('@/features/admin/AdminPlaceholderPage').then((m) => ({
    default: m.AdminPlaceholderPage,
  })),
);

const NotFoundPage = lazy(() =>
  import('@/features/portal-shells/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);

export function App() {
  useEffect(() => {
    void initializeAuthSession();
  }, []);

  return (
    <QueryClientProvider client={appQueryClient}>
      <BrowserRouter>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route
              path="/login"
              element={
                <GuestOnlyRoute>
                  <LoginPage />
                </GuestOnlyRoute>
              }
            />
            <Route
              path="/register"
              element={
                <GuestOnlyRoute>
                  <RegisterCustomerPage />
                </GuestOnlyRoute>
              }
            />
            <Route
              path="/register/vendor"
              element={
                <GuestOnlyRoute>
                  <RegisterVendorPage />
                </GuestOnlyRoute>
              }
            />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
            <Route path="/session-expired" element={<SessionExpiredPage />} />

            <Route element={<CustomerLayout />}>
              <Route path="/" element={<CustomerHomePage />} />
              <Route path="/search" element={<SearchDiscoveryPage />} />
              <Route path="/vendors/:slug" element={<VendorStorefrontPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route
                path="/checkout"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER']}>
                    <CheckoutPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/bookings"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER']}>
                    <CustomerBookingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/bookings/:id"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER']}>
                    <BookingDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/quotations"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER']}>
                    <CustomerQuotationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute allowedRoles={['CUSTOMER', 'VENDOR', 'SUPER_ADMIN']}>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
            </Route>

            <Route
              path="/vendor"
              element={
                <ProtectedRoute allowedRoles={['VENDOR']}>
                  <VendorLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<VendorDashboardPage />} />
              <Route path="profile" element={<VendorProfilePage mode="profile" />} />
              <Route path="equipment" element={<VendorEquipmentPage />} />
              <Route path="packages" element={<VendorPackagesPage />} />
              <Route path="calendar" element={<VendorCalendarPage />} />
              <Route path="kyc" element={<VendorKycPage />} />
              <Route path="settings" element={<VendorProfilePage mode="settings" />} />
              <Route path="bookings" element={<VendorBookingsPage />} />
              <Route path="quotations" element={<VendorQuotationsPage />} />
              <Route
                path="earnings"
                element={
                  <VendorPlaceholderPage
                    title="Settlements & Earnings"
                    phaseLabel="Phase 7"
                    description="Real commission deductions, Razorpay payouts, advance splits, and vendor settlement ledger will appear here after Phase 7 Payments integration."
                  />
                }
              />
              <Route
                path="reviews"
                element={
                  <VendorPlaceholderPage
                    title="Customer Reviews"
                    phaseLabel="Phase 8"
                    description="Verified post-event customer ratings, moderation replies, and feedback analytics will activate in Phase 8."
                  />
                }
              />
            </Route>

            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminDashboardPage />} />
              <Route
                path="vendors/approvals"
                element={<AdminVendorsPage key="approvals" defaultFilter="PENDING_APPROVAL" />}
              />
              <Route path="vendors" element={<AdminVendorsPage key="all" defaultFilter="ALL" />} />
              <Route path="vendors/:id" element={<AdminVendorDetailPage />} />
              <Route path="kyc" element={<AdminKycPage />} />
              <Route path="customers" element={<AdminCustomersPage />} />
              <Route path="categories" element={<AdminCategoriesPage />} />
              <Route path="config" element={<AdminConfigPage />} />
              <Route path="audit-logs" element={<AdminAuditLogsPage />} />
              <Route path="bookings" element={<AdminBookingsPage />} />
              <Route
                path="payments"
                element={
                  <AdminPlaceholderPage
                    title="Payments & Webhook Events"
                    phaseLabel="Phase 7"
                    description="Durable PaymentIntents, Razorpay signature logs, and late-payment reconciliation activate in Phase 7."
                  />
                }
              />
              <Route
                path="settlements"
                element={
                  <AdminPlaceholderPage
                    title="Vendor Settlements"
                    phaseLabel="Phase 7"
                    description="Commission reconciliation, UTR tracking, and vendor payout ledgers activate in Phase 7."
                  />
                }
              />
              <Route
                path="refunds"
                element={
                  <AdminPlaceholderPage
                    title="Refund Governance"
                    phaseLabel="Phase 7"
                    description="Automated cancellation/SLA refund monitoring and manual review workflows activate in Phase 7."
                  />
                }
              />
              <Route
                path="complaints"
                element={
                  <AdminPlaceholderPage
                    title="Complaints & Moderation"
                    phaseLabel="Phase 8"
                    description="Customer and vendor complaint resolution tickets activate in Phase 8."
                  />
                }
              />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster />
    </QueryClientProvider>
  );
}

export default App;
