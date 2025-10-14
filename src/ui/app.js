async function login(username, password) {
  const res = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  if (!res.ok) throw new Error('Login failed');
  return res.json();
}

async function fetchOverview() {
  const res = await fetch('/api/metrics/overview');
  if (!res.ok) throw new Error('Auth required');
  return res.json();
}

async function fetchPipelines() {
  const res = await fetch('/api/pipelines');
  if (!res.ok) throw new Error('Auth required');
  return res.json();
}

const form = document.getElementById('loginForm');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  document.getElementById('loginStatus').textContent = '...';
  try {
    await login(document.getElementById('username').value, document.getElementById('password').value);
    document.getElementById('loginStatus').textContent = 'Logged in';
    await refresh();
  } catch (e) {
    document.getElementById('loginStatus').textContent = 'Login failed';
  }
});

function fmtPct(x){ return (Number(x||0)*100).toFixed(1)+'%'; }
function fmtDate(x){ return x ? new Date(x).toLocaleString() : '-'; }

async function refresh(){
  try {
    const [ov, pl] = await Promise.all([fetchOverview(), fetchPipelines()]);
    document.getElementById('kpiSuccess').textContent = fmtPct(ov.successRate);
    document.getElementById('kpiDuration').textContent = Number(ov.avgDurationSec||0).toFixed(0);
    document.getElementById('kpiPipelines').textContent = ov.totalPipelines;
    document.getElementById('kpiFailing').textContent = ov.failingNow;
    const body = document.getElementById('pipelinesBody');
    body.innerHTML = '';
    (pl.items||[]).forEach(it => {
      const tr = document.createElement('tr');
      const status = it.lastRun?.conclusion || it.lastRun?.status || '-';
      tr.innerHTML = `<td>${it.repo||'-'}</td><td><a href="/pipeline.html?id=${it.id}">${it.name}</a></td><td>${status}</td><td>${fmtDate(it.lastRun?.endedAt)}</td>`;
      body.appendChild(tr);
    });
    document.getElementById('pipelinesCount').textContent = `${(pl.items||[]).length} items`;
  } catch (e) {
    // not logged in yet
  }
}

refresh();
setInterval(refresh, 10000);


