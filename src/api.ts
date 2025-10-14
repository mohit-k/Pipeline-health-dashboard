import { Router } from 'express';
import { query } from './db.js';
import { requireAuth } from './auth.js';

export const apiRouter = Router();

apiRouter.get('/pipelines', requireAuth, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const items = await query(
    `select p.id, r.owner || '/' || r.name as repo, p.name,
            (select jsonb_build_object('id', run.id, 'status', run.status, 'conclusion', run.conclusion, 'endedAt', run.ended_at)
             from run where run.pipeline_id = p.id order by run.ended_at desc nulls last limit 1) as lastRun
     from pipeline p join repository r on r.id = p.repository_id
     order by p.id desc limit $1`,
    [limit]
  );
  res.json({ items: items.rows, nextCursor: null });
});

apiRouter.get('/pipelines/:id', requireAuth, async (req, res) => {
  const id = req.params.id;
  const pipeline = await query(`select p.id, r.owner || '/' || r.name as repo, p.name, p.provider_key from pipeline p join repository r on r.id = p.repository_id where p.id = $1`, [id]);
  if (!pipeline.rows[0]) return res.status(404).json({ error: 'Not found' });
  const stats24h = await query(
    `select
      sum(case when conclusion = 'success' then 1 else 0 end) as success,
      sum(case when conclusion = 'failure' then 1 else 0 end) as failure,
      avg(duration_sec) as avg_duration_sec
     from run where pipeline_id = $1 and ended_at > now() - interval '24 hours'`,
    [id]
  );
  res.json({ ...pipeline.rows[0], metrics: { windows: { '24h': stats24h.rows[0] } } });
});

apiRouter.get('/pipelines/:id/runs', requireAuth, async (req, res) => {
  const id = req.params.id;
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const runs = await query(
    `select id, status, conclusion, branch, sha, actor, started_at as "startedAt", ended_at as "endedAt", duration_sec as "durationSec"
     from run where pipeline_id = $1 order by coalesce(ended_at, started_at) desc nulls last limit $2`,
    [id, limit]
  );
  res.json({ items: runs.rows, nextCursor: null });
});

apiRouter.get('/runs/:runId', requireAuth, async (req, res) => {
  const runId = req.params.runId;
  const r = await query('select * from run where id = $1', [runId]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Not found' });
  res.json(r.rows[0]);
});

apiRouter.get('/metrics/overview', requireAuth, async (_req, res) => {
  const stats = await query(
    `select
      sum(case when conclusion = 'success' then 1 else 0 end)::float / nullif(count(*),0) as successRate,
      avg(duration_sec) as avgDurationSec
     from run where ended_at > now() - interval '24 hours'`
  );
  const totalPipelines = await query('select count(*)::int as c from pipeline');
  const failingNow = await query(
    `select count(distinct p.id)::int as c
     from pipeline p join run r on r.pipeline_id = p.id
     where r.ended_at = (select max(ended_at) from run r2 where r2.pipeline_id = p.id)
       and r.conclusion = 'failure'`
  );
  const successRate = Number((stats.rows[0] as any)?.successrate ?? (stats.rows[0] as any)?.successRate ?? 0);
  const avgDurationSec = Number((stats.rows[0] as any)?.avgdurationsec ?? (stats.rows[0] as any)?.avgDurationSec ?? 0);
  res.json({
    successRate,
    avgDurationSec,
    totalPipelines: totalPipelines.rows[0].c,
    failingNow: failingNow.rows[0].c
  });
});


