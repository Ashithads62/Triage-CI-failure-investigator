import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'
import { authApi, analyticsApi, repoApi } from '../services/api'

vi.mock('../services/api', async () => {
  const actual = await vi.importActual<typeof import('../services/api')>('../services/api')
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      me: vi.fn(),
      login: vi.fn(),
      register: vi.fn(),
      demoLogin: vi.fn(),
      logout: vi.fn(),
    },
    analyticsApi: {
      ...actual.analyticsApi,
      dashboard: vi.fn(),
      feedback: vi.fn(),
      systemStatus: vi.fn(),
    },
    repoApi: {
      ...actual.repoApi,
      list: vi.fn(),
      seedDemo: vi.fn(),
    },
  }
})

describe('Triage Frontend', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.history.pushState({}, '', '/')
  })

  it('renders Landing page with tagline and CTA', async () => {
    vi.mocked(authApi.me).mockRejectedValue(new Error('Unauthorized'))
    render(<App />)
    expect(await screen.findByText(/Turn CI Failures Into/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Try Demo Mode/i })).toBeInTheDocument()
  })

  it('validates registration form fields before submitting', async () => {
    vi.mocked(authApi.me).mockRejectedValue(new Error('Unauthorized'))
    window.history.pushState({}, '', '/register')
    render(<App />)

    const submitBtn = await screen.findByRole('button', { name: /Create account/i })
    await userEvent.click(submitBtn)

    expect(await screen.findByText(/Name must be at least 2 characters/i)).toBeInTheDocument()
    expect(screen.getByText(/Enter a valid email address/i)).toBeInTheDocument()
    expect(screen.getByText(/Password must be at least 8 characters/i)).toBeInTheDocument()
    expect(authApi.register).not.toHaveBeenCalled()
  })

  it('logs in and renders Dashboard metrics from API', async () => {
    vi.mocked(authApi.me).mockRejectedValueOnce(new Error('Unauthorized'))
    vi.mocked(authApi.login).mockResolvedValue({
      data: {
        user: {
          id: 1,
          name: 'Priya Sharma',
          email: 'priya@example.com',
          is_active: true,
          github_connected: false,
          preferred_theme: 'dark',
          flaky_min_runs: 3,
          created_at: new Date().toISOString(),
        },
        access_token: 'tok',
        token_type: 'bearer',
        csrf_token: 'csrf',
      },
    } as any)

    vi.mocked(analyticsApi.dashboard).mockResolvedValue({
      data: {
        metrics: {
          connected_repositories: 2,
          total_workflow_runs: 6,
          failed_workflows: 5,
          error_groups_detected: 4,
          flaky_tests_identified: 1,
          investigations_completed: 4,
        },
        failure_trends: [{ date: '2026-11-28', passed: 1, failed: 5, total: 6 }],
        most_common_errors: [],
        recent_investigations: [],
        has_demo_data: true,
      },
    } as any)

    vi.mocked(repoApi.list).mockResolvedValue({ data: [] } as any)

    window.history.pushState({}, '', '/login')
    render(<App />)

    await userEvent.type(await screen.findByPlaceholderText('you@company.com'), 'priya@example.com')
    await userEvent.type(screen.getByPlaceholderText('••••••••'), 'StrongPassword123!')
    await userEvent.click(screen.getByRole('button', { name: /Sign in/i }))

    await waitFor(() => {
      expect(screen.getByText('CI Failure Overview')).toBeInTheDocument()
      expect(screen.getByText('Demo')).toBeInTheDocument()
    })
  })
})
