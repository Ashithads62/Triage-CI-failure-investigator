import { Link, useNavigate } from 'react-router-dom'
import { Zap, Shield, GitBranch, Brain, ArrowRight, CheckCircle, AlertTriangle, Shuffle, GitCommit, FileText, BarChart2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { getAxiosErrorMessage } from '../services/api'

const FEATURES = [
  { icon: AlertTriangle, color: 'text-[#D97706] bg-amber-50 border-amber-200', title: 'Intelligent Error Grouping', desc: 'Normalize dynamic log tokens and cluster recurring CI errors across workflow runs.' },
  { icon: Shuffle, color: 'text-[#7C3AED] bg-purple-50 border-purple-200', title: 'Flaky Test Detection', desc: 'Score tests that alternate between pass and fail using historical execution trends.' },
  { icon: GitCommit, color: 'text-[#2563EB] bg-[#EFF6FF] border-blue-200', title: 'Suspect Commit Ranking', desc: 'Correlate commits with failures via timing windows and stack-trace file overlap.' },
  { icon: Brain, color: 'text-[#7C3AED] bg-purple-50 border-purple-200', title: 'AI Root-Cause Diagnosis', desc: 'Generate evidence-grounded explanations with Gemini AI and deterministic fallback.' },
  { icon: FileText, color: 'text-[#2563EB] bg-[#EFF6FF] border-blue-200', title: 'Automatic PR Reports', desc: 'Publish structured Markdown investigation summaries directly to GitHub pull requests.' },
  { icon: BarChart2, color: 'text-[#16A34A] bg-emerald-50 border-emerald-200', title: 'Feedback Analytics', desc: 'Collect developer helpfulness ratings and track investigation quality over time.' },
]

const STEPS = [
  'Connect a GitHub repository',
  'Failed workflow triggers analysis',
  'Errors fingerprinted & grouped',
  'Flaky tests detected',
  'Suspect commits ranked',
  'AI root-cause generated',
  'PR report published',
  'Developer feedback collected',
]

export default function LandingPage() {
  const { user, demoLogin } = useAuth()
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
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B]">
      {/* Header */}
      <header className="bg-white/90 border-b border-[#E2E8F0] backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-[#2563EB] rounded-lg flex items-center justify-center shadow-sm">
              <Zap size={16} className="text-white" />
            </div>
            <span className="font-bold text-[#1E293B] tracking-tight">Triage</span>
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
      <section className="bg-white border-b border-[#E2E8F0]">
        <div className="max-w-5xl mx-auto px-6 pt-16 pb-16 text-center">
          <div className="inline-flex items-center gap-2 bg-[#EFF6FF] border border-blue-200 rounded-full px-3.5 py-1 mb-6">
            <span className="text-xs font-semibold text-[#2563EB]">AI-Powered</span>
            <span className="text-xs text-[#64748B]">GitHub Actions CI Failure Investigator</span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#1E293B] leading-tight mb-5">
            Turn CI Failures Into<br />
            <span className="text-[#2563EB]">Actionable Insights</span>
          </h1>
          <p className="text-base sm:text-lg text-[#64748B] max-w-2xl mx-auto leading-relaxed mb-8">
            Triage automatically investigates failed GitHub Actions pipelines — grouping errors,
            detecting flaky tests, ranking suspect commits, and generating evidence-backed AI root-cause reports.
          </p>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <Link to="/register" className="btn-primary flex items-center gap-2 px-6 py-2.5">
              Get started free <ArrowRight size={16} />
            </Link>
            <button onClick={handleDemoLogin} className="btn-secondary flex items-center gap-2 px-6 py-2.5">
              Try Demo Mode
            </button>
          </div>
          <p className="text-xs text-[#64748B] mt-4">No GitHub credentials required for Demo Mode</p>
        </div>
      </section>

      {/* Features */}
      <section className="max-w-6xl mx-auto px-6 py-16">
        <h2 className="text-2xl font-bold text-center mb-10 text-[#1E293B]">Six Core Capabilities</h2>
        <div className="grid md:grid-cols-3 gap-5">
          {FEATURES.map(({ icon: Icon, color, title, desc }) => (
            <div key={title} className="card p-5 hover:border-blue-200 hover:shadow-md transition-all">
              <div className={`w-9 h-9 rounded-lg border flex items-center justify-center mb-3.5 ${color}`}>
                <Icon size={18} />
              </div>
              <h3 className="font-semibold text-[#1E293B] mb-1.5 text-sm">{title}</h3>
              <p className="text-xs text-[#64748B] leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-6xl mx-auto px-6 pb-16">
        <h2 className="text-2xl font-bold text-center mb-8 text-[#1E293B]">End-to-End Investigation Pipeline</h2>
        <div className="card p-8">
          <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-5">
            {STEPS.map((step, i) => (
              <div key={step} className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-[#EFF6FF] border border-blue-200 flex items-center justify-center shrink-0 text-xs font-bold text-[#2563EB]">
                  {i + 1}
                </div>
                <span className="text-xs font-medium text-[#1E293B] leading-relaxed">{step}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Stack CTA */}
      <section className="max-w-6xl mx-auto px-6 pb-16">
        <div className="card p-8 flex flex-col md:flex-row items-center gap-8 bg-white">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-3">
              <Brain size={20} className="text-[#7C3AED]" />
              <h2 className="text-lg font-semibold text-[#1E293B]">Enterprise-Ready Architecture</h2>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                'React + TypeScript', 'FastAPI + Python', 'PostgreSQL + Neon',
                'Redis + RQ Workers', 'Gemini AI + Fallback', 'GitHub Actions',
                'Alembic Migrations', 'Render + Vercel',
              ].map(tech => (
                <div key={tech} className="flex items-center gap-2 text-xs text-[#64748B]">
                  <CheckCircle size={13} className="text-[#16A34A]" />
                  {tech}
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-3 w-full md:w-auto">
            <Link to="/register" className="btn-primary flex items-center justify-center gap-2 px-8 py-2.5">
              <Shield size={16} />
              Create Account
            </Link>
            <button onClick={handleDemoLogin} className="btn-secondary flex items-center justify-center gap-2 px-8 py-2.5">
              <GitBranch size={16} />
              Explore Demo
            </button>
          </div>
        </div>
      </section>

      <footer className="bg-white border-t border-[#E2E8F0] py-6">
        <div className="max-w-6xl mx-auto px-6 text-center text-xs text-[#64748B]">
          Triage — AI-Powered CI Failure Investigator · Built with React, FastAPI & Gemini AI
        </div>
      </footer>
    </div>
  )
}
