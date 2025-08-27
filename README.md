### CI/CD Pipeline Health Dashboard (PoC)

Run locally with Docker:

1. Copy env variables (adjust secrets):
   - Set `SESSION_SECRET`, `GITHUB_WEBHOOK_SECRET`, optionally `SLACK_WEBHOOK_URL`.
2. Start services:
```
docker compose up --build
```
3. API health:
```
curl http://localhost:3000/api/health
```

Default services
- API: http://localhost:3000
- Postgres: localhost:5433 (db: dashboard, user: postgres, pass: postgres)
- Mailhog: http://localhost:8025 (SMTP: 1025)

GitHub webhook
- URL: `http://<your-ip>:3000/api/webhooks/github`
- Secret: set to env `GITHUB_WEBHOOK_SECRET`
- Events: `workflow_run`, `workflow_job`

Endpoints (auth required for reads)
- `POST /api/auth/login` body `{ username, password }`
- `GET /api/pipelines`, `GET /api/pipelines/:id`, `GET /api/pipelines/:id/runs`, `GET /api/metrics/overview`

Database init
- Schema auto-creates on startup


