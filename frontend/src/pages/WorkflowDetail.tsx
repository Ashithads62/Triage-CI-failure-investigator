import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft, Brain, Loader2, AlertTriangle, GitCommit, CheckCircle, XCircle,
  Clock, Shuffle, Sparkles
} from 'lucide-react'
import { AppLayout, PageShell, PageHeader, LoadingState, ErrorState } from '../layouts/AppLayout'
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
      success('Failure investigation completed!')
      await load()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setRunning(false)
    }
  }

  const timelineSteps = run ? [
    { label: 'Workflow Executed', time: new Date(run.started_at).toLocaleTimeString(), done: true },
    { label: 'Logs Parsed & Fingerprinted', time: `${run.error_occurrences.length} error(s)`, done: run.analysis_status === 'completed' },
    { label: 'Flaky & Commit Correlation', time: `${run.commit_rankings.length} suspect(s)`, done: run.analysis_status === 'completed' },
    { label: 'AI Root-Cause Diagnosis', time: run.investigation ? `${Math.round(run.investigation.confidence_score * 100)}% conf.` : 'Pending', done: Boolean(run.investigation) },
  ] : []

  return (
    <AppLayout>
      <PageShell>
        <Link to="/workflows" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#2563EB] mb-4">
          <ArrowLeft size={13} /> Back to Workflow Runs
        </Link>

        {loading && <LoadingState message="Loading failure investigation workspace…" />}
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
                      <Brain size={14} className="text-[#7C3AED]" /> Full AI Report
                    </Link>
                  )}
                  <button onClick={handleInvestigate} disabled={running} className="btn-primary text-sm flex items-center gap-1.5">
                    {running ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                    {run.investigation ? 'Re-run Investigation' : 'Investigate Failure'}
                  </button>
                </div>
              }
            />

            {/* Summary Banner + Investigation Timeline */}
            <div className="card p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-3">
                  <span className={run.conclusion === 'success' ? 'badge-success' : 'badge-danger'}>
                    {run.conclusion === 'success' ? <CheckCircle size={12} /> : <XCircle size={12} />}
                    {run.conclusion === 'success' ? 'Passed' : 'Failed'}
                  </span>
                  <span className="text-xs text-[#64748B] flex items-center gap-1">
                    <Clock size={12} /> {run.duration_seconds}s
                  </span>
                  {run.pr_number && <span className="badge-info">PR #{run.pr_number}</span>}
                  {run.is_demo && <span className="badge-demo">Demo Mode</span>}
                </div>
                <span className="text-xs text-[#64748B]">{new Date(run.started_at).toLocaleString()}</span>
              </div>

              {/* Investigation Timeline */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-3">Investigation Timeline</p>
                <div className="grid sm:grid-cols-4 gap-3">
                  {timelineSteps.map((step, i) => (
                    <div key={step.label} className={`p-3 rounded-lg border ${step.done ? 'bg-[#EFF6FF]/60 border-blue-200' : 'bg-[#F8FAFC] border-[#E2E8F0]'}`}>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center ${step.done ? 'bg-[#2563EB] text-white' : 'bg-slate-200 text-[#64748B]'}`}>
                          {i + 1}
                        </span>
                        <span className="text-xs font-semibold text-[#1E293B]">{step.label}</span>
                      </div>
                      <p className="text-[11px] text-[#64748B] pl-7">{step.time}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* AI Root Cause Highlight */}
            {run.investigation && (
              <div className="card p-6 border-purple-200 bg-purple-50/30 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-purple-100 text-[#7C3AED] flex items-center justify-center">
                      <Brain size={17} />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-[#1E293B]">AI Root-Cause Analysis</h2>
                      <p className="text-xs text-[#64748B]">{run.investigation.provider} · {run.investigation.model_name}</p>
                    </div>
                  </div>
                  <span className="badge-purple">
                    Confidence: {Math.round(run.investigation.confidence_score * 100)}% ({run.investigation.confidence_label})
                  </span>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
                    <p className="text-xs font-semibold text-[#2563EB] uppercase tracking-wider mb-1">Summary & Likely Root Cause</p>
                    <p className="text-sm text-[#1E293B] font-medium mb-2">{run.investigation.failure_summary}</p>
                    <p className="text-xs text-[#64748B] leading-relaxed">{run.investigation.likely_root_cause}</p>
                  </div>
                  <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
                    <p className="text-xs font-semibold text-[#7C3AED] uppercase tracking-wider mb-2">Recommended Fixes</p>
                    <ol className="space-y-1.5 text-xs text-[#1E293B] list-decimal list-inside">
                      {run.investigation.suggested_steps.map((s, idx) => <li key={idx}>{s}</li>)}
                    </ol>
                  </div>
                </div>
              </div>
            )}

            {/* Error Groups, Flaky Tests & Suspect Commits */}
            <div className="grid lg:grid-cols-3 gap-6">
              <div className="card p-5">
                <h2 className="text-sm font-semibold text-[#1E293B] mb-3 flex items-center gap-2">
                  <AlertTriangle size={15} className="text-[#D97706]" />
                  Error Groups ({run.error_occurrences.length})
                </h2>
                {run.error_occurrences.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No error occurrences extracted.</p>
                ) : (
                  <div className="space-y-2.5">
                    {run.error_occurrences.map(occ => (
                      <Link key={occ.id} to={`/errors/${occ.error_group_id}`} className="block p-3 rounded-lg bg-[#F8FAFC] hover:bg-[#EFF6FF]/60 border border-[#E2E8F0] transition-colors">
                        <p className="text-xs font-mono text-[#DC2626] break-words">{occ.raw_message}</p>
                        {occ.file_path && (
                          <p className="text-[11px] text-[#64748B] mt-1">{occ.file_path}{occ.line_number ? `:${occ.line_number}` : ''}</p>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="card p-5">
                <h2 className="text-sm font-semibold text-[#1E293B] mb-3 flex items-center gap-2">
                  <Shuffle size={15} className="text-[#7C3AED]" />
                  Test Executions ({run.test_executions.length})
                </h2>
                {run.test_executions.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No individual test results parsed from this log.</p>
                ) : (
                  <div className="space-y-2">
                    {run.test_executions.map(t => (
                      <div key={t.id} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                        <span className="font-mono text-[#1E293B] truncate pr-2">{t.test_name}</span>
                        <span className={t.status === 'passed' ? 'badge-success' : 'badge-danger'}>{t.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card p-5">
                <h2 className="text-sm font-semibold text-[#1E293B] mb-3 flex items-center gap-2">
                  <GitCommit size={15} className="text-[#2563EB]" />
                  Suspect Commits ({run.commit_rankings.length})
                </h2>
                {run.commit_rankings.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No suspect commits ranked yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {run.commit_rankings.map(c => (
                      <div key={c.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-[#2563EB]">#{c.rank} · {c.sha.slice(0, 7)}</span>
                          <span className="badge-warning">{Math.round(c.suspicion_score * 100)}% match</span>
                        </div>
                        <p className="text-xs text-[#1E293B] mt-1 font-medium">{c.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Related Logs & Stack Traces */}
            <div className="card p-5">
              <h2 className="text-sm font-semibold text-[#1E293B] mb-3">Related Workflow Logs & Stack Traces</h2>
              {run.raw_log ? (
                <pre className="log-panel">{run.raw_log}</pre>
              ) : (
                <p className="text-xs text-[#64748B]">No raw log attached to this workflow run.</p>
              )}
            </div>
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
