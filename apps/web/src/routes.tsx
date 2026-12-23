import { Navigate, createBrowserRouter } from 'react-router';
import { IS_DEMO } from './api/client';
import { AdminPage } from './features/admin/AdminPage';
import { AlertsPage } from './features/alerts/AlertsPage';
import { AssetDetailPage } from './features/assets/AssetDetailPage';
import { AssetsPage } from './features/assets/AssetsPage';
import { AuditLogPage } from './features/audit/AuditLogPage';
import { AccountPage } from './features/account/AccountPage';
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage';
import { LoginPage } from './features/auth/LoginPage';
import { ResetPasswordPage } from './features/auth/ResetPasswordPage';
import { RequireAuth } from './features/auth/RequireAuth';
import { DataPage } from './features/data/DataPage';
import { WhoHasWhatPage } from './features/custody/WhoHasWhatPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { MaintenancePage } from './features/maintenance/MaintenancePage';
import { StockPage } from './features/stock/StockPage';
import { MobileTapPage } from './features/tap/MobileTapPage';
import { Layout } from './layout/Layout';

export const router = createBrowserRouter([
  // The demo build has no sign-in, so its sign-in pages lead straight into the app.
  { path: '/login', element: IS_DEMO ? <Navigate to="/" replace /> : <LoginPage /> },
  {
    path: '/forgot-password',
    element: IS_DEMO ? <Navigate to="/" replace /> : <ForgotPasswordPage />,
  },
  {
    path: '/reset-password',
    element: IS_DEMO ? <Navigate to="/" replace /> : <ResetPasswordPage />,
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <Layout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'who-has-what', element: <WhoHasWhatPage /> },
      { path: 'assets', element: <AssetsPage /> },
      { path: 'assets/:id', element: <AssetDetailPage /> },
      { path: 'stock', element: <StockPage /> },
      { path: 'maintenance', element: <MaintenancePage /> },
      { path: 'alerts', element: <AlertsPage /> },
      { path: 'audit', element: <AuditLogPage /> },
      { path: 'tap', element: <MobileTapPage /> },
      { path: 'data', element: <DataPage /> },
      { path: 'account', element: <AccountPage /> },
      { path: 'admin', element: <AdminPage /> },
    ],
  },
]);
