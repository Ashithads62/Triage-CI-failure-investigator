import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Brain, Loader2, AlertTriangle, GitCommit, CheckCircle, XCircle } from 'lucide-react'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState
} from '../layouts/AppLayout'
import { workflowApi, getAxiosErrorMessage } from '../services/api'
import type { WorkflowRunDetail } from '../services/api'
import { useToast } from '../contexts/ToastContext'

export default function WorkflowDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { success, error: toastError } = useToast()
  const [run, setRun] = useState<WorkflowRunDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [running, setRunning] = useState(false)

  const load = async () => {
    if (!id) return
    try {
      setLoading(true)
      const { data } = await workflowApi.get(Number(id))
      setRun(data)
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [id])

  const handleInvestigate = async () => {
    if (!run) return
    try {
      setRunning(true)
      await workflowApi.investigate(run.id, true)
      success('Investigation completed!')
      await load()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setRunning(false)
    }
  }

  return (
    <AppLayout>
      <PageShell>
        <Link to="/workflows" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 mb-4">
          <ArrowLeft size={13} /> Back to Workflow Runs
        </Link>

        {loading && <LoadingState message="Loading workflow details…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && run && (
          <div className="space-y-6">
            <PageHeader
              title={`${run.workflow_name} ${run.run_number ? `#${run.run_number}` : ''}`}
              subtitle={`${run.repository_name} · Branch ${run.branch} · Commit ${run.commit_sha.slice(0, 7)}`}
              action={
                <div className="flex items-center gap-2">
                  {run.investigation && (
                    <Link to={`/investigations/${run.investigation.id}`} className="btn-secondary text-sm flex items-center gap-1.5">
                      <Brain size={14} /> Open AI Investigation
                    </Link>
                  )}
                  <button onClick={handleInvestigate} disabled={running} className="btn-primary text-sm flex items-center gap-1.5">
                    {running ? <Loader2 size={14} className="animate-spin" /> : <Brain size={14} />}
                    {run.investigation ? 'Re-run Analysis' : 'Start Investigation'}
                  </button>
                </div>
              }
            />

            {/* Extracted Errors */}
            <div className="card p-5">
              <h2 className="text-sm font-semibold text-slate-200 mb-3 flex items-center gap-2">
                <AlertTriangle size={15} className="text-amber-400" />
                Extracted Errors ({run.error_occurrences.length})
              </h2>
              {run.error_occurrences.length === 0 ? (
                <p className="text-xs text-slate-500">No structured error occurrences extracted yet.</p>
              ) : (
                <div className="space-y-2">
                  {run.error_occurrences.map(occ => (
                    <Link key={occ.id} to={`/errors/${occ.error_group_id}`} className="block p-3 rounded-lg bg-navy-800/60 hover:bg-navy-800 border border-slate-700/40">
                      <p className="text-xs font-mono text-red-300">{occ.raw_message}</p>
                      {occ.file_path && (
                        <p className="text-[11px] text-slate-400 mt-1">
                          {occ.file_path}{occ.line_number ? `:${occ.line_number}` : ''}
                        </p>
                      )}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Test Executions & Suspect Commits */}
            <div className="grid md:grid-cols-2 gap-6">
              <div className="card p-5">
                <h2 className="text-sm font-semibold text-slate-200 mb-3">Test Executions ({run.test_executions.length})</h2>
                {run.test_executions.length === 0 ? (
                  <p className="text-xs text-slate-500">No individual test results parsed from this log.</p>
                ) : (
                  <div className="space-y-2">
                    {run.test_executions.map(t => (
                      <div key={t.id} className="flex items-center justify-between text-xs p-2 rounded bg-navy-800/50">
                        <span className="font-mono text-slate-300 truncate">{t.status === 'passed' ? <CheckCircle size={12} className="inline text-emerald-400 mr-1.5" /> : <XCircle size={12} className="inline text-red-400 mr-1.5" />}{t.test_name}</span>
                        <span className={t.status === 'passed' ? 'badge-success' : 'badge-danger'}>{t.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card p-5">
                <h2 className="text-sm font-semibold text-slate-200 mb-3 flex items-center gap-2">
                  <GitCommit size={15} className="text-blue-400" />
                  Suspect Commits ({run.commit_rankings.length})
                </h2>
                {run.commit_rankings.length === 0 ? (
                  <p className="text-xs text-slate-500">No suspect commits ranked yet.</p>
                ) : (
                  <div className="space-y-2">
                    {run.commit_rankings.map(c => (
                      <div key={c.id} className="p-3 rounded-lg bg-navy-800/50 border border-slate-700/40">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-blue-400">#{c.rank} · {c.sha.slice(0, 7)}</span>
                          <span className="badge-warning">Score {Math.round(c.suspicion_score * 100)}%</span>
                        </div>
                        <p className="text-xs text-slate-200 mt-1">{c.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Raw Log */}
            <div className="card p-5">
              <h2 className="text-sm font-semibold text-slate-200 mb-3">Raw Workflow Log</h2>
              {run.raw_log ? (
                <pre className="log-panel">{run.raw_log}</pre>
              ) : (
                <p className="text-xs text-slate-500">No log attached to this workflow run.</p>
              )}
            </div>
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
