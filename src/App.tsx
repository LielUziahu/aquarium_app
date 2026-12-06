import React, { useEffect } from 'react';
import {
  HashRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { LogOut, ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import {
  LoadingSpinner,
  saveReturnPath,
  ToastProvider,
} from './components/common';
import { AppLayout } from './components/layout';
import { LoginPage } from './pages/LoginPage';
import { AquariumsListPage } from './pages/AquariumsListPage';
import { AquariumFormPage } from './pages/AquariumFormPage';
import { AquariumDetailPage } from './pages/AquariumDetailPage';
import { AquariumHistoryPage } from './pages/AquariumHistoryPage';
import { PrintableQrPage } from './pages/PrintableQrPage';
import { DailyTrackingPage } from './pages/DailyTrackingPage';
import AdminPortalPage from './pages/admin/AdminPortalPage';

function RedirectToLoginWithReturn() {
  const location = useLocation();
  const fullPath = `${location.pathname}${location.search}`;

  // Persist deep link synchronously before navigation so QR scan target is never lost
  saveReturnPath(fullPath);

  useEffect(() => {
    saveReturnPath(fullPath);
  }, [fullPath]);

  return <Navigate to="/login" replace />;
}

function DeactivatedAccountScreen() {
  const { userProfile, firebaseUser, signOut } = useAuth();

  return (
    <div
      dir="rtl"
      className="flex min-h-screen items-center justify-center bg-slate-100 p-4 text-right"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-lg">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-extrabold text-slate-900">
          חשבונך הושבת במערכת
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          הגישה עבור{' '}
          <span className="font-bold text-slate-800">
            {userProfile?.email || firebaseUser?.email}
          </span>{' '}
          אינה פעילה כרגע. יש לפנות למורה או למנהל המערכת להפעלה מחדש.
        </p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="btn-secondary mt-5 w-full"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          התנתקות מהחשבון
        </button>
      </div>
    </div>
  );
}

function AccessDeniedView({
  title,
  message,
  fallbackPath,
  fallbackLabel,
}: {
  title: string;
  message: string;
  fallbackPath: string;
  fallbackLabel: string;
}) {
  return (
    <div
      dir="rtl"
      className="mx-auto mt-10 max-w-lg rounded-3xl border border-rose-200 bg-white p-7 text-right shadow-sm"
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-extrabold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">{message}</p>
      <div className="mt-6">
        <Link to={fallbackPath} className="btn-primary">
          {fallbackLabel}
        </Link>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { firebaseUser, userProfile, loading, isDeactivated } = useAuth();

  if (loading) {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoadingSpinner fullPage label="טוען את פרטי המשתמש..." />
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return <RedirectToLoginWithReturn />;
  }

  if (isDeactivated) {
    return <DeactivatedAccountScreen />;
  }

  return <AppLayout>{children}</AppLayout>;
}

function TeacherAdminRoute({ children }: { children: React.ReactNode }) {
  const { isTeacherOrAdmin } = useAuth();

  return (
    <ProtectedRoute>
      {isTeacherOrAdmin ? (
        children
      ) : (
        <AccessDeniedView
          title="גישה למורים ולמנהלים בלבד"
          message="מסך המעקב היומי מיועד למורים ולמנהלי המערכת בלבד. תוכלו לצפות באקווריומים שלכם במסך האקווריומים."
          fallbackPath="/aquariums"
          fallbackLabel="מעבר לרשימת האקווריומים"
        />
      )}
    </ProtectedRoute>
  );
}

function AdminOnlyRoute({ children }: { children: React.ReactNode }) {
  const { isAdmin, isTeacherOrAdmin } = useAuth();

  return (
    <ProtectedRoute>
      {isAdmin ? (
        children
      ) : (
        <AccessDeniedView
          title="אין הרשאת גישה ללוח המנהל"
          message="אזור הניהול מיועד למנהלי מערכת מורשים בלבד."
          fallbackPath={isTeacherOrAdmin ? '/daily' : '/aquariums'}
          fallbackLabel={
            isTeacherOrAdmin ? 'חזרה למעקב היומי' : 'חזרה לרשימת האקווריומים'
          }
        />
      )}
    </ProtectedRoute>
  );
}

function HomeRedirect() {
  const { isTeacherOrAdmin } = useAuth();
  return <Navigate to={isTeacherOrAdmin ? '/daily' : '/aquariums'} replace />;
}

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <HashRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <HomeRedirect />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums"
              element={
                <ProtectedRoute>
                  <AquariumsListPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/new"
              element={
                <ProtectedRoute>
                  <AquariumFormPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/:id/edit"
              element={
                <ProtectedRoute>
                  <AquariumFormPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/:id/qr"
              element={
                <ProtectedRoute>
                  <PrintableQrPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/:id/history"
              element={
                <ProtectedRoute>
                  <AquariumHistoryPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/aquariums/:id"
              element={
                <ProtectedRoute>
                  <AquariumDetailPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/daily"
              element={
                <TeacherAdminRoute>
                  <DailyTrackingPage />
                </TeacherAdminRoute>
              }
            />

            <Route
              path="/admin/*"
              element={
                <AdminOnlyRoute>
                  <AdminPortalPage />
                </AdminOnlyRoute>
              }
            />

            <Route
              path="*"
              element={
                <ProtectedRoute>
                  <HomeRedirect />
                </ProtectedRoute>
              }
            />
          </Routes>
        </HashRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
