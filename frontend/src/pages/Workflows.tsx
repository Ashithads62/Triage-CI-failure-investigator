import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Play, Brain, Clock, CheckCircle, XCircle, Loader2, ExternalLink, Search, RefreshCw, Ban } from 'lucide-react'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState
} from '../layouts/AppLayout'
import { workflowApi, repoApi, getAxiosErrorMessage } from '../services/api'
import type { WorkflowRun, Repository } from '../services/api'
import { useToast } from '../contexts/ToastContext'

export default function WorkflowsPage() {
  const [params] = useSearchParams()
  const { success, error: toastError } = useToast()

  const [runs, setRuns] = useState<WorkflowRun[]>([])
  const [repos, setRepos] = useState<Repository[]>([])
  const [repoFilter, setRepoFilter] = useState<string>(params.get('repository_id') || '')
  const [statusFilter, setStatusFilter] = useState<string>(params.get('conclusion') || '')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [investigatingId, setInvestigatingId] = useState<number | null>(null)

  const load = async () => {
    try {
      setLoading(true)
      setErr(null)
      const apiParams: { repository_id?: number; conclusion?: string; status?: string } = {
        repository_id: repoFilter ? Number(repoFilter) : undefined,
      }
      if (statusFilter === 'in_progress') {
        apiParams.status = 'in_progress'
      } else if (statusFilter) {
        apiParams.conclusion = statusFilter
      }

      const [runsRes, reposRes] = await Promise.all([
        workflowApi.list(apiParams),
        repoApi.list(),
      ])
      setRuns(runsRes.data)
      setRepos(reposRes.data)
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [repoFilter, statusFilter])

  const handleRefreshFromGitHub = async () => {
    const liveRepos = repoFilter
      ? repos.filter(r => r.id === Number(repoFilter) && !r.is_demo)
      : repos.filter(r => !r.is_demo)

    if (liveRepos.length === 0) {
      await load()
      return
    }

    try {
      setSyncing(true)
      let totalImported = 0
      for (const r of liveRepos) {
        const { data } = await repoApi.sync(r.id)
        totalImported += data.imported || 0
      }
      success(`Refreshed from GitHub (${totalImported} new workflow run(s)).`)
      await load()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSyncing(false)
    }
  }

  const handleInvestigate = async (run: WorkflowRun) => {
    try {
      setInvestigatingId(run.id)
      const { data } = await workflowApi.investigate(run.id, run.analysis_status === 'completed')
      setRuns(prev => prev.map(r => r.id === run.id ? data : r))
      if (data.analysis_status === 'failed' && data.analysis_error) {
        toastError(data.analysis_error)
      } else {
        success(`Investigation ${data.analysis_status} for run #${run.run_number || run.id}`)
      }
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setInvestigatingId(null)
    }
  }

  const filteredRuns = runs.filter(r => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      r.workflow_name.toLowerCase().includes(q) ||
      r.repository_name.toLowerCase().includes(q) ||
      r.branch.toLowerCase().includes(q) ||
      r.commit_sha.toLowerCase().includes(q)
    )
  })

  const hasLiveRepos = repos.some(r => !r.is_demo)

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title="Workflow Runs"
          subtitle="Inspect GitHub Actions executions and trigger AI-powered failure investigations"
          action={
            <button onClick={handleRefreshFromGitHub} disabled={syncing} className="btn-secondary text-sm flex items-center gap-1.5">
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              {hasLiveRepos ? 'Refresh from GitHub' : 'Refresh'}
            </button>
          }
        />

        <div className="card p-3.5 mb-6 grid md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-8 text-sm"
              placeholder="Search workflow, branch, or commit SHA…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by repository"
            className="input text-sm"
            value={repoFilter}
            onChange={e => setRepoFilter(e.target.value)}
          >
            <option value="">All repositories</option>
            {repos.map(r => <option key={r.id} value={r.id}>{r.full_name} {r.is_demo ? '(Demo)' : '(Live)'}</option>)}
          </select>
          <select
            aria-label="Filter by status"
            className="input text-sm"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="failure">Failed</option>
            <option value="success">Passed</option>
            <option value="in_progress">In Progress</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {loading && <LoadingState message="Loading workflow runs…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && filteredRuns.length === 0 && (
          <EmptyState
            icon={Play}
            title="No workflow runs found"
            body="Adjust your filters or sync/simulate workflow runs from the Repositories page."
            action={<Link to="/repositories" className="btn-primary text-sm">Go to Repositories</Link>}
          />
        )}

        {!loading && !err && filteredRuns.length > 0 && (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-3 px-4 font-semibold">Workflow</th>
                    <th className="py-3 px-4 font-semibold">Branch / Commit</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Duration</th>
                    <th className="py-3 px-4 font-semibold">Timestamp</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {filteredRuns.map(run => (
                    <tr key={run.id} className="table-row">
                      <td className="py-3.5 px-4">
                        <Link to={`/workflows/${run.id}`} className="font-semibold text-[#1E293B] hover:text-[#2563EB]">
                          {run.workflow_name} {run.run_number ? `#${run.run_number}` : ''}
                        </Link>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-[#64748B]">{run.repository_name}</span>
                          {run.is_demo ? <span className="badge-demo">Demo</span> : <span className="badge-info">Live</span>}
                        </div>
                        {run.analysis_error && (
                          <p className="text-[11px] text-[#DC2626] mt-1">{run.analysis_error}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded text-[#1E293B]">{run.branch}</code>
                        <p className="text-xs text-[#64748B] font-mono mt-0.5">{run.commit_sha.slice(0, 7)}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        {run.status === 'in_progress' || run.status === 'queued' || run.analysis_status === 'processing' ? (
                          <span className="badge-info"><Loader2 size={11} className="animate-spin" /> Running</span>
                        ) : run.conclusion === 'success' ? (
                          <span className="badge-success"><CheckCircle size={11} /> Passed</span>
                        ) : run.conclusion === 'cancelled' ? (
                          <span className="badge-warning"><Ban size={11} /> Cancelled</span>
                        ) : (
                          <span className="badge-danger"><XCircle size={11} /> Failed</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#64748B]">
                        <span className="inline-flex items-center gap-1"><Clock size={12} /> {run.duration_seconds}s</span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#64748B]">
                        {new Date(run.started_at).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {run.conclusion === 'failure' && !run.investigation_id && (
                            <button
                              onClick={() => handleInvestigate(run)}
                              disabled={investigatingId === run.id}
                              className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
                            >
                              {investigatingId === run.id ? <Loader2 size={12} className="animate-spin" /> : <Brain size={12} />}
                              Investigate
                            </button>
                          )}
                          {run.investigation_id && (
                            <Link to={`/workflows/${run.id}`} className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1">
                              <Brain size={12} className="text-[#7C3AED]" /> Failure Report
                            </Link>
                          )}
                          <Link to={`/workflows/${run.id}`} className="btn-ghost text-xs py-1.5 px-2">View</Link>
                          {run.html_url && (
                            <a href={run.html_url} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-[#2563EB]" title="Open on GitHub">
                              <ExternalLink size={13} />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
