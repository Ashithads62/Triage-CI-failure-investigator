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

  const Field = ({ id, label, type = 'text', placeholder, value, onChange, error }: {
    id: keyof typeof form; label: string; type?: string; placeholder: string;
    value: string; onChange: (v: string) => void; error?: string;
  }) => (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-slate-300 mb-1.5">{label}</label>
      <input
        id={id}
        className={`input ${error ? 'border-red-500/70 focus:ring-red-500/40' : ''}`}
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={e => { onChange(e.target.value); setFieldErrors(f => ({ ...f, [id]: undefined })) }}
      />
      {error && <p className="text-xs text-red-400 mt-1">{error}</p>}
    </div>
  )

  return (
    <div className="min-h-screen bg-navy-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-11 h-11 bg-blue-600 rounded-xl flex items-center justify-center mx-auto mb-3">
            <Zap size={22} className="text-white" />
          </div>
          <h1 className="text-xl font-bold text-slate-100">Create your account</h1>
          <p className="text-sm text-slate-400 mt-1">Start investigating CI failures today</p>
        </div>

        <div className="card p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Field id="name" label="Full name" placeholder="Priya Sharma" value={form.name}
              onChange={v => setForm(f => ({ ...f, name: v }))} error={fieldErrors.name} />
            <Field id="email" label="Email" type="email" placeholder="you@company.com" value={form.email}
              onChange={v => setForm(f => ({ ...f, email: v }))} error={fieldErrors.email} />
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
              <div className="relative">
                <input
                  className={`input pr-9 ${fieldErrors.password ? 'border-red-500/70' : ''}`}
                  type={showPass ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  value={form.password}
                  onChange={e => { setForm(f => ({ ...f, password: e.target.value })); setFieldErrors(f => ({ ...f, password: undefined })) }}
                />
                <button type="button" onClick={() => setShowPass(s => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {fieldErrors.password && <p className="text-xs text-red-400 mt-1">{fieldErrors.password}</p>}
            </div>
            <Field id="confirmPassword" label="Confirm password" type="password" placeholder="••••••••" value={form.confirmPassword}
              onChange={v => setForm(f => ({ ...f, confirmPassword: v }))} error={fieldErrors.confirmPassword} />

            <button type="submit" className="btn-primary w-full flex items-center justify-center gap-2" disabled={loading}>
              {loading && <Loader2 size={15} className="animate-spin" />}
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>
          <p className="text-center text-xs text-slate-500 mt-4">
            A demo workspace with sample CI data will be prepared automatically.
          </p>
        </div>

        <p className="text-center text-sm text-slate-400 mt-5">
          Already have an account?{' '}
          <Link to="/login" className="text-blue-400 hover:text-blue-300 font-medium">Sign in</Link>
        </p>
      </div>
    </div>
  )
}
