import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  AlarmClock,
  Bell,
  CalendarClock,
  Inbox,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Moon,
  Settings,
  Shield,
  ShieldAlert,
  Star,
  Sun,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from '@/hooks/useTheme';
import { useAuth } from '@/hooks/useAuth';
import type { IntegrationStatus } from '@/types';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/inbox', label: 'Smart Inbox', icon: Inbox },
  { to: '/spam', label: 'Spam Intelligence', icon: ShieldAlert },
  { to: '/important', label: 'Important Emails', icon: Star },
  { to: '/events', label: 'Upcoming Events', icon: CalendarClock },
  { to: '/deadlines', label: 'Deadlines', icon: AlarmClock },
  { to: '/notifications', label: 'WhatsApp Alerts', icon: MessageSquare },
  { to: '/agents', label: 'AI Agent Activity', icon: Activity },
  { to: '/reminders', label: 'Reminders', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  status: IntegrationStatus | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ status, mobileOpen, onCloseMobile }: SidebarProps) {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const [logoError, setLogoError] = useState(false);

  const content = (
    <div className="flex h-full flex-col bg-[#4346D9] text-white dark:bg-gradient-to-b dark:from-[#3b3ec9] dark:to-[#292b8f]">
      {/* Brand Header */}
      <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-4">
        <NavLink
          to="/"
          onClick={onCloseMobile}
          className="flex flex-1 items-center justify-center rounded-2xl bg-white px-3.5 py-2.5 shadow-md shadow-indigo-950/20 ring-1 ring-white/40 transition-transform hover:scale-[1.01]"
        >
          {!logoError ? (
            <img
              src="/logo-full.png"
              alt="MailGuard AI — AI-Powered Email Protection"
              className="h-9 w-auto max-w-full object-contain"
              onError={() => setLogoError(true)}
            />
          ) : (
            <div className="flex items-center gap-2 text-[#4346D9]">
              <Shield className="h-5 w-5" />
              <span className="text-sm font-bold">MailGuard AI</span>
            </div>
          )}
        </NavLink>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1 text-indigo-100/80 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Links — Edge-to-Edge Active White Bar with Golden Right Accent */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto py-2">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              cn(
                'relative flex items-center gap-3.5 px-6 py-2.5 text-[13px] transition-all duration-150',
                isActive
                  ? 'bg-white font-semibold text-[#4346D9] shadow-sm dark:bg-[#0b1020] dark:text-white'
                  : 'font-medium text-indigo-100/75 hover:bg-white/10 hover:text-white'
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0 transition-colors',
                    isActive ? 'text-[#4346D9] dark:text-violet-400' : 'text-indigo-200/75'
                  )}
                />
                <span className="truncate">{label}</span>
                {isActive && (
                  <span className="absolute right-0 top-0 bottom-0 w-1.5 bg-amber-400" />
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom Live Status & Theme Toggle */}
      <div className="border-t border-white/15 p-4 space-y-2.5">
        <div className="rounded-xl border border-white/15 bg-white/10 p-3 text-xs space-y-1.5 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-indigo-100/80">Gmail</span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  status?.gmail_connected ? 'bg-emerald-300' : 'bg-indigo-200/50'
                )}
              />
              <span className={status?.gmail_connected ? 'text-emerald-200' : 'text-indigo-100/70'}>
                {status?.gmail_connected ? 'Connected' : 'Not Connected'}
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-indigo-100/80">Gemini AI</span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  status?.gemini_configured ? 'bg-emerald-300' : 'bg-amber-300'
                )}
              />
              <span className={status?.gemini_configured ? 'text-white' : 'text-amber-200'}>
                {status?.gemini_configured ? 'Ready' : 'Key Needed'}
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-indigo-100/80">WhatsApp</span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  status?.whatsapp_configured ? 'bg-emerald-300' : 'bg-amber-300'
                )}
              />
              <span className={status?.whatsapp_configured ? 'text-emerald-200' : 'text-amber-200'}>
                {status?.whatsapp_configured ? 'Configured' : 'Setup Needed'}
              </span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/20"
        >
          <span>Appearance</span>
          <span className="inline-flex items-center gap-1.5">
            {theme === 'dark' ? (
              <>
                <Moon className="h-3.5 w-3.5 text-amber-300" /> Dark
              </>
            ) : (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-300" /> Light
              </>
            )}
          </span>
        </button>

        {user && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-black/15 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{user.name}</p>
              <p className="truncate text-[10px] text-indigo-100/75">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-rose-500/80"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 lg:block">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">{content}</div>
          <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={onCloseMobile} />
        </div>
      )}
    </>
  );
}
