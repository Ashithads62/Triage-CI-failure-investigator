import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, Search } from 'lucide-react'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState
} from '../layouts/AppLayout'
import { errorApi, repoApi, getAxiosErrorMessage } from '../services/api'
import type { ErrorGroup, Repository } from '../services/api'

export default function ErrorGroupsPage() {
  const [params] = useSearchParams()
  const [groups, setGroups] = useState<ErrorGroup[]>([])
  const [repos, setRepos] = useState<Repository[]>([])
  const [repoId, setRepoId] = useState('')
  const [category, setCategory] = useState('')
  const [severity, setSeverity] = useState('')
  const [search, setSearch] = useState(params.get('search') || '')
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const load = async () => {
    try {
      setLoading(true)
      const [errRes, repoRes] = await Promise.all([
        errorApi.list({
          repository_id: repoId ? Number(repoId) : undefined,
          category: category || undefined,
          severity: severity || undefined,
          search: search || undefined,
        }),
        repoApi.list(),
      ])
      setGroups(errRes.data)
      setRepos(repoRes.data)
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [repoId, category, severity])

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title="Intelligent Error Groups"
          subtitle="Normalized and fingerprinted CI errors clustered across workflow runs"
        />

        <form onSubmit={e => { e.preventDefault(); load() }} className="card p-3.5 mb-6 grid md:grid-cols-5 gap-3">
          <div className="relative md:col-span-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-8 text-sm"
              placeholder="Search normalized error messages…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <select className="input text-sm" value={repoId} onChange={e => setRepoId(e.target.value)}>
            <option value="">All repositories</option>
            {repos.map(r => <option key={r.id} value={r.id}>{r.full_name}</option>)}
          </select>
          <select className="input text-sm" value={category} onChange={e => setCategory(e.target.value)}>
            <option value="">All categories</option>
            <option value="import_error">Import Error</option>
            <option value="assertion">Assertion</option>
            <option value="exception">Exception</option>
            <option value="timeout">Timeout</option>
            <option value="syntax_error">Syntax Error</option>
            <option value="build_error">Build Error</option>
          </select>
          <select className="input text-sm" value={severity} onChange={e => setSeverity(e.target.value)}>
            <option value="">All severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
          </select>
        </form>

        {loading && <LoadingState message="Loading error groups…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && groups.length === 0 && (
          <EmptyState
            icon={AlertTriangle}
            title="No error groups matched"
            body="Investigate failed workflow runs or adjust your search filters."
          />
        )}

        {!loading && !err && groups.length > 0 && (
          <div className="space-y-3">
            {groups.map(grp => (
              <Link
                key={grp.id}
                to={`/errors/${grp.id}`}
                className="card p-4 block hover:border-blue-200 hover:shadow-md transition-all"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <span className={`badge ${grp.severity === 'critical' ? 'badge-danger' : 'badge-warning'}`}>
                        {grp.severity}
                      </span>
                      <span className="badge-info">{grp.category}</span>
                      <span className={`badge ${grp.status === 'recurring' ? 'badge-purple' : grp.status === 'resolved' ? 'badge-success' : 'badge-gray'}`}>
                        {grp.status}
                      </span>
                      {grp.is_demo && <span className="badge-demo">Demo</span>}
                      <span className="text-xs text-[#64748B]">{grp.repository_name}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#1E293B] truncate">{grp.title}</h3>
                    <p className="text-xs text-[#64748B] mt-1">
                      First seen: {new Date(grp.first_seen_at).toLocaleString()} · Latest: {new Date(grp.last_seen_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-lg font-bold text-[#1E293B]">{grp.occurrence_count}</span>
                    <span className="block text-[11px] text-[#64748B]">occurrences</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
