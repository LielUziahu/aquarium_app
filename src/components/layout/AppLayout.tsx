import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  Fish,
  LogOut,
  Menu,
  Plus,
  Shield,
  X,
} from 'lucide-react';
import schoolLogo from '../../assets/logo_white.jpg';
import { useAuth } from '../../contexts/AuthContext';
import { RoleBadge, useToast } from '../common';

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { userProfile, isAdmin, isTeacherOrAdmin, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      showToast('התנתקת מהמערכת בהצלחה', 'info');
      navigate('/login', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'שגיאה בהתנתקות מהמערכת';
      showToast(msg, 'error');
    } finally {
      setSigningOut(false);
    }
  };

  const navLinks = [
    {
      to: '/aquariums',
      label: 'אקווריומים',
      icon: Fish,
      visible: true,
    },
    {
      to: '/daily',
      label: 'מעקב יומי',
      icon: ClipboardCheck,
      visible: isTeacherOrAdmin,
    },
    {
      to: '/admin',
      label: 'לוח מנהל',
      icon: Shield,
      visible: isAdmin,
    },
  ].filter((item) => item.visible);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 text-right text-slate-900 flex flex-col">
      {/* Top sticky navigation header */}
      <header className="no-print sticky top-0 z-40 border-b border-teal-900/10 bg-white/95 backdrop-blur-md shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand + Desktop Nav */}
          <div className="flex items-center gap-6">
            <Link
              to={isTeacherOrAdmin ? '/daily' : '/aquariums'}
              className="flex items-center gap-2.5 group"
            >
              <img
                src={schoolLogo}
                alt="סמל מגמת חקלאות ימית מבואות ים"
                className="h-11 w-11 shrink-0 rounded-full bg-white p-0.5 shadow-sm ring-1 ring-slate-200 object-contain transition group-hover:ring-teal-400"
              />
              <div className="leading-tight">
                <div className="text-base font-extrabold tracking-tight text-slate-900">
                  אקווריומים • מבואות ים
                </div>
                <div className="text-xs font-medium text-teal-700">
                  מגמת חקלאות ימית
                </div>
              </div>
            </Link>

            <nav aria-label="ניווט ראשי" className="hidden md:flex items-center gap-1.5">
              {navLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                        isActive
                          ? 'bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          {/* Desktop User Info & Logout */}
          <div className="hidden md:flex items-center gap-3">
            {userProfile && (
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5">
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-800 leading-tight">
                    {userProfile.display_name}
                  </div>
                </div>
                <RoleBadge role={userProfile.role} />
              </div>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>התנתקות</span>
            </button>
          </div>

          {/* Mobile Hamburger Menu Button */}
          <div className="flex items-center gap-2 md:hidden">
            {userProfile && <RoleBadge role={userProfile.role} />}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'סגירת תפריט' : 'פתיחת תפריט'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 shadow-lg md:hidden">
            {userProfile && (
              <div className="mb-3 flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {userProfile.display_name}
                  </div>
                  <div className="text-xs text-slate-500">{userProfile.email}</div>
                </div>
                <RoleBadge role={userProfile.role} />
              </div>
            )}

            <nav aria-label="תפריט ניווט נייד" className="flex flex-col gap-1">
              {navLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                        isActive
                          ? 'bg-teal-50 text-teal-800'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                );
              })}

              <Link
                to="/aquariums/new"
                onClick={() => setMobileMenuOpen(false)}
                className="mt-1 flex items-center gap-2.5 rounded-xl bg-teal-700 px-3.5 py-2.5 text-sm font-semibold text-white"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                אקווריום חדש
              </Link>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleSignOut();
                }}
                disabled={signingOut}
                className="mt-2 flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-700"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                התנתקות
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-24 sm:px-6 md:py-7 md:pb-10">
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar for Fast 1-Handed Field Use */}
      <nav
        aria-label="ניווט מהיר בתחתית המסך"
        className="no-print pb-safe fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto flex max-w-lg items-center justify-around px-2 pt-2">
          <NavLink
            to="/aquariums"
            end
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                isActive ? 'text-teal-700' : 'text-slate-500'
              }`
            }
          >
            <Fish className="h-5 w-5" aria-hidden="true" />
            <span>אקווריומים</span>
          </NavLink>

          <NavLink
            to="/aquariums/new"
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                isActive ? 'text-teal-700' : 'text-slate-500'
              }`
            }
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            <span>חדש</span>
          </NavLink>

          {isTeacherOrAdmin && (
            <NavLink
              to="/daily"
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  isActive ? 'text-teal-700' : 'text-slate-500'
                }`
              }
            >
              <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
              <span>מעקב יומי</span>
            </NavLink>
          )}

          {isAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  isActive ? 'text-teal-700' : 'text-slate-500'
                }`
              }
            >
              <Shield className="h-5 w-5" aria-hidden="true" />
              <span>מנהל</span>
            </NavLink>
          )}
        </div>
      </nav>
    </div>
  );
}
