import { Router } from 'express';
import crypto from 'crypto';
import { query } from './db.js';

export const githubRouter = Router();

function verifySignature(secret: string, payload: string, signature256?: string) {
  if (!signature256) return false;
  const hmac = crypto.createHmac('sha256', secret);
  const digest = 'sha256=' + hmac.update(payload).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(signature256));
}

githubRouter.post('/webhooks/github', async (req, res) => {
  const secret = process.env.GITHUB_WEBHOOK_SECRET || '';
  const sig = req.header('x-hub-signature-256') || req.header('X-Hub-Signature-256');
  const event = req.header('x-github-event') || req.header('X-GitHub-Event');
  const rawBody = (req as any).body as Buffer;
  const raw = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : JSON.stringify(req.body || {});
  if (event === 'ping') {
    return res.status(200).json({ ok: true });
  }
  if (!verifySignature(secret, raw, sig || undefined)) {
    // eslint-disable-next-line no-console
    console.error('Webhook signature verification failed');
    return res.status(400).json({ error: 'Invalid signature' });
  }
  try {
    const payload = JSON.parse(raw || '{}');
    if (event === 'workflow_run') {
      await upsertWorkflowRun(payload);
    } else if (event === 'workflow_job') {
      await upsertWorkflowJob(payload);
    }
    // eslint-disable-next-line no-console
    console.log('Webhook accepted', { event });
    res.status(202).json({ queued: true });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('Webhook processing failed', e);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

async function upsertWorkflowRun(p: any) {
  const repo = p.repository; // {owner, name}
  const run = p.workflow_run;
  if (!repo || !run) return;
  const owner = repo.owner.login;
  const name = repo.name;
  const pipelineName = run.name || run.display_title || 'workflow';
  const started = run.run_started_at ? new Date(run.run_started_at) : null;
  const ended = run.updated_at ? new Date(run.updated_at) : null;
  const durationSec = started && ended ? Math.floor((ended.getTime() - started.getTime()) / 1000) : null;
  const status = run.status; // queued, in_progress, completed
  const conclusion = run.conclusion; // success, failure, etc.
  const branch = run.head_branch;
  const sha = run.head_sha;
  const actor = run.actor?.login || run.triggering_actor?.login;

  const repoRes = await query<{ id: string }>(
    `insert into repository(provider, owner, name)
     values('github', $1, $2)
     on conflict(provider, owner, name) do update set name = EXCLUDED.name
     returning id`,
    [owner, name]
  );
  const repositoryId = repoRes.rows[0].id;

  const plRes = await query<{ id: string }>(
    `insert into pipeline(repository_id, name, provider_key)
     values($1, $2, $3)
     on conflict(repository_id, name) do update set provider_key = EXCLUDED.provider_key
     returning id`,
    [repositoryId, pipelineName, String(run.workflow_id || run.id)]
  );
  const pipelineId = plRes.rows[0].id;

  await query(
    `insert into run(pipeline_id, provider_run_id, status, conclusion, branch, sha, actor, started_at, ended_at, duration_sec, raw_payload)
     values($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     on conflict(pipeline_id, provider_run_id) do update set
       status = EXCLUDED.status,
       conclusion = EXCLUDED.conclusion,
       ended_at = EXCLUDED.ended_at,
       duration_sec = EXCLUDED.duration_sec,
       raw_payload = EXCLUDED.raw_payload`,
    [
      pipelineId,
      String(run.id),
      status,
      conclusion,
      branch,
      sha,
      actor,
      started,
      ended,
      durationSec,
      p
    ]
  );
}

async function upsertWorkflowJob(p: any) {
  // Minimal: could map to steps per run if needed; omitted for PoC brevity.
  return;
}


