import { pool } from './db.js';

export async function ensureSchema() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      create extension if not exists pgcrypto;
      create table if not exists "user" (
        id uuid primary key default gen_random_uuid(),
        username text unique not null,
        password_hash text not null,
        created_at timestamptz not null default now()
      );

      create table if not exists repository (
        id uuid primary key default gen_random_uuid(),
        provider text not null check (provider = 'github'),
        owner text not null,
        name text not null,
        unique(provider, owner, name)
      );

      create table if not exists pipeline (
        id uuid primary key default gen_random_uuid(),
        repository_id uuid not null references repository(id) on delete cascade,
        name text not null,
        provider_key text not null,
        unique(repository_id, name)
      );

      create table if not exists run (
        id uuid primary key default gen_random_uuid(),
        pipeline_id uuid not null references pipeline(id) on delete cascade,
        provider_run_id text not null,
        status text not null,
        conclusion text,
        branch text,
        sha text,
        actor text,
        started_at timestamptz,
        ended_at timestamptz,
        duration_sec integer,
        raw_payload jsonb not null,
        unique(pipeline_id, provider_run_id)
      );

      create table if not exists run_step (
        id uuid primary key default gen_random_uuid(),
        run_id uuid not null references run(id) on delete cascade,
        name text not null,
        status text not null,
        conclusion text,
        started_at timestamptz,
        ended_at timestamptz,
        duration_sec integer
      );

      create table if not exists metrics_rollup (
        id uuid primary key default gen_random_uuid(),
        pipeline_id uuid not null references pipeline(id) on delete cascade,
        time_window text not null,
        bucket_start timestamptz not null,
        success_count integer not null default 0,
        failure_count integer not null default 0,
        avg_duration_sec integer,
        unique(pipeline_id, time_window, bucket_start)
      );

      create table if not exists alert_policy (
        id uuid primary key default gen_random_uuid(),
        pipeline_id uuid not null references pipeline(id) on delete cascade,
        on_failure boolean not null default true,
        consecutive_failures integer,
        duration_sla_sec integer,
        quiet_hours jsonb,
        routes jsonb not null,
        dedup_window_sec integer default 300,
        escalation jsonb
      );

      create table if not exists alert_event (
        id uuid primary key default gen_random_uuid(),
        pipeline_id uuid not null references pipeline(id) on delete cascade,
        run_id uuid references run(id) on delete set null,
        channel text not null,
        status text not null,
        message text,
        created_at timestamptz not null default now()
      );

      create table if not exists audit_log (
        id uuid primary key default gen_random_uuid(),
        actor text not null,
        action text not null,
        entity text not null,
        entity_id text,
        meta jsonb,
        created_at timestamptz not null default now()
      );

      create index if not exists idx_run_pipeline_status_ended on run(pipeline_id, status, ended_at desc);
      create index if not exists idx_run_pipeline_conclusion_ended on run(pipeline_id, conclusion, ended_at desc);
      create index if not exists idx_rollup_pipeline_time_window_bucket on metrics_rollup(pipeline_id, time_window, bucket_start desc);
    `);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function seedAdminUser() {
  const username = process.env.SEED_ADMIN_USERNAME;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!username || !password) return;
  // dynamic import to avoid top-level dependency in schema
  const { default: bcrypt } = await import('bcryptjs');
  const hash = bcrypt.hashSync(password, 10);
  await pool.query(
    'insert into "user" (username, password_hash) values ($1, $2) on conflict (username) do nothing',
    [username, hash]
  );
}


