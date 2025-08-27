### CI/CD Pipeline Health Dashboard — Technical Design

#### Context
PoC to monitor GitHub Actions via webhooks, with simple login, barebones UI, Slack/Email alerts, 1-month retention, single-team, VPC-only. Later deployable to AWS.

---

### High-level architecture

- Web Layer
  - Next.js app (frontend + API routes or separate Express/NestJS service behind `/api`).
  - Auth middleware for simple session-based login.
- Ingestion Layer
  - `/api/webhooks/github` endpoint validates HMAC signature and enqueues events.
  - Normalization workers translate GitHub `workflow_run` and `workflow_job` to internal models.
- Processing & Aggregation
  - Job queue (BullMQ on Redis) for ingestion, rollups, alert evaluation, and notifications.
  - Metrics aggregator writes materialized rollups for fast reads.
- Data Layer
  - PostgreSQL for entities, runs, steps, policies, audit, and rollups; JSONB for raw payloads.
  - Redis for queues, caches, idempotency keys, rate limits.
- Notification Layer
  - Slack (Bot/Webhook) and SMTP email providers behind unified notifier.
- Observability & Ops
  - Structured JSON logs; health/ready endpoints; purge jobs for 1-month retention.

Data flow (happy path)
1) GitHub → webhook → `/api/webhooks/github` (HMAC verify)
2) Event persisted (raw JSONB) → queued
3) Worker normalizes/upserts Repository, Pipeline, Run, RunStep (idempotent on provider+id)
4) Aggregator updates rollups (success/failure counts, durations)
5) Alert evaluator checks policies, dispatches Slack/Email if triggered
6) UI reads pipelines, runs, metrics; pulls tail logs on demand

---

### API structure

Base: `/api` (JSON). All responses include `requestId` and `timestamp` fields. Errors use RFC 7807-like format.

- Auth
  - `POST /auth/login`
    - Body: `{ "username": string, "password": string }`
    - 200: `{ "user": { "id": "u_1", "username": "ops" } }` (sets session cookie)
  - `POST /auth/logout`
    - 204
  - `GET /me`
    - 200: `{ "user": { "id": "u_1", "username": "ops" } }`

- Webhooks
  - `POST /webhooks/github`
    - Headers: `X-Hub-Signature-256`, `X-GitHub-Event`
    - 202: `{ "queued": true }`

- Pipelines
  - `GET /pipelines?repo=owner/name&branch=main&status=failed&limit=20&cursor=...`
    - 200 sample:
      ```json
      {
        "items": [
          {
            "id": "pl_123",
            "provider": "github",
            "repo": "org/service",
            "name": "ci",
            "lastRun": { "id": "run_789", "status": "completed", "conclusion": "success", "endedAt": "2025-01-01T10:00:00Z" },
            "metrics": { "successRate24h": 0.92, "avgDurationSec24h": 310 }
          }
        ],
        "nextCursor": null
      }
      ```
  - `GET /pipelines/:id`
    - 200 sample:
      ```json
      {
        "id": "pl_123",
        "provider": "github",
        "repo": "org/service",
        "name": "ci",
        "createdAt": "2024-12-01T00:00:00Z",
        "metrics": {
          "windows": {
            "24h": { "success": 23, "failure": 2, "avgDurationSec": 295 },
            "7d": { "success": 150, "failure": 15, "avgDurationSec": 305 }
          }
        }
      }
      ```

- Runs
  - `GET /pipelines/:id/runs?limit=20&cursor=...`
    - 200 sample:
      ```json
      {
        "items": [
          { "id": "run_789", "status": "completed", "conclusion": "failure", "branch": "main", "sha": "abc123", "actor": "dev1", "durationSec": 420, "startedAt": "2025-01-01T09:50:00Z", "endedAt": "2025-01-01T09:57:00Z" }
        ],
        "nextCursor": null
      }
      ```
  - `GET /runs/:runId`
    - 200 sample:
      ```json
      {
        "id": "run_789",
        "pipelineId": "pl_123",
        "status": "completed",
        "conclusion": "failure",
        "branch": "main",
        "sha": "abc123",
        "actor": "dev1",
        "steps": [
          { "name": "build", "status": "completed", "conclusion": "success", "durationSec": 180 },
          { "name": "test", "status": "completed", "conclusion": "failure", "durationSec": 240 }
        ],
        "artifactsUrl": "https://github.com/...",
        "logAvailable": true
      }
      ```
  - `GET /runs/:runId/logs?range=tail&bytes=5000`
    - 200 sample:
      ```json
      { "runId": "run_789", "range": "tail", "content": "...last 5KB of log..." }
      ```

- Metrics
  - `GET /metrics/overview?window=24h`
    - 200 sample:
      ```json
      {
        "successRate": 0.91,
        "avgDurationSec": 320,
        "totalPipelines": 12,
        "failingNow": 2,
        "series": {
          "successRate": [ ["2025-01-01T00:00:00Z", 0.88], ["2025-01-01T01:00:00Z", 0.92] ],
          "avgDurationSec": [ ["2025-01-01T00:00:00Z", 340], ["2025-01-01T01:00:00Z", 315] ]
        }
      }
      ```

- Alerts
  - `GET /pipelines/:id/alerts`
    - 200 sample:
      ```json
      {
        "policy": {
          "onFailure": true,
          "consecutiveFailures": 2,
          "durationSlaSec": 600,
          "quietHours": { "tz": "UTC", "start": "22:00", "end": "07:00" },
          "routes": { "slack": ["#ci-alerts"], "email": ["eng-alerts@example.com"] },
          "dedupWindowSec": 300,
          "escalation": { "email": ["oncall@example.com"] }
        }
      }
      ```
  - `PUT /pipelines/:id/alerts`
    - Body: same shape as `policy`
    - 200: `{ "updated": true }`

- Admin/Health
  - `GET /health` → 200 `{ "ok": true }`
  - `GET /ready` → 200 `{ "ok": true }`
  - `GET /audit-logs?limit=50` → latest configuration and alert dispatch entries

Error format example
```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "Missing signature header"
}
```

---

### Database schema (PostgreSQL)

Naming uses singular table names; timestamps are `timestamptz`.

- `user` (
  `id` uuid PK,
  `username` text UNIQUE NOT NULL,
  `password_hash` text NOT NULL,
  `created_at` timestamptz NOT NULL DEFAULT now()
)

- `repository` (
  `id` uuid PK,
  `provider` text NOT NULL CHECK (provider = 'github'),
  `owner` text NOT NULL,
  `name` text NOT NULL,
  UNIQUE(provider, owner, name)
)

- `pipeline` (
  `id` uuid PK,
  `repository_id` uuid NOT NULL REFERENCES repository(id) ON DELETE CASCADE,
  `name` text NOT NULL,
  `provider_key` text NOT NULL, -- e.g., workflow id/name
  UNIQUE(repository_id, name)
)

- `run` (
  `id` uuid PK,
  `pipeline_id` uuid NOT NULL REFERENCES pipeline(id) ON DELETE CASCADE,
  `provider_run_id` text NOT NULL,
  `status` text NOT NULL,        -- queued, in_progress, completed
  `conclusion` text,             -- success, failure, cancelled, neutral, timed_out
  `branch` text,
  `sha` text,
  `actor` text,
  `started_at` timestamptz,
  `ended_at` timestamptz,
  `duration_sec` integer,
  `raw_payload` jsonb NOT NULL,
  UNIQUE(pipeline_id, provider_run_id)
)

- `run_step` (
  `id` uuid PK,
  `run_id` uuid NOT NULL REFERENCES run(id) ON DELETE CASCADE,
  `name` text NOT NULL,
  `status` text NOT NULL,
  `conclusion` text,
  `started_at` timestamptz,
  `ended_at` timestamptz,
  `duration_sec` integer
)

- `metrics_rollup` (
  `id` uuid PK,
  `pipeline_id` uuid NOT NULL REFERENCES pipeline(id) ON DELETE CASCADE,
  `window` text NOT NULL,     -- 24h, 7d, custom
  `bucket_start` timestamptz NOT NULL,
  `success_count` integer NOT NULL DEFAULT 0,
  `failure_count` integer NOT NULL DEFAULT 0,
  `avg_duration_sec` integer,
  UNIQUE(pipeline_id, window, bucket_start)
)

- `alert_policy` (
  `id` uuid PK,
  `pipeline_id` uuid NOT NULL REFERENCES pipeline(id) ON DELETE CASCADE,
  `on_failure` boolean NOT NULL DEFAULT true,
  `consecutive_failures` integer,
  `duration_sla_sec` integer,
  `quiet_hours` jsonb,     -- { tz, start, end }
  `routes` jsonb NOT NULL, -- { slack: [..], email: [..] }
  `dedup_window_sec` integer DEFAULT 300,
  `escalation` jsonb
)

- `alert_event` (
  `id` uuid PK,
  `pipeline_id` uuid NOT NULL REFERENCES pipeline(id) ON DELETE CASCADE,
  `run_id` uuid REFERENCES run(id) ON DELETE SET NULL,
  `channel` text NOT NULL, -- slack|email
  `status` text NOT NULL,  -- sent|failed
  `message` text,
  `created_at` timestamptz NOT NULL DEFAULT now()
)

- `audit_log` (
  `id` uuid PK,
  `actor` text NOT NULL,
  `action` text NOT NULL,
  `entity` text NOT NULL,
  `entity_id` text,
  `meta` jsonb,
  `created_at` timestamptz NOT NULL DEFAULT now()
)

Indexes (representative)
- `run (pipeline_id, status, ended_at DESC)`
- `run (pipeline_id, conclusion, ended_at DESC)`
- `metrics_rollup (pipeline_id, window, bucket_start DESC)`

Retention
- Nightly purge job deletes `run`, `run_step`, and `alert_event` older than 30 days; rollups retained longer if desired.

---

### UI layout (PoC)

- Global
  - Top nav: Overview, Pipelines, Settings
  - Auth: simple login form; session indicator

- Overview Dashboard
  - KPI tiles: Success rate (24h), Avg duration (24h), Total pipelines, Failing now
  - Charts (minimal): success rate over time, avg duration over time (last 24h)
  - Recent incidents list: latest failed runs with repo/pipeline/branch/actor/time

- Pipelines Page
  - Table: Repo, Pipeline, Last run status/time, Success rate (24h), Avg duration (24h)
  - Filters: repo, branch, status; pagination

- Pipeline Detail
  - Header: Repo / Pipeline name, quick metrics (24h/7d)
  - Runs list: last N runs with status, duration, branch, actor
  - Run detail drawer/modal: steps, timing, log tail, artifacts link
  - Alert policy editor: toggles/inputs for rules, routes, dedup, quiet hours, test-alert button

- Settings
  - Integrations: GitHub webhook secret; Slack and Email configuration
  - Users (optional PoC): manage local users
  - Audit logs viewer

Interaction notes
- Live updates via server-sent events or polling (5–10s) for PoC simplicity
- Skeleton loaders and optimistic updates for policy edits

---

### Components and services

- Services (backend)
  - `AuthService`: local user auth, session management
  - `WebhookService`: validate HMAC, persist raw events, enqueue
  - `NormalizationService`: map GitHub payloads to internal models, upsert
  - `MetricsService`: compute and persist rollups; query time series
  - `AlertService`: evaluate policies, dedup, dispatch via `Notifier`
  - `Notifier`: SlackProvider, EmailProvider with retries/backoff
  - `AuditService`: record config changes and alert dispatches

- Frontend (key components)
  - `OverviewPage`, `PipelinesPage`, `PipelineDetailPage`, `SettingsPage`
  - `KPITiles`, `TimeSeriesChart`, `PipelinesTable`, `RunsTable`, `RunDetailDrawer`, `AlertPolicyForm`

---

### Security considerations

- Webhooks: enforce `X-Hub-Signature-256`, constant-time compare, replay protection via Redis nonce with short TTL
- Auth: bcrypt password hashing; session cookie `HttpOnly`, `Secure` when TLS; CSRF protection for mutations
- Least-privilege GitHub token (if used for backfill); do not persist secrets in logs

---

### Operations

- Local: docker-compose for Postgres, Redis, API, Web, Worker, Mailhog (optional), and a Slack webhook URL/env
- Health/Readiness: `/api/health`, `/api/ready` checked by process manager
- Purge: scheduled worker to enforce 30-day retention
- Config: `.env` for PoC; environment validation on boot

---

### Open items

- Choose Slack integration approach: Incoming Webhook vs Bot token (Bot enables threading/DMs)
- Email for PoC: local SMTP (Mailhog) vs sandbox provider
- Simple login persistence: seed admin user; password reset flow optional


