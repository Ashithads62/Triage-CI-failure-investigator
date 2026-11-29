import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Zap, Eye, EyeOff, Loader2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { getAxiosErrorMessage } from '../services/api'

export default function LoginPage() {
  const { login, demoLogin } = useAuth()
  const { error: toastError } = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState({ email: '', password: '' })
  const [rememberMe, setRememberMe] = useState(true)
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [demoLoading, setDemoLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.email || !form.password) return
    try {
      setLoading(true)
      await login(form.email.trim(), form.password)
      navigate('/dashboard')
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  const handleDemo = async () => {
    try {
      setDemoLoading(true)
      await demoLogin()
      navigate('/dashboard')
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setDemoLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Subtle blue decorative accents */}
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#EFF6FF] blur-3xl opacity-80" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-blue-50 blur-3xl opacity-80" />

      <div className="w-full max-w-sm relative z-10">
        <div className="text-center mb-7">
          <Link to="/" className="inline-flex items-center justify-center w-11 h-11 bg-[#2563EB] rounded-xl mb-3 shadow-sm">
            <Zap size={22} className="text-white" />
          </Link>
          <h1 className="text-xl font-bold text-[#1E293B]">Welcome back to Triage</h1>
          <p className="text-sm text-[#64748B] mt-1">Sign in to investigate CI failures</p>
        </div>

        <div className="card p-6 space-y-4 shadow-sm">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#1E293B] mb-1.5">Email address</label>
              <input
                className="input text-sm"
                type="email"
                placeholder="you@company.com"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                required
                autoFocus
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#1E293B]">Password</label>
                <Link to="/forgot-password" className="text-xs font-medium text-[#2563EB] hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  className="input text-sm pr-9"
                  type={showPass ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={form.password}
                  onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass(s => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#64748B] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={e => setRememberMe(e.target.checked)}
                className="rounded border-[#E2E8F0] text-[#2563EB] focus:ring-[#2563EB]"
              />
              Remember me on this device
            </label>

            <button type="submit" className="btn-primary w-full flex items-center justify-center gap-2 text-sm" disabled={loading}>
              {loading && <Loader2 size={15} className="animate-spin" />}
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          <div className="relative flex items-center gap-3">
            <div className="flex-1 h-px bg-[#E2E8F0]" />
            <span className="text-xs text-[#64748B]">or</span>
            <div className="flex-1 h-px bg-[#E2E8F0]" />
          </div>

          <button
            onClick={handleDemo}
            disabled={demoLoading}
            className="btn-secondary w-full flex items-center justify-center gap-2 text-sm"
          >
            {demoLoading && <Loader2 size={15} className="animate-spin" />}
            Try Demo Mode
          </button>
          <p className="text-center text-xs text-[#64748B]">Pre-loaded with realistic CI failure data</p>
        </div>

        <p className="text-center text-sm text-[#64748B] mt-5">
          New to Triage?{' '}
          <Link to="/register" className="text-[#2563EB] hover:underline font-medium">Create Account</Link>
        </p>
      </div>
    </div>
  )
}
