import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  Ticket as TicketIcon,
  X,
} from 'lucide-react';
import type { UserProfile } from '../models/types';

export type NavView = 'dashboard' | 'tickets' | 'kb' | 'notifications' | 'governance';

interface AppShellProps {
  user: UserProfile;
  activeView: NavView;
  unreadNotifications: number;
  onNavigate: (view: NavView) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = 'smartdesk_sidebar_collapsed';

const VIEW_LABELS: Record<NavView, string> = {
  dashboard: 'Dashboard',
  tickets: 'Tickets',
  kb: 'Knowledge Base',
  notifications: 'Notifications',
  governance: 'Governance',
};

export const AppShell: React.FC<AppShellProps> = ({
  user,
  activeView,
  unreadNotifications,
  onNavigate,
  onSignOut,
  children,
}) => {
  const [desktopCollapsed, setDesktopCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const toggleDesktopSidebar = () => {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
  };

  const handleToggleNav = () => {
    if (window.innerWidth < 1024) {
      setMobileOpen((prev) => !prev);
    } else {
      toggleDesktopSidebar();
    }
  };

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const navItems: Array<{ id: NavView; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { id: 'tickets', label: 'Tickets', icon: <TicketIcon className="w-4 h-4 shrink-0" /> },
    { id: 'kb', label: 'Knowledge Base', icon: <BookOpen className="w-4 h-4 shrink-0" /> },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4 shrink-0" />,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
  ];

  if (user.role === 'Administrator') {
    navItems.push({
      id: 'governance',
      label: 'Governance',
      icon: <Shield className="w-4 h-4 shrink-0" />,
    });
  }

  const initials = user.displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="smartdesk-webpart min-h-screen bg-slate-50 flex">
      {/* Desktop Collapsible Sidebar (256px / 72px) */}
      <aside
        className={`hidden lg:flex flex-col bg-white border-r border-slate-200 shrink-0 transition-[width] duration-200 ${
          desktopCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="h-14 px-4 border-b border-slate-200 flex items-center gap-3 overflow-hidden">
          <div className="w-8 h-8 rounded-md bg-[#0F6CBD] text-white flex items-center justify-center font-display font-bold text-xs shrink-0">
            SD
          </div>
          {!desktopCollapsed && (
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">SmartDesk AI</p>
              <p className="text-[11px] text-slate-500 truncate">Employee Support</p>
            </div>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Primary Sidebar">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                title={desktopCollapsed ? item.label : undefined}
                className={`w-full flex items-center ${
                  desktopCollapsed ? 'justify-center px-2' : 'justify-between px-3'
                } py-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 text-[#0F6CBD] font-semibold'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  {item.icon}
                  {!desktopCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!desktopCollapsed && item.badge !== undefined && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-[#0F6CBD]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onSignOut}
            title={desktopCollapsed ? 'Sign Out' : undefined}
            className={`w-full flex items-center ${
              desktopCollapsed ? 'justify-center px-2' : 'gap-3 px-3'
            } py-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!desktopCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/40 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-64 bg-white h-full border-r border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-[#0F6CBD] text-white flex items-center justify-center font-display font-bold text-xs">
                  SD
                </div>
                <span className="text-sm font-semibold text-slate-900">SmartDesk AI</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs font-medium transition-colors ${
                      active
                        ? 'bg-slate-100 text-[#0F6CBD] font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-[#0F6CBD]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-slate-200">
              <button
                type="button"
                onClick={onSignOut}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleToggleNav}
              aria-label="Toggle navigation sidebar"
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
            >
              <span className="lg:hidden">
                <Menu className="w-4 h-4" />
              </span>
              <span className="hidden lg:inline">
                {desktopCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </span>
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="font-medium text-slate-700 whitespace-nowrap">SmartDesk AI</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{VIEW_LABELS[activeView]}</span>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
            >
              <Bell className="w-4 h-4 text-slate-600" />
              <span className="hidden sm:inline">Alerts</span>
              {unreadNotifications > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-semibold text-[#0F6CBD]">
                  ({unreadNotifications})
                </span>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="flex items-center gap-2.5 px-2 py-1 rounded-md hover:bg-slate-100 transition-colors"
              >
                <div className="w-7 h-7 rounded-full overflow-hidden bg-[#0F6CBD] text-white flex items-center justify-center text-[11px] font-semibold shrink-0">
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-semibold text-slate-900 leading-tight">
                    {user.displayName}
                  </p>
                  <p className="text-[11px] text-slate-500 leading-tight">{user.role}</p>
                </div>
              </button>

              {profileMenuOpen && (
                <div
                  className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-lg shadow-lg p-3 z-50"
                  onMouseLeave={() => setProfileMenuOpen(false)}
                >
                  <div className="pb-2.5 border-b border-slate-200">
                    <p className="text-xs font-semibold text-slate-900">{user.displayName}</p>
                    <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                    <p className="mt-1 text-[11px] text-[#0F6CBD] font-medium">
                      {user.role} · {user.department}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onSignOut();
                    }}
                    className="mt-2 w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport (pb-28 reserves bottom space for the bottom-right AI Assistant button) */}
        <main className="flex-1 p-4 sm:p-6 pb-28 sm:pb-28 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
