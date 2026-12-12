import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  FlaskConical,
  Mail,
  MapPin,
  MessageSquare,
  ShieldAlert,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/services/api';
import type { DashboardOverview } from '@/types';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/primitives';
import { ImportanceBadge, StatusPill, importanceAccentBar } from '@/components/StatusBadge';
import { CalendarWidget } from '@/components/CalendarWidget';
import { EmailDetailModal } from '@/components/EmailDetailModal';
import { EmptyState } from '@/components/EmptyState';
import { cn, extractSenderName, formatRelativeTime } from '@/lib/utils';

const PIE_COLORS: Record<string, string> = {
  Critical: '#f43f5e',
  High: '#8b5cf6',
  Medium: '#3b82f6',
  Low: '#64748b',
  Suspicious: '#f59e0b',
};

export function OverviewPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningDemo, setRunningDemo] = useState(false);
  const [selectedEmailId, setSelectedEmailId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.getDashboardOverview();
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 12000);
    return () => clearInterval(t);
  }, [load]);

  const handleRunDemo = async () => {
    setRunningDemo(true);
    try {
      await api.runDemoMode();
      await load();
    } finally {
      setRunningDemo(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/[0.04]" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Backend API Unavailable"
        description="Start the FastAPI server on port 8000 to view live MailGuard AI telemetry."
      />
    );
  }

  const { kpis, status } = data;
  const totalDist = data.importance_distribution.reduce((acc, item) => acc + item.value, 0);

  const kpiCards = [
    {
      label: 'Emails Scanned',
      value: kpis.total_emails_scanned,
      icon: Mail,
      accent: 'text-blue-400 bg-blue-500/15',
      to: '/inbox',
    },
    {
      label: 'Important Emails',
      value: kpis.important_emails,
      icon: Star,
      accent: 'text-violet-400 bg-violet-500/15',
      to: '/important',
    },
    {
      label: 'Critical Priority',
      value: kpis.critical_emails,
      icon: AlertTriangle,
      accent: 'text-rose-400 bg-rose-500/15',
      to: '/important',
    },
    {
      label: 'Suspicious Blocked',
      value: kpis.suspicious_emails,
      icon: ShieldAlert,
      accent: 'text-amber-400 bg-amber-500/15',
      to: '/spam',
    },
    {
      label: 'Upcoming Events',
      value: kpis.upcoming_events,
      icon: CalendarClock,
      accent: 'text-emerald-400 bg-emerald-500/15',
      to: '/events',
    },
    {
      label: 'Pending Reminders',
      value: kpis.pending_reminders,
      icon: Bell,
      accent: 'text-indigo-400 bg-indigo-500/15',
      to: '/reminders',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome AI Assistant Hero */}
      <Card className="overflow-hidden border-violet-500/25 bg-gradient-to-r from-violet-950/85 via-[#0e1424] to-blue-950/80 dark:border-violet-500/20 dark:from-violet-950/35 dark:via-[#0e1424] dark:to-blue-950/25">
        <div className="flex flex-col gap-5 p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-md ring-1 ring-violet-400/40">
              <img src="/logo-icon.png" alt="MailGuard AI" className="h-full w-full object-contain" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white">
                  MailGuard AI Command Center
                </h1>
                <span className="rounded-full border border-violet-400/40 bg-violet-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-300">
                  6-Agent LangGraph Active
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-200 dark:text-slate-300">
                Autonomous monitoring across Inbox & Spam in <span className="font-semibold text-white">{status.timezone}</span>.
                {status.gmail_connected
                  ? ` Connected to ${status.gmail_email} (read-only).`
                  : ' Connect your Gmail account in Settings to start live monitoring, or run clearly-labeled Demo Mode to inspect the 6-agent workflow.'}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/25 px-2.5 py-1 text-slate-100 dark:border-white/10 dark:bg-black/20 dark:text-slate-200">
                  <span className={cn('h-1.5 w-1.5 rounded-full', status.gmail_connected ? 'bg-emerald-400' : 'bg-slate-400')} />
                  Gmail: {status.gmail_connected ? 'Connected' : 'Disconnected'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/25 px-2.5 py-1 text-slate-100 dark:border-white/10 dark:bg-black/20 dark:text-slate-200">
                  <span className={cn('h-1.5 w-1.5 rounded-full', status.whatsapp_configured ? 'bg-emerald-400' : 'bg-amber-400')} />
                  WhatsApp API: {status.whatsapp_configured ? 'Configured' : 'Not Configured'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/25 px-2.5 py-1 text-slate-100 dark:border-white/10 dark:bg-black/20 dark:text-slate-200">
                  <span className={cn('h-1.5 w-1.5 rounded-full', status.monitoring_active ? 'bg-violet-400' : 'bg-slate-400')} />
                  Polling: {status.monitoring_active ? `Every ${status.poll_interval_minutes}m` : 'Paused'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!status.gmail_connected && (
              <Button variant="primary" onClick={() => navigate('/settings')}>
                Connect Gmail
              </Button>
            )}
            {kpis.total_emails_scanned === 0 && (
              <Button variant="outline" onClick={handleRunDemo} disabled={runningDemo}>
                <FlaskConical className="h-4 w-4 text-amber-400" />
                {runningDemo ? 'Running 6 Agents...' : 'Run Demo Mode'}
              </Button>
            )}
            <Button variant="secondary" onClick={() => navigate('/agents')}>
              Inspect AI Agents
            </Button>
          </div>
        </div>
      </Card>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link key={kpi.label} to={kpi.to} className="group">
              <Card className="h-full p-4 transition-all hover:border-violet-500/40">
                <div className="flex items-center justify-between">
                  <div className={cn('flex h-9 w-9 items-center justify-center rounded-xl', kpi.accent)}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-500 opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
                <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {kpi.value}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{kpi.label}</p>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Main 3-Zone Workspace Grid (Left/Center Analytics & Feeds + Right Calendar/Reminders Rail) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left & Center Column (8 cols) */}
        <div className="space-y-6 xl:col-span-8">
          {/* Charts Row */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Email Activity Area Chart */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <div>
                  <CardTitle>Email Intelligence Activity (7 Days)</CardTitle>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Scanned vs. important & suspicious volume
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.email_activity} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
                      <defs>
                        <linearGradient id="mgTotal" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="mgImp" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#111827',
                          border: '1px solid rgba(139,92,246,0.35)',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#f8fafc',
                          boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
                        }}
                        labelStyle={{ color: '#e2e8f0', fontWeight: 600, marginBottom: '4px' }}
                        itemStyle={{ color: '#f8fafc', fontWeight: 500 }}
                      />
                      <Area type="monotone" dataKey="total" name="Total Scanned" stroke="#6366f1" fill="url(#mgTotal)" strokeWidth={2} />
                      <Area type="monotone" dataKey="important" name="Important" stroke="#8b5cf6" fill="url(#mgImp)" strokeWidth={2} />
                      <Area type="monotone" dataKey="suspicious" name="Suspicious" stroke="#f59e0b" fill="transparent" strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* Importance Distribution Donut */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <div>
                  <CardTitle>Importance Distribution</CardTitle>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">5-tier Gemini classification</p>
                </div>
              </CardHeader>
              <CardContent>
                {totalDist === 0 ? (
                  <div className="flex h-56 items-center justify-center text-xs text-slate-400">
                    No analyzed emails yet
                  </div>
                ) : (
                  <div className="flex h-56 flex-col items-center justify-between">
                    <div className="h-36 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={data.importance_distribution.filter((d) => d.value > 0)}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={38}
                            outerRadius={60}
                            paddingAngle={3}
                          >
                            {data.importance_distribution
                              .filter((d) => d.value > 0)
                              .map((entry) => (
                                <Cell key={entry.name} fill={PIE_COLORS[entry.name] || '#64748b'} />
                              ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#111827',
                              border: '1px solid rgba(139,92,246,0.35)',
                              borderRadius: '10px',
                              fontSize: '12px',
                              color: '#f8fafc',
                              boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
                            }}
                            labelStyle={{ color: '#e2e8f0', fontWeight: 600 }}
                            itemStyle={{ color: '#f8fafc', fontWeight: 600 }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="grid w-full grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                      {data.importance_distribution.map((item) => (
                        <div key={item.name} className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-300">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: PIE_COLORS[item.name] }}
                            />
                            {item.name}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">{item.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Email AI Summary Section — Recent Important Emails */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>AI Email Summaries & Priority Queue</CardTitle>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Recent Critical & High priority emails analyzed by Gemini
                </p>
              </div>
              <Link to="/important" className="text-xs font-medium text-violet-400 hover:underline">
                View all
              </Link>
            </CardHeader>
            <CardContent>
              {data.recent_important_emails.length === 0 ? (
                <EmptyState
                  icon={Mail}
                  title="No important emails analyzed yet"
                  description="Connect your Gmail account in Settings to scan your Inbox and Spam, or launch Demo Mode to test the LangGraph intelligence pipeline."
                />
              ) : (
                <div className="space-y-3">
                  {data.recent_important_emails.map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() => setSelectedEmailId(em.id)}
                      className={cn(
                        'w-full rounded-xl border border-l-4 border-slate-200 bg-slate-50/70 p-4 text-left transition-all hover:border-violet-500/40 dark:border-white/[0.07] dark:bg-[#141c31]/80 dark:hover:bg-[#17213a]',
                        importanceAccentBar(em.analysis?.importance)
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ImportanceBadge importance={em.analysis?.importance} />
                          {em.analysis?.rescued_from_spam && (
                            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                              Rescued from Spam
                            </span>
                          )}
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {extractSenderName(em.sender)}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400">{formatRelativeTime(em.received_at)}</span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white">{em.subject}</p>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {em.analysis?.ai_summary || em.snippet}
                      </p>
                      {em.analysis?.required_action_summary && (
                        <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-violet-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {em.analysis.required_action_summary}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Bottom Split: Recent WhatsApp Alerts & AI Agent Activity Timeline */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-emerald-400" />
                  <CardTitle>Recent WhatsApp Alerts</CardTitle>
                </div>
                <Link to="/notifications" className="text-xs font-medium text-violet-400 hover:underline">
                  Manage
                </Link>
              </CardHeader>
              <CardContent>
                {data.recent_notifications.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">No WhatsApp notifications logged yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.recent_notifications.slice(0, 4).map((n) => (
                      <div
                        key={n.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.07] dark:bg-[#141c31]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {n.email_subject || `WhatsApp ${n.notification_type}`}
                          </span>
                          <StatusPill status={n.status} />
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                          {n.error_message || n.message}
                        </p>
                        <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                          <span>To: {n.recipient}</span>
                          <span>{formatRelativeTime(n.created_at)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-violet-400" />
                  <CardTitle>AI Agent Activity</CardTitle>
                </div>
                <Link to="/agents" className="text-xs font-medium text-violet-400 hover:underline">
                  Full trace
                </Link>
              </CardHeader>
              <CardContent>
                {data.recent_agent_logs.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">No LangGraph runs recorded yet.</p>
                ) : (
                  <div className="space-y-3">
                    {data.recent_agent_logs.slice(0, 5).map((log) => (
                      <div key={log.id} className="flex items-start gap-3">
                        <span
                          className={cn(
                            'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                            log.status === 'success'
                              ? 'bg-emerald-400'
                              : log.status === 'warning'
                              ? 'bg-amber-400'
                              : log.status === 'error'
                              ? 'bg-rose-400'
                              : 'bg-slate-400'
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {log.agent_name}
                            </p>
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {Math.round(log.execution_time)}ms
                            </span>
                          </div>
                          <p className="line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {log.output_summary}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Right Rail (4 cols) — Calendar, Upcoming Events, Reminders, Active Automations */}
        <div className="space-y-6 xl:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Schedule & Calendar</CardTitle>
              <Link to="/events" className="text-xs font-medium text-violet-400 hover:underline">
                Open calendar
              </Link>
            </CardHeader>
            <CardContent>
              <CalendarWidget events={data.upcoming_events} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-violet-400" />
                <CardTitle>Upcoming Events & Deadlines</CardTitle>
              </div>
              <Link to="/deadlines" className="text-xs font-medium text-violet-400 hover:underline">
                Deadlines
              </Link>
            </CardHeader>
            <CardContent>
              {data.upcoming_events.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">No upcoming events extracted yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.upcoming_events.slice(0, 4).map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.07] dark:bg-[#141c31]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {ev.event_title}
                        </p>
                        <StatusPill status={ev.status} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {ev.event_date && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-violet-400" />
                            {ev.event_date} {ev.start_time || ''}
                          </span>
                        )}
                        {ev.location && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin className="h-3 w-3 text-blue-400" />
                            {ev.location}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-400" />
                <CardTitle>Upcoming Reminders</CardTitle>
              </div>
              <Link to="/reminders" className="text-xs font-medium text-violet-400 hover:underline">
                All
              </Link>
            </CardHeader>
            <CardContent>
              {data.upcoming_reminders.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">No scheduled reminders right now.</p>
              ) : (
                <div className="space-y-2">
                  {data.upcoming_reminders.slice(0, 4).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-white/[0.07] dark:bg-[#141c31]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                          {r.event_title}
                        </p>
                        <p className="text-[10px] capitalize text-slate-400">
                          {r.reminder_type.replace(/_/g, ' ')} • {formatRelativeTime(r.scheduled_at)}
                        </p>
                      </div>
                      <StatusPill status={r.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-blue-400" />
                <CardTitle>Active Automations</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data.active_automations.map((auto) => (
                <div
                  key={auto.name}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.07] dark:bg-[#141c31]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{auto.name}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {auto.schedule} • {auto.detail}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full',
                      auto.active ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50' : 'bg-slate-500'
                    )}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <EmailDetailModal
        emailId={selectedEmailId}
        onClose={() => setSelectedEmailId(null)}
        onUpdated={load}
      />
    </div>
  );
}
