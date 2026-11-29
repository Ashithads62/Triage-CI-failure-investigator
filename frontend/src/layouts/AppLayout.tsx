import React, { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, GitBranch, Play, AlertTriangle, Shuffle, GitCommit,
  Brain, FileText, BarChart2, Settings, LogOut, ChevronLeft, ChevronRight,
  Zap, AlertCircle, Search, Bell, Menu, X
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { getAxiosErrorMessage } from '../services/api'

const NAV_ITEMS = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Overview' },
  { to: '/repositories', icon: GitBranch, label: 'Repositories' },
  { to: '/workflows', icon: Play, label: 'Workflow Runs' },
  { to: '/errors', icon: AlertTriangle, label: 'Error Groups' },
  { to: '/flaky-tests', icon: Shuffle, label: 'Flaky Tests' },
  { to: '/commits', icon: GitCommit, label: 'Suspect Commits' },
  { to: '/investigations', icon: Brain, label: 'AI Investigations' },
  { to: '/pr-reports', icon: FileText, label: 'PR Reports' },
  { to: '/feedback', icon: BarChart2, label: 'Feedback' },
  { to: '/settings', icon: Settings, label: 'Settings' },
]

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth()
  const { error } = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [globalSearch, setGlobalSearch] = useState('')
  const [showNotifications, setShowNotifications] = useState(false)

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

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (!globalSearch.trim()) return
    navigate(`/errors?search=${encodeURIComponent(globalSearch.trim())}`)
    setGlobalSearch('')
  }

  const initials = (user?.name || 'T')
    .split(' ')
    .map(part => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="flex h-screen overflow-hidden bg-[#F8FAFC] text-[#1E293B]">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/20 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* White Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 flex flex-col bg-white border-r border-[#E2E8F0] transition-all duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'w-16' : 'w-60'}`}
      >
        {/* Brand */}
        <div className={`flex items-center justify-between px-4 h-14 border-b border-[#E2E8F0] ${collapsed ? 'justify-center' : ''}`}>
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-[#2563EB] rounded-lg flex items-center justify-center shrink-0 shadow-sm">
              <Zap size={16} className="text-white" />
            </div>
            {!collapsed && (
              <div>
                <span className="text-sm font-bold text-[#1E293B] tracking-tight">Triage</span>
                <span className="block text-[10px] text-[#64748B] leading-none">CI Failure Investigator</span>
              </div>
            )}
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden text-slate-400 hover:text-slate-600"
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
          {NAV_ITEMS.map(({ to, icon: Icon, label }) => {
            const active = location.pathname.startsWith(to)
            return (
              <Link
                key={to}
                to={to}
                onClick={() => setMobileOpen(false)}
                title={collapsed ? label : undefined}
                className={`nav-link ${active ? 'active' : ''} ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon size={16} className="shrink-0" />
                {!collapsed && <span>{label}</span>}
              </Link>
            )
          })}
        </nav>

        {/* Footer actions */}
        <div className="border-t border-[#E2E8F0] p-2.5 space-y-1">
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            title="Log out"
            className={`nav-link w-full text-[#DC2626] hover:text-[#DC2626] hover:bg-red-50 ${collapsed ? 'justify-center px-2' : ''}`}
          >
            <LogOut size={16} className="shrink-0" />
            {!collapsed && <span>{loggingOut ? 'Logging out…' : 'Log out'}</span>}
          </button>
          <button
            onClick={() => setCollapsed(c => !c)}
            className={`hidden lg:flex nav-link w-full ${collapsed ? 'justify-center px-2' : ''}`}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={16} /> : <><ChevronLeft size={16} /><span>Collapse</span></>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Navigation Bar */}
        <header className="h-14 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-[#64748B] hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <form onSubmit={handleGlobalSearch} className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={globalSearch}
                onChange={e => setGlobalSearch(e.target.value)}
                placeholder="Search error groups or logs…"
                className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#1E293B] placeholder-slate-400 focus:outline-none focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-blue-500/15"
              />
            </form>
          </div>

          <div className="flex items-center gap-3">
            {/* Workspace indicator */}
            <Link
              to="/repositories"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EFF6FF] border border-blue-200 text-xs font-medium text-[#2563EB]"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
              {user?.github_connected ? `@${user.github_username}` : 'Demo & Local Workspace'}
            </Link>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => setShowNotifications(s => !s)}
                className="p-2 rounded-lg text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 transition-colors relative"
                aria-label="Notifications"
              >
                <Bell size={17} />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#2563EB]" />
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-72 bg-white border border-[#E2E8F0] rounded-xl shadow-lg p-3 z-50">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E2E8F0]">
                    <span className="text-xs font-semibold text-[#1E293B]">Pipeline Activity</span>
                    <button onClick={() => setShowNotifications(false)} className="text-xs text-[#2563EB] hover:underline">Close</button>
                  </div>
                  <div className="space-y-2 text-xs text-[#64748B]">
                    <Link to="/workflows" onClick={() => setShowNotifications(false)} className="block p-2 rounded-lg hover:bg-[#F8FAFC]">
                      View recent CI workflow runs & pending investigations
                    </Link>
                    <Link to="/pr-reports" onClick={() => setShowNotifications(false)} className="block p-2 rounded-lg hover:bg-[#F8FAFC]">
                      Check generated PR investigation reports
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* User Profile */}
            {user && (
              <Link
                to="/settings"
                className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <div className="w-7 h-7 rounded-full bg-[#EFF6FF] border border-blue-200 text-[#2563EB] flex items-center justify-center text-xs font-semibold">
                  {initials}
                </div>
                <div className="hidden md:block text-left">
                  <p className="text-xs font-semibold text-[#1E293B] leading-tight">{user.name}</p>
                  <p className="text-[10px] text-[#64748B] leading-tight">{user.email}</p>
                </div>
              </Link>
            )}
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: {
  title: string; subtitle?: string; action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
      <div>
        <h1 className="text-xl font-semibold text-[#1E293B] tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-[#64748B] mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

export function PageShell({ children }: { children: React.ReactNode }) {
  return <div className="p-6 max-w-7xl mx-auto">{children}</div>
}

export function LoadingState({ message = 'Loading…' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <div className="w-7 h-7 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
      <span className="text-sm text-[#64748B]">{message}</span>
    </div>
  )
}

export function EmptyState({ icon: Icon = AlertCircle, title, body, action }: {
  icon?: React.ElementType; title: string; body?: string; action?: React.ReactNode
}) {
  return (
    <div className="card flex flex-col items-center justify-center py-16 px-6 gap-4 text-center">
      <div className="w-12 h-12 bg-[#EFF6FF] border border-blue-100 rounded-full flex items-center justify-center">
        <Icon size={22} className="text-[#2563EB]" />
      </div>
      <div>
        <p className="text-sm font-semibold text-[#1E293B]">{title}</p>
        {body && <p className="text-xs text-[#64748B] mt-1 max-w-sm mx-auto leading-relaxed">{body}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  )
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="card border-red-200 bg-red-50/50 flex flex-col items-center justify-center py-16 gap-3">
      <AlertCircle className="text-[#DC2626]" size={28} />
      <p className="text-sm font-medium text-[#DC2626]">{message}</p>
    </div>
  )
}

export function DemoBadge() {
  return <span className="badge-demo">Demo Mode</span>
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xl max-w-sm w-full p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#1E293B]">{title}</h3>
          <p className="text-xs text-[#64748B] mt-1 leading-relaxed">{message}</p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button onClick={onCancel} className="btn-secondary text-xs py-1.5 px-3">Cancel</button>
          <button onClick={onConfirm} className="btn-danger text-xs py-1.5 px-3">{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}
