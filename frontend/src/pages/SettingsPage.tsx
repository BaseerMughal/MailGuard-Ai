import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Cpu,
  FlaskConical,
  Link2,
  Mail,
  MessageSquare,
  RefreshCw,
  Save,
  Trash2,
  Unlink,
  Zap,
} from 'lucide-react';
import { api } from '@/services/api';
import type { IntegrationStatus, SettingsData } from '@/types';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Select, Switch } from '@/components/ui/primitives';
import { StatusPill } from '@/components/StatusBadge';
import { cn, formatDateTime } from '@/lib/utils';

const TIMEZONES = [
  'Asia/Karachi',
  'UTC',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
];

const ALL_IMPORTANCE_LEVELS = ['Critical', 'High', 'Medium', 'Low'];

export function SettingsPage() {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyDemo, setBusyDemo] = useState(false);
  const [testingIntegration, setTestingIntegration] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    const [st, cfg] = await Promise.all([api.getAuthStatus(), api.getSettings()]);
    setStatus(st);
    setSettings(cfg);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const gmailParam = searchParams.get('gmail');
    if (gmailParam === 'connected') {
      setBanner({
        type: 'ok',
        text: `Gmail connected successfully (${searchParams.get('email') || 'read-only scope'}). You can now run your initial 30-day scan!`,
      });
    } else if (gmailParam === 'error') {
      setBanner({
        type: 'err',
        text: `Gmail OAuth failed: ${searchParams.get('reason') || 'Unknown error'}`,
      });
    }
  }, [searchParams]);

  const handleConnectGmail = async () => {
    setBanner(null);
    try {
      const { auth_url } = await api.getGoogleLoginUrl();
      window.location.href = auth_url;
    } catch (err: any) {
      setBanner({
        type: 'err',
        text: err?.response?.data?.detail || 'Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env first.',
      });
    }
  };

  const handleDisconnectGmail = async () => {
    await api.disconnectGmail();
    setBanner({ type: 'ok', text: 'Gmail disconnected and encrypted OAuth tokens removed.' });
    await load();
  };

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    setBanner(null);
    try {
      const updated = await api.updateSettings(settings);
      setSettings(updated);
      setBanner({ type: 'ok', text: 'Settings saved and scheduler updated live.' });
      await load();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.response?.data?.detail || 'Failed to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleLevel = (lvl: string) => {
    if (!settings) return;
    const exists = settings.notify_importance_levels.includes(lvl);
    const next = exists
      ? settings.notify_importance_levels.filter((x) => x !== lvl)
      : [...settings.notify_importance_levels, lvl];
    setSettings({ ...settings, notify_importance_levels: next });
  };

  const handleRunDemo = async () => {
    setBusyDemo(true);
    setBanner(null);
    try {
      const res = await api.runDemoMode();
      setBanner({
        type: 'ok',
        text: `Demo Mode executed the 6-agent LangGraph pipeline on ${res.processed_count} labeled sample emails.`,
      });
      await load();
    } finally {
      setBusyDemo(false);
    }
  };

  const handleClearDemo = async () => {
    setBusyDemo(true);
    setBanner(null);
    try {
      const res = await api.clearDemoMode();
      setBanner({ type: 'ok', text: `Cleared ${res.deleted_demo_emails} Demo Mode email(s).` });
      await load();
    } finally {
      setBusyDemo(false);
    }
  };

  const handleReloadEnv = async () => {
    setTestingIntegration('env');
    setBanner(null);
    try {
      const res = await api.reloadEnv();
      await load();
      setBanner({
        type: 'ok',
        text: `.env reloaded — Google OAuth: ${res.google_oauth_configured ? 'Ready' : 'Missing'}, Gemini: ${
          res.gemini_configured ? 'Ready' : 'Missing'
        }, WhatsApp: ${res.whatsapp_configured ? 'Ready' : 'Missing'}.`,
      });
    } catch {
      setBanner({ type: 'err', text: 'Failed to reload .env configuration.' });
    } finally {
      setTestingIntegration(null);
    }
  };

  const handleTestGemini = async () => {
    setTestingIntegration('gemini');
    setBanner(null);
    try {
      const res = await api.testGeminiApi();
      if (res.ok) {
        setBanner({ type: 'ok', text: `Gemini API live check passed (${res.model}): "${res.reply}"` });
      } else {
        setBanner({ type: 'err', text: `Gemini API check failed: ${res.error}` });
      }
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.response?.data?.detail || 'Gemini API test failed.' });
    } finally {
      setTestingIntegration(null);
    }
  };

  const handleVerifyWhatsApp = async () => {
    setTestingIntegration('whatsapp');
    setBanner(null);
    try {
      const res = await api.verifyWhatsAppApi();
      if (res.ok) {
        setBanner({
          type: 'ok',
          text: `Meta WhatsApp Cloud API verified! Sender: ${res.display_phone_number || res.phone_number_id} (${
            res.verified_name || 'Test Number'
          }) → Recipient: ${res.recipient_masked}`,
        });
      } else {
        setBanner({ type: 'err', text: `Meta WhatsApp check failed: ${res.error}` });
      }
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.response?.data?.detail || 'Meta WhatsApp verification failed.' });
    } finally {
      setTestingIntegration(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Settings & Integrations
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage Gmail OAuth 2.0, Gemini API, Meta WhatsApp Cloud API, monitoring cadence, and reminders
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleReloadEnv} disabled={testingIntegration === 'env'}>
            <RefreshCw className={`h-4 w-4 ${testingIntegration === 'env' ? 'animate-spin' : ''}`} />
            Reload .env
          </Button>
          {settings && (
            <Button onClick={handleSaveSettings} disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Preferences'}
            </Button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2.5 rounded-2xl border p-4 text-xs font-medium ${
            banner.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-300'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/10 dark:text-rose-300'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{banner.text}</span>
        </div>
      )}

      {/* Integration Status Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Gmail OAuth Card */}
        <Card className="p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-blue-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Gmail OAuth 2.0</h3>
              </div>
              <StatusPill status={status?.gmail_connected ? 'confirmed' : 'not_configured'} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {status?.gmail_connected
                ? `Connected to ${status.gmail_email} (read-only). Last sync: ${formatDateTime(status.gmail_last_synced_at)}`
                : status?.gmail_oauth_configured
                ? 'OAuth client credentials detected. Authorize read-only Gmail access.'
                : 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env to enable OAuth.'}
            </p>
          </div>
          <div className="flex gap-2">
            {status?.gmail_connected ? (
              <Button size="sm" variant="danger" onClick={handleDisconnectGmail} className="w-full">
                <Unlink className="h-3.5 w-3.5" /> Disconnect Gmail
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={handleConnectGmail} className="w-full">
                <Link2 className="h-3.5 w-3.5" /> Connect Gmail (Read-Only)
              </Button>
            )}
          </div>
        </Card>

        {/* Gemini API Card */}
        <Card className="p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-violet-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Google Gemini API</h3>
              </div>
              <StatusPill status={status?.gemini_configured ? 'confirmed' : 'not_configured'} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Active model: <code className="rounded bg-black/20 px-1.5 py-0.5">{status?.gemini_model || 'gemini-3.5-flash-lite'}</code>
            </p>
            <p className="text-[11px] text-slate-500">
              API key is read exclusively on the backend via <code className="rounded bg-black/20 px-1">GEMINI_API_KEY</code>.
              Note: Gemini API billing/quotas are separate from Google AI Pro consumer subscriptions.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleTestGemini}
            disabled={testingIntegration === 'gemini'}
            className="w-full"
          >
            <Zap className="h-3.5 w-3.5 text-violet-400" />
            {testingIntegration === 'gemini' ? 'Testing Gemini...' : 'Test Gemini Connection'}
          </Button>
        </Card>

        {/* Meta WhatsApp Card */}
        <Card className="p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Meta WhatsApp Cloud</h3>
              </div>
              <StatusPill status={status?.whatsapp_configured ? 'confirmed' : 'not_configured'} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {status?.whatsapp_configured
                ? `Official Graph API ${status.whatsapp_api_version} • Recipient: ${status.whatsapp_recipient_masked}`
                : 'Configure WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_RECIPIENT_NUMBER in .env.'}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleVerifyWhatsApp}
            disabled={testingIntegration === 'whatsapp'}
            className="w-full"
          >
            <Zap className="h-3.5 w-3.5 text-emerald-400" />
            {testingIntegration === 'whatsapp' ? 'Verifying Meta API...' : 'Verify Meta Credentials'}
          </Button>
        </Card>
      </div>

      {/* Monitoring, Thresholds & Reminder Settings */}
      {settings && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Monitoring & Scanning Preferences</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Automatic Email Monitoring</p>
                  <p className="text-[11px] text-slate-400">Periodically poll Inbox & Spam for new emails</p>
                </div>
                <Switch
                  checked={settings.monitoring_enabled}
                  onChange={(v) => setSettings({ ...settings, monitoring_enabled: v })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">Polling Interval (minutes)</label>
                  <Input
                    type="number"
                    min={1}
                    max={60}
                    value={settings.poll_interval_minutes}
                    onChange={(e) =>
                      setSettings({ ...settings, poll_interval_minutes: Math.max(1, Number(e.target.value) || 3) })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">Initial Historical Scan (days)</label>
                  <Input
                    type="number"
                    min={1}
                    max={90}
                    value={settings.historical_scan_days}
                    onChange={(e) =>
                      setSettings({ ...settings, historical_scan_days: Math.max(1, Number(e.target.value) || 30) })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">Default Timezone</label>
                <Select
                  className="w-full"
                  value={settings.timezone}
                  onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="border-t border-slate-200 pt-4 dark:border-white/[0.07]">
                <p className="mb-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  WhatsApp Importance Thresholds
                </p>
                <div className="flex flex-wrap gap-2">
                  {ALL_IMPORTANCE_LEVELS.map((lvl) => {
                    const active = settings.notify_importance_levels.includes(lvl);
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => toggleLevel(lvl)}
                        className={cn(
                          'rounded-full border px-3.5 py-1 text-xs font-medium transition-all',
                          active
                            ? 'border-violet-500 bg-violet-600 text-white'
                            : 'border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400'
                        )}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>WhatsApp, Reminders & Daily Digest</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Enable WhatsApp Alerts</p>
                  <p className="text-[11px] text-slate-400">Master toggle for outbound Meta Cloud notifications</p>
                </div>
                <Switch
                  checked={settings.whatsapp_notifications_enabled}
                  onChange={(v) => setSettings({ ...settings, whatsapp_notifications_enabled: v })}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Alert on Suspicious / Phishing</p>
                  <p className="text-[11px] text-slate-400">Notify immediately when dangerous emails are detected</p>
                </div>
                <Switch
                  checked={settings.notify_suspicious_alerts}
                  onChange={(v) => setSettings({ ...settings, notify_suspicious_alerts: v })}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Alert on Rescued Spam</p>
                  <p className="text-[11px] text-slate-400">Notify when a legitimate important email is found in Spam</p>
                </div>
                <Switch
                  checked={settings.notify_rescued_spam}
                  onChange={(v) => setSettings({ ...settings, notify_rescued_spam: v })}
                />
              </div>

              <div className="border-t border-slate-200 pt-3 space-y-3 dark:border-white/[0.07]">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Event Reminders Enabled</p>
                  <Switch
                    checked={settings.reminders_enabled}
                    onChange={(v) => setSettings({ ...settings, reminders_enabled: v })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 pl-2 text-xs">
                  <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-[#141c31]">
                    <span>1 Day Before</span>
                    <Switch
                      checked={settings.reminder_one_day_enabled}
                      disabled={!settings.reminders_enabled}
                      onChange={(v) => setSettings({ ...settings, reminder_one_day_enabled: v })}
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-[#141c31]">
                    <span>1 Hour Before</span>
                    <Switch
                      checked={settings.reminder_one_hour_enabled}
                      disabled={!settings.reminders_enabled}
                      onChange={(v) => setSettings({ ...settings, reminder_one_hour_enabled: v })}
                    />
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-white/[0.07]">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Daily Intelligence Digest</p>
                  <p className="text-[11px] text-slate-400">Summary of today's important emails, meetings & deadlines</p>
                </div>
                <div className="flex items-center gap-3">
                  <Input
                    type="time"
                    className="w-28"
                    value={settings.daily_digest_time}
                    disabled={!settings.daily_digest_enabled}
                    onChange={(e) => setSettings({ ...settings, daily_digest_time: e.target.value })}
                  />
                  <Switch
                    checked={settings.daily_digest_enabled}
                    onChange={(v) => setSettings({ ...settings, daily_digest_enabled: v })}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Clearly Labeled Opt-In Demo Mode Sandbox */}
      <Card className="border-amber-500/25">
        <CardHeader>
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-amber-400" />
            <CardTitle>University Presentation — Opt-In Demo Mode</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Strictly separated from live Gmail data (<code className="rounded bg-black/20 px-1">is_demo=true</code>).
            Runs 7 realistic university, interview-in-spam, conference deadline, and prompt-injection phishing samples
            through the real 6-agent LangGraph workflow so you can demonstrate every dashboard feature locally.
          </p>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="outline" onClick={handleRunDemo} disabled={busyDemo}>
              <FlaskConical className="h-3.5 w-3.5 text-amber-400" />
              {busyDemo ? 'Running...' : 'Run Demo Pipeline'}
            </Button>
            {status?.has_demo_data && (
              <Button size="sm" variant="danger" onClick={handleClearDemo} disabled={busyDemo}>
                <Trash2 className="h-3.5 w-3.5" /> Clear Demo Data
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
