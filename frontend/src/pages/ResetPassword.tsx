import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Zap, Loader2 } from 'lucide-react'
import { authApi, getAxiosErrorMessage } from '../services/api'
import { useToast } from '../contexts/ToastContext'

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { success, error: toastError } = useToast()
  const [token, setToken] = useState(params.get('token') || '')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPassword.length < 8) {
      toastError('Password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      toastError('Passwords do not match.')
      return
    }
    try {
      setLoading(true)
      await authApi.resetPassword({ token: token.trim(), new_password: newPassword })
      success('Password reset successfully. Please sign in.')
      navigate('/login')
    } catch (err) {
      toastError(getAxiosErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-navy-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-11 h-11 bg-blue-600 rounded-xl flex items-center justify-center mx-auto mb-3">
            <Zap size={22} className="text-white" />
          </div>
          <h1 className="text-xl font-bold text-slate-100">Set new password</h1>
          <p className="text-sm text-slate-400 mt-1">Enter your reset token and choose a strong password</p>
        </div>

        <div className="card p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Reset Token</label>
              <input className="input font-mono text-xs" value={token} onChange={e => setToken(e.target.value)} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">New Password</label>
              <input className="input" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Confirm Password</label>
              <input className="input" type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2">
              {loading && <Loader2 size={15} className="animate-spin" />}
              {loading ? 'Updating…' : 'Reset password'}
            </button>
          </form>
        </div>

        <p className="text-center text-sm text-slate-400 mt-5">
          <Link to="/login" className="text-blue-400 hover:text-blue-300">Back to login</Link>
        </p>
      </div>
    </div>
  )
}
