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
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-7">
          <div className="w-11 h-11 bg-[#2563EB] rounded-xl flex items-center justify-center mx-auto mb-3 shadow-sm">
            <Zap size={22} className="text-white" />
          </div>
          <h1 className="text-xl font-bold text-[#1E293B]">Set new password</h1>
          <p className="text-sm text-[#64748B] mt-1">Enter your reset token and choose a strong password</p>
        </div>

        <div className="card p-6 shadow-sm">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1.5">Reset Token</label>
              <input className="input font-mono text-xs" value={token} onChange={e => setToken(e.target.value)} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1.5">New Password</label>
              <input className="input text-sm" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1.5">Confirm Password</label>
              <input className="input text-sm" type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2 text-sm">
              {loading && <Loader2 size={15} className="animate-spin" />}
              {loading ? 'Updating…' : 'Reset password'}
            </button>
          </form>
        </div>

        <p className="text-center text-sm text-[#64748B] mt-5">
          <Link to="/login" className="text-[#2563EB] hover:underline font-medium">Back to login</Link>
        </p>
      </div>
    </div>
  )
}
