import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowRight, Bot, Cpu, RefreshCw } from 'lucide-react';
import { api } from '@/services/api';
import type { AgentLogRecord, AgentsStatusResponse } from '@/types';
import { Button, Card, CardContent, CardHeader, CardTitle, Select } from '@/components/ui/primitives';
import { StatusPill } from '@/components/StatusBadge';
import { EmptyState } from '@/components/EmptyState';
import { cn, formatDateTime } from '@/lib/utils';

export function AgentActivityPage() {
  const [statusData, setStatusData] = useState<AgentsStatusResponse | null>(null);
  const [logs, setLogs] = useState<AgentLogRecord[]>([]);
  const [agentFilter, setAgentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [st, lg] = await Promise.all([
        api.getAgentsStatus(),
        api.getAgentLogs({
          agent_name: agentFilter === 'all' ? undefined : agentFilter,
          status: statusFilter === 'all' ? undefined : statusFilter,
          limit: 120,
        }),
      ]);
      setStatusData(st);
      setLogs(lg);
    } finally {
      setLoading(false);
    }
  }, [agentFilter, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            AI Agent Activity & LangGraph Pipeline
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live multi-agent execution telemetry across all 6 specialized MailGuard AI LangGraph nodes
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={load}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Trace
        </Button>
      </div>

      {/* Pipeline Overview Banner */}
      {statusData && (
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
              <Cpu className="h-4 w-4" />
              <span>{statusData.orchestrator}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>LLM: {statusData.llm_model}</span>
              <StatusPill status={statusData.llm_configured ? 'confirmed' : 'not_configured'} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {statusData.agents.map((ag) => (
              <div
                key={ag.id}
                onClick={() => setAgentFilter(agentFilter === ag.name ? 'all' : ag.name)}
                className={cn(
                  'cursor-pointer rounded-xl border p-4 transition-all',
                  agentFilter === ag.name
                    ? 'border-violet-500 bg-violet-500/10'
                    : 'border-slate-200 bg-slate-50 hover:border-violet-500/40 dark:border-white/[0.08] dark:bg-[#141c31]'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-violet-400">
                    <Bot className="h-3.5 w-3.5" /> AGENT {ag.step}
                  </span>
                  <span className="text-[11px] text-slate-400">{ag.total_runs} runs</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white">{ag.name}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{ag.role}</p>
                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Avg: {ag.avg_execution_ms} ms</span>
                  <span className={ag.error_count > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                    {ag.error_count} errors
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-[11px] text-slate-600 dark:bg-[#070a12] dark:text-slate-400">
            <span className="font-semibold text-violet-400">Conditional Routing:</span>
            <span>Monitoring</span>
            <ArrowRight className="h-3 w-3" />
            <span>Understanding</span>
            <ArrowRight className="h-3 w-3" />
            <span>Importance & Spam</span>
            <ArrowRight className="h-3 w-3" />
            <span>Event Extraction (if event/deadline)</span>
            <ArrowRight className="h-3 w-3" />
            <span>Validation & Decision</span>
            <ArrowRight className="h-3 w-3" />
            <span>WhatsApp + Reminders OR Save Only</span>
          </div>
        </Card>
      )}

      {/* Execution Timeline */}
      <Card>
        <CardHeader className="flex-col items-start gap-3 sm:flex-row sm:items-center">
          <CardTitle>Execution Timeline ({logs.length} events)</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)}>
              <option value="all">All Agents</option>
              {statusData?.agents.map((a) => (
                <option key={a.id} value={a.name}>
                  {a.name}
                </option>
              ))}
            </Select>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="success">Success</option>
              <option value="warning">Warning</option>
              <option value="error">Error</option>
              <option value="skipped">Skipped</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="h-44 animate-pulse rounded-xl bg-slate-200 dark:bg-white/[0.04]" />
          ) : logs.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No agent execution logs yet"
              description="Run a Gmail scan or Demo Mode to observe each LangGraph agent's inputs, decisions, and latency here."
            />
          ) : (
            <div className="space-y-3">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.07] dark:bg-[#141c31]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-violet-400">{log.agent_name}</span>
                      <StatusPill status={log.status} />
                      <span className="rounded bg-black/10 px-2 py-0.5 text-[10px] font-mono text-slate-400 dark:bg-black/30">
                        run:{log.run_id}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-slate-400">
                      <span>{log.execution_time} ms</span>
                      <span>{formatDateTime(log.created_at)}</span>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-slate-800 dark:text-slate-200">{log.task}</p>
                  <div className="mt-2 grid grid-cols-1 gap-2 text-[11px] md:grid-cols-2">
                    <div className="rounded-lg bg-white/60 p-2.5 text-slate-600 dark:bg-black/25 dark:text-slate-400">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Input: </span>
                      {log.input_summary}
                    </div>
                    <div className="rounded-lg bg-white/60 p-2.5 text-slate-600 dark:bg-black/25 dark:text-slate-300">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Output: </span>
                      {log.output_summary}
                    </div>
                  </div>
                  {log.error_message && (
                    <p className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-300">
                      Error: {log.error_message}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
