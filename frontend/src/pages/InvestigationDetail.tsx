import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, Brain, FileText, ThumbsUp, ThumbsDown, CheckCircle,
  ChevronDown, ChevronUp, Loader2, Copy
} from 'lucide-react'
import { AppLayout, PageShell, PageHeader, LoadingState, ErrorState } from '../layouts/AppLayout'
import { investigationApi, prReportApi, getAxiosErrorMessage } from '../services/api'
import type { InvestigationDetail } from '../services/api'
import { useToast } from '../contexts/ToastContext'

export default function InvestigationDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { success, error: toastError } = useToast()

  const [inv, setInv] = useState<InvestigationDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [showEvidence, setShowEvidence] = useState(true)
  const [generatingReport, setGeneratingReport] = useState(false)

  const [isHelpful, setIsHelpful] = useState<boolean | undefined>(undefined)
  const [commitResponsible, setCommitResponsible] = useState<boolean | undefined>(undefined)
  const [flakyConfirmed, setFlakyConfirmed] = useState<boolean | undefined>(undefined)
  const [comment, setComment] = useState('')
  const [submittingFb, setSubmittingFb] = useState(false)

  const load = async () => {
    if (!id) return
    try {
      setLoading(true)
      const { data } = await investigationApi.get(Number(id))
      setInv(data)
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [id])

  const handleCopyReport = () => {
    if (!inv) return
    const text = [
      `# Triage AI Investigation: ${inv.workflow_name}`,
      `Repository: ${inv.repository_name} | Branch: ${inv.branch} | Commit: ${inv.commit_sha.slice(0, 7)}`,
      `Confidence: ${inv.confidence_label.toUpperCase()} (${Math.round(inv.confidence_score * 100)}%) via ${inv.provider}`,
      '',
      '## Failure Summary',
      inv.failure_summary,
      '',
      '## Likely Root Cause',
      inv.likely_root_cause,
      '',
      '## Suggested Debugging Steps',
      ...inv.suggested_steps.map((s, i) => `${i + 1}. ${s}`),
    ].join('\n')
    navigator.clipboard.writeText(text)
    success('AI investigation report copied to clipboard.')
  }

  const handleGenerateReport = async () => {
    if (!inv) return
    try {
      setGeneratingReport(true)
      await prReportApi.generate({ investigation_id: inv.id, pr_number: 42 })
      success('PR investigation report generated!')
      navigate('/pr-reports')
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setGeneratingReport(false)
    }
  }

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!inv) return
    try {
      setSubmittingFb(true)
      await investigationApi.submitFeedback(inv.id, {
        is_helpful: isHelpful,
        suspect_commit_id: inv.suspect_commits[0]?.commit_id,
        commit_was_responsible: commitResponsible,
        test_case_id: inv.flaky_tests[0]?.id,
        flaky_classification_confirmed: flakyConfirmed,
        comment: comment.trim() || undefined,
      })
      success('Thank you! Your feedback has been recorded.')
      setComment('')
      await load()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSubmittingFb(false)
    }
  }

  return (
    <AppLayout>
      <PageShell>
        <Link to="/investigations" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#2563EB] mb-4">
          <ArrowLeft size={13} /> Back to Investigations
        </Link>

        {loading && <LoadingState message="Loading AI investigation…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && inv && (
          <div className="space-y-6">
            <PageHeader
              title={`AI Investigation: ${inv.workflow_name}`}
              subtitle={`${inv.repository_name} · Branch ${inv.branch} · Commit ${inv.commit_sha.slice(0, 7)}`}
              action={
                <div className="flex items-center gap-2 flex-wrap">
                  <button onClick={handleCopyReport} className="btn-secondary text-sm flex items-center gap-1.5">
                    <Copy size={14} /> Copy Report
                  </button>
                  <button onClick={handleGenerateReport} disabled={generatingReport} className="btn-primary text-sm flex items-center gap-1.5">
                    {generatingReport ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
                    {inv.pr_reports.length > 0 ? 'Update PR Report' : 'Generate PR Report'}
                  </button>
                </div>
              }
            />

            {/* Primary Summary & Root Cause */}
            <div className="card p-6 space-y-4 border-purple-200">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-purple-50 border border-purple-200 text-[#7C3AED] flex items-center justify-center">
                    <Brain size={17} />
                  </div>
                  <h2 className="text-sm font-semibold text-[#1E293B]">Failure Summary & Likely Root Cause</h2>
                </div>
                <div className="flex items-center gap-2">
                  <span className="badge-purple">{inv.provider} · {inv.model_name}</span>
                  <span className={`badge ${inv.confidence_label === 'high' ? 'badge-success' : inv.confidence_label === 'medium' ? 'badge-warning' : 'badge-gray'}`}>
                    Confidence: {inv.confidence_label.toUpperCase()} ({Math.round(inv.confidence_score * 100)}%)
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Failure Summary</p>
                <p className="text-sm text-[#1E293B] leading-relaxed">{inv.failure_summary}</p>
              </div>

              <div className="p-4 rounded-lg bg-[#EFF6FF] border border-blue-200 space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB]">Likely Root Cause</p>
                <p className="text-sm text-[#1E293B] leading-relaxed">{inv.likely_root_cause}</p>
              </div>

              {inv.uncertainty_notes && (
                <p className="text-xs text-[#64748B] italic">{inv.uncertainty_notes}</p>
              )}
            </div>

            {/* Observed Facts vs AI Hypotheses */}
            <div className="grid md:grid-cols-2 gap-6">
              <div className="card p-5">
                <h3 className="text-sm font-semibold text-[#16A34A] mb-3">Directly Observed Facts</h3>
                {inv.observed_facts.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No separate observed facts recorded.</p>
                ) : (
                  <ul className="space-y-2 text-xs text-[#1E293B]">
                    {inv.observed_facts.map((f, i) => <li key={i}>• {f}</li>)}
                  </ul>
                )}
              </div>
              <div className="card p-5">
                <h3 className="text-sm font-semibold text-[#7C3AED] mb-3">AI Hypotheses (Verify Locally)</h3>
                {inv.ai_hypotheses.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No separate hypotheses recorded.</p>
                ) : (
                  <ul className="space-y-2 text-xs text-[#1E293B]">
                    {inv.ai_hypotheses.map((h, i) => <li key={i}>• {h}</li>)}
                  </ul>
                )}
              </div>
            </div>

            {/* Expandable Supporting Log Evidence */}
            <div className="card p-5">
              <button
                onClick={() => setShowEvidence(s => !s)}
                className="w-full flex items-center justify-between text-sm font-semibold text-[#1E293B]"
              >
                <span>Supporting Log Evidence ({inv.supporting_evidence.length})</span>
                {showEvidence ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
              {showEvidence && (
                <div className="mt-4 space-y-3">
                  {inv.supporting_evidence.length === 0 ? (
                    <p className="text-xs text-[#64748B]">No log excerpts attached.</p>
                  ) : (
                    inv.supporting_evidence.map((ev, i) => (
                      <pre key={i} className="log-panel max-h-56">{ev}</pre>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Suggested Debugging Actions & Suspect Changes */}
            <div className="grid md:grid-cols-2 gap-6">
              <div className="card p-5">
                <h3 className="text-sm font-semibold text-[#1E293B] mb-3">Step-by-Step Debugging Recommendations</h3>
                <ol className="space-y-2 text-xs text-[#1E293B] list-decimal list-inside leading-relaxed">
                  {inv.suggested_steps.map((s, i) => <li key={i}>{s}</li>)}
                </ol>
              </div>
              <div className="card p-5">
                <h3 className="text-sm font-semibold text-[#1E293B] mb-3">Related Files & Suspect Code Changes</h3>
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {inv.related_files.map(f => (
                    <code key={f} className="text-xs bg-[#EFF6FF] border border-blue-200 px-2 py-1 rounded text-[#2563EB]">{f}</code>
                  ))}
                </div>
                {inv.suspect_commits.map(c => (
                  <div key={c.id} className="text-xs p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] mb-2">
                    <span className="font-mono font-semibold text-[#D97706]">#{c.rank} {c.sha.slice(0, 7)}</span> — <span className="text-[#1E293B]">{c.message}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Developer Feedback Controls */}
            <div className="card p-6">
              <h3 className="text-sm font-semibold text-[#1E293B] mb-4">Submit Investigation Feedback</h3>
              <form onSubmit={handleFeedback} className="space-y-4">
                <div className="grid md:grid-cols-3 gap-4">
                  <div>
                    <p className="text-xs text-[#64748B] mb-2">Was this AI explanation helpful?</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setIsHelpful(true)}
                        className={`btn-secondary text-xs py-1.5 px-3 flex items-center gap-1 ${isHelpful === true ? 'ring-2 ring-[#16A34A] text-[#16A34A] bg-emerald-50' : ''}`}>
                        <ThumbsUp size={13} /> Helpful
                      </button>
                      <button type="button" onClick={() => setIsHelpful(false)}
                        className={`btn-secondary text-xs py-1.5 px-3 flex items-center gap-1 ${isHelpful === false ? 'ring-2 ring-[#DC2626] text-[#DC2626] bg-red-50' : ''}`}>
                        <ThumbsDown size={13} /> Not helpful
                      </button>
                    </div>
                  </div>

                  {inv.suspect_commits.length > 0 && (
                    <div>
                      <p className="text-xs text-[#64748B] mb-2">Was top suspect commit ({inv.suspect_commits[0].sha.slice(0, 7)}) responsible?</p>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setCommitResponsible(true)}
                          className={`btn-secondary text-xs py-1.5 px-3 ${commitResponsible === true ? 'ring-2 ring-[#16A34A] text-[#16A34A] bg-emerald-50' : ''}`}>
                          Yes, accurate
                        </button>
                        <button type="button" onClick={() => setCommitResponsible(false)}
                          className={`btn-secondary text-xs py-1.5 px-3 ${commitResponsible === false ? 'ring-2 ring-[#DC2626] text-[#DC2626] bg-red-50' : ''}`}>
                          No
                        </button>
                      </div>
                    </div>
                  )}

                  {inv.flaky_tests.length > 0 && (
                    <div>
                      <p className="text-xs text-[#64748B] mb-2">Confirm flaky test classification?</p>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setFlakyConfirmed(true)}
                          className={`btn-secondary text-xs py-1.5 px-3 ${flakyConfirmed === true ? 'ring-2 ring-[#16A34A] text-[#16A34A] bg-emerald-50' : ''}`}>
                          Confirm
                        </button>
                        <button type="button" onClick={() => setFlakyConfirmed(false)}
                          className={`btn-secondary text-xs py-1.5 px-3 ${flakyConfirmed === false ? 'ring-2 ring-[#DC2626] text-[#DC2626] bg-red-50' : ''}`}>
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <textarea
                  className="input text-xs h-20"
                  placeholder="Optional developer notes on root cause accuracy…"
                  value={comment}
                  onChange={e => setComment(e.target.value)}
                />

                <button type="submit" disabled={submittingFb} className="btn-primary text-sm flex items-center gap-2">
                  {submittingFb ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                  Submit Feedback
                </button>
              </form>

              {inv.feedback_entries.length > 0 && (
                <div className="mt-5 pt-4 border-t border-[#E2E8F0] space-y-2">
                  <p className="text-xs font-medium text-[#64748B]">Previous Feedback ({inv.feedback_entries.length})</p>
                  {inv.feedback_entries.map(fb => (
                    <div key={fb.id} className="text-xs p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2">
                      <span className="text-[#1E293B]">{fb.comment || 'Rating submitted'}</span>
                      <span className={fb.is_helpful ? 'badge-success' : fb.is_helpful === false ? 'badge-danger' : 'badge-gray'}>
                        {fb.is_helpful ? 'Helpful' : fb.is_helpful === false ? 'Not Helpful' : 'Feedback'}
                      </span>
                    </div>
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
