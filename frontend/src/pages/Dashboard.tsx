import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  GitBranch, Play, XCircle, CheckCircle2, Shuffle, Brain,
  ArrowRight, Sparkles
} from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
  PieChart, Pie, Cell
} from 'recharts'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState, DemoBadge
} from '../layouts/AppLayout'
import {
  analyticsApi, repoApi, workflowApi, getAxiosErrorMessage
} from '../services/api'
import type { DashboardMetrics, Repository, WorkflowRun } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'

const PIE_COLORS = ['#2563EB', '#DC2626', '#D97706', '#7C3AED', '#16A34A']

export default function DashboardPage() {
  const { user } = useAuth()
  const { success, error: toastError } = useToast()
  const [data, setData] = useState<DashboardMetrics | null>(null)
  const [repos, setRepos] = useState<Repository[]>([])
  const [recentRuns, setRecentRuns] = useState<WorkflowRun[]>([])
  const [selectedRepoId, setSelectedRepoId] = useState<number | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [seeding, setSeeding] = useState(false)

  const load = async (repoId?: number) => {
    try {
      setLoading(true)
      setErr(null)
      const [dashRes, repoRes, runsRes] = await Promise.all([
        analyticsApi.dashboard(repoId),
        repoApi.list(),
        workflowApi.list({ repository_id: repoId, limit: 5 }),
      ])
      setData(dashRes.data)
      setRepos(repoRes.data)
      setRecentRuns(runsRes.data)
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

  const totalRuns = data?.metrics.total_workflow_runs || 0
  const failedRuns = data?.metrics.failed_workflows || 0
  const successRate = totalRuns > 0 ? Math.round(((totalRuns - failedRuns) / totalRuns) * 100) : 100

  const metricCards = data ? [
    { label: 'Total Repositories', value: data.metrics.connected_repositories, icon: GitBranch, tint: 'bg-[#EFF6FF] text-[#2563EB]', to: '/repositories' },
    { label: 'Workflow Runs', value: totalRuns, icon: Play, tint: 'bg-slate-100 text-[#1E293B]', to: '/workflows' },
    { label: 'Failed Runs', value: failedRuns, icon: XCircle, tint: 'bg-red-50 text-[#DC2626]', to: '/workflows?conclusion=failure' },
    { label: 'Success Rate', value: `${successRate}%`, icon: CheckCircle2, tint: 'bg-emerald-50 text-[#16A34A]', to: '/workflows' },
    { label: 'Flaky Tests', value: data.metrics.flaky_tests_identified, icon: Shuffle, tint: 'bg-purple-50 text-[#7C3AED]', to: '/flaky-tests' },
  ] : []

  // Failure distribution by error category from real error groups
  const categoryCounts = (data?.most_common_errors || []).reduce<Record<string, number>>((acc, grp) => {
    const key = grp.category.replace('_', ' ')
    acc[key] = (acc[key] || 0) + grp.occurrence_count
    return acc
  }, {})
  const distributionData = Object.entries(categoryCounts).map(([name, value]) => ({ name, value }))

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title={`Welcome back${user?.name ? `, ${user.name.split(' ')[0]}` : ''}`}
          subtitle="Overview of CI/CD pipeline health, error clusters, flaky tests, and AI investigations"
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
              {metricCards.map(({ label, value, icon: Icon, tint, to }) => (
                <Link key={label} to={to} className="metric-card block">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-medium text-[#64748B]">{label}</span>
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${tint}`}>
                      <Icon size={15} />
                    </div>
                  </div>
                  <p className="text-2xl font-bold text-[#1E293B]">{value}</p>
                </Link>
              ))}
            </div>

            {/* Charts Row */}
            <div className="grid lg:grid-cols-3 gap-6">
              <div className="card p-5 lg:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#1E293B]">Failure Trends</h2>
                    <p className="text-xs text-[#64748B]">Passed vs. failed workflow executions over time</p>
                  </div>
                  <span className="badge-purple">{data.metrics.investigations_completed} AI investigations</span>
                </div>
                {data.failure_trends.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-16 text-center">No workflow runs recorded yet.</p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.failure_trends}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                        <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 10, fontSize: 12, color: '#1E293B' }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="passed" name="Passed" fill="#16A34A" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="failed" name="Failed" fill="#DC2626" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Failure Distribution */}
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#1E293B]">Failure Distribution</h2>
                    <p className="text-xs text-[#64748B]">By grouped error category</p>
                  </div>
                  <Link to="/errors" className="text-xs font-medium text-[#2563EB] hover:underline flex items-center gap-1">
                    Errors <ArrowRight size={12} />
                  </Link>
                </div>
                {distributionData.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-16 text-center">No categorized errors yet.</p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={distributionData} dataKey="value" nameKey="name" cx="50%" cy="46%" innerRadius={48} outerRadius={76} paddingAngle={3}>
                          {distributionData.map((_entry, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 10, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Recent Workflow Runs & Repository Performance */}
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-semibold text-[#1E293B]">Recent Workflow Runs</h2>
                  <Link to="/workflows" className="text-xs font-medium text-[#2563EB] hover:underline flex items-center gap-1">
                    View all <ArrowRight size={12} />
                  </Link>
                </div>
                <div className="divide-y divide-[#E2E8F0]">
                  {recentRuns.map(run => (
                    <Link key={run.id} to={`/workflows/${run.id}`} className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 px-2 rounded-lg transition-colors">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1E293B] truncate">
                          {run.workflow_name} {run.run_number ? `#${run.run_number}` : ''}
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate">{run.repository_name} · {run.branch}</p>
                      </div>
                      <span className={run.conclusion === 'success' ? 'badge-success' : 'badge-danger'}>
                        {run.conclusion === 'success' ? 'Passed' : 'Failed'}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-semibold text-[#1E293B]">Repository Performance Overview</h2>
                  <Link to="/repositories" className="text-xs font-medium text-[#2563EB] hover:underline flex items-center gap-1">
                    Manage <ArrowRight size={12} />
                  </Link>
                </div>
                <div className="space-y-3">
                  {repos.slice(0, 4).map(r => {
                    const passRate = r.run_count > 0 ? Math.round(((r.run_count - r.failed_count) / r.run_count) * 100) : 100
                    return (
                      <div key={r.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-semibold text-[#1E293B]">{r.full_name}</span>
                          <span className="text-[#64748B]">{passRate}% pass ({r.run_count} runs)</span>
                        </div>
                        <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full bg-[#2563EB]" style={{ width: `${passRate}%` }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Recent AI Investigations */}
            <div className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Brain size={16} className="text-[#7C3AED]" />
                  <h2 className="text-sm font-semibold text-[#1E293B]">Recent AI Investigations</h2>
                </div>
                <Link to="/investigations" className="text-xs font-medium text-[#2563EB] hover:underline flex items-center gap-1">
                  All investigations <ArrowRight size={12} />
                </Link>
              </div>
              {data.recent_investigations.length === 0 ? (
                <p className="text-xs text-[#64748B] py-8 text-center">
                  No investigations generated yet. Open a failed workflow run to start an investigation.
                </p>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {data.recent_investigations.map(inv => (
                    <Link
                      key={inv.id}
                      to={`/investigations/${inv.id}`}
                      className="py-3 flex items-start justify-between gap-4 hover:bg-slate-50 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-[#1E293B]">{inv.workflow_name}</span>
                          <span className="text-xs text-[#64748B]">{inv.repository_name}</span>
                          {inv.is_demo && <span className="badge-demo">Demo</span>}
                          <span className="badge-purple">{inv.provider}</span>
                        </div>
                        <p className="text-xs text-[#64748B] mt-1 line-clamp-2">{inv.failure_summary}</p>
                      </div>
                      <span className={`badge shrink-0 ${inv.confidence_label === 'high' ? 'badge-success' : inv.confidence_label === 'medium' ? 'badge-warning' : 'badge-gray'}`}>
                        {Math.round(inv.confidence_score * 100)}% conf.
                      </span>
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
