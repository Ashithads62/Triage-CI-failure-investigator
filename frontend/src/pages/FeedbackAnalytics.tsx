import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart2, Info } from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend
} from 'recharts'
import { AppLayout, PageShell, PageHeader, LoadingState, ErrorState } from '../layouts/AppLayout'
import { analyticsApi, repoApi, getAxiosErrorMessage } from '../services/api'
import type { FeedbackAnalytics, Repository } from '../services/api'

export default function FeedbackAnalyticsPage() {
  const [data, setData] = useState<FeedbackAnalytics | null>(null)
  const [repos, setRepos] = useState<Repository[]>([])
  const [repoId, setRepoId] = useState('')
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    ;(async () => {
      try {
        setLoading(true)
        const [fRes, rRes] = await Promise.all([
          analyticsApi.feedback({ repository_id: repoId ? Number(repoId) : undefined }),
          repoApi.list(),
        ])
        setData(fRes.data)
        setRepos(rRes.data)
      } catch (e) {
        setErr(getAxiosErrorMessage(e))
      } finally {
        setLoading(false)
      }
    })()
  }, [repoId])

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
            <div className="card p-4 border-blue-500/30 bg-blue-500/5 flex items-start gap-3">
              <Info size={16} className="text-blue-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-300 leading-relaxed">{data.methodology_note}</p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="metric-card">
                <p className="text-xs text-slate-400">Total Investigations</p>
                <p className="text-2xl font-bold mt-1">{data.summary.total_investigations}</p>
              </div>
              <div className="metric-card">
                <p className="text-xs text-slate-400">Helpful Diagnosis Rate</p>
                <p className="text-2xl font-bold text-emerald-400 mt-1">{data.summary.helpful_percentage}%</p>
                <p className="text-[11px] text-slate-500">{data.summary.helpful_count} helpful / {data.summary.not_helpful_count} not helpful</p>
              </div>
              <div className="metric-card">
                <p className="text-xs text-slate-400">Commit Suggestions Accepted</p>
                <p className="text-2xl font-bold text-blue-400 mt-1">{data.summary.commit_suggestions_accepted}</p>
                <p className="text-[11px] text-slate-500">{data.summary.commit_suggestions_rejected} rejected</p>
              </div>
              <div className="metric-card">
                <p className="text-xs text-slate-400">Flaky Classifications Confirmed</p>
                <p className="text-2xl font-bold text-purple-400 mt-1">{data.summary.flaky_confirmed}</p>
                <p className="text-[11px] text-slate-500">{data.summary.flaky_rejected} rejected</p>
              </div>
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-slate-200 mb-4 flex items-center gap-2">
                <BarChart2 size={16} className="text-blue-400" />
                Feedback Trends Over Time
              </h2>
              {data.trends.length === 0 ? (
                <p className="text-xs text-slate-500 py-12 text-center">No feedback submissions recorded yet.</p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.trends}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                      <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="helpful" name="Helpful" fill="#10b981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="not_helpful" name="Not Helpful" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="commit_accepted" name="Commit Confirmed" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-slate-200 mb-3">Recent Developer Feedback</h2>
              {data.recent_comments.length === 0 ? (
                <p className="text-xs text-slate-500">No feedback comments yet.</p>
              ) : (
                <div className="space-y-2">
                  {data.recent_comments.map(item => (
                    <div key={item.id} className="p-3 rounded-lg bg-navy-800/50 flex items-start justify-between gap-4">
                      <div>
                        <Link to={`/investigations/${item.investigation_id}`} className="text-xs font-medium text-blue-400 hover:underline">
                          {item.workflow_name} ({item.repository_name})
                        </Link>
                        {item.comment && <p className="text-xs text-slate-300 mt-1">{item.comment}</p>}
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
