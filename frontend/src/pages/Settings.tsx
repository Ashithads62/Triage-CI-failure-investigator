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
        preferred_theme: 'light',
        flaky_min_runs: Number(flakyMinRuns),
      })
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
          <div className="card p-6">
            <h2 className="text-sm font-semibold text-[#1E293B] mb-4">Profile & Analysis Preferences</h2>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#1E293B] mb-1">Full Name</label>
                <input className="input text-sm" value={name} onChange={e => setName(e.target.value)} required />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E293B] mb-1">Flaky Test Minimum History Runs</label>
                <input className="input text-sm" type="number" min={2} max={20} value={flakyMinRuns}
                  onChange={e => setFlakyMinRuns(Number(e.target.value))} />
              </div>
              <button type="submit" disabled={savingProfile} className="btn-primary text-sm flex items-center gap-2">
                {savingProfile && <Loader2 size={14} className="animate-spin" />}
                Save Preferences
              </button>
            </form>
          </div>

          <div className="card p-6">
            <h2 className="text-sm font-semibold text-[#1E293B] mb-4 flex items-center gap-2">
              <Shield size={15} className="text-[#2563EB]" /> Security & Password
            </h2>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#1E293B] mb-1">Current Password</label>
                <input className="input text-sm" type="password" value={pwForm.current_password}
                  onChange={e => setPwForm(f => ({ ...f, current_password: e.target.value }))} required />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E293B] mb-1">New Password (min 8 chars)</label>
                <input className="input text-sm" type="password" value={pwForm.new_password}
                  onChange={e => setPwForm(f => ({ ...f, new_password: e.target.value }))} required />
              </div>
              <button type="submit" disabled={savingPw} className="btn-secondary text-sm">
                {savingPw ? 'Updating…' : 'Update Password'}
              </button>
            </form>
          </div>

          <div className="card p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#1E293B] flex items-center gap-2">
              <GitBranch size={15} className="text-[#16A34A]" /> GitHub Integration
            </h2>
            {user?.github_connected ? (
              <div className="space-y-3">
                <p className="text-xs text-[#16A34A] font-medium">
                  Connected as <strong>@{user.github_username}</strong> (token encrypted at rest).
                </p>
                <button onClick={handleDisconnectGitHub} className="btn-danger text-xs">Disconnect GitHub</button>
              </div>
            ) : (
              <form onSubmit={handleConnectPAT} className="space-y-3">
                <p className="text-xs text-[#64748B]">
                  Connect using a scoped GitHub Personal Access Token (<code className="bg-slate-100 px-1 rounded">repo</code> scope) or configure GitHub OAuth in backend env.
                </p>
                <input className="input text-xs font-mono" type="password" placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                  value={pat} onChange={e => setPat(e.target.value)} />
                <button type="submit" disabled={connectingPat} className="btn-primary text-xs">
                  {connectingPat ? 'Verifying…' : 'Save GitHub Token'}
                </button>
              </form>
            )}
          </div>

          <div className="card p-6">
            <h2 className="text-sm font-semibold text-[#1E293B] mb-4 flex items-center gap-2">
              <Brain size={15} className="text-[#7C3AED]" /> AI & Infrastructure Status
            </h2>
            {loadingStatus ? <LoadingState message="Checking status…" /> : status && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[#64748B]">AI Provider</span>
                  <span className={status.gemini_configured ? 'badge-success' : 'badge-warning'}>
                    {status.gemini_configured ? `Gemini (${status.gemini_model})` : 'Rule-Based Fallback'}
                  </span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[#64748B] flex items-center gap-1.5"><Server size={12} /> Background Queue</span>
                  <span className={status.redis_connected ? 'badge-success' : 'badge-info'}>
                    {status.redis_connected ? 'Redis + RQ Connected' : 'Inline Fallback Mode'}
                  </span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[#64748B]">Webhook Signature Secret</span>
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
