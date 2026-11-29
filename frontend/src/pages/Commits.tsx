import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { GitCommit, ExternalLink, Info } from 'lucide-react'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState
} from '../layouts/AppLayout'
import { commitApi, repoApi, getAxiosErrorMessage } from '../services/api'
import type { CommitRanking, Repository } from '../services/api'

export default function CommitsPage() {
  const [rankings, setRankings] = useState<CommitRanking[]>([])
  const [repos, setRepos] = useState<Repository[]>([])
  const [repoId, setRepoId] = useState('')
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    ;(async () => {
      try {
        setLoading(true)
        const [cRes, rRes] = await Promise.all([
          commitApi.list({ repository_id: repoId ? Number(repoId) : undefined }),
          repoApi.list(),
        ])
        setRankings(cRes.data)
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
          title="Suspect Commit Analysis"
          subtitle="Commits ranked by timing relative to passing runs and file-path overlap with failure logs"
          action={
            <select className="input w-52 text-sm" value={repoId} onChange={e => setRepoId(e.target.value)}>
              <option value="">All repositories</option>
              {repos.map(r => <option key={r.id} value={r.id}>{r.full_name}</option>)}
            </select>
          }
        />

        <div className="card p-4 mb-6 border-blue-200 bg-[#EFF6FF] flex items-start gap-3">
          <Info size={16} className="text-[#2563EB] shrink-0 mt-0.5" />
          <p className="text-xs text-[#1E293B] leading-relaxed">
            <strong>Correlation vs. Causation Notice:</strong> Suspicion scores are heuristic hypotheses based on commit
            timing and modified file overlap with error traces. Always verify the diff before attributing root cause.
          </p>
        </div>

        {loading && <LoadingState message="Loading commit suspicion rankings…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && rankings.length === 0 && (
          <EmptyState
            icon={GitCommit}
            title="No suspect commits ranked yet"
            body="Investigate a failed workflow run to rank recent repository commits."
          />
        )}

        {!loading && !err && rankings.length > 0 && (
          <div className="space-y-3">
            {rankings.map(item => (
              <div key={item.id} className="card p-5 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="badge-warning">Rank #{item.rank}</span>
                      <code className="text-xs font-mono font-semibold text-[#2563EB] bg-[#EFF6FF] px-1.5 py-0.5 rounded">{item.sha.slice(0, 7)}</code>
                      <span className="text-xs text-[#64748B]">{item.repository_name}</span>
                      {item.is_demo && <span className="badge-demo">Demo</span>}
                    </div>
                    <h3 className="text-sm font-semibold text-[#1E293B] mt-1.5">{item.message}</h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      By <strong className="text-[#1E293B]">{item.author_name}</strong> · {new Date(item.committed_at).toLocaleString()} ·{' '}
                      <Link to={`/workflows/${item.workflow_run_id}`} className="text-[#2563EB] hover:underline font-medium">
                        {item.workflow_name}
                      </Link>
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <span className="text-lg font-bold text-[#D97706]">{Math.round(item.suspicion_score * 100)}%</span>
                      <span className="block text-[10px] text-[#64748B]">suspicion</span>
                    </div>
                    {item.html_url && (
                      <a href={item.html_url} target="_blank" rel="noreferrer" className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1">
                        <ExternalLink size={12} /> GitHub
                      </a>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  {item.reasons.map((r, i) => (
                    <p key={i} className="text-xs text-[#64748B]">• {r}</p>
                  ))}
                </div>

                {item.changed_files.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    {item.changed_files.map(f => (
                      <code
                        key={f}
                        className={`text-[11px] px-2 py-0.5 rounded ${
                          item.matched_files.includes(f)
                            ? 'bg-amber-50 text-[#D97706] border border-amber-200 font-medium'
                            : 'bg-slate-100 text-[#64748B]'
                        }`}
                      >
                        {f}
                      </code>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
