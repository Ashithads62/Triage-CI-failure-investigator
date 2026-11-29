import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart2, Info, ThumbsUp, ThumbsDown, CheckCircle, Loader2 } from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend
} from 'recharts'
import { AppLayout, PageShell, PageHeader, LoadingState, ErrorState } from '../layouts/AppLayout'
import { analyticsApi, investigationApi, repoApi, getAxiosErrorMessage } from '../services/api'
import type { FeedbackAnalytics, Investigation, Repository } from '../services/api'
import { useToast } from '../contexts/ToastContext'

export default function FeedbackAnalyticsPage() {
  const { success, error: toastError } = useToast()
  const [data, setData] = useState<FeedbackAnalytics | null>(null)
  const [repos, setRepos] = useState<Repository[]>([])
  const [investigations, setInvestigations] = useState<Investigation[]>([])
  const [repoId, setRepoId] = useState('')
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const [selectedInvId, setSelectedInvId] = useState<string>('')
  const [isHelpful, setIsHelpful] = useState<boolean>(true)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const load = async () => {
    try {
      setLoading(true)
      const [fRes, rRes, iRes] = await Promise.all([
        analyticsApi.feedback({ repository_id: repoId ? Number(repoId) : undefined }),
        repoApi.list(),
        investigationApi.list({ repository_id: repoId ? Number(repoId) : undefined }),
      ])
      setData(fRes.data)
      setRepos(rRes.data)
      setInvestigations(iRes.data)
      if (iRes.data.length > 0 && !selectedInvId) {
        setSelectedInvId(String(iRes.data[0].id))
      }
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [repoId])

  const handleSubmitQuickFeedback = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedInvId) return
    try {
      setSubmitting(true)
      await investigationApi.submitFeedback(Number(selectedInvId), {
        is_helpful: isHelpful,
        comment: comment.trim() || undefined,
      })
      success('Feedback submitted!')
      setComment('')
      await load()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title="Developer Feedback & Quality Analytics"
          subtitle="Track helpfulness ratings, suspect commit confirmations, and flaky-test validations"
          action={
            <select className="input w-52 text-sm" value={repoId} onChange={e => setRepoId(e.target.value)}>
              <option value="">All repositories</option>
              {repos.map(r => <option key={r.id} value={r.id}>{r.full_name}</option>)}
            </select>
          }
        />

        {loading && <LoadingState message="Loading feedback analytics…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && data && (
          <div className="space-y-6">
            <div className="card p-4 border-blue-200 bg-[#EFF6FF] flex items-start gap-3">
              <Info size={16} className="text-[#2563EB] shrink-0 mt-0.5" />
              <p className="text-xs text-[#1E293B] leading-relaxed">{data.methodology_note}</p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="metric-card">
                <p className="text-xs text-[#64748B]">Total Investigations</p>
                <p className="text-2xl font-bold text-[#1E293B] mt-1">{data.summary.total_investigations}</p>
              </div>
              <div className="metric-card">
                <p className="text-xs text-[#64748B]">Helpful Diagnosis Rate</p>
                <p className="text-2xl font-bold text-[#16A34A] mt-1">{data.summary.helpful_percentage}%</p>
                <p className="text-[11px] text-[#64748B]">{data.summary.helpful_count} helpful / {data.summary.not_helpful_count} not helpful</p>
              </div>
              <div className="metric-card">
                <p className="text-xs text-[#64748B]">Commit Suggestions Accepted</p>
                <p className="text-2xl font-bold text-[#2563EB] mt-1">{data.summary.commit_suggestions_accepted}</p>
                <p className="text-[11px] text-[#64748B]">{data.summary.commit_suggestions_rejected} rejected</p>
              </div>
              <div className="metric-card">
                <p className="text-xs text-[#64748B]">Flaky Classifications Confirmed</p>
                <p className="text-2xl font-bold text-[#7C3AED] mt-1">{data.summary.flaky_confirmed}</p>
                <p className="text-[11px] text-[#64748B]">{data.summary.flaky_rejected} rejected</p>
              </div>
            </div>

            <div className="grid lg:grid-cols-3 gap-6">
              <div className="card p-5 lg:col-span-2">
                <h2 className="text-sm font-semibold text-[#1E293B] mb-4 flex items-center gap-2">
                  <BarChart2 size={16} className="text-[#2563EB]" />
                  Feedback Trends Over Time
                </h2>
                {data.trends.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-12 text-center">No feedback submissions recorded yet.</p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.trends}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                        <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                        <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 10, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="helpful" name="Helpful" fill="#16A34A" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="not_helpful" name="Not Helpful" fill="#DC2626" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="commit_accepted" name="Commit Confirmed" fill="#2563EB" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Submit Feedback Form */}
              <div className="card p-5">
                <h2 className="text-sm font-semibold text-[#1E293B] mb-3">Submit Investigation Feedback</h2>
                {investigations.length === 0 ? (
                  <p className="text-xs text-[#64748B]">Run an investigation first to submit feedback.</p>
                ) : (
                  <form onSubmit={handleSubmitQuickFeedback} className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-[#1E293B] mb-1">Investigation</label>
                      <select className="input text-xs" value={selectedInvId} onChange={e => setSelectedInvId(e.target.value)}>
                        {investigations.map(inv => (
                          <option key={inv.id} value={inv.id}>
                            {inv.workflow_name} ({inv.repository_name})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E293B] mb-1.5">Quality Rating</label>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setIsHelpful(true)}
                          className={`btn-secondary text-xs py-1.5 px-3 flex-1 flex items-center justify-center gap-1 ${isHelpful ? 'ring-2 ring-[#16A34A] text-[#16A34A] bg-emerald-50' : ''}`}>
                          <ThumbsUp size={13} /> Helpful
                        </button>
                        <button type="button" onClick={() => setIsHelpful(false)}
                          className={`btn-secondary text-xs py-1.5 px-3 flex-1 flex items-center justify-center gap-1 ${!isHelpful ? 'ring-2 ring-[#DC2626] text-[#DC2626] bg-red-50' : ''}`}>
                          <ThumbsDown size={13} /> Not Helpful
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E293B] mb-1">Comments</label>
                      <textarea className="input text-xs h-20" placeholder="Share feedback on root-cause accuracy…"
                        value={comment} onChange={e => setComment(e.target.value)} />
                    </div>
                    <button type="submit" disabled={submitting} className="btn-primary w-full text-xs py-2 flex items-center justify-center gap-1.5">
                      {submitting ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
                      Submit Feedback
                    </button>
                  </form>
                )}
              </div>
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-[#1E293B] mb-3">Previous Feedback History</h2>
              {data.recent_comments.length === 0 ? (
                <p className="text-xs text-[#64748B]">No feedback comments yet.</p>
              ) : (
                <div className="space-y-2">
                  {data.recent_comments.map(item => (
                    <div key={item.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-start justify-between gap-4">
                      <div>
                        <Link to={`/investigations/${item.investigation_id}`} className="text-xs font-semibold text-[#2563EB] hover:underline">
                          {item.workflow_name} ({item.repository_name})
                        </Link>
                        {item.comment && <p className="text-xs text-[#1E293B] mt-1">{item.comment}</p>}
                      </div>
                      <span className={item.is_helpful ? 'badge-success' : item.is_helpful === false ? 'badge-danger' : 'badge-gray'}>
                        {item.is_helpful ? 'Helpful' : item.is_helpful === false ? 'Not Helpful' : 'Rated'}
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
