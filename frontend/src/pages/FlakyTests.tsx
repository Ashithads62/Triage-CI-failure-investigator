import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Shuffle, Search } from 'lucide-react'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState
} from '../layouts/AppLayout'
import { flakyApi, repoApi, getAxiosErrorMessage } from '../services/api'
import type { TestCase, Repository } from '../services/api'

export default function FlakyTestsPage() {
  const [tests, setTests] = useState<TestCase[]>([])
  const [repos, setRepos] = useState<Repository[]>([])
  const [repoId, setRepoId] = useState('')
  const [classification, setClassification] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const load = async () => {
    try {
      setLoading(true)
      const [tRes, rRes] = await Promise.all([
        flakyApi.list({
          repository_id: repoId ? Number(repoId) : undefined,
          classification: classification || undefined,
          search: search || undefined,
        }),
        repoApi.list(),
      ])
      setTests(tRes.data)
      setRepos(rRes.data)
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [repoId, classification])

  const badgeFor = (cls: string) => {
    if (cls === 'highly_flaky') return 'badge-danger'
    if (cls === 'potentially_flaky') return 'badge-warning'
    if (cls === 'stable') return 'badge-success'
    return 'badge-gray'
  }

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title="Flaky Test Detection"
          subtitle="Historical pass/fail transition analysis using configurable minimum run thresholds"
        />

        <form onSubmit={e => { e.preventDefault(); load() }} className="card p-3.5 mb-6 grid md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-8 text-sm"
              placeholder="Search test name…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <select className="input text-sm" value={repoId} onChange={e => setRepoId(e.target.value)}>
            <option value="">All repositories</option>
            {repos.map(r => <option key={r.id} value={r.id}>{r.full_name}</option>)}
          </select>
          <select className="input text-sm" value={classification} onChange={e => setClassification(e.target.value)}>
            <option value="">All classifications</option>
            <option value="highly_flaky">Highly Flaky</option>
            <option value="potentially_flaky">Potentially Flaky</option>
            <option value="stable">Stable</option>
            <option value="insufficient_data">Insufficient Data</option>
          </select>
        </form>

        {loading && <LoadingState message="Analyzing test stability…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && tests.length === 0 && (
          <EmptyState
            icon={Shuffle}
            title="No test execution history found"
            body="Run investigations on workflow logs containing Pytest or Jest/Vitest output to populate test stability."
          />
        )}

        {!loading && !err && tests.length > 0 && (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-3 px-4 font-semibold">Test Name</th>
                    <th className="py-3 px-4 font-semibold">Classification</th>
                    <th className="py-3 px-4 font-semibold">Pass / Fail</th>
                    <th className="py-3 px-4 font-semibold">Flakiness Score</th>
                    <th className="py-3 px-4 font-semibold text-right">History</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {tests.map(t => (
                    <tr key={t.id} className="table-row">
                      <td className="py-3.5 px-4">
                        <Link to={`/flaky-tests/${t.id}`} className="font-mono text-xs font-medium text-[#1E293B] hover:text-[#2563EB]">
                          {t.test_name}
                        </Link>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-[#64748B]">{t.repository_name}</span>
                          {t.is_demo && <span className="badge-demo">Demo</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={badgeFor(t.classification)}>{t.classification.replace('_', ' ')}</span>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span className="text-[#16A34A] font-medium">{t.pass_count} passed</span>
                        {' / '}
                        <span className="text-[#DC2626] font-medium">{t.fail_count} failed</span>
                        <span className="text-[#64748B] ml-1">({t.transition_count} flips)</span>
                      </td>
                      <td className="py-3.5 px-4 w-44">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${t.flakiness_score >= 0.55 ? 'bg-[#DC2626]' : t.flakiness_score >= 0.2 ? 'bg-[#D97706]' : 'bg-[#16A34A]'}`}
                              style={{ width: `${Math.round(t.flakiness_score * 100)}%` }}
                            />
                          </div>
                          <span className="text-xs font-mono text-[#1E293B]">{Math.round(t.flakiness_score * 100)}%</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Link to={`/flaky-tests/${t.id}`} className="btn-secondary text-xs py-1 px-2.5">Inspect</Link>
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
