import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Brain, ArrowRight } from 'lucide-react'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState
} from '../layouts/AppLayout'
import { investigationApi, repoApi, getAxiosErrorMessage } from '../services/api'
import type { Investigation, Repository } from '../services/api'

export default function InvestigationsPage() {
  const [items, setItems] = useState<Investigation[]>([])
  const [repos, setRepos] = useState<Repository[]>([])
  const [repoId, setRepoId] = useState('')
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    ;(async () => {
      try {
        setLoading(true)
        const [iRes, rRes] = await Promise.all([
          investigationApi.list({ repository_id: repoId ? Number(repoId) : undefined }),
          repoApi.list(),
        ])
        setItems(iRes.data)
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
          title="AI Investigations"
          subtitle="Evidence-grounded root-cause explanations generated from CI logs and repository history"
          action={
            <select className="input w-52 text-sm" value={repoId} onChange={e => setRepoId(e.target.value)}>
              <option value="">All repositories</option>
              {repos.map(r => <option key={r.id} value={r.id}>{r.full_name}</option>)}
            </select>
          }
        />

        {loading && <LoadingState message="Loading AI investigations…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && items.length === 0 && (
          <EmptyState
            icon={Brain}
            title="No AI investigations yet"
            body="Open any failed workflow run and click Investigate to generate a root-cause report."
            action={<Link to="/workflows" className="btn-primary text-sm">Browse Workflow Runs</Link>}
          />
        )}

        {!loading && !err && items.length > 0 && (
          <div className="space-y-3">
            {items.map(inv => (
              <Link key={inv.id} to={`/investigations/${inv.id}`} className="card p-5 block hover:border-purple-200 hover:shadow-md transition-all">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <span className="badge-purple">{inv.provider} · {inv.model_name}</span>
                      <span className={`badge ${inv.confidence_label === 'high' ? 'badge-success' : inv.confidence_label === 'medium' ? 'badge-warning' : 'badge-gray'}`}>
                        {inv.confidence_label} ({Math.round(inv.confidence_score * 100)}%)
                      </span>
                      {inv.is_demo && <span className="badge-demo">Demo</span>}
                      <span className="text-xs text-[#64748B]">{inv.repository_name} · {inv.branch}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#1E293B]">{inv.workflow_name}</h3>
                    <p className="text-xs text-[#1E293B] mt-1">{inv.failure_summary}</p>
                    <p className="text-xs text-[#64748B] mt-1 line-clamp-1">Likely cause: {inv.likely_root_cause}</p>
                  </div>
                  <ArrowRight size={16} className="text-slate-400 shrink-0 mt-1" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
