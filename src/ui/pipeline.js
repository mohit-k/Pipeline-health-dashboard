function param(name){ return new URLSearchParams(location.search).get(name); }
function fmtDate(x){ return x ? new Date(x).toLocaleString() : '-'; }

async function getPipeline(id){ const r = await fetch(`/api/pipelines/${id}`); if(!r.ok) throw new Error('auth'); return r.json(); }
async function getRuns(id){ const r = await fetch(`/api/pipelines/${id}/runs?limit=20`); if(!r.ok) throw new Error('auth'); return r.json(); }

async function refresh(){
  const id = param('id');
  const [p, runs] = await Promise.all([getPipeline(id), getRuns(id)]);
  document.getElementById('title').textContent = `${p.repo} / ${p.name}`;
  const m = p.metrics?.windows?.['24h'] || {};
  const avg = (m.avg_duration_sec||0);
  document.getElementById('metrics').textContent = `24h: success=${m.success||0} failure=${m.failure||0} avg=${Number(avg||0).toFixed(0)}`;
  const body = document.getElementById('runsBody');
  body.innerHTML = '';
  (runs.items||[]).forEach(it => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${it.status}</td><td>${it.conclusion||'-'}</td><td>${it.branch||'-'}</td><td>${it.actor||'-'}</td><td>${it.durationSec||'-'}</td><td>${fmtDate(it.endedAt)}</td>`;
    body.appendChild(tr);
  });
}

refresh();
setInterval(refresh, 10000);


