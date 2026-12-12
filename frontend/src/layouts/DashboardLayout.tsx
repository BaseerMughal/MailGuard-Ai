import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FlaskConical,
  Menu,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { Button } from '@/components/ui/primitives';
import { api } from '@/services/api';
import type { IntegrationStatus, ScanProgress } from '@/types';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const [st, sc] = await Promise.all([api.getAuthStatus(), api.getScanStatus()]);
      setStatus(st);
      setScanProgress(sc);
    } catch {
      // Backend might be restarting
    }
  }, []);

  useEffect(() => {
    loadStatus();
    const timer = setInterval(loadStatus, 8000);
    return () => clearInterval(timer);
  }, [loadStatus]);

  const handleToggleMonitoring = async () => {
    if (!status) return;
    setBusyAction(true);
    try {
      if (status.monitoring_active) {
        await api.stopMonitoring();
      } else {
        await api.startMonitoring();
      }
      await loadStatus();
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickScan = async () => {
    setBusyAction(true);
    try {
      if (!status?.gmail_connected) {
        navigate('/settings');
        return;
      }
      await api.triggerScan({});
      await loadStatus();
    } catch {
      navigate('/settings');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/inbox?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#4346D9] text-slate-900 dark:bg-[#292b8f] dark:text-slate-100">
      <Sidebar status={status} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <div className="flex flex-1 flex-col overflow-hidden bg-slate-50 shadow-2xl dark:bg-[#070a12] lg:rounded-l-[28px]">
        {/* Top Bar */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md dark:border-white/[0.07] dark:bg-[#0b1020]/90 lg:px-6">
          <div className="flex flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <form onSubmit={handleSearchSubmit} className="relative hidden max-w-md flex-1 sm:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search emails, senders, meetings, deadlines..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-4 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 dark:border-white/[0.08] dark:bg-[#101729] dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            {status?.has_demo_data && (
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="hidden items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold text-amber-400 sm:inline-flex"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Demo Data Loaded
              </button>
            )}

            <Button
              size="sm"
              variant="outline"
              onClick={handleToggleMonitoring}
              disabled={busyAction}
              title={status?.monitoring_active ? 'Pause automatic Gmail monitoring' : 'Resume automatic monitoring'}
            >
              {status?.monitoring_active ? (
                <>
                  <Pause className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden md:inline">Monitoring Active</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-slate-400" />
                  <span className="hidden md:inline">Monitoring Paused</span>
                </>
              )}
            </Button>

            <Button
              size="sm"
              variant="primary"
              onClick={handleQuickScan}
              disabled={busyAction || scanProgress?.is_scanning}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${scanProgress?.is_scanning ? 'animate-spin' : ''}`} />
              <span>{status?.gmail_connected ? 'Scan Gmail' : 'Connect Gmail'}</span>
            </Button>
          </div>
        </header>

        {/* Live Scan Progress Bar */}
        {scanProgress?.is_scanning && (
          <div className="flex items-center justify-between gap-4 border-b border-violet-500/25 bg-violet-600/10 px-6 py-2 text-xs text-violet-200">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 animate-pulse text-violet-400" />
              <span className="font-medium">{scanProgress.message}</span>
            </div>
            <span className="text-violet-300">
              {scanProgress.processed} analyzed • {scanProgress.skipped_duplicates} skipped •{' '}
              {scanProgress.total_found} found
            </span>
          </div>
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 overflow-y-auto px-4 py-6 lg:px-7">{children}</main>
      </div>
    </div>
  );
}
