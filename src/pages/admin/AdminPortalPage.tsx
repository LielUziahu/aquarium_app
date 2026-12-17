import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardList,
  Download,
  Fish,
  LayoutDashboard,
  Lock,
  Settings,
  Shield,
  Users,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import type { Aquarium, CareLog, IssueReport, User } from '../../types/models';
import {
  subscribeAllAquariums,
  subscribeAllCareLogs,
  subscribeAllIssues,
  subscribeUsers,
} from '../../services';
import { ErrorAlert, LoadingSpinner } from '../../components/common';
import {
  buildAquariumsMap,
  buildUsersMap,
  type AdminNavigationOptions,
  type AdminTabId,
} from './adminTypes';
import { AdminOverviewTab } from './AdminOverviewTab';
import { AdminUsersTab } from './AdminUsersTab';
import { AdminAquariumsTab } from './AdminAquariumsTab';
import { AdminFeedingTab } from './AdminFeedingTab';
import { BulkQrPrintView } from './BulkQrPrintView';
import { AdminLogsTab } from './AdminLogsTab';
import { AdminSettingsTab } from './AdminSettingsTab';
import { AdminExportTab } from './AdminExportTab';

const VALID_TABS: readonly AdminTabId[] = [
  'overview',
  'users',
  'aquariums',
  'feeding',
  'logs',
  'settings',
  'export',
];

function resolveTabFromPath(pathname: string): AdminTabId {
  const parts = pathname.replace(/^\/+|\/+$/g, '').split('/');
  const sub = parts[1] as AdminTabId | undefined;
  if (sub && VALID_TABS.includes(sub)) {
    return sub;
  }
  return 'overview';
}

export function AdminPortalPage() {
  const { userProfile, systemSettings, loading: authLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<AdminTabId>(() =>
    resolveTabFromPath(location.pathname)
  );
  const [logsSubTab, setLogsSubTab] = useState<'issues' | 'care_logs'>('issues');
  const [focusIssueId, setFocusIssueId] = useState<string | null>(null);
  const [bulkQrAquariums, setBulkQrAquariums] = useState<Aquarium[] | null>(null);

  // Real-time Firestore collections
  const [aquariums, setAquariums] = useState<Aquarium[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [careLogs, setCareLogs] = useState<CareLog[]>([]);
  const [issues, setIssues] = useState<IssueReport[]>([]);

  const [loadedFlags, setLoadedFlags] = useState({
    aquariums: false,
    users: false,
    careLogs: false,
    issues: false,
  });
  const [syncError, setSyncError] = useState<string | null>(null);

  // Keep active tab synced with URL sub-route under /admin/*
  useEffect(() => {
    const resolved = resolveTabFromPath(location.pathname);
    setActiveTab(resolved);
  }, [location.pathname]);

  const isAuthorizedAdmin = Boolean(
    userProfile && userProfile.is_active && userProfile.role === 'admin'
  );

  // Subscribe to real-time collections ONLY when verified as an active admin
  useEffect(() => {
    if (!isAuthorizedAdmin) {
      return;
    }

    setSyncError(null);

    const unsubAquariums = subscribeAllAquariums(
      (data) => {
        setAquariums(data);
        setLoadedFlags((prev) => ({ ...prev, aquariums: true }));
      },
      (err) => {
        setSyncError(err.message);
        setLoadedFlags((prev) => ({ ...prev, aquariums: true }));
      }
    );

    const unsubUsers = subscribeUsers(
      (data) => {
        setUsers(data);
        setLoadedFlags((prev) => ({ ...prev, users: true }));
      },
      (err) => {
        setSyncError(err.message);
        setLoadedFlags((prev) => ({ ...prev, users: true }));
      }
    );

    const unsubCareLogs = subscribeAllCareLogs(
      (data) => {
        setCareLogs(data);
        setLoadedFlags((prev) => ({ ...prev, careLogs: true }));
      },
      (err) => {
        setSyncError(err.message);
        setLoadedFlags((prev) => ({ ...prev, careLogs: true }));
      }
    );

    const unsubIssues = subscribeAllIssues(
      (data) => {
        setIssues(data);
        setLoadedFlags((prev) => ({ ...prev, issues: true }));
      },
      (err) => {
        setSyncError(err.message);
        setLoadedFlags((prev) => ({ ...prev, issues: true }));
      }
    );

    return () => {
      unsubAquariums();
      unsubUsers();
      unsubCareLogs();
      unsubIssues();
    };
  }, [isAuthorizedAdmin]);

  const usersById = useMemo(() => buildUsersMap(users), [users]);
  const aquariumsById = useMemo(() => buildAquariumsMap(aquariums), [aquariums]);

  const unresolvedIssuesCount = useMemo(
    () =>
      issues.filter(
        (item) => item.status === 'open' || item.status === 'in_progress'
      ).length,
    [issues]
  );

  const handleSelectTab = useCallback(
    (tab: AdminTabId, options?: AdminNavigationOptions) => {
      if (options?.logsSubTab) {
        setLogsSubTab(options.logsSubTab);
      }
      if (options?.issueId) {
        setFocusIssueId(options.issueId);
      }
      setActiveTab(tab);
      const targetPath = tab === 'overview' ? '/admin' : `/admin/${tab}`;
      if (location.pathname !== targetPath) {
        navigate(targetPath);
      }
    },
    [location.pathname, navigate]
  );

  const clearFocusIssue = useCallback(() => {
    setFocusIssueId(null);
  }, []);

  // Auth loading state
  if (authLoading) {
    return <LoadingSpinner fullPage label="מאמת הרשאות מנהל מערכת..." />;
  }

  // Defense-in-depth RBAC guard inside AdminPortalPage
  if (!isAuthorizedAdmin || !userProfile) {
    const fallbackRoute =
      userProfile?.role === 'teacher' ? '/daily' : '/aquariums';
    return (
      <div
        dir="rtl"
        className="mx-auto max-w-lg px-4 py-16 text-right"
      >
        <div className="card border-rose-200 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <Lock className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-slate-900">
            אין הרשאת גישה ללוח הניהול
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            אזור זה מיועד למנהלי המערכת בלבד (מנהל מערכת). אם לדעתך מגיעה לך גישה,
            יש לפנות למנהל המגמה לקבלת הרשאה מתאימה.
          </p>
          <div className="mt-6 flex justify-center">
            <Link to={fallbackRoute} className="btn-primary">
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
              חזרה לעמוד הראשי
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Dedicated print-ready bulk QR view replaces portal view so window.print() prints ONLY labels
  if (bulkQrAquariums) {
    return (
      <BulkQrPrintView
        aquariums={bulkQrAquariums}
        usersById={usersById}
        onClose={() => setBulkQrAquariums(null)}
      />
    );
  }

  const isInitialDataLoading =
    !loadedFlags.aquariums ||
    !loadedFlags.users ||
    !loadedFlags.careLogs ||
    !loadedFlags.issues;

  const tabs: Array<{
    id: AdminTabId;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    badgeDanger?: boolean;
  }> = [
    {
      id: 'overview',
      label: 'לוח בקרה למנהל',
      icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'users',
      label: 'ניהול משתמשים והרשאות',
      icon: <Users className="h-4 w-4" aria-hidden="true" />,
      badge: users.length,
    },
    {
      id: 'aquariums',
      label: 'ניהול אקווריומים וקבוצות',
      icon: <Fish className="h-4 w-4" aria-hidden="true" />,
      badge: aquariums.length,
    },
    {
      id: 'feeding',
      label: 'תפריטי האכלה ותקנון מזון',
      icon: <Utensils className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'logs',
      label: 'יומן פעילות, תקלות ותיקונים',
      icon: <ClipboardList className="h-4 w-4" aria-hidden="true" />,
      badge: unresolvedIssuesCount > 0 ? unresolvedIssuesCount : undefined,
      badgeDanger: unresolvedIssuesCount > 0,
    },
    {
      id: 'settings',
      label: 'הגדרות מערכת',
      icon: <Settings className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'export',
      label: 'ייצוא נתונים',
      icon: <Download className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <div dir="rtl" className="mx-auto max-w-7xl space-y-6 text-right">
      {/* Header Banner */}
      <header className="rounded-3xl border border-teal-200/80 bg-gradient-to-l from-teal-800 via-teal-700 to-cyan-800 p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-teal-50">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              פורטל מנהל מערכת • המגמה לחקלאות ימית מבואות ים
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              ניהול מערכת האקווריומים
            </h1>
            <p className="text-sm text-teal-100">
              שלום {userProfile.display_name} — ניהול משתמשים, הרשאות, אקווריומים,
              תקלות, הגדרות וייצוא נתונים בזמן אמת.
            </p>
          </div>
        </div>
      </header>

      {/* Tab Navigation Bar */}
      <nav
        aria-label="לשוניות ניהול מערכת"
        role="tablist"
        className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-bold transition ${
                isActive
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : tab.badgeDanger
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Sync error banner if any */}
      {syncError && (
        <ErrorAlert
          title="שגיאה בסנכרון נתוני הניהול"
          message={syncError}
        />
      )}

      {/* Active Tab Content */}
      {isInitialDataLoading ? (
        <LoadingSpinner label="טוען נתוני מערכת בזמן אמת..." />
      ) : (
        <div role="tabpanel">
          {activeTab === 'overview' && (
            <AdminOverviewTab
              aquariums={aquariums}
              users={users}
              careLogs={careLogs}
              issues={issues}
              usersById={usersById}
              aquariumsById={aquariumsById}
              onNavigateTab={handleSelectTab}
            />
          )}

          {activeTab === 'users' && (
            <AdminUsersTab
              users={users}
              aquariums={aquariums}
              settings={systemSettings}
              currentAdmin={userProfile}
            />
          )}

          {activeTab === 'aquariums' && (
            <AdminAquariumsTab
              aquariums={aquariums}
              users={users}
              issues={issues}
              settings={systemSettings}
              usersById={usersById}
              currentAdmin={userProfile}
              onOpenBulkQr={(selected) => setBulkQrAquariums(selected)}
            />
          )}

          {activeTab === 'feeding' && (
            <AdminFeedingTab
              aquariums={aquariums}
              settings={systemSettings}
              usersById={usersById}
              currentAdmin={userProfile}
            />
          )}

          {activeTab === 'logs' && (
            <AdminLogsTab
              aquariums={aquariums}
              users={users}
              careLogs={careLogs}
              issues={issues}
              settings={systemSettings}
              usersById={usersById}
              aquariumsById={aquariumsById}
              currentAdmin={userProfile}
              initialSubTab={logsSubTab}
              focusIssueId={focusIssueId}
              onClearFocusIssue={clearFocusIssue}
            />
          )}

          {activeTab === 'settings' && (
            <AdminSettingsTab settings={systemSettings} />
          )}

          {activeTab === 'export' && (
            <AdminExportTab
              aquariums={aquariums}
              careLogs={careLogs}
              issues={issues}
              usersById={usersById}
              aquariumsById={aquariumsById}
            />
          )}
        </div>
      )}
    </div>
  );
}

export default AdminPortalPage;
