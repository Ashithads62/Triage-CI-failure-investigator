import { useEffect, useState } from 'react'
import { Shield, GitBranch, Brain, Server, Loader2 } from 'lucide-react'
import { AppLayout, PageShell, PageHeader, LoadingState } from '../layouts/AppLayout'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { authApi, analyticsApi, githubApi, getAxiosErrorMessage } from '../services/api'

interface SystemStatus {
  ai_provider: string
  gemini_configured: boolean
  gemini_model: string
  github_oauth_configured: boolean
  github_webhook_secret_configured: boolean
  github_user_connected: boolean
  github_username?: string
  redis_connected: boolean
  queue_mode: string
  flaky_min_runs: number
}

export default function SettingsPage() {
  const { user, refresh } = useAuth()
  const { success, error: toastError } = useToast()

  const [name, setName] = useState(user?.name || '')
  const [theme, setTheme] = useState(user?.preferred_theme || 'dark')
  const [flakyMinRuns, setFlakyMinRuns] = useState(user?.flaky_min_runs || 3)
  const [savingProfile, setSavingProfile] = useState(false)

  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' })
  const [savingPw, setSavingPw] = useState(false)

  const [pat, setPat] = useState('')
  const [connectingPat, setConnectingPat] = useState(false)
  const [status, setStatus] = useState<SystemStatus | null>(null)
  const [loadingStatus, setLoadingStatus] = useState(true)

  const loadStatus = async () => {
    try {
      setLoadingStatus(true)
      const { data } = await analyticsApi.systemStatus()
      setStatus(data)
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setLoadingStatus(false)
    }
  }

  useEffect(() => {
    if (user) {
      setName(user.name)
      setTheme(user.preferred_theme)
      setFlakyMinRuns(user.flaky_min_runs)
    }
    loadStatus()
  }, [user])

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setSavingProfile(true)
      await authApi.updateProfile({
        name: name.trim(),
        preferred_theme: theme,
        flaky_min_runs: Number(flakyMinRuns),
      })
      document.documentElement.classList.toggle('dark', theme === 'dark')
      await refresh()
      await loadStatus()
      success('Profile & preferences saved.')
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSavingProfile(false)
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setSavingPw(true)
      await authApi.changePassword(pwForm)
      setPwForm({ current_password: '', new_password: '' })
      success('Password updated successfully.')
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setSavingPw(false)
    }
  }

  const handleConnectPAT = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pat.trim()) return
    try {
      setConnectingPat(true)
      const { data } = await githubApi.connectPAT(pat.trim())
      setPat('')
      await refresh()
      await loadStatus()
      success(data.message || 'GitHub connected.')
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setConnectingPat(false)
    }
  }

  const handleDisconnectGitHub = async () => {
    try {
      await githubApi.disconnect()
      await refresh()
      await loadStatus()
      success('GitHub credentials disconnected.')
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    }
  }

  return (
    <AppLayout>
      <PageShell>
        <PageHeader title="Settings" subtitle="Manage profile, GitHub integration, AI provider status, and security" />

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Profile & Analysis Preferences */}
          <div className="card p-6">
            <h2 className="text-sm font-semibold text-slate-100 mb-4">Profile & Analysis Preferences</h2>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Full Name</label>
                <input className="input text-sm" value={name} onChange={e => setName(e.target.value)} required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Theme</label>
                  <select className="input text-sm" value={theme} onChange={e => setTheme(e.target.value)}>
                    <option value="dark">Dark (Navy)</option>
                    <option value="light">Light</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Flaky Min History Runs</label>
                  <input className="input text-sm" type="number" min={2} max={20} value={flakyMinRuns}
                    onChange={e => setFlakyMinRuns(Number(e.target.value))} />
                </div>
              </div>
              <button type="submit" disabled={savingProfile} className="btn-primary text-sm flex items-center gap-2">
                {savingProfile && <Loader2 size={14} className="animate-spin" />}
                Save Preferences
              </button>
            </form>
          </div>

          {/* Security / Password */}
          <div className="card p-6">
            <h2 className="text-sm font-semibold text-slate-100 mb-4 flex items-center gap-2">
              <Shield size={15} className="text-blue-400" /> Security & Password
            </h2>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Current Password</label>
                <input className="input text-sm" type="password" value={pwForm.current_password}
                  onChange={e => setPwForm(f => ({ ...f, current_password: e.target.value }))} required />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">New Password (min 8 chars)</label>
                <input className="input text-sm" type="password" value={pwForm.new_password}
                  onChange={e => setPwForm(f => ({ ...f, new_password: e.target.value }))} required />
              </div>
              <button type="submit" disabled={savingPw} className="btn-secondary text-sm">
                {savingPw ? 'Updating…' : 'Update Password'}
              </button>
            </form>
          </div>

          {/* GitHub Integration */}
          <div className="card p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <GitBranch size={15} className="text-emerald-400" /> GitHub Integration
            </h2>
            {user?.github_connected ? (
              <div className="space-y-3">
                <p className="text-xs text-emerald-400">
                  Connected as <strong>@{user.github_username}</strong> (token encrypted at rest).
                </p>
                <button onClick={handleDisconnectGitHub} className="btn-danger text-xs">Disconnect GitHub</button>
              </div>
            ) : (
              <form onSubmit={handleConnectPAT} className="space-y-3">
                <p className="text-xs text-slate-400">
                  Connect using a scoped GitHub Personal Access Token (<code>repo</code> scope) or configure GitHub OAuth in backend env.
                </p>
                <input className="input text-xs font-mono" type="password" placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                  value={pat} onChange={e => setPat(e.target.value)} />
                <button type="submit" disabled={connectingPat} className="btn-primary text-xs">
                  {connectingPat ? 'Verifying…' : 'Save GitHub Token'}
                </button>
              </form>
            )}
          </div>

          {/* AI Provider & Queue Status */}
          <div className="card p-6">
            <h2 className="text-sm font-semibold text-slate-100 mb-4 flex items-center gap-2">
              <Brain size={15} className="text-purple-400" /> AI & Infrastructure Status
            </h2>
            {loadingStatus ? <LoadingState message="Checking status…" /> : status && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded bg-navy-800/50">
                  <span className="text-slate-400">AI Provider</span>
                  <span className={status.gemini_configured ? 'badge-success' : 'badge-warning'}>
                    {status.gemini_configured ? `Gemini (${status.gemini_model})` : 'Rule-Based Fallback'}
                  </span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded bg-navy-800/50">
                  <span className="text-slate-400 flex items-center gap-1.5"><Server size={12} /> Background Queue</span>
                  <span className={status.redis_connected ? 'badge-success' : 'badge-info'}>
                    {status.redis_connected ? 'Redis + RQ Connected' : 'Inline Fallback Mode'}
                  </span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded bg-navy-800/50">
                  <span className="text-slate-400">Webhook Signature Secret</span>
                  <span className={status.github_webhook_secret_configured ? 'badge-success' : 'badge-gray'}>
                    {status.github_webhook_secret_configured ? 'Configured' : 'Not Set'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </PageShell>
    </AppLayout>
  )
}
