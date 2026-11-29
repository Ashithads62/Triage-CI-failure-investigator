# TRIAGE — AI-Powered CI Failure Investigator

**Tagline:** *Turn CI Failures Into Actionable Insights.*

Triage is a full-stack SaaS developer tool that automatically investigates failed GitHub Actions workflows — grouping recurring errors, detecting flaky tests, ranking suspect commits, generating evidence-grounded Gemini AI root-cause explanations, publishing Markdown PR reports, and tracking developer feedback.

---

## Core Features

1. **Intelligent Error Grouping** — Parses stack traces & exceptions, normalizes dynamic tokens (timestamps, UUIDs, runner paths, memory addresses), generates SHA-256 fingerprints, and clusters similar errors via sequence + Jaccard similarity.
2. **Flaky Test Detection** — Tracks historical pass/fail transitions across workflow runs with a configurable minimum history threshold (`FLAKY_MIN_RUNS`), classifying tests as `stable`, `potentially_flaky`, `highly_flaky`, or `insufficient_data`.
3. **Suspect Commit Identification** — Correlates commits occurring between the last passing run and failed runs using timing and file-path overlap with extracted log traces (explicitly framed as correlation hypotheses, not proven causation).
4. **AI-Powered Root-Cause Explanation** — Uses Google Gemini API (`GeminiProvider`) with strict grounding validation (separating observed facts from AI hypotheses and filtering hallucinated files/commits), plus a deterministic `RuleBasedProvider` fallback.
5. **Automatic GitHub Pull Request Reports** — Generates structured Markdown investigation summaries with duplicate-prevention content hashing and one-click/webhook-triggered publishing to GitHub PR comments.
6. **Developer Feedback & Analytics** — Collects helpfulness ratings, suspect commit confirmations, and flaky-test validations, displaying trends separately from ground-truth accuracy.

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, React Router, Axios, Recharts, Lucide React
- **Backend:** Python, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic
- **Database:** PostgreSQL (Neon in production; SQLite supported for zero-infra local dev)
- **Background Queue:** Redis + RQ (Upstash Redis in production; inline FastAPI `BackgroundTasks` fallback when Redis is absent locally)
- **Auth:** JWT (`PyJWT`) in `HttpOnly` cookies + double-submit CSRF protection + `bcrypt` password hashing + Fernet encryption for stored GitHub tokens
- **Testing:** Pytest (backend), Vitest + React Testing Library (frontend)
- **CI/CD & Deployment:** GitHub Actions, Docker & Docker Compose, Vercel (frontend), Render (API + RQ Worker), Neon (PostgreSQL), Upstash (Redis)

---

## Local Development Setup

### Option A: Zero-Infrastructure Local Run (SQLite + Inline Fallback)

1. **Backend**
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   alembic upgrade head
   uvicorn app.main:app --reload --port 8000
   ```
   Backend API & Swagger Docs: `http://localhost:8000/docs`

2. **Frontend**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Frontend App: `http://localhost:5173`

3. **Demonstration Mode (No API Keys Required)**
   - Open `http://localhost:5173/login` and click **Try Demo Mode** (or register a new account, which auto-seeds 2 realistic sample repositories: `acme-cloud/payment-gateway-api` and `acme-cloud/checkout-web-app`).
   - Open a pending failed workflow run -> click **Investigate** -> inspect Error Groups, Flaky Tests, Suspect Commits, AI Investigation, PR Reports, and submit Feedback.

4. **Real GitHub Repository Mentor Demonstration**
   - Create a scoped GitHub Personal Access Token (Fine-grained: `Metadata: Read`, `Actions: Read`, `Contents: Read`, `Pull requests: Read/Write` if publishing PR comments; or Classic: `repo` scope) or configure a GitHub OAuth App (`GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`).
   - In Triage, go to **Repositories -> Add Repository**, authorize GitHub, and click **Connect** on one of your repositories.
   - To safely trigger a real CI failure without breaking `main`, create a temporary branch (`git checkout -b demo/ci-failure-test`), add a failing test or missing import, push the branch, and wait for GitHub Actions to fail.
   - Click **Refresh from GitHub** on **Workflow Runs**, click **Investigate** on the failed run, and inspect the parsed logs, suspect commit, and Gemini/Rule-Based AI diagnosis.

### Option B: Full Stack with Docker Compose (PostgreSQL + Redis + RQ Worker)

```bash
cp .env.example .env
docker compose up --build
```

---

## Running Tests

### Backend (Pytest)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests/ -v
```

### Frontend (Vitest + TypeScript Build)
```powershell
cd frontend
npm run build
npm test
```

---

## Required Environment Variables

See [`.env.example`](.env.example) for the complete list:

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (`postgresql+psycopg://...` for Neon) or `sqlite:///./triage_local.db` |
| `REDIS_URL` | Redis URL (`rediss://...` for Upstash) |
| `JWT_SECRET_KEY` | Random secret for signing JWT access tokens |
| `ENCRYPTION_KEY` | Optional Fernet key for encrypting stored GitHub tokens |
| `FRONTEND_URL` | Deployed frontend origin (used for CORS & OAuth redirects) |
| `CORS_ORIGINS` | Comma-separated allowed origins |
| `GEMINI_API_KEY` | Optional Google Gemini API key (uses `RuleBasedProvider` fallback if unset) |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | Optional GitHub OAuth App credentials |
| `GITHUB_WEBHOOK_SECRET` | HMAC-SHA256 secret for `/api/webhooks/github` |
| `VITE_API_BASE_URL` | Backend base URL for frontend API requests |

---

## Cloud Deployment Steps (Vercel + Render + Neon + Upstash)

1. **PostgreSQL (Neon):** Create a Neon project at `https://neon.com/` and copy the `postgresql://` connection string.
2. **Redis (Upstash):** Create an Upstash Redis database at `https://upstash.com/` and copy the `rediss://` URL.
3. **Backend & RQ Worker (Render):**
   - Connect your GitHub repository in Render (`https://render.com/`) using [`render.yaml`](render.yaml).
   - Set `DATABASE_URL`, `REDIS_URL`, `FRONTEND_URL`, `CORS_ORIGINS`, `GEMINI_API_KEY`, and `GITHUB_WEBHOOK_SECRET` on both `triage-backend` and `triage-rq-worker`.
   - `triage-backend` automatically runs `alembic upgrade head` on boot and exposes `/health` and `/docs`.
4. **Frontend (Vercel):**
   - Import `frontend/` in Vercel (`https://vercel.com/`).
   - Set `VITE_API_BASE_URL` to your Render backend URL (e.g., `https://triage-backend.onrender.com`).
   - [`frontend/vercel.json`](frontend/vercel.json) handles React Router SPA rewrites.
5. **GitHub Webhook:**
   - In your target GitHub repository -> **Settings -> Webhooks**, add `https://<your-render-backend>/api/webhooks/github`, content type `application/json`, secret matching `GITHUB_WEBHOOK_SECRET`, and subscribe to **Workflow runs**.

> **Deployment Status:** Local build and test suites have been verified; live public URLs are added after deploying to Vercel and Render with your cloud account credentials.
