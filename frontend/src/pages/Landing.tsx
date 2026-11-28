import { Link, useNavigate } from 'react-router-dom'
import { Zap, Shield, GitBranch, Brain, ArrowRight, ChevronRight, CheckCircle } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { getAxiosErrorMessage } from '../services/api'

const FEATURES = [
  { icon: '🔍', title: 'Intelligent Error Grouping', desc: 'Fingerprint and cluster similar CI errors across all workflow runs automatically.' },
  { icon: '⚡', title: 'Flaky Test Detection', desc: 'Score tests that alternate between pass and fail using historical execution data.' },
  { icon: '🔎', title: 'Suspect Commit Ranking', desc: 'Correlate commits with failures using timing, file overlap, and module analysis.' },
  { icon: '🤖', title: 'AI Root-Cause Diagnosis', desc: 'Generate evidence-grounded explanations using Gemini with deterministic fallback.' },
  { icon: '📝', title: 'Automatic PR Reports', desc: 'Post structured investigation summaries to GitHub pull request comments.' },
  { icon: '📊', title: 'Feedback Analytics', desc: 'Track developer ratings and build continuous accuracy improvement loops.' },
]

const STEPS = [
  'Connect a GitHub repository',
  'Failed workflow triggers analysis',
  'Errors fingerprinted and grouped',
  'Flaky tests detected',
  'Suspect commits ranked',
  'AI root-cause generated',
  'PR report published',
  'Feedback collected',
]

export default function LandingPage() {
  const { user } = useAuth()
  const { demoLogin } = useAuth()
  const { error } = useToast()
  const navigate = useNavigate()

  const handleDemoLogin = async () => {
    try {
      await demoLogin()
      navigate('/dashboard')
    } catch (e) {
      error(getAxiosErrorMessage(e))
    }
  }

  return (
    <div className="min-h-screen bg-navy-950 text-slate-100">
      {/* Nav */}
      <header className="border-b border-slate-700/50 backdrop-blur-sm sticky top-0 z-10 bg-navy-950/80">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center">
              <Zap size={15} className="text-white" />
            </div>
            <span className="font-bold text-slate-100">Triage</span>
          </div>
          <div className="flex items-center gap-3">
            {user ? (
              <Link to="/dashboard" className="btn-primary text-sm py-1.5 flex items-center gap-1.5">
                Go to Dashboard <ArrowRight size={14} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-ghost text-sm">Log in</Link>
                <Link to="/register" className="btn-primary text-sm py-1.5">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-20 pb-16 text-center">
        <div className="inline-flex items-center gap-2 bg-blue-500/10 border border-blue-500/20 rounded-full px-4 py-1.5 mb-6">
          <span className="badge-info text-xs">AI-Powered</span>
          <span className="text-xs text-slate-400">GitHub Actions CI Failure Investigator</span>
        </div>
        <h1 className="text-5xl font-bold tracking-tight text-slate-100 leading-tight mb-5">
          Turn CI Failures Into<br />
          <span className="text-blue-400">Actionable Insights</span>
        </h1>
        <p className="text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed mb-8">
          Triage automatically investigates failed GitHub Actions pipelines — grouping errors,
          detecting flaky tests, ranking suspect commits, and generating AI-powered root-cause reports.
        </p>
        <div className="flex items-center justify-center gap-4 flex-wrap">
          <Link to="/register" className="btn-primary flex items-center gap-2 px-6 py-2.5">
            Get started free <ArrowRight size={16} />
          </Link>
          <button onClick={handleDemoLogin} className="btn-secondary flex items-center gap-2 px-6 py-2.5">
            Try Demo Mode
          </button>
        </div>
        <p className="text-xs text-slate-500 mt-4">No GitHub credentials required for Demo Mode</p>
      </section>

      {/* Features */}
      <section className="max-w-6xl mx-auto px-6 pb-16">
        <h2 className="text-2xl font-semibold text-center mb-10 text-slate-100">Six Core Features</h2>
        <div className="grid md:grid-cols-3 gap-4">
          {FEATURES.map(({ icon, title, desc }) => (
            <div key={title} className="card p-5 hover:border-slate-600/70 transition-colors">
              <div className="text-2xl mb-3">{icon}</div>
              <h3 className="font-semibold text-slate-100 mb-2 text-sm">{title}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-6xl mx-auto px-6 pb-16">
        <h2 className="text-2xl font-semibold text-center mb-10 text-slate-100">How It Works</h2>
        <div className="card p-8">
          <div className="grid md:grid-cols-4 gap-4">
            {STEPS.map((step, i) => (
              <div key={step} className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-blue-600/20 border border-blue-500/40 flex items-center justify-center shrink-0 text-xs font-bold text-blue-400">
                  {i + 1}
                </div>
                <span className="text-xs text-slate-300 leading-relaxed">{step}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tech stack */}
      <section className="max-w-6xl mx-auto px-6 pb-16">
        <div className="card p-8 flex flex-col md:flex-row items-center gap-8">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-3">
              <Brain size={20} className="text-purple-400" />
              <h2 className="text-lg font-semibold">Built with modern technologies</h2>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                'React + TypeScript', 'FastAPI + Python', 'PostgreSQL + Neon',
                'Redis + RQ', 'Gemini AI', 'GitHub Actions',
                'Alembic Migrations', 'Render + Vercel',
              ].map(tech => (
                <div key={tech} className="flex items-center gap-2 text-xs text-slate-400">
                  <CheckCircle size={12} className="text-emerald-500" />
                  {tech}
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-3 w-full md:w-auto">
            <Link to="/register" className="btn-primary flex items-center justify-center gap-2 px-8 py-3">
              <Shield size={16} />
              Create Account
            </Link>
            <button onClick={handleDemoLogin} className="btn-secondary flex items-center justify-center gap-2 px-8 py-3">
              <GitBranch size={16} />
              Explore Demo
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-700/50 py-6">
        <div className="max-w-6xl mx-auto px-6 text-center text-xs text-slate-500">
          Triage — AI-Powered CI Failure Investigator · Built with React, FastAPI & Gemini AI
        </div>
      </footer>
    </div>
  )
}
