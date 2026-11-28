import React, { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, GitBranch, Play, AlertTriangle, Shuffle, GitCommit,
  Brain, FileText, BarChart2, Settings, LogOut, ChevronLeft, ChevronRight,
  Zap, AlertCircle
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { getAxiosErrorMessage } from '../services/api'

const NAV_ITEMS = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/repositories', icon: GitBranch, label: 'Repositories' },
  { to: '/workflows', icon: Play, label: 'Workflow Runs' },
  { to: '/errors', icon: AlertTriangle, label: 'Error Groups' },
  { to: '/flaky-tests', icon: Shuffle, label: 'Flaky Tests' },
  { to: '/commits', icon: GitCommit, label: 'Commit Analysis' },
  { to: '/investigations', icon: Brain, label: 'AI Investigations' },
  { to: '/pr-reports', icon: FileText, label: 'PR Reports' },
  { to: '/feedback', icon: BarChart2, label: 'Feedback & Analytics' },
  { to: '/settings', icon: Settings, label: 'Settings' },
]

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth()
  const { error } = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const handleLogout = async () => {
    try {
      setLoggingOut(true)
      await logout()
      navigate('/login')
    } catch (e) {
      error(getAxiosErrorMessage(e))
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="flex h-screen overflow-hidden bg-navy-950">
      {/* Sidebar */}
      <aside className={`flex flex-col bg-navy-900 border-r border-slate-700/50 transition-all duration-200 ${collapsed ? 'w-14' : 'w-56'}`}>
        {/* Logo */}
        <div className={`flex items-center gap-3 px-4 py-4 border-b border-slate-700/50 ${collapsed ? 'justify-center' : ''}`}>
          <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center shrink-0">
            <Zap size={16} className="text-white" />
          </div>
          {!collapsed && (
            <div>
              <span className="text-sm font-bold text-slate-100">Triage</span>
              <span className="block text-[10px] text-slate-500 leading-none">CI Investigator</span>
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {NAV_ITEMS.map(({ to, icon: Icon, label }) => {
            const active = location.pathname.startsWith(to)
            return (
              <Link
                key={to}
                to={to}
                title={collapsed ? label : undefined}
                className={`nav-link ${active ? 'active' : ''} ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon size={16} className="shrink-0" />
                {!collapsed && <span>{label}</span>}
              </Link>
            )
          })}
        </nav>

        {/* User + collapse */}
        <div className="border-t border-slate-700/50 p-2 space-y-1">
          {!collapsed && user && (
            <div className="px-3 py-2">
              <p className="text-xs font-medium text-slate-200 truncate">{user.name}</p>
              <p className="text-[10px] text-slate-500 truncate">{user.email}</p>
            </div>
          )}
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            title="Log out"
            className={`nav-link w-full text-red-400 hover:text-red-300 hover:bg-red-500/10 ${collapsed ? 'justify-center px-2' : ''}`}
          >
            <LogOut size={16} className="shrink-0" />
            {!collapsed && <span>{loggingOut ? 'Logging out…' : 'Log out'}</span>}
          </button>
          <button
            onClick={() => setCollapsed(c => !c)}
            className={`nav-link w-full ${collapsed ? 'justify-center px-2' : ''}`}
            title={collapsed ? 'Expand' : 'Collapse'}
          >
            {collapsed ? <ChevronRight size={16} /> : <><ChevronLeft size={16} /><span>Collapse</span></>}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto">
        {children}
      </main>
    </div>
  )
}

// Reusable UI primitives
export function PageHeader({ title, subtitle, action }: {
  title: string; subtitle?: string; action?: React.ReactNode
}) {
  return (
    <div className="flex items-start justify-between mb-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">{title}</h1>
        {subtitle && <p className="text-sm text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  )
}

export function PageShell({ children }: { children: React.ReactNode }) {
  return <div className="p-6 max-w-7xl mx-auto">{children}</div>
}

export function LoadingState({ message = 'Loading…' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <div className="w-7 h-7 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      <span className="text-sm text-slate-400">{message}</span>
    </div>
  )
}

export function EmptyState({ icon: Icon = AlertCircle, title, body, action }: {
  icon?: React.ElementType; title: string; body?: string; action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
      <div className="w-12 h-12 bg-slate-700/50 rounded-full flex items-center justify-center">
        <Icon size={22} className="text-slate-500" />
      </div>
      <div>
        <p className="text-sm font-medium text-slate-300">{title}</p>
        {body && <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">{body}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  )
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <AlertCircle className="text-red-400" size={28} />
      <p className="text-sm text-red-400">{message}</p>
    </div>
  )
}

export function DemoBadge() {
  return <span className="badge-demo ml-2">Demo</span>
}
