import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  GitBranch, Play, XCircle, AlertTriangle, Shuffle, Brain,
  ArrowRight, Sparkles
} from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend
} from 'recharts'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState, DemoBadge
} from '../layouts/AppLayout'
import { analyticsApi, repoApi, getAxiosErrorMessage } from '../services/api'
import type { DashboardMetrics, Repository } from '../services/api'
import { useToast } from '../contexts/ToastContext'

export default function DashboardPage() {
  const { success, error: toastError } = useToast()
  const [data, setData] = useState<DashboardMetrics | null>(null)
  const [repos, setRepos] = useState<Repository[]>([])
  const [selectedRepoId, setSelectedRepoId] = useState<number | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [seeding, setSeeding] = useState(false)

  const load = async (repoId?: number) => {
    try {
      setLoading(true)
      setErr(null)
      const [dashRes, repoRes] = await Promise.all([
        analyticsApi.dashboard(repoId),
        repoApi.list(),
      ])
      setData(dashRes.data)
      setRepos(repoRes.data)
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load(selectedRepoId)
  }, [selectedRepoId])

  const handleSeedDemo = async () => {
    try {
      setSeeding(true)
      await repoApi.seedDemo()
      success('Demonstration repositories loaded.')
      await load(selectedRepoId)
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSeeding(false)
    }
  }

  const metricCards = data ? [
    { label: 'Connected Repos', value: data.metrics.connected_repositories, icon: GitBranch, color: 'text-blue-400', to: '/repositories' },
    { label: 'Workflow Runs', value: data.metrics.total_workflow_runs, icon: Play, color: 'text-slate-300', to: '/workflows' },
    { label: 'Failed Workflows', value: data.metrics.failed_workflows, icon: XCircle, color: 'text-red-400', to: '/workflows?conclusion=failure' },
    { label: 'Error Groups', value: data.metrics.error_groups_detected, icon: AlertTriangle, color: 'text-amber-400', to: '/errors' },
    { label: 'Flaky Tests', value: data.metrics.flaky_tests_identified, icon: Shuffle, color: 'text-purple-400', to: '/flaky-tests' },
  ] : []

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title="CI Failure Overview"
          subtitle="Real-time analytics across your connected GitHub Actions pipelines"
          action={
            <div className="flex items-center gap-3">
              {data?.has_demo_data && <DemoBadge />}
              <select
                aria-label="Filter by repository"
                className="input w-56 text-sm"
                value={selectedRepoId ?? ''}
                onChange={e => setSelectedRepoId(e.target.value ? Number(e.target.value) : undefined)}
              >
                <option value="">All repositories</option>
                {repos.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.full_name} {r.is_demo ? '(Demo)' : ''}
                  </option>
                ))}
              </select>
            </div>
          }
        />

        {loading && <LoadingState message="Loading dashboard analytics…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && data && data.metrics.connected_repositories === 0 && (
          <EmptyState
            icon={GitBranch}
            title="No repositories connected yet"
            body="Connect a GitHub repository or load our realistic sample repositories to explore Triage."
            action={
              <div className="flex items-center gap-3">
                <Link to="/repositories" className="btn-primary text-sm">Connect Repository</Link>
                <button onClick={handleSeedDemo} disabled={seeding} className="btn-secondary text-sm flex items-center gap-2">
                  <Sparkles size={14} /> {seeding ? 'Loading…' : 'Load Demo Data'}
                </button>
              </div>
            }
          />
        )}

        {!loading && !err && data && data.metrics.connected_repositories > 0 && (
          <div className="space-y-6">
            {/* Metric Cards */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {metricCards.map(({ label, value, icon: Icon, color, to }) => (
                <Link key={label} to={to} className="metric-card block">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-slate-400">{label}</span>
                    <Icon size={16} className={color} />
                  </div>
                  <p className="text-2xl font-bold text-slate-100">{value}</p>
                </Link>
              ))}
            </div>

            {/* Chart & Common Errors */}
            <div className="grid lg:grid-cols-3 gap-6">
              <div className="card p-5 lg:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-semibold text-slate-200">Workflow Execution Trends</h2>
                  <span className="text-xs text-slate-500">{data.metrics.investigations_completed} AI investigations</span>
                </div>
                {data.failure_trends.length === 0 ? (
                  <p className="text-xs text-slate-500 py-16 text-center">No workflow runs recorded yet.</p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.failure_trends}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                        <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="passed" name="Passed" fill="#10b981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="failed" name="Failed" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Most Common Errors */}
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-semibold text-slate-200">Most Common Errors</h2>
                  <Link to="/errors" className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1">
                    View all <ArrowRight size={12} />
                  </Link>
                </div>
                {data.most_common_errors.length === 0 ? (
                  <p className="text-xs text-slate-500 py-12 text-center">No error groups detected yet.</p>
                ) : (
                  <div className="space-y-3">
                    {data.most_common_errors.map(errGrp => (
                      <Link
                        key={errGrp.id}
                        to={`/errors/${errGrp.id}`}
                        className="block p-3 rounded-lg bg-navy-800/70 hover:bg-navy-800 border border-slate-700/40 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="badge-danger text-[10px]">{errGrp.category}</span>
                          <span className="text-xs font-semibold text-slate-300">{errGrp.occurrence_count}×</span>
                        </div>
                        <p className="text-xs text-slate-200 font-medium truncate">{errGrp.title}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">{errGrp.repository_name}</p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Recent AI Investigations */}
            <div className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Brain size={16} className="text-purple-400" />
                  <h2 className="text-sm font-semibold text-slate-200">Recent AI Investigations</h2>
                </div>
                <Link to="/investigations" className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1">
                  All investigations <ArrowRight size={12} />
                </Link>
              </div>
              {data.recent_investigations.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No investigations generated yet. Open a failed workflow run to start an investigation.
                </p>
              ) : (
                <div className="divide-y divide-slate-700/40">
                  {data.recent_investigations.map(inv => (
                    <Link
                      key={inv.id}
                      to={`/investigations/${inv.id}`}
                      className="py-3 flex items-start justify-between gap-4 hover:bg-navy-800/40 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-slate-200">{inv.workflow_name}</span>
                          <span className="text-xs text-slate-500">{inv.repository_name}</span>
                          {inv.is_demo && <span className="badge-demo">Demo</span>}
                          <span className="badge-purple">{inv.provider}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">{inv.failure_summary}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`badge ${inv.confidence_label === 'high' ? 'badge-success' : inv.confidence_label === 'medium' ? 'badge-warning' : 'badge-gray'}`}>
                          {Math.round(inv.confidence_score * 100)}% conf.
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
