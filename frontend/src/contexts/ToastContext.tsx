import React, { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle, AlertTriangle, XCircle, Info, X } from 'lucide-react'

interface Toast {
  id: string
  type: 'success' | 'error' | 'warning' | 'info'
  message: string
}

interface ToastContextValue {
  success: (msg: string) => void
  error: (msg: string) => void
  warning: (msg: string) => void
  info: (msg: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const add = useCallback((type: Toast['type'], message: string) => {
    const id = `${Date.now()}-${Math.random()}`
    setToasts(prev => [...prev, { id, type, message }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4500)
  }, [])

  const remove = (id: string) => setToasts(prev => prev.filter(t => t.id !== id))

  const icons = {
    success: <CheckCircle size={16} className="text-[#16A34A] shrink-0 mt-0.5" />,
    error: <XCircle size={16} className="text-[#DC2626] shrink-0 mt-0.5" />,
    warning: <AlertTriangle size={16} className="text-[#D97706] shrink-0 mt-0.5" />,
    info: <Info size={16} className="text-[#2563EB] shrink-0 mt-0.5" />,
  }

  const borders = {
    success: 'border-emerald-200',
    error: 'border-red-200',
    warning: 'border-amber-200',
    info: 'border-blue-200',
  }

  return (
    <ToastContext.Provider value={{
      success: (m) => add('success', m),
      error: (m) => add('error', m),
      warning: (m) => add('warning', m),
      info: (m) => add('info', m),
    }}>
      {children}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 w-80 max-w-full">
        {toasts.map(t => (
          <div key={t.id} className={`toast-enter flex items-start gap-3 bg-white border ${borders[t.type]} rounded-xl p-3.5 shadow-lg`}>
            {icons[t.type]}
            <span className="text-sm text-[#1E293B] flex-1 leading-relaxed">{t.message}</span>
            <button onClick={() => remove(t.id)} className="text-slate-400 hover:text-slate-600 shrink-0">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
