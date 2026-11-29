import { useEffect, useState } from 'react'
import { FileText, Send, RefreshCw, Copy, Download, ExternalLink, Loader2 } from 'lucide-react'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState
} from '../layouts/AppLayout'
import { prReportApi, getAxiosErrorMessage } from '../services/api'
import type { PRReport } from '../services/api'
import { useToast } from '../contexts/ToastContext'

export default function PRReportsPage() {
  const { success, error: toastError } = useToast()
  const [reports, setReports] = useState<PRReport[]>([])
  const [selected, setSelected] = useState<PRReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const load = async () => {
    try {
      setLoading(true)
      const { data } = await prReportApi.list()
      setReports(data)
      if (data.length > 0 && !selected) setSelected(data[0])
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handlePublish = async (rep: PRReport) => {
    try {
      setBusyId(rep.id)
      const { data } = await prReportApi.publish(rep.id, rep.status === 'published')
      setReports(prev => prev.map(r => r.id === rep.id ? data : r))
      setSelected(data)
      success(rep.is_demo
        ? 'Demo PR report marked as simulated-published!'
        : `Published report to GitHub PR #${rep.pr_number}!`)
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  const handleRegenerate = async (rep: PRReport) => {
    try {
      setBusyId(rep.id)
      const { data } = await prReportApi.regenerate(rep.id)
      setReports(prev => prev.map(r => r.id === rep.id ? data : r))
      setSelected(data)
      success('PR report regenerated with latest investigation data.')
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  const handleCopy = (md: string) => {
    navigator.clipboard.writeText(md)
    success('Markdown report copied to clipboard.')
  }

  const handleDownload = (rep: PRReport) => {
    const blob = new Blob([rep.markdown_content], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `triage-pr-${rep.pr_number}-report.md`
    a.click()
    URL.revokeObjectURL(url)
    success('Markdown report downloaded.')
  }

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title="Pull Request Reports"
          subtitle="Markdown investigation summaries ready for GitHub Pull Request comments"
        />

        {loading && <LoadingState message="Loading PR reports…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && reports.length === 0 && (
          <EmptyState
            icon={FileText}
            title="No PR reports generated yet"
            body="Investigate a workflow linked to a pull request or click Generate PR Report from any investigation."
          />
        )}

        {!loading && !err && reports.length > 0 && (
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="space-y-2.5">
              {reports.map(rep => (
                <button
                  key={rep.id}
                  onClick={() => setSelected(rep)}
                  className={`card p-4 w-full text-left transition-all ${
                    selected?.id === rep.id
                      ? 'border-[#2563EB] bg-[#EFF6FF]/60 shadow-sm'
                      : 'hover:border-blue-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-mono font-semibold text-[#2563EB]">PR #{rep.pr_number}</span>
                    <span className={`badge ${rep.status === 'published' ? 'badge-success' : rep.status === 'failed' ? 'badge-danger' : 'badge-warning'}`}>
                      {rep.status}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#1E293B] truncate">{rep.pr_title || `PR #${rep.pr_number}`}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-[#64748B] truncate">{rep.repository_name}</span>
                    {rep.is_demo && <span className="badge-demo">Demo</span>}
                  </div>
                </button>
              ))}
            </div>

            {selected && (
              <div className="card p-5 lg:col-span-2 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-[#E2E8F0]">
                  <div>
                    <h2 className="text-sm font-semibold text-[#1E293B]">{selected.pr_title || `PR #${selected.pr_number}`}</h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {selected.repository_name} · Status: <strong className="text-[#1E293B]">{selected.status}</strong>
                      {selected.published_at && ` · Published ${new Date(selected.published_at).toLocaleString()}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button onClick={() => handleCopy(selected.markdown_content)} className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1">
                      <Copy size={12} /> Copy
                    </button>
                    <button onClick={() => handleDownload(selected)} className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1">
                      <Download size={12} /> Download
                    </button>
                    <button onClick={() => handleRegenerate(selected)} disabled={busyId === selected.id} className="btn-secondary text-xs py-1.5 px-2.5 flex items-center gap-1">
                      <RefreshCw size={12} /> Regenerate
                    </button>
                    <button onClick={() => handlePublish(selected)} disabled={busyId === selected.id} className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1">
                      {busyId === selected.id ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                      {selected.status === 'published' ? 'Update Comment' : 'Publish to PR'}
                    </button>
                    {selected.pr_url && (
                      <a href={selected.pr_url} target="_blank" rel="noreferrer" className="btn-ghost text-xs py-1.5 px-2">
                        <ExternalLink size={13} />
                      </a>
                    )}
                  </div>
                </div>

                {selected.is_demo && (
                  <p className="text-xs text-[#D97706] bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    Demonstration Mode: Publishing simulates posting this Markdown report without modifying live GitHub PRs.
                  </p>
                )}

                <pre className="log-panel whitespace-pre-wrap max-h-[32rem]">{selected.markdown_content}</pre>
              </div>
            )}
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
