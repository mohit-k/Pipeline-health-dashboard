### CI/CD Pipeline Health Dashboard — Requirements Analysis

#### Overview
Build a PoC dashboard to monitor GitHub Actions pipeline executions with real-time metrics, basic alerting, and a simple UI. PoC runs locally first; later deployable to AWS. No implementation in this phase.
s
#### In-Scope (PoC)
- GitHub Actions as the sole CI provider
- Webhook-based ingestion (no polling)
- Simple username/password login (no SSO), single team
- Barebones UI: KPI tiles + tables, minimal charts
- Alerts to Slack and Email (local-friendly tooling)
- Seconds-level freshness target; small scale with possible concurrency
- Data retention for 1 month
- No public SaaS; private network/VPC only; audit logs required

#### Key Features
- Ingestion
  - Receive GitHub Actions webhooks: `workflow_run`, `workflow_job`
  - Normalize events into internal entities: Repository, Pipeline (workflow), Run, RunStep
  - Idempotent upsert keyed by provider and run ID; handle duplicate deliveries
- Metrics
  - Success/failure rate over time windows (24h/7d/custom)
  - Average/median/P95 build duration
  - Last build status per pipeline
  - Small, precomputed rollups for fast load
- Logs and Run Details
  - Recent runs list with status, branch, actor, duration
  - Run detail with steps and timing; log preview (tail) with on-demand fetch
- Alerting
  - Slack and Email notifications on failures and policy breaches
  - Routing rules per pipeline; deduplication, retries, escalation, quiet hours
- UI
  - Overview: KPI tiles (Success rate, Avg duration, Failing now, Total pipelines)
  - Pipelines table: last run status/time, success rate, avg duration
  - Pipeline detail: history (last N runs), metrics, logs, alert policy controls
- Security & Governance
  - Simple login; local user store for PoC
  - Signed webhooks (HMAC) validation
  - Audit logs for configuration changes and alert dispatches

#### Out of Scope (PoC)
- Jenkins/GitLab/CircleCI/Azure DevOps
- SSO/RBAC beyond a single team and simple roles
- Complex dashboards and advanced visualizations

#### Technical Choices (PoC-oriented)
- Backend: Node.js + TypeScript (Express or NestJS). Alternative: Python FastAPI if preferred.
- Storage: PostgreSQL for entities/metrics; JSONB for raw webhook payloads
- Cache/Queue: Redis + BullMQ for ingestion/aggregation/alerts
- Frontend: React + Next.js (TypeScript), Tailwind CSS, Recharts (or Chart.js)
- Alerting: Slack (Bot token or Incoming Webhook), Email (SMTP via local MTA or lightweight provider); abstracted behind an internal notifier
- Packaging/Deploy: Docker; docker-compose locally. Future: AWS (ECS/EKS), Terraform for IaC
- Observability: Structured JSON logs; minimal metrics; OpenTelemetry ready
- Secrets: Local dotenv for PoC; future AWS Secrets Manager

#### External APIs/Integrations
- GitHub Actions
  - Webhooks: `workflow_run`, `workflow_job`
  - REST/GraphQL (optional) for backfill or log/artifact retrieval
- Slack
  - `chat.postMessage` (Bot token) or Incoming Webhooks
- Email
  - SMTP (e.g., mailutils/postfix locally) or transactional provider later (SES/SendGrid)

#### Internal API (Proposed)
- Auth
  - `POST /api/login`, `POST /api/logout`, `GET /api/me`
- Webhooks
  - `POST /api/webhooks/github` (HMAC signature validation)
- Pipelines/Runs
  - `GET /api/pipelines?filters=...`
  - `GET /api/pipelines/:id`
  - `GET /api/pipelines/:id/runs?limit=...`
  - `GET /api/runs/:runId`
  - `GET /api/runs/:runId/logs?range=tail|offset`
- Metrics
  - `GET /api/metrics/overview?window=24h|7d|custom`
  - `GET /api/metrics/pipelines/:id?window=...`
- Alerts
  - `GET/PUT /api/pipelines/:id/alerts` (policy, channels, quiet hours)
  - `POST /api/test-alert`
- Admin/Health
  - `GET /api/health`, `GET /api/ready`, `GET /api/audit-logs`

#### Data Model (High Level)
- Organization (single org/team in PoC)
- Repository (GitHub repo identifiers)
- Pipeline (workflow, provider+repo+name)
- Run (provider run ID, status, conclusion, timestamps, duration, branch, SHA, actor)
- RunStep (name, status, start/end, duration)
- MetricsRollup (per pipeline per window; counts and duration stats)
- AlertPolicy (rules, thresholds, routing, quiet hours)
- AlertEvent (notification attempts/results)
- User (simple auth)
- AuditLog (who/what/when)

#### Non-Functional Requirements
- Performance: dashboard initial load < 2s at PoC scale; indexed queries; caching for hot metrics
- Freshness: webhook-driven; seconds-level pipeline updates
- Reliability: at-least-once processing; idempotent upserts; retry with jitter; dead-letter for failed jobs
- Security: HMAC webhook validation; least-privilege GitHub app/token; encryption in transit; secrets not in code
- Retention: 1 month for runs/log tails/metrics; configurable purge jobs
- Compliance: private network/VPC only when hosted; audit logs retained 3 months minimum

#### Alerting Policies (PoC)
- Triggers
  - On failure (immediate)
  - On consecutive failures N>=2
  - On duration SLA breach (run > threshold)
- Routing
  - Per pipeline to Slack channel(s) and/or email list(s)
- Control
  - Quiet hours schedule; per-policy rate limits; deduplication window; escalation to email if Slack fails

#### Risks and Mitigations
- GitHub rate limits: Prefer webhooks; use conditional requests (ETag/If-Modified-Since) for any backfill
- Log volume/storage: Store only tail/metadata; fetch full logs on demand via signed URL or API
- Event variance: Versioned payload contracts; robust validation
- Alert fatigue: Dedup/throttle; policy-level quiet hours and escalation

#### Delivery Plan (Incremental)
1) PoC core
   - Webhook ingestion, normalization, idempotent storage
   - Overview metrics (success rate, avg duration, failing now) and pipelines table
   - Slack + Email alerts on failures (basic policy)
   - Simple login, audit logs
2) Enhancements
   - Duration SLA, consecutive-failure policies, quiet hours/dedup/escalation
   - Rollups and trend charts; run detail with log tail
3) Cloud-ready
   - Docker images, IaC for AWS, secrets manager, basic observability

#### Success Criteria
- Accurate real-time status within seconds of GitHub webhook delivery
- Alerts reach Slack/Email within 1 minute, deduplicated and respecting quiet hours
- Overview metrics match GitHub for sampled pipelines within 1–2%
- Onboard a new repo/workflow in under 10 minutes

#### Open Questions
- Preferred simple login mechanism (local users vs. lightweight OAuth to GitHub but still “simple”)?
- Slack integration method preference (Incoming Webhook vs Bot user)?
- For email in PoC, is local SMTP acceptable or should we use a sandboxed provider?


