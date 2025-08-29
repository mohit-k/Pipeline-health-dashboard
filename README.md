### CI/CD Pipeline Health Dashboard (PoC)

Run locally with Docker:

1. Copy env variables (adjust secrets):
   - Set `SESSION_SECRET`, `GITHUB_WEBHOOK_SECRET`, optionally `SLACK_WEBHOOK_URL`.
   - Optionally set `SEED_ADMIN_USERNAME` and `SEED_ADMIN_PASSWORD` to auto-create a login user.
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
 - Admin user auto-seeding when `SEED_ADMIN_USERNAME` and `SEED_ADMIN_PASSWORD` are provided

User creation (automatic or manual)
- Automatic: set in compose env:
```
SEED_ADMIN_USERNAME=admin
SEED_ADMIN_PASSWORD=admin123
```
- Manual fallback:
```
docker compose exec api node -e "console.log(require('bcryptjs').hashSync('admin123',10))"
docker compose exec -T db psql -U postgres -d dashboard -c "insert into \"user\" (username,password_hash) values ('admin','<HASH>');"
```

Web UI
- Dashboard at `http://localhost:3000/` (serves static UI)
- Login with the seeded credentials and trigger GitHub Actions to see data populate

CI for this repo
- `.github/workflows/ci.yml` builds the TypeScript project and Docker image on push/PR/dispatch.

Changelog (highlights)
- Backend API (Express/TS), schema initialization, session auth
- GitHub webhook with HMAC validation, run upsert
- Read APIs for pipelines/runs/metrics
- Slack/Email notifier stubs
- Static UI (overview, pipelines, pipeline detail)
- Dockerfile and docker-compose (API, Postgres, Mailhog)
- Startup retry for DB readiness
- Auto admin seeding via `SEED_ADMIN_*`


