import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Play, Brain, Clock, CheckCircle, XCircle, Loader2, ExternalLink } from 'lucide-react'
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
  const [conclusionFilter, setConclusionFilter] = useState<string>(params.get('conclusion') || '')
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [investigatingId, setInvestigatingId] = useState<number | null>(null)

  const load = async () => {
    try {
      setLoading(true)
      setErr(null)
      const [runsRes, reposRes] = await Promise.all([
        workflowApi.list({
          repository_id: repoFilter ? Number(repoFilter) : undefined,
          conclusion: conclusionFilter || undefined,
        }),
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
  }, [repoFilter, conclusionFilter])

  const handleInvestigate = async (run: WorkflowRun) => {
    try {
      setInvestigatingId(run.id)
      const { data } = await workflowApi.investigate(run.id, run.analysis_status === 'completed')
      setRuns(prev => prev.map(r => r.id === run.id ? data : r))
      success(`Investigation ${data.analysis_status} for run #${run.run_number || run.id}`)
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setInvestigatingId(null)
    }
  }

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title="Workflow Runs"
          subtitle="Inspect GitHub Actions executions and trigger AI-powered failure investigations"
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <select
                aria-label="Filter by repository"
                className="input w-48 text-sm"
                value={repoFilter}
                onChange={e => setRepoFilter(e.target.value)}
              >
                <option value="">All repositories</option>
                {repos.map(r => <option key={r.id} value={r.id}>{r.full_name}</option>)}
              </select>
              <select
                aria-label="Filter by status"
                className="input w-36 text-sm"
                value={conclusionFilter}
                onChange={e => setConclusionFilter(e.target.value)}
              >
                <option value="">All outcomes</option>
                <option value="failure">Failed</option>
                <option value="success">Passed</option>
              </select>
            </div>
          }
        />

        {loading && <LoadingState message="Loading workflow runs…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && runs.length === 0 && (
          <EmptyState
            icon={Play}
            title="No workflow runs found"
            body="Select a different filter or simulate/sync workflow runs from the Repositories page."
            action={<Link to="/repositories" className="btn-primary text-sm">Go to Repositories</Link>}
          />
        )}

        {!loading && !err && runs.length > 0 && (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-navy-800/70 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Workflow</th>
                    <th className="py-3 px-4">Branch / Commit</th>
                    <th className="py-3 px-4">Outcome</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Analysis</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {runs.map(run => (
                    <tr key={run.id} className="table-row">
                      <td className="py-3 px-4">
                        <Link to={`/workflows/${run.id}`} className="font-medium text-slate-100 hover:text-blue-400">
                          {run.workflow_name} {run.run_number ? `#${run.run_number}` : ''}
                        </Link>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-slate-500">{run.repository_name}</span>
                          {run.is_demo && <span className="badge-demo">Demo</span>}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <code className="text-xs text-slate-300">{run.branch}</code>
                        <p className="text-xs text-slate-500 font-mono">{run.commit_sha.slice(0, 7)}</p>
                      </td>
                      <td className="py-3 px-4">
                        {run.conclusion === 'success' ? (
                          <span className="badge-success"><CheckCircle size={11} /> Passed</span>
                        ) : (
                          <span className="badge-danger"><XCircle size={11} /> {run.conclusion}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1"><Clock size={12} /> {run.duration_seconds}s</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`badge ${
                          run.analysis_status === 'completed' ? 'badge-success' :
                          run.analysis_status === 'failed' ? 'badge-danger' :
                          run.analysis_status === 'processing' || run.analysis_status === 'queued' ? 'badge-info' : 'badge-warning'
                        }`}>
                          {run.analysis_status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {run.investigation_id ? (
                            <Link to={`/investigations/${run.investigation_id}`} className="btn-secondary text-xs py-1 px-2.5 flex items-center gap-1">
                              <Brain size={12} /> Diagnosis
                            </Link>
                          ) : run.conclusion === 'failure' ? (
                            <button
                              onClick={() => handleInvestigate(run)}
                              disabled={investigatingId === run.id}
                              className="btn-primary text-xs py-1 px-2.5 flex items-center gap-1"
                            >
                              {investigatingId === run.id ? <Loader2 size={12} className="animate-spin" /> : <Brain size={12} />}
                              Investigate
                            </button>
                          ) : null}
                          <Link to={`/workflows/${run.id}`} className="btn-ghost text-xs py-1 px-2">Details</Link>
                          {run.html_url && (
                            <a href={run.html_url} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-slate-300" title="Open on GitHub">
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
