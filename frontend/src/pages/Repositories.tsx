import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  GitBranch, Plus, RefreshCw, Trash2, Sparkles, Play, CheckCircle, XCircle, Loader2
} from 'lucide-react'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState
} from '../layouts/AppLayout'
import { repoApi, githubApi, getAxiosErrorMessage } from '../services/api'
import type { Repository } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'

export default function RepositoriesPage() {
  const { user } = useAuth()
  const { success, error: toastError } = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const [repos, setRepos] = useState<Repository[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ owner: '', name: '', default_branch: 'main' })
  const [submitting, setSubmitting] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [syncingId, setSyncingId] = useState<number | null>(null)
  const [simulatingRepo, setSimulatingRepo] = useState<Repository | null>(null)
  const [simForm, setSimForm] = useState({
    workflow_name: 'Backend CI & Pytest',
    branch: 'main',
    commit_message: 'fix(auth): update JWT dependency config',
    pr_number: '45',
    raw_log: '',
  })

  const load = async () => {
    try {
      setLoading(true)
      setErr(null)
      const { data } = await repoApi.list()
      setRepos(data)
    } catch (e) {
      setErr(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (params.get('github_connected') === 'true') {
      success('GitHub account connected successfully!')
    } else if (params.get('github_error')) {
      toastError('GitHub OAuth connection failed. Check your credentials in Settings.')
    }
    load()
  }, [])

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.owner.trim() || !form.name.trim()) return
    try {
      setSubmitting(true)
      await repoApi.connect({
        owner: form.owner.trim(),
        name: form.name.trim(),
        default_branch: form.default_branch.trim() || 'main',
      })
      success(`Connected ${form.owner}/${form.name}`)
      setForm({ owner: '', name: '', default_branch: 'main' })
      setShowAdd(false)
      await load()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSubmitting(false)
    }
  }

  const handleSeedDemo = async () => {
    try {
      setSeeding(true)
      await repoApi.seedDemo()
      success('Sample demonstration repositories loaded.')
      await load()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSeeding(false)
    }
  }

  const handleToggleSelect = async (repo: Repository) => {
    try {
      await repoApi.update(repo.id, { is_selected: !repo.is_selected })
      setRepos(prev => prev.map(r => r.id === repo.id ? { ...r, is_selected: !r.is_selected } : r))
      success(repo.is_selected ? `Paused analysis for ${repo.full_name}` : `Enabled analysis for ${repo.full_name}`)
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    }
  }

  const handleSync = async (repo: Repository) => {
    try {
      setSyncingId(repo.id)
      const { data } = await repoApi.sync(repo.id)
      success(data.message || 'Synced workflow runs.')
      await load()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSyncingId(null)
    }
  }

  const handleDisconnect = async (repo: Repository) => {
    try {
      await repoApi.disconnect(repo.id)
      setRepos(prev => prev.filter(r => r.id !== repo.id))
      success(`Disconnected ${repo.full_name}`)
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    }
  }

  const handleSimulateRun = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!simulatingRepo) return
    try {
      setSubmitting(true)
      const { data } = await repoApi.simulateRun(simulatingRepo.id, {
        workflow_name: simForm.workflow_name,
        branch: simForm.branch,
        commit_message: simForm.commit_message,
        pr_number: simForm.pr_number ? Number(simForm.pr_number) : undefined,
        raw_log: simForm.raw_log || undefined,
        auto_investigate: true,
      })
      success('Sample failed workflow run created and investigated!')
      setSimulatingRepo(null)
      navigate(`/workflows/${data.id}`)
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSubmitting(false)
    }
  }

  const handleGitHubOAuth = async () => {
    try {
      const { data } = await githubApi.getLoginUrl()
      window.location.href = data.authorization_url
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    }
  }

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title="Repositories"
          subtitle="Connect GitHub repositories or simulate CI failures in demonstration mode"
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={handleSeedDemo} disabled={seeding} className="btn-secondary text-sm flex items-center gap-1.5">
                <Sparkles size={14} /> {seeding ? 'Seeding…' : 'Load Demo Repos'}
              </button>
              {!user?.github_connected && (
                <button onClick={handleGitHubOAuth} className="btn-secondary text-sm flex items-center gap-1.5">
                  <GitBranch size={14} /> Connect GitHub
                </button>
              )}
              <button onClick={() => setShowAdd(s => !s)} className="btn-primary text-sm flex items-center gap-1.5">
                <Plus size={14} /> Add Repository
              </button>
            </div>
          }
        />

        {showAdd && (
          <form onSubmit={handleConnect} className="card p-5 mb-6 grid md:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Owner / Org</label>
              <input className="input text-sm" placeholder="octocat" value={form.owner}
                onChange={e => setForm(f => ({ ...f, owner: e.target.value }))} required />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Repository Name</label>
              <input className="input text-sm" placeholder="hello-world" value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Default Branch</label>
              <input className="input text-sm" placeholder="main" value={form.default_branch}
                onChange={e => setForm(f => ({ ...f, default_branch: e.target.value }))} />
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={submitting} className="btn-primary text-sm flex-1">
                {submitting ? 'Adding…' : 'Connect'}
              </button>
              <button type="button" onClick={() => setShowAdd(false)} className="btn-ghost text-sm">Cancel</button>
            </div>
          </form>
        )}

        {simulatingRepo && (
          <div className="card p-5 mb-6 border-blue-500/40">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-slate-100">
                Simulate Failed Workflow Run — {simulatingRepo.full_name}
              </h3>
              <button onClick={() => setSimulatingRepo(null)} className="text-xs text-slate-400 hover:text-slate-200">Close</button>
            </div>
            <form onSubmit={handleSimulateRun} className="space-y-3">
              <div className="grid md:grid-cols-4 gap-3">
                <input className="input text-sm" placeholder="Workflow name" value={simForm.workflow_name}
                  onChange={e => setSimForm(f => ({ ...f, workflow_name: e.target.value }))} />
                <input className="input text-sm" placeholder="Branch" value={simForm.branch}
                  onChange={e => setSimForm(f => ({ ...f, branch: e.target.value }))} />
                <input className="input text-sm" placeholder="Commit message" value={simForm.commit_message}
                  onChange={e => setSimForm(f => ({ ...f, commit_message: e.target.value }))} />
                <input className="input text-sm" type="number" placeholder="PR #" value={simForm.pr_number}
                  onChange={e => setSimForm(f => ({ ...f, pr_number: e.target.value }))} />
              </div>
              <textarea
                className="input text-xs font-mono h-24"
                placeholder="Optional custom CI log text (leave blank to use realistic Python/Pytest failure log)..."
                value={simForm.raw_log}
                onChange={e => setSimForm(f => ({ ...f, raw_log: e.target.value }))}
              />
              <button type="submit" disabled={submitting} className="btn-primary text-sm flex items-center gap-2">
                {submitting && <Loader2 size={14} className="animate-spin" />}
                Run Failure Simulation & Investigate
              </button>
            </form>
          </div>
        )}

        {loading && <LoadingState message="Loading repositories…" />}
        {err && <ErrorState message={err} />}

        {!loading && !err && repos.length === 0 && (
          <EmptyState
            icon={GitBranch}
            title="No repositories connected"
            body="Add a GitHub repository or load demonstration repositories to start analyzing CI failures."
            action={<button onClick={handleSeedDemo} className="btn-primary text-sm">Load Demo Repositories</button>}
          />
        )}

        {!loading && !err && repos.length > 0 && (
          <div className="grid md:grid-cols-2 gap-4">
            {repos.map(repo => (
              <div key={repo.id} className="card p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-slate-100">{repo.full_name}</h3>
                        {repo.is_demo ? <span className="badge-demo">Demo</span> : <span className="badge-info">Live GitHub</span>}
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        Branch: <code className="text-slate-300">{repo.default_branch}</code> ·{' '}
                        {repo.run_count} runs ({repo.failed_count} failed)
                      </p>
                    </div>
                    <button
                      onClick={() => handleToggleSelect(repo)}
                      className={`badge cursor-pointer ${repo.is_selected ? 'badge-success' : 'badge-gray'}`}
                    >
                      {repo.is_selected ? <><CheckCircle size={11} /> Active</> : <><XCircle size={11} /> Paused</>}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-700/40 flex-wrap">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => navigate(`/workflows?repository_id=${repo.id}`)}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      View Runs
                    </button>
                    {repo.is_demo ? (
                      <button
                        onClick={() => setSimulatingRepo(repo)}
                        className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1"
                      >
                        <Play size={12} /> Simulate Failure
                      </button>
                    ) : (
                      <button
                        onClick={() => handleSync(repo)}
                        disabled={syncingId === repo.id}
                        className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1"
                      >
                        <RefreshCw size={12} className={syncingId === repo.id ? 'animate-spin' : ''} />
                        Sync Runs
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => handleDisconnect(repo)}
                    className="btn-ghost text-xs text-red-400 hover:text-red-300 py-1.5 px-2.5 flex items-center gap-1"
                    title="Disconnect repository"
                  >
                    <Trash2 size={13} /> Disconnect
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </PageShell>
    </AppLayout>
  )
}
