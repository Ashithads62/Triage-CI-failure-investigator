// API Service - all backend communication goes through this module
import axios, { AxiosError } from 'axios'
import type { AxiosInstance, InternalAxiosRequestConfig } from 'axios'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')

export const api: AxiosInstance = axios.create({
  baseURL: API_BASE,
  withCredentials: true,  // include cookies for auth
  headers: { 'Content-Type': 'application/json' },
})

const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const PRE_AUTH_PATHS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/demo-login',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
]

let inMemoryCsrfToken: string | null = null
let csrfFetchPromise: Promise<string | null> | null = null

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _csrfRetry?: boolean
}

function extractHeaderToken(headers: unknown): string | null {
  if (!headers || typeof headers !== 'object') return null
  const maybeGetter = (headers as { get?: (key: string) => unknown }).get
  if (typeof maybeGetter === 'function') {
    const val = maybeGetter.call(headers, 'x-csrf-token')
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  const raw = (headers as Record<string, unknown>)['x-csrf-token']
    ?? (headers as Record<string, unknown>)['X-CSRF-Token']
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null
}

export function setCSRFToken(token: string | null): void {
  inMemoryCsrfToken = token && token.trim() ? token.trim() : null
}

// Read CSRF token from cookie (same-origin) or in-memory token (cross-origin)
export function getCSRFToken(): string | null {
  if (typeof document !== 'undefined') {
    const match = document.cookie.match(/(?:^|;\s*)triage_csrf_token=([^;]+)/)
    if (match) {
      const cookieToken = decodeURIComponent(match[1])
      inMemoryCsrfToken = cookieToken
      return cookieToken
    }
  }
  return inMemoryCsrfToken
}

export async function fetchCSRFToken(): Promise<string | null> {
  if (!csrfFetchPromise) {
    csrfFetchPromise = api
      .get<{ csrf_token: string }>('/api/auth/csrf')
      .then((res) => {
        const token = res.data?.csrf_token || extractHeaderToken(res.headers)
        setCSRFToken(token)
        return inMemoryCsrfToken
      })
      .catch(() => null)
      .finally(() => {
        csrfFetchPromise = null
      })
  }
  return csrfFetchPromise
}

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const method = (config.method || 'GET').toUpperCase()
  if (!SAFE_HTTP_METHODS.has(method)) {
    const url = config.url || ''
    const isPreAuth = PRE_AUTH_PATHS.some((path) => url.endsWith(path))
    let csrf = getCSRFToken()
    if (!csrf && !isPreAuth && !url.endsWith('/api/auth/csrf')) {
      csrf = await fetchCSRFToken()
    }
    if (csrf) {
      config.headers['X-CSRF-Token'] = csrf
    }
  }
  return config
})

api.interceptors.response.use(
  (res) => {
    const headerToken = extractHeaderToken(res.headers)
    if (headerToken) {
      setCSRFToken(headerToken)
    } else if (
      res.data &&
      typeof res.data === 'object' &&
      'csrf_token' in res.data &&
      typeof (res.data as { csrf_token?: unknown }).csrf_token === 'string'
    ) {
      setCSRFToken((res.data as { csrf_token: string }).csrf_token)
    }
    if ((res.config.url || '').endsWith('/api/auth/logout')) {
      setCSRFToken(null)
    }
    return res
  },
  async (err: AxiosError) => {
    const originalConfig = err.config as RetriableRequestConfig | undefined
    const detail = (err.response?.data as { detail?: unknown } | undefined)?.detail
    const isCsrfError =
      err.response?.status === 403 &&
      typeof detail === 'string' &&
      detail.toLowerCase().includes('csrf')

    if (
      isCsrfError &&
      originalConfig &&
      !originalConfig._csrfRetry &&
      !SAFE_HTTP_METHODS.has((originalConfig.method || 'GET').toUpperCase())
    ) {
      originalConfig._csrfRetry = true
      setCSRFToken(null)
      const freshToken = await fetchCSRFToken()
      if (freshToken) {
        originalConfig.headers['X-CSRF-Token'] = freshToken
        return api.request(originalConfig)
      }
    }

    if (err.response?.status === 401) {
      setCSRFToken(null)
      // Clear local auth state and redirect to login
      window.dispatchEvent(new CustomEvent('triage:unauthorized'))
    }
    return Promise.reject(err)
  }
)

// --- Type definitions ---

export interface User {
  id: number
  name: string
  email: string
  is_active: boolean
  github_connected: boolean
  github_username?: string
  preferred_theme: string
  flaky_min_runs: number
  created_at: string
}

export interface AuthResponse {
  user: User
  access_token: string
  token_type: string
  csrf_token: string
}

export interface Repository {
  id: number
  owner: string
  name: string
  full_name: string
  description?: string
  default_branch: string
  github_repo_id?: string
  is_connected: boolean
  is_selected: boolean
  is_demo: boolean
  webhook_configured: boolean
  auto_publish_pr_reports: boolean
  created_at: string
  run_count: number
  failed_count: number
}

export interface WorkflowRun {
  id: number
  repository_id: number
  repository_name: string
  github_run_id?: string
  run_number?: number
  workflow_name: string
  branch: string
  commit_sha: string
  commit_message?: string
  pr_number?: number
  status: string
  conclusion: string
  duration_seconds: number
  html_url?: string
  started_at: string
  completed_at?: string
  analysis_status: string
  analysis_error?: string
  rq_job_id?: string
  is_demo: boolean
  investigation_id?: number
}

export interface WorkflowRunDetail extends WorkflowRun {
  raw_log?: string
  error_occurrences: ErrorOccurrence[]
  test_executions: TestExecution[]
  commit_rankings: CommitRanking[]
  investigation?: Investigation
}

export interface ErrorGroup {
  id: number
  repository_id: number
  repository_name: string
  is_demo: boolean
  fingerprint: string
  title: string
  category: string
  severity: string
  normalized_message: string
  sample_stack_trace?: string
  occurrence_count: number
  status: string
  first_seen_at: string
  last_seen_at: string
}

export interface ErrorOccurrence {
  id: number
  error_group_id: number
  workflow_run_id: number
  workflow_name: string
  run_number?: number
  branch: string
  raw_message: string
  file_path?: string
  line_number?: number
  log_excerpt?: string
  similarity_score: number
  occurred_at: string
}

export interface ErrorGroupDetail extends ErrorGroup {
  occurrences: ErrorOccurrence[]
}

export interface TestCase {
  id: number
  repository_id: number
  repository_name: string
  is_demo: boolean
  test_name: string
  file_path?: string
  total_runs: number
  pass_count: number
  fail_count: number
  transition_count: number
  flakiness_score: number
  classification: string
  last_status?: string
  last_run_at?: string
}

export interface TestExecution {
  id: number
  workflow_run_id: number
  test_name: string
  run_number?: number
  branch: string
  status: string
  duration_ms?: number
  error_message?: string
  executed_at: string
}

export interface TestCaseDetail extends TestCase {
  executions: TestExecution[]
}

export interface CommitRanking {
  id: number
  workflow_run_id: number
  workflow_name: string
  repository_id: number
  repository_name: string
  is_demo: boolean
  commit_id: number
  sha: string
  author_name: string
  author_email?: string
  message: string
  committed_at: string
  changed_files: string[]
  html_url?: string
  suspicion_score: number
  rank: number
  reasons: string[]
  matched_files: string[]
  correlation_note: string
}

export interface Investigation {
  id: number
  workflow_run_id: number
  repository_id: number
  repository_name: string
  workflow_name: string
  branch: string
  commit_sha: string
  is_demo: boolean
  provider: string
  model_name: string
  failure_summary: string
  likely_root_cause: string
  supporting_evidence: string[]
  observed_facts: string[]
  ai_hypotheses: string[]
  related_files: string[]
  potentially_relevant_commits: Array<{ sha: string; message: string; reason: string }>
  suggested_steps: string[]
  confidence_score: number
  confidence_label: string
  uncertainty_notes?: string
  created_at: string
}

export interface InvestigationDetail extends Investigation {
  error_groups: ErrorGroup[]
  flaky_tests: TestCase[]
  suspect_commits: CommitRanking[]
  pr_reports: PRReport[]
  feedback_entries: Feedback[]
}

export interface PRReport {
  id: number
  investigation_id: number
  repository_id: number
  repository_name: string
  is_demo: boolean
  workflow_run_id: number
  pr_number: number
  pr_title?: string
  pr_url?: string
  markdown_content: string
  status: string
  github_comment_id?: string
  publish_error?: string
  published_at?: string
  created_at: string
}

export interface Feedback {
  id: number
  investigation_id: number
  user_id: number
  is_helpful?: boolean
  suspect_commit_id?: number
  commit_was_responsible?: boolean
  test_case_id?: number
  flaky_classification_confirmed?: boolean
  comment?: string
  created_at: string
}

export interface DashboardMetrics {
  metrics: {
    connected_repositories: number
    total_workflow_runs: number
    failed_workflows: number
    error_groups_detected: number
    flaky_tests_identified: number
    investigations_completed: number
  }
  failure_trends: Array<{ date: string; passed: number; failed: number; total: number }>
  most_common_errors: ErrorGroup[]
  recent_investigations: Investigation[]
  has_demo_data: boolean
}

export interface FeedbackAnalytics {
  summary: {
    total_investigations: number
    total_feedback_submissions: number
    helpful_count: number
    not_helpful_count: number
    helpful_percentage: number
    commit_suggestions_accepted: number
    commit_suggestions_rejected: number
    flaky_confirmed: number
    flaky_rejected: number
  }
  methodology_note: string
  trends: Array<{ date: string; helpful: number; not_helpful: number; commit_accepted: number }>
  recent_comments: Array<{
    id: number
    investigation_id: number
    workflow_name: string
    repository_name: string
    is_helpful?: boolean
    commit_was_responsible?: boolean
    flaky_classification_confirmed?: boolean
    comment?: string
    created_at: string
  }>
}

// --- API functions ---

export const authApi = {
  register: (data: { name: string; email: string; password: string; seed_demo?: boolean }) =>
    api.post<AuthResponse>('/api/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post<AuthResponse>('/api/auth/login', data),
  demoLogin: () => api.post<AuthResponse>('/api/auth/demo-login'),
  logout: () => api.post('/api/auth/logout'),
  me: () => api.get<User>('/api/auth/me'),
  updateProfile: (data: { name?: string; preferred_theme?: string; flaky_min_runs?: number }) =>
    api.patch<User>('/api/auth/profile', data),
  changePassword: (data: { current_password: string; new_password: string }) =>
    api.post('/api/auth/change-password', data),
  forgotPassword: (email: string) => api.post('/api/auth/forgot-password', { email }),
  resetPassword: (data: { token: string; new_password: string }) =>
    api.post('/api/auth/reset-password', data),
}

export const repoApi = {
  list: () => api.get<Repository[]>('/api/repositories'),
  connect: (data: { owner: string; name: string; description?: string; default_branch?: string; github_repo_id?: string }) =>
    api.post<Repository>('/api/repositories', data),
  seedDemo: () => api.post('/api/repositories/seed-demo'),
  update: (id: number, data: Partial<Repository>) => api.patch<Repository>(`/api/repositories/${id}`, data),
  disconnect: (id: number) => api.delete(`/api/repositories/${id}`),
  sync: (id: number) => api.post(`/api/repositories/${id}/sync`),
  simulateRun: (id: number, data: {
    workflow_name?: string; branch?: string; commit_message?: string;
    pr_number?: number; raw_log?: string; auto_investigate?: boolean;
  }) => api.post<WorkflowRun>(`/api/repositories/${id}/sample-run`, data),
}

export const workflowApi = {
  list: (params?: { repository_id?: number; conclusion?: string; status?: string; analysis_status?: string; limit?: number }) =>
    api.get<WorkflowRun[]>('/api/workflows', { params }),
  get: (id: number) => api.get<WorkflowRunDetail>(`/api/workflows/${id}`),
  investigate: (id: number, force?: boolean) =>
    api.post<WorkflowRun>(`/api/workflows/${id}/investigate`, {}, { params: { force } }),
}

export const errorApi = {
  list: (params?: {
    repository_id?: number; category?: string; severity?: string;
    status?: string; search?: string; date_from?: string; date_to?: string;
  }) => api.get<ErrorGroup[]>('/api/errors', { params }),
  get: (id: number) => api.get<ErrorGroupDetail>(`/api/errors/${id}`),
  updateStatus: (id: number, status: string) => api.patch<ErrorGroup>(`/api/errors/${id}/status`, { status }),
}

export const flakyApi = {
  list: (params?: { repository_id?: number; classification?: string; search?: string }) =>
    api.get<TestCase[]>('/api/flaky-tests', { params }),
  get: (id: number) => api.get<TestCaseDetail>(`/api/flaky-tests/${id}`),
}

export const commitApi = {
  list: (params?: { repository_id?: number; workflow_run_id?: number; limit?: number }) =>
    api.get<CommitRanking[]>('/api/commits', { params }),
}

export const investigationApi = {
  list: (params?: { repository_id?: number; limit?: number }) =>
    api.get<Investigation[]>('/api/investigations', { params }),
  get: (id: number) => api.get<InvestigationDetail>(`/api/investigations/${id}`),
  submitFeedback: (id: number, data: {
    is_helpful?: boolean; suspect_commit_id?: number; commit_was_responsible?: boolean;
    test_case_id?: number; flaky_classification_confirmed?: boolean; comment?: string;
  }) => api.post<Feedback>(`/api/investigations/${id}/feedback`, data),
}

export const prReportApi = {
  list: (params?: { repository_id?: number; status?: string }) =>
    api.get<PRReport[]>('/api/pr-reports', { params }),
  generate: (data: { investigation_id: number; pr_number: number }) =>
    api.post<PRReport>('/api/pr-reports/generate', data),
  regenerate: (id: number) => api.post<PRReport>(`/api/pr-reports/${id}/regenerate`),
  publish: (id: number, force?: boolean) =>
    api.post<PRReport>(`/api/pr-reports/${id}/publish`, {}, { params: { force } }),
}

export const analyticsApi = {
  dashboard: (repository_id?: number) =>
    api.get<DashboardMetrics>('/api/analytics/dashboard', { params: { repository_id } }),
  feedback: (params?: { repository_id?: number; date_from?: string; date_to?: string }) =>
    api.get<FeedbackAnalytics>('/api/analytics/feedback', { params }),
  systemStatus: () => api.get('/api/analytics/system-status'),
}

export const githubApi = {
  getLoginUrl: () => api.get<{ authorization_url: string }>('/api/github/oauth/login'),
  connectPAT: (access_token: string) => api.post('/api/github/token', { access_token }),
  disconnect: () => api.post('/api/github/disconnect'),
  listRemoteRepos: () => api.get<Array<{
    github_repo_id: string; owner: string; name: string;
    full_name: string; description?: string; default_branch: string; private: boolean; html_url?: string;
  }>>('/api/github/remote-repos'),
}

export const getAxiosErrorMessage = (err: unknown): string => {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data
    if (typeof data?.detail === 'string') return data.detail
    if (Array.isArray(data?.detail)) return data.detail.map((d: { msg: string }) => d.msg).join(', ')
  }
  if (err instanceof Error) return err.message
  return 'An unexpected error occurred.'
}
