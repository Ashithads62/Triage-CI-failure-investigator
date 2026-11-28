import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ToastProvider } from './contexts/ToastContext'
import { ProtectedRoute, PublicRoute } from './components/ProtectedRoute'

import LandingPage from './pages/Landing'
import LoginPage from './pages/Login'
import RegisterPage from './pages/Register'
import ForgotPasswordPage from './pages/ForgotPassword'
import ResetPasswordPage from './pages/ResetPassword'
import DashboardPage from './pages/Dashboard'
import RepositoriesPage from './pages/Repositories'
import WorkflowsPage from './pages/Workflows'
import WorkflowDetailPage from './pages/WorkflowDetail'
import ErrorGroupsPage from './pages/ErrorGroups'
import ErrorGroupDetailPage from './pages/ErrorGroupDetail'
import FlakyTestsPage from './pages/FlakyTests'
import FlakyTestDetailPage from './pages/FlakyTestDetail'
import CommitsPage from './pages/Commits'
import InvestigationsPage from './pages/Investigations'
import InvestigationDetailPage from './pages/InvestigationDetail'
import PRReportsPage from './pages/PRReports'
import FeedbackAnalyticsPage from './pages/FeedbackAnalytics'
import SettingsPage from './pages/Settings'

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
            <Route path="/register" element={<PublicRoute><RegisterPage /></PublicRoute>} />
            <Route path="/forgot-password" element={<PublicRoute><ForgotPasswordPage /></PublicRoute>} />
            <Route path="/reset-password" element={<PublicRoute><ResetPasswordPage /></PublicRoute>} />

            <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
            <Route path="/repositories" element={<ProtectedRoute><RepositoriesPage /></ProtectedRoute>} />
            <Route path="/workflows" element={<ProtectedRoute><WorkflowsPage /></ProtectedRoute>} />
            <Route path="/workflows/:id" element={<ProtectedRoute><WorkflowDetailPage /></ProtectedRoute>} />
            <Route path="/errors" element={<ProtectedRoute><ErrorGroupsPage /></ProtectedRoute>} />
            <Route path="/errors/:id" element={<ProtectedRoute><ErrorGroupDetailPage /></ProtectedRoute>} />
            <Route path="/flaky-tests" element={<ProtectedRoute><FlakyTestsPage /></ProtectedRoute>} />
            <Route path="/flaky-tests/:id" element={<ProtectedRoute><FlakyTestDetailPage /></ProtectedRoute>} />
            <Route path="/commits" element={<ProtectedRoute><CommitsPage /></ProtectedRoute>} />
            <Route path="/investigations" element={<ProtectedRoute><InvestigationsPage /></ProtectedRoute>} />
            <Route path="/investigations/:id" element={<ProtectedRoute><InvestigationDetailPage /></ProtectedRoute>} />
            <Route path="/pr-reports" element={<ProtectedRoute><PRReportsPage /></ProtectedRoute>} />
            <Route path="/feedback" element={<ProtectedRoute><FeedbackAnalyticsPage /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
