import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle } from 'lucide-react'
import { AppLayout, PageShell, PageHeader, LoadingState, ErrorState } from '../layouts/AppLayout'
import { errorApi, getAxiosErrorMessage } from '../services/api'
import type { ErrorGroupDetail } from '../services/api'
import { useToast } from '../contexts/ToastContext'

export default function ErrorGroupDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { success, error: toastError } = useToast()
  const [group, setGroup] = useState<ErrorGroupDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const load = async () => {
    if (!id) return
    try {
      setLoading(true)
      const { data } = await errorApi.get(Number(id))
      setGroup(data)
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [id])

  const toggleStatus = async (status: string) => {
    if (!group) return
    try {
      const { data } = await errorApi.updateStatus(group.id, status)
      setGroup(prev => prev ? { ...prev, status: data.status } : prev)
      success(`Marked error group as ${status}.`)
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    }
  }

  return (
    <AppLayout>
      <PageShell>
        <Link to="/errors" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#2563EB] mb-4">
          <ArrowLeft size={13} /> Back to Error Groups
        </Link>

        {loading && <LoadingState message="Loading error group…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && group && (
          <div className="space-y-6">
            <PageHeader
              title={group.title}
              subtitle={`${group.repository_name} · Fingerprint: ${group.fingerprint}`}
              action={
                group.status !== 'resolved' ? (
                  <button onClick={() => toggleStatus('resolved')} className="btn-secondary text-sm flex items-center gap-1.5">
                    <CheckCircle size={14} className="text-[#16A34A]" /> Mark Resolved
                  </button>
                ) : (
                  <button onClick={() => toggleStatus('recurring')} className="btn-secondary text-sm">Reopen Group</button>
                )
              }
            />

            {group.sample_stack_trace && (
              <div className="card p-5">
                <h2 className="text-sm font-semibold text-[#1E293B] mb-3">Representative Stack Trace</h2>
                <pre className="log-panel">{group.sample_stack_trace}</pre>
              </div>
            )}

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-[#1E293B] mb-4">
                Workflow Run Occurrences ({group.occurrences.length})
              </h2>
              <div className="space-y-3">
                {group.occurrences.map(occ => (
                  <div key={occ.id} className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <Link to={`/workflows/${occ.workflow_run_id}`} className="text-sm font-semibold text-[#2563EB] hover:underline">
                        {occ.workflow_name} {occ.run_number ? `#${occ.run_number}` : ''} ({occ.branch})
                      </Link>
                      <span className="text-xs text-[#64748B]">
                        Similarity: {Math.round(occ.similarity_score * 100)}% · {new Date(occ.occurred_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-[#DC2626]">{occ.raw_message}</p>
                    {occ.log_excerpt && (
                      <pre className="log-panel mt-3 max-h-40 bg-white">{occ.log_excerpt}</pre>
                    )}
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
