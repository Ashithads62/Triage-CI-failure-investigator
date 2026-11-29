import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  GitBranch, Plus, RefreshCw, Trash2, Sparkles, Play, CheckCircle, XCircle, Loader2, Search, KeyRound, Lock, Globe
} from 'lucide-react'
import {
  AppLayout, PageShell, PageHeader, LoadingState, ErrorState, EmptyState, ConfirmDialog
} from '../layouts/AppLayout'
import { repoApi, githubApi, getAxiosErrorMessage } from '../services/api'
import type { Repository } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'

interface RemoteRepo {
  github_repo_id: string
  owner: string
  name: string
  full_name: string
  description?: string
  default_branch: string
  private: boolean
  html_url?: string
}

export default function RepositoriesPage() {
  const { user, refresh: refreshUser } = useAuth()
  const { success, error: toastError } = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const [repos, setRepos] = useState<Repository[]>([])
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  // Add Repository & GitHub Picker state
  const [showAdd, setShowAdd] = useState(false)
  const [remoteRepos, setRemoteRepos] = useState<RemoteRepo[]>([])
  const [remoteLoading, setRemoteLoading] = useState(false)
  const [remoteError, setRemoteError] = useState<string | null>(null)
  const [remoteSearch, setRemoteSearch] = useState('')
  const [patInput, setPatInput] = useState('')
  const [connectingPat, setConnectingPat] = useState(false)
  const [connectingFullName, setConnectingFullName] = useState<string | null>(null)

  const [form, setForm] = useState({ owner: '', name: '', default_branch: 'main' })
  const [submitting, setSubmitting] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [syncingId, setSyncingId] = useState<number | null>(null)
  const [confirmDisconnect, setConfirmDisconnect] = useState<Repository | null>(null)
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

  const loadRemoteRepos = async () => {
    try {
      setRemoteLoading(true)
      setRemoteError(null)
      const { data } = await githubApi.listRemoteRepos()
      setRemoteRepos(data)
    } catch (e) {
      setRemoteError(getAxiosErrorMessage(e))
      setRemoteRepos([])
    } finally {
      setRemoteLoading(false)
    }
  }

  useEffect(() => {
    if (params.get('github_connected') === 'true') {
      success('GitHub account connected! Select a repository below.')
      setShowAdd(true)
    } else if (params.get('github_error')) {
      toastError('GitHub OAuth connection failed. Check your credentials in Settings.')
    }
    load()
  }, [])

  useEffect(() => {
    if (showAdd && user?.github_connected) {
      loadRemoteRepos()
    }
  }, [showAdd, user?.github_connected])

  const handleConnectPAT = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!patInput.trim()) return
    try {
      setConnectingPat(true)
      const { data } = await githubApi.connectPAT(patInput.trim())
      setPatInput('')
      await refreshUser()
      success(data.message || 'GitHub connected!')
      await loadRemoteRepos()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setConnectingPat(false)
    }
  }

  const handleConnectRemoteRepo = async (remote: RemoteRepo) => {
    try {
      setConnectingFullName(remote.full_name)
      await repoApi.connect({
        owner: remote.owner,
        name: remote.name,
        description: remote.description,
        default_branch: remote.default_branch,
        github_repo_id: remote.github_repo_id,
      })
      success(`Connected ${remote.full_name} and synced recent workflow runs.`)
      await load()
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setConnectingFullName(null)
    }
  }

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

  const handleDisconnect = async () => {
    if (!confirmDisconnect) return
    try {
      await repoApi.disconnect(confirmDisconnect.id)
      setRepos(prev => prev.filter(r => r.id !== confirmDisconnect.id))
      success(`Disconnected ${confirmDisconnect.full_name}`)
      setConfirmDisconnect(null)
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

  const connectedNames = new Set(repos.map(r => r.full_name.toLowerCase()))

  const filteredRepos = repos.filter(r => {
    const matchesSearch = !search.trim() || r.full_name.toLowerCase().includes(search.toLowerCase())
    const matchesType =
      !typeFilter ||
      (typeFilter === 'demo' && r.is_demo) ||
      (typeFilter === 'live' && !r.is_demo)
    return matchesSearch && matchesType
  })

  const filteredRemoteRepos = remoteRepos.filter(r =>
    !remoteSearch.trim() ||
    r.full_name.toLowerCase().includes(remoteSearch.toLowerCase()) ||
    (r.description || '').toLowerCase().includes(remoteSearch.toLowerCase())
  )

  return (
    <AppLayout>
      <PageShell>
        <PageHeader
          title="Repositories"
          subtitle="Connect real GitHub repositories or explore preloaded Demo Mode repositories"
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={handleSeedDemo} disabled={seeding} className="btn-secondary text-sm flex items-center gap-1.5">
                <Sparkles size={14} /> {seeding ? 'Seeding…' : 'Load Demo Repos'}
              </button>
              <button onClick={() => setShowAdd(s => !s)} className="btn-primary text-sm flex items-center gap-1.5">
                <Plus size={14} /> Add Repository
              </button>
            </div>
          }
        />

        {/* Add Repository Panel (Real GitHub OAuth / PAT + Repository Picker + Manual Fallback) */}
        {showAdd && (
          <div className="card p-5 mb-6 border-blue-200 bg-[#EFF6FF]/40 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#1E293B]">Connect a Real GitHub Repository</h2>
                <p className="text-xs text-[#64748B]">
                  {user?.github_connected
                    ? `Signed in to GitHub as @${user.github_username}. Select a repository you own or collaborate on.`
                    : 'Authorize Triage via GitHub OAuth or a scoped Personal Access Token (read-only repo/actions access).'}
                </p>
              </div>
              <button onClick={() => setShowAdd(false)} className="text-xs font-medium text-[#64748B] hover:text-[#1E293B]">
                Close
              </button>
            </div>

            {!user?.github_connected ? (
              <div className="grid md:grid-cols-2 gap-4">
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
                  <p className="text-xs font-semibold text-[#1E293B] flex items-center gap-1.5">
                    <GitBranch size={14} className="text-[#2563EB]" /> Option 1: GitHub OAuth
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Authorize using your GitHub OAuth App (requires <code className="bg-slate-100 px-1 rounded">GITHUB_CLIENT_ID</code> in backend env).
                  </p>
                  <button onClick={handleGitHubOAuth} className="btn-secondary text-xs py-2 px-3 flex items-center gap-1.5">
                    <GitBranch size={13} /> Authorize with GitHub OAuth
                  </button>
                </div>

                <form onSubmit={handleConnectPAT} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
                  <p className="text-xs font-semibold text-[#1E293B] flex items-center gap-1.5">
                    <KeyRound size={14} className="text-[#2563EB]" /> Option 2: Scoped Personal Access Token
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Stored encrypted server-side. Minimum scope: <code className="bg-slate-100 px-1 rounded">repo</code> (or <code className="bg-slate-100 px-1 rounded">public_repo</code> + <code className="bg-slate-100 px-1 rounded">actions:read</code>).
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      className="input text-xs font-mono"
                      placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                      value={patInput}
                      onChange={e => setPatInput(e.target.value)}
                      required
                    />
                    <button type="submit" disabled={connectingPat} className="btn-primary text-xs px-3 shrink-0">
                      {connectingPat ? 'Connecting…' : 'Connect'}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="relative flex-1 max-w-sm">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      className="input pl-8 text-xs"
                      placeholder="Filter your GitHub repositories…"
                      value={remoteSearch}
                      onChange={e => setRemoteSearch(e.target.value)}
                    />
                  </div>
                  <button onClick={loadRemoteRepos} disabled={remoteLoading} className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5">
                    <RefreshCw size={12} className={remoteLoading ? 'animate-spin' : ''} /> Refresh List
                  </button>
                </div>

                {remoteLoading && <LoadingState message="Fetching your GitHub repositories…" />}
                {remoteError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-center justify-between gap-2">
                    <span>{remoteError}</span>
                    <button onClick={() => navigate('/settings')} className="underline font-medium shrink-0">Reconnect in Settings</button>
                  </div>
                )}

                {!remoteLoading && !remoteError && filteredRemoteRepos.length === 0 && (
                  <p className="text-xs text-[#64748B] py-4 text-center">No matching GitHub repositories found.</p>
                )}

                {!remoteLoading && !remoteError && filteredRemoteRepos.length > 0 && (
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg">
                    {filteredRemoteRepos.map(remote => {
                      const alreadyAdded = connectedNames.has(remote.full_name.toLowerCase())
                      return (
                        <div key={remote.github_repo_id} className="p-3 flex items-center justify-between gap-4 hover:bg-[#F8FAFC]">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-semibold text-[#1E293B]">{remote.full_name}</span>
                              <span className="badge-gray text-[10px]">
                                {remote.private ? <><Lock size={10} /> Private</> : <><Globe size={10} /> Public</>}
                              </span>
                              <code className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-[#64748B]">{remote.default_branch}</code>
                            </div>
                            {remote.description && (
                              <p className="text-xs text-[#64748B] mt-0.5 truncate">{remote.description}</p>
                            )}
                          </div>
                          {alreadyAdded ? (
                            <span className="badge-success shrink-0">Connected</span>
                          ) : (
                            <button
                              onClick={() => handleConnectRemoteRepo(remote)}
                              disabled={connectingFullName === remote.full_name}
                              className="btn-primary text-xs py-1.5 px-3 shrink-0 flex items-center gap-1"
                            >
                              {connectingFullName === remote.full_name && <Loader2 size={12} className="animate-spin" />}
                              Connect
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Manual Owner/Name Fallback */}
            <form onSubmit={handleConnect} className="pt-2 border-t border-blue-200/70 grid md:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">Or add manually — Owner</label>
                <input className="input text-xs" placeholder="octocat" value={form.owner}
                  onChange={e => setForm(f => ({ ...f, owner: e.target.value }))} required />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">Repository Name</label>
                <input className="input text-xs" placeholder="hello-world" value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">Default Branch</label>
                <input className="input text-xs" placeholder="main" value={form.default_branch}
                  onChange={e => setForm(f => ({ ...f, default_branch: e.target.value }))} />
              </div>
              <button type="submit" disabled={submitting} className="btn-secondary text-xs py-2">
                {submitting ? 'Adding…' : 'Add Manually'}
              </button>
            </form>
          </div>
        )}

        {/* Search & Filter */}
        <div className="card p-3.5 mb-6 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-8 text-sm"
              placeholder="Search connected repositories…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <select className="input sm:w-44 text-sm" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All modes</option>
            <option value="live">Live GitHub</option>
            <option value="demo">Demo Mode</option>
          </select>
        </div>

        {simulatingRepo && (
          <div className="card p-5 mb-6 border-blue-200 bg-[#EFF6FF]/30">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-[#1E293B]">
                Simulate Failed Workflow Run — {simulatingRepo.full_name}
              </h3>
              <button onClick={() => setSimulatingRepo(null)} className="text-xs font-medium text-[#64748B] hover:text-[#1E293B]">Close</button>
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
                placeholder="Optional custom CI log text (leave blank to use realistic Python/Pytest failure log)…"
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

        {!loading && !err && filteredRepos.length === 0 && (
          <EmptyState
            icon={GitBranch}
            title="No connected repositories yet"
            body="Click Add Repository to connect a real GitHub repository or load Demo Mode sample repositories."
            action={
              <div className="flex items-center gap-2">
                <button onClick={() => setShowAdd(true)} className="btn-primary text-sm">Add Real Repository</button>
                <button onClick={handleSeedDemo} className="btn-secondary text-sm">Load Demo Repos</button>
              </div>
            }
          />
        )}

        {!loading && !err && filteredRepos.length > 0 && (
          <div className="grid md:grid-cols-2 gap-4">
            {filteredRepos.map(repo => {
              const passCount = Math.max(0, repo.run_count - repo.failed_count)
              const successRate = repo.run_count > 0 ? Math.round((passCount / repo.run_count) * 100) : 100
              return (
                <div key={repo.id} className="card p-5 flex flex-col justify-between gap-4 hover:border-blue-200 transition-colors">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-[#1E293B]">{repo.full_name}</h3>
                          {repo.is_demo ? <span className="badge-demo">Demo Mode</span> : <span className="badge-info">Live GitHub</span>}
                        </div>
                        {repo.description && (
                          <p className="text-xs text-[#64748B] mt-1 line-clamp-2">{repo.description}</p>
                        )}
                        <p className="text-xs text-[#64748B] mt-1.5">
                          Owner: <span className="text-[#1E293B] font-medium">{repo.owner}</span> · Default branch:{' '}
                          <code className="bg-slate-100 px-1.5 py-0.5 rounded text-[#1E293B]">{repo.default_branch}</code>
                        </p>
                      </div>
                      <button
                        onClick={() => handleToggleSelect(repo)}
                        className={`badge cursor-pointer shrink-0 ${repo.is_selected ? 'badge-success' : 'badge-gray'}`}
                      >
                        {repo.is_selected ? <><CheckCircle size={11} /> Active</> : <><XCircle size={11} /> Paused</>}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-4 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-center">
                      <div>
                        <p className="text-[11px] text-[#64748B]">Total Runs</p>
                        <p className="text-sm font-bold text-[#1E293B]">{repo.run_count}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#64748B]">Success Rate</p>
                        <p className="text-sm font-bold text-[#16A34A]">{successRate}%</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#64748B]">Failed</p>
                        <p className="text-sm font-bold text-[#DC2626]">{repo.failed_count}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E2E8F0] flex-wrap">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => navigate(`/workflows?repository_id=${repo.id}`)}
                        className="btn-secondary text-xs py-1.5 px-3"
                      >
                        View Workflows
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
                      onClick={() => setConfirmDisconnect(repo)}
                      className="btn-ghost text-xs text-[#DC2626] hover:bg-red-50 py-1.5 px-2.5 flex items-center gap-1"
                    >
                      <Trash2 size={13} /> Disconnect
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <ConfirmDialog
          open={Boolean(confirmDisconnect)}
          title="Disconnect repository?"
          message={`This will remove ${confirmDisconnect?.full_name} and its local investigation history from your Triage workspace.`}
          confirmLabel="Disconnect"
          onConfirm={handleDisconnect}
          onCancel={() => setConfirmDisconnect(null)}
        />
      </PageShell>
    </AppLayout>
  )
}
