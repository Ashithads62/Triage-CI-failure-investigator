import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'
import { api, authApi, analyticsApi, repoApi, workflowApi, githubApi, setCSRFToken } from '../services/api'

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
      connect: vi.fn(),
      seedDemo: vi.fn(),
    },
    workflowApi: {
      ...actual.workflowApi,
      list: vi.fn(),
      investigate: vi.fn(),
    },
    githubApi: {
      ...actual.githubApi,
      listRemoteRepos: vi.fn(),
      connectPAT: vi.fn(),
      getLoginUrl: vi.fn(),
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
    vi.mocked(workflowApi.list).mockResolvedValue({ data: [] } as any)

    window.history.pushState({}, '', '/login')
    render(<App />)

    await userEvent.type(await screen.findByPlaceholderText('you@company.com'), 'priya@example.com')
    await userEvent.type(screen.getByPlaceholderText('••••••••'), 'StrongPassword123!')
    await userEvent.click(screen.getByRole('button', { name: /Sign In/i }))

    await waitFor(() => {
      expect(screen.getByText(/Welcome back/i)).toBeInTheDocument()
      expect(screen.getByText('Demo Mode')).toBeInTheDocument()
    })
  })

  it('connects a real GitHub repository from the remote repository picker', async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      data: {
        id: 1,
        name: 'Ashitha',
        email: 'ashitha@example.com',
        is_active: true,
        github_connected: true,
        github_username: 'ashitha-dev',
        preferred_theme: 'light',
        flaky_min_runs: 3,
        created_at: new Date().toISOString(),
      },
    } as any)
    vi.mocked(repoApi.list).mockResolvedValue({ data: [] } as any)
    vi.mocked(githubApi.listRemoteRepos).mockResolvedValue({
      data: [
        {
          github_repo_id: '123',
          owner: 'ashitha-dev',
          name: 'campus-api',
          full_name: 'ashitha-dev/campus-api',
          description: 'Real FastAPI project',
          default_branch: 'main',
          private: false,
        },
      ],
    } as any)
    vi.mocked(repoApi.connect).mockResolvedValue({
      data: {
        id: 10,
        owner: 'ashitha-dev',
        name: 'campus-api',
        full_name: 'ashitha-dev/campus-api',
        description: 'Real FastAPI project',
        default_branch: 'main',
        is_connected: true,
        is_selected: true,
        is_demo: false,
        webhook_configured: false,
        auto_publish_pr_reports: false,
        created_at: new Date().toISOString(),
        run_count: 1,
        failed_count: 1,
      },
    } as any)

    window.history.pushState({}, '', '/repositories')
    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /Add Repository/i }))
    expect(await screen.findByText('ashitha-dev/campus-api')).toBeInTheDocument()
    expect(screen.getByText('Real FastAPI project')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^Connect$/i }))
    await waitFor(() => {
      expect(repoApi.connect).toHaveBeenCalledWith(
        expect.objectContaining({ owner: 'ashitha-dev', name: 'campus-api' })
      )
    })
  })

  it('fetches and attaches X-CSRF-Token for cross-origin POST requests but omits it on GET', async () => {
    setCSRFToken(null)
    document.cookie = 'triage_csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'

    const seenRequests: Array<{ method?: string; url?: string; csrf?: unknown }> = []
    const originalAdapter = api.defaults.adapter

    api.defaults.adapter = async (config) => {
      seenRequests.push({
        method: config.method?.toUpperCase(),
        url: config.url,
        csrf: config.headers?.['X-CSRF-Token'],
      })
      if (config.url === '/api/auth/csrf') {
        return {
          data: { csrf_token: 'cross-origin-csrf-123' },
          status: 200,
          statusText: 'OK',
          headers: { 'x-csrf-token': 'cross-origin-csrf-123' },
          config,
        }
      }
      if (config.url === '/api/github/token') {
        return {
          data: { connected: true, github_username: 'octocat' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      }
      return {
        data: {},
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }

    try {
      await api.get('/api/github/oauth/login')
      await api.post('/api/github/token', { access_token: 'ghp_test_token_1234567890' })

      expect(seenRequests).toEqual([
        { method: 'GET', url: '/api/github/oauth/login', csrf: undefined },
        { method: 'GET', url: '/api/auth/csrf', csrf: undefined },
        { method: 'POST', url: '/api/github/token', csrf: 'cross-origin-csrf-123' },
      ])
    } finally {
      api.defaults.adapter = originalAdapter
      setCSRFToken(null)
    }
  })
})
