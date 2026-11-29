import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle, XCircle } from 'lucide-react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts'
import { AppLayout, PageShell, PageHeader, LoadingState, ErrorState } from '../layouts/AppLayout'
import { flakyApi, getAxiosErrorMessage } from '../services/api'
import type { TestCaseDetail } from '../services/api'

export default function FlakyTestDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [test, setTest] = useState<TestCaseDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    ;(async () => {
      try {
        setLoading(true)
        const { data } = await flakyApi.get(Number(id))
        setTest(data)
      } catch (e) {
        setErr(getAxiosErrorMessage(e))
      } finally {
        setLoading(false)
      }
    })()
  }, [id])

  const chartData = test?.executions.map((ex, idx) => ({
    label: ex.run_number ? `#${ex.run_number}` : `Run ${idx + 1}`,
    outcome: ex.status === 'passed' ? 1 : -1,
    status: ex.status,
  })) || []

  return (
    <AppLayout>
      <PageShell>
        <Link to="/flaky-tests" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#2563EB] mb-4">
          <ArrowLeft size={13} /> Back to Flaky Tests
        </Link>

        {loading && <LoadingState message="Loading test execution history…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && test && (
          <div className="space-y-6">
            <PageHeader
              title={test.test_name}
              subtitle={`${test.repository_name} · Classification: ${test.classification.replace('_', ' ')} · Score: ${Math.round(test.flakiness_score * 100)}%`}
            />

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="metric-card"><p className="text-xs text-[#64748B]">Total Runs</p><p className="text-2xl font-bold text-[#1E293B] mt-1">{test.total_runs}</p></div>
              <div className="metric-card"><p className="text-xs text-[#64748B]">Passed</p><p className="text-2xl font-bold text-[#16A34A] mt-1">{test.pass_count}</p></div>
              <div className="metric-card"><p className="text-xs text-[#64748B]">Failed</p><p className="text-2xl font-bold text-[#DC2626] mt-1">{test.fail_count}</p></div>
              <div className="metric-card"><p className="text-xs text-[#64748B]">State Flips</p><p className="text-2xl font-bold text-[#D97706] mt-1">{test.transition_count}</p></div>
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-[#1E293B] mb-4">Chronological Pass / Fail Pattern</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <XAxis dataKey="label" stroke="#64748B" fontSize={11} />
                    <YAxis domain={[-1, 1]} ticks={[-1, 1]} tickFormatter={v => v > 0 ? 'PASS' : 'FAIL'} stroke="#64748B" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 10, fontSize: 12 }}
                      formatter={(_v, _n, item) => [item.payload.status.toUpperCase(), 'Result']}
                    />
                    <Bar dataKey="outcome" radius={[4, 4, 4, 4]}>
                      {chartData.map((entry, index) => (
                        <Cell key={index} fill={entry.status === 'passed' ? '#16A34A' : '#DC2626'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-[#1E293B] mb-4">Execution History</h2>
              <div className="space-y-2">
                {test.executions.map(ex => (
                  <div key={ex.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-start justify-between gap-4">
                    <div>
                      <Link to={`/workflows/${ex.workflow_run_id}`} className="text-xs font-semibold text-[#2563EB] hover:underline">
                        Workflow Run {ex.run_number ? `#${ex.run_number}` : ex.workflow_run_id} ({ex.branch})
                      </Link>
                      {ex.error_message && <p className="text-xs font-mono text-[#DC2626] mt-1">{ex.error_message}</p>}
                    </div>
                    <span className={ex.status === 'passed' ? 'badge-success' : 'badge-danger'}>
                      {ex.status === 'passed' ? <CheckCircle size={11} /> : <XCircle size={11} />}
                      {ex.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
