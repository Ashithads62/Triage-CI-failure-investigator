import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Zap, Loader2, ArrowLeft, CheckCircle } from 'lucide-react'
import { authApi, getAxiosErrorMessage } from '../services/api'
import { useToast } from '../contexts/ToastContext'

export default function ForgotPasswordPage() {
  const { error: toastError } = useToast()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [devToken, setDevToken] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    try {
      setLoading(true)
      const { data } = await authApi.forgotPassword(email.trim())
      setSubmitted(true)
      if (data.dev_reset_token) setDevToken(data.dev_reset_token)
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
          <h1 className="text-xl font-bold text-slate-100">Reset your password</h1>
          <p className="text-sm text-slate-400 mt-1">Enter your account email to receive reset instructions</p>
        </div>

        <div className="card p-6 space-y-4">
          {submitted ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3">
                <CheckCircle size={18} className="shrink-0 mt-0.5" />
                <p className="text-xs leading-relaxed">
                  If an account exists for <strong>{email}</strong>, password reset instructions have been generated.
                </p>
              </div>
              {devToken && (
                <div className="bg-navy-800 border border-slate-700 rounded-lg p-3 space-y-2">
                  <p className="text-[11px] text-amber-400 font-medium">Development Mode Reset Token (SMTP not configured):</p>
                  <code className="block text-[11px] font-mono text-slate-300 break-all">{devToken}</code>
                  <Link to={`/reset-password?token=${encodeURIComponent(devToken)}`} className="btn-primary block text-center text-xs py-1.5">
                    Continue to Reset Password
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email</label>
                <input
                  className="input"
                  type="email"
                  placeholder="you@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                />
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2">
                {loading && <Loader2 size={15} className="animate-spin" />}
                {loading ? 'Sending…' : 'Send reset link'}
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-sm text-slate-400 mt-5">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300">
            <ArrowLeft size={14} /> Back to login
          </Link>
        </p>
      </div>
    </div>
  )
}
