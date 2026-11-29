import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Zap, Eye, EyeOff, Loader2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { authApi, getAxiosErrorMessage } from '../services/api'

export default function RegisterPage() {
  const { login } = useAuth()
  const { success, error: toastError } = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' })
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Partial<typeof form>>({})

  const validate = () => {
    const errs: Partial<typeof form> = {}
    if (!form.name.trim() || form.name.trim().length < 2) errs.name = 'Name must be at least 2 characters'
    if (!form.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) errs.email = 'Enter a valid email address'
    if (form.password.length < 8) errs.password = 'Password must be at least 8 characters'
    if (form.password !== form.confirmPassword) errs.confirmPassword = 'Passwords do not match'
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validate()) return
    try {
      setLoading(true)
      await authApi.register({ name: form.name.trim(), email: form.email.trim(), password: form.password, seed_demo: true })
      success('Account created! Preparing your demo workspace…')
      await login(form.email.trim(), form.password)
      navigate('/dashboard')
    } catch (e) {
      toastError(getAxiosErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#EFF6FF] blur-3xl opacity-80" />

      <div className="w-full max-w-sm relative z-10">
        <div className="text-center mb-7">
          <Link to="/" className="inline-flex items-center justify-center w-11 h-11 bg-[#2563EB] rounded-xl mb-3 shadow-sm">
            <Zap size={22} className="text-white" />
          </Link>
          <h1 className="text-xl font-bold text-[#1E293B]">Create your account</h1>
          <p className="text-sm text-[#64748B] mt-1">Start investigating CI failures today</p>
        </div>

        <div className="card p-6 shadow-sm">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="name" className="block text-xs font-medium text-[#1E293B] mb-1.5">Full name</label>
              <input
                id="name"
                className={`input text-sm ${fieldErrors.name ? 'border-red-400 focus:ring-red-200' : ''}`}
                type="text"
                placeholder="Priya Sharma"
                value={form.name}
                onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setFieldErrors(fe => ({ ...fe, name: undefined })) }}
              />
              {fieldErrors.name && <p className="text-xs text-[#DC2626] mt-1">{fieldErrors.name}</p>}
            </div>

            <div>
              <label htmlFor="email" className="block text-xs font-medium text-[#1E293B] mb-1.5">Email address</label>
              <input
                id="email"
                className={`input text-sm ${fieldErrors.email ? 'border-red-400 focus:ring-red-200' : ''}`}
                type="email"
                placeholder="you@company.com"
                value={form.email}
                onChange={e => { setForm(f => ({ ...f, email: e.target.value })); setFieldErrors(fe => ({ ...fe, email: undefined })) }}
              />
              {fieldErrors.email && <p className="text-xs text-[#DC2626] mt-1">{fieldErrors.email}</p>}
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-[#1E293B] mb-1.5">Password</label>
              <div className="relative">
                <input
                  id="password"
                  className={`input text-sm pr-9 ${fieldErrors.password ? 'border-red-400 focus:ring-red-200' : ''}`}
                  type={showPass ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  value={form.password}
                  onChange={e => { setForm(f => ({ ...f, password: e.target.value })); setFieldErrors(fe => ({ ...fe, password: undefined })) }}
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
              {fieldErrors.password && <p className="text-xs text-[#DC2626] mt-1">{fieldErrors.password}</p>}
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-xs font-medium text-[#1E293B] mb-1.5">Confirm password</label>
              <input
                id="confirmPassword"
                className={`input text-sm ${fieldErrors.confirmPassword ? 'border-red-400 focus:ring-red-200' : ''}`}
                type={showPass ? 'text' : 'password'}
                placeholder="••••••••"
                value={form.confirmPassword}
                onChange={e => { setForm(f => ({ ...f, confirmPassword: e.target.value })); setFieldErrors(fe => ({ ...fe, confirmPassword: undefined })) }}
              />
              {fieldErrors.confirmPassword && <p className="text-xs text-[#DC2626] mt-1">{fieldErrors.confirmPassword}</p>}
            </div>

            <button type="submit" className="btn-primary w-full flex items-center justify-center gap-2 text-sm" disabled={loading}>
              {loading && <Loader2 size={15} className="animate-spin" />}
              {loading ? 'Creating account…' : 'Create Account'}
            </button>
          </form>
          <p className="text-center text-xs text-[#64748B] mt-4">
            A demo workspace with sample CI data will be prepared automatically.
          </p>
        </div>

        <p className="text-center text-sm text-[#64748B] mt-5">
          Already have an account?{' '}
          <Link to="/login" className="text-[#2563EB] hover:underline font-medium">Sign in</Link>
        </p>
      </div>
    </div>
  )
}
