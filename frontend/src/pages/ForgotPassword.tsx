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
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-7">
          <div className="w-11 h-11 bg-[#2563EB] rounded-xl flex items-center justify-center mx-auto mb-3 shadow-sm">
            <Zap size={22} className="text-white" />
          </div>
          <h1 className="text-xl font-bold text-[#1E293B]">Reset your password</h1>
          <p className="text-sm text-[#64748B] mt-1">Enter your account email to receive reset instructions</p>
        </div>

        <div className="card p-6 space-y-4 shadow-sm">
          {submitted ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 text-[#16A34A] bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                <CheckCircle size={18} className="shrink-0 mt-0.5" />
                <p className="text-xs leading-relaxed">
                  If an account exists for <strong>{email}</strong>, password reset instructions have been generated.
                </p>
              </div>
              {devToken && (
                <div className="bg-[#EFF6FF] border border-blue-200 rounded-lg p-3 space-y-2">
                  <p className="text-[11px] text-[#2563EB] font-medium">Development Mode Reset Token:</p>
                  <code className="block text-[11px] font-mono text-[#1E293B] break-all">{devToken}</code>
                  <Link to={`/reset-password?token=${encodeURIComponent(devToken)}`} className="btn-primary block text-center text-xs py-1.5">
                    Continue to Reset Password
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#1E293B] mb-1.5">Email address</label>
                <input
                  className="input text-sm"
                  type="email"
                  placeholder="you@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                />
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2 text-sm">
                {loading && <Loader2 size={15} className="animate-spin" />}
                {loading ? 'Sending…' : 'Send reset link'}
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-sm text-[#64748B] mt-5">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-[#2563EB] hover:underline font-medium">
            <ArrowLeft size={14} /> Back to login
          </Link>
        </p>
      </div>
    </div>
  )
}
