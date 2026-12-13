import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CalendarClock,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { Button, Card } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

const HIGHLIGHTS = [
  {
    icon: Bot,
    title: '6-Agent LangGraph Intelligence',
    desc: 'Semantic reading, 5-tier priority classification, phishing defense, and Spam rescue.',
  },
  {
    icon: CalendarClock,
    title: 'Smart Events & Auto Reminders',
    desc: 'Extracts meetings, conferences, and deadlines with 1-day and 1-hour WhatsApp alerts.',
  },
  {
    icon: MessageSquare,
    title: 'Official Meta WhatsApp Cloud API',
    desc: 'Real-time summaries and critical updates delivered straight to your phone.',
  },
];

export function LoginPage() {
  const navigate = useNavigate();
  const { user, login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [hasRegisteredAccount, setHasRegisteredAccount] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    api
      .getSetupStatus()
      .then((st) => {
        setHasRegisteredAccount(st.has_registered_account);
        if (!st.has_registered_account) {
          setMode('register');
        }
        if (st.workspace_email) {
          setEmail((prev) => prev || st.workspace_email || '');
        }
      })
      .catch(() => {
        setHasRegisteredAccount(true);
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match. Please re-enter.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(name.trim(), email.trim(), password);
      }
      navigate('/', { replace: true });
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          (mode === 'login' ? 'Sign in failed. Please check your credentials.' : 'Account creation failed.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#4346D9] text-slate-900 dark:bg-[#292b8f] dark:text-slate-100 lg:flex-row">
      {/* Left Royal-Indigo Brand Panel (Matches Sidebar Visual Identity) */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-[#4346D9] px-8 py-8 text-white dark:bg-gradient-to-b dark:from-[#3b3ec9] dark:to-[#292b8f] lg:w-[44%] lg:px-12 lg:py-12">
        {/* Subtle decorative circles */}
        <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-white/[0.06] blur-2xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-violet-400/15 blur-3xl" />

        <div className="relative z-10">
          {/* Official MailGuard AI Brand Pill */}
          <div className="inline-flex items-center rounded-2xl bg-white px-4 py-2.5 shadow-lg shadow-indigo-950/25 ring-1 ring-white/40">
            <img
              src="/logo-full.png"
              alt="MailGuard AI — AI-Powered Email Protection"
              className="h-9 w-auto object-contain"
            />
          </div>

          <div className="mt-10 space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-indigo-100 backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Agentic AI Email Monitoring & Guard
            </span>
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
              Never miss a critical email, meeting, or deadline again.
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-indigo-100/85">
              Sign in to access your MailGuard AI command center — autonomously scanning Gmail Inbox & Spam, rescuing
              important messages, and alerting you on WhatsApp.
            </p>
          </div>

          {/* Feature Highlights */}
          <div className="mt-8 hidden space-y-3 lg:block">
            {HIGHLIGHTS.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="flex items-start gap-3.5 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-amber-300">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white">{title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-indigo-100/80">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Security Badge */}
        <div className="relative z-10 mt-8 hidden items-center gap-2 text-xs text-indigo-100/80 lg:flex">
          <ShieldCheck className="h-4 w-4 text-emerald-300" />
          <span>Read-Only Gmail OAuth 2.0 • Fernet Token Encryption • PBKDF2 Session Security</span>
        </div>
      </div>

      {/* Right Rounded Workspace Panel (Matches DashboardLayout Sheet) */}
      <div className="relative flex flex-1 flex-col justify-between bg-slate-50 px-6 py-8 shadow-2xl dark:bg-[#070a12] sm:px-10 lg:rounded-l-[28px] lg:px-16 lg:py-10">
        {/* Top Bar with Theme Toggle */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            MailGuard AI Workspace
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-100 dark:border-white/[0.09] dark:bg-[#0e1424] dark:text-slate-200 dark:hover:bg-white/[0.08]"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" /> Light Mode
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-violet-600" /> Dark Mode
              </>
            )}
          </button>
        </div>

        {/* Centered Auth Card */}
        <div className="mx-auto my-8 w-full max-w-md">
          <Card className="p-7 sm:p-8">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl bg-violet-50 p-1.5 ring-1 ring-violet-200 dark:bg-white dark:ring-white/20">
                <img src="/logo-icon.png" alt="MailGuard AI" className="h-full w-full object-contain" />
              </div>
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {mode === 'login' ? 'Welcome back' : 'Create your account'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {mode === 'login'
                    ? 'Sign in to open your MailGuard AI dashboard'
                    : hasRegisteredAccount === false
                    ? 'Set your workspace password to protect your dashboard'
                    : 'Register a new account for MailGuard AI'}
                </p>
              </div>
            </div>

            {/* First-time setup info note */}
            {hasRegisteredAccount === false && mode === 'register' && (
              <div className="mb-5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2.5 text-xs leading-relaxed text-violet-900 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
                <span className="font-semibold">First-time Sign-In Setup:</span> Create your login credentials below —
                your existing Gmail connection, scanned emails, and settings will stay linked automatically.
              </div>
            )}

            {/* Mode Switcher Tabs */}
            <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-[#141c31]">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={cn(
                  'rounded-lg py-2 text-xs font-semibold transition-all',
                  mode === 'login'
                    ? 'bg-white text-[#4346D9] shadow-sm dark:bg-violet-600 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                )}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={cn(
                  'rounded-lg py-2 text-xs font-semibold transition-all',
                  mode === 'register'
                    ? 'bg-white text-[#4346D9] shadow-sm dark:bg-violet-600 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                )}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/10 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Baseer Mughal"
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4346D9] focus:outline-none focus:ring-2 focus:ring-violet-500/20 dark:border-white/[0.09] dark:bg-[#141c31] dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@gmail.com"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4346D9] focus:outline-none focus:ring-2 focus:ring-violet-500/20 dark:border-white/[0.09] dark:bg-[#141c31] dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Enter your password' : 'Minimum 6 characters'}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4346D9] focus:outline-none focus:ring-2 focus:ring-violet-500/20 dark:border-white/[0.09] dark:bg-[#141c31] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4346D9] focus:outline-none focus:ring-2 focus:ring-violet-500/20 dark:border-white/[0.09] dark:bg-[#141c31] dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={submitting}
                className="mt-2 w-full bg-[#4346D9] hover:bg-[#383bc4] dark:bg-violet-600 dark:hover:bg-violet-500"
              >
                <span>
                  {submitting
                    ? mode === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : mode === 'login'
                    ? 'Sign In to Dashboard'
                    : 'Create Account & Continue'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </Card>
        </div>

        {/* Footer */}
        <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
          MailGuard AI • Agentic Email Intelligence & WhatsApp Notification System
        </p>
      </div>
    </div>
  );
}
