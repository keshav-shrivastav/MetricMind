/* ═══════════════════════════════════════════════════════════
   UsageIQ — Analytics Dashboard
   app.js — Pure browser JS, no dependencies except Chart.js
   ═══════════════════════════════════════════════════════════ */

'use strict';

/* ─────────────────────────────────────────────────────────
   GLOBAL STATE
───────────────────────────────────────────────────────── */
const dashboardData = {
  metrics: {},   // { "Active Users": [120,135,...], ... }
  months:  [],   // ["Jan-26","Feb-26", ...]
  raw:     []    // original parsed rows
};

const CHART_PALETTE = [
  '#39d0f0','#f0a030','#3fb950','#f85149',
  '#bc8cff','#58a6ff','#ff8c42','#79c0ff'
];

const SAMPLE_CSV = `Metric,Jan-26,Feb-26,Mar-26,Apr-26,May-26
Active Users,120,135,140,138,145
Reporting Users,35,38,41,42,46
Standard Users,85,97,99,96,99
Total Logins,4500,4700,5200,5100,5600
Reports Generated,1100,1150,1200,1300,1400
Data Loads,450,470,500,490,550
API Calls,15000,17000,18000,21000,25000`;

/* Active chart instances — stored so we can destroy/recreate */
const charts = {};

/* Sort state for historical table */
let tableSortCol = null;
let tableSortDir = 'asc';

/* Active page */
let currentPage = 'overview';

/* Date range filter (months from end: null = all) */
let filterRange = null;

/* ─────────────────────────────────────────────────────────
   INIT
───────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  initNav();
  initUpload();
  initTheme();
  initFilters();
  initHamburger();
});

/* ─────────────────────────────────────────────────────────
   NAVIGATION
───────────────────────────────────────────────────────── */
function initNav() {
  document.querySelectorAll('.nav-item').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      const page = link.dataset.page;
      navigateTo(page);
      // Close sidebar on mobile
      if (window.innerWidth <= 900) {
        document.getElementById('sidebar').classList.remove('open');
      }
    });
  });
}

function navigateTo(page) {
  // Update nav
  document.querySelectorAll('.nav-item').forEach(l => {
    l.classList.toggle('active', l.dataset.page === page);
  });

  // Update pages
  document.querySelectorAll('.page').forEach(p => {
    p.classList.toggle('active', p.id === `page-${page}`);
  });

  // Breadcrumb
  const label = document.querySelector(`[data-page="${page}"] .nav-label`);
  if (label) document.getElementById('breadcrumbCurrent').textContent = label.textContent;

  currentPage = page;

  // Refresh page-specific content if data loaded
  if (Object.keys(dashboardData.metrics).length > 0) {
    renderCurrentPage();
  }
}

/* ─────────────────────────────────────────────────────────
   HAMBURGER (mobile)
───────────────────────────────────────────────────────── */
function initHamburger() {
  document.getElementById('hamburger').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });
}

/* ─────────────────────────────────────────────────────────
   THEME TOGGLE
───────────────────────────────────────────────────────── */
function initTheme() {
  const btn = document.getElementById('themeToggle');
  const icon = document.getElementById('themeIcon');
  let dark = true;

  // Respect OS preference
  if (window.matchMedia('(prefers-color-scheme: light)').matches) {
    dark = false;
    document.body.classList.remove('dark');
    document.body.classList.add('light');
    icon.textContent = '☾';
  }

  btn.addEventListener('click', () => {
    dark = !dark;
    document.body.classList.toggle('dark', dark);
    document.body.classList.toggle('light', !dark);
    icon.textContent = dark ? '☀' : '☾';
    // Redraw charts for theme
    if (Object.keys(dashboardData.metrics).length > 0) {
      renderCurrentPage();
    }
  });
}

/* ─────────────────────────────────────────────────────────
   FILTERS
───────────────────────────────────────────────────────── */
function initFilters() {
  document.getElementById('dateRangeFilter').addEventListener('change', e => {
    filterRange = e.target.value === 'all' ? null : parseInt(e.target.value);
    if (Object.keys(dashboardData.metrics).length > 0) renderCurrentPage();
  });
}

function getFilteredData() {
  if (!filterRange) return { months: dashboardData.months, metrics: dashboardData.metrics };

  const months = dashboardData.months.slice(-filterRange);
  const metrics = {};
  Object.keys(dashboardData.metrics).forEach(k => {
    metrics[k] = dashboardData.metrics[k].slice(-filterRange);
  });
  return { months, metrics };
}

/* ─────────────────────────────────────────────────────────
   FILE UPLOAD + CSV PARSING
───────────────────────────────────────────────────────── */
function initUpload() {
  const zone = document.getElementById('uploadZone');
  const input = document.getElementById('fileInput');

  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', e => {
    if (e.target.files[0]) readFile(e.target.files[0]);
  });

  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith('.csv')) readFile(file);
  });

  document.getElementById('loadSample').addEventListener('click', () => {
    parseCSV(SAMPLE_CSV);
    activateDashboard();
  });
}

function readFile(file) {
  const reader = new FileReader();
  reader.onload = e => {
    parseCSV(e.target.result);
    activateDashboard();
  };
  reader.readAsText(file);
}

function parseCSV(text) {
  const lines = text.trim().split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return;

  const headers = lines[0].split(',').map(h => h.trim());
  dashboardData.months = headers.slice(1);
  dashboardData.metrics = {};
  dashboardData.raw = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim());
    const metric = cols[0];
    const values = cols.slice(1).map(v => parseFloat(v.replace(/[^0-9.-]/g, '')) || 0);
    dashboardData.metrics[metric] = values;
    dashboardData.raw.push({ metric, values });
  }

  populateMetricSelectors();
}

function activateDashboard() {
  document.getElementById('uploadBanner').style.display = 'none';
  document.getElementById('mainContent').style.display = 'block';
  const dot = document.querySelector('.status-dot');
  dot.className = 'status-dot status-loaded';
  document.querySelector('.status-text').textContent =
    `${dashboardData.months.length} months · ${Object.keys(dashboardData.metrics).length} metrics`;
  renderCurrentPage();
}

/* ─────────────────────────────────────────────────────────
   POPULATE SELECTORS
───────────────────────────────────────────────────────── */
function populateMetricSelectors() {
  const metrics = Object.keys(dashboardData.metrics);

  // Explorer dropdown
  const explorerSel = document.getElementById('explorerMetric');
  explorerSel.innerHTML = '';
  metrics.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    explorerSel.appendChild(opt);
  });
  explorerSel.addEventListener('change', () => renderExplorer());

  // Multi-metric checkboxes
  const cbContainer = document.getElementById('metricCheckboxes');
  cbContainer.innerHTML = '';
  metrics.forEach((m, i) => {
    const label = document.createElement('label');
    label.className = 'metric-cb-label';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = m;
    cb.checked = i < 3;
    if (i < 3) label.classList.add('checked');
    cb.addEventListener('change', () => {
      label.classList.toggle('checked', cb.checked);
      renderMultiChart();
    });
    label.appendChild(cb);
    label.appendChild(document.createTextNode(m));
    cbContainer.appendChild(label);
  });

  // Date range options
  const months = dashboardData.months;
  const drFilter = document.getElementById('dateRangeFilter');
  drFilter.innerHTML = '<option value="all">All Months</option>';
  if (months.length >= 3) {
    const o = document.createElement('option');
    o.value = 3; o.textContent = 'Last 3 Months';
    drFilter.appendChild(o);
  }
  if (months.length >= 6) {
    const o = document.createElement('option');
    o.value = 6; o.textContent = 'Last 6 Months';
    drFilter.appendChild(o);
  }
}

/* ─────────────────────────────────────────────────────────
   RENDER DISPATCHER
───────────────────────────────────────────────────────── */
function renderCurrentPage() {
  switch (currentPage) {
    case 'overview':     renderOverview();     break;
    case 'adoption':     renderAdoption();     break;
    case 'health':       renderHealth();       break;
    case 'trends':       renderTrends();       break;
    case 'distribution': renderDistribution(); break;
    case 'insights':     renderInsights();     break;
    case 'explorer':     renderExplorer();     break;
    case 'historical':   renderHistorical();   break;
  }
}

/* ─────────────────────────────────────────────────────────
   HELPERS
───────────────────────────────────────────────────────── */
function latest(arr)   { return arr[arr.length - 1]; }
function prev(arr)     { return arr.length > 1 ? arr[arr.length - 2] : null; }
function pctChange(cur, prv) {
  if (prv === null || prv === 0) return null;
  return ((cur - prv) / Math.abs(prv)) * 100;
}
function fmt(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000)     return (n / 1_000).toFixed(1) + 'K';
  return n.toFixed(n % 1 !== 0 ? 1 : 0);
}
function fmtPct(n) {
  if (n === null) return null;
  return (n >= 0 ? '+' : '') + n.toFixed(1) + '%';
}

function destroyChart(id) {
  if (charts[id]) { charts[id].destroy(); delete charts[id]; }
}

function getCSS(varName) {
  return getComputedStyle(document.body).getPropertyValue(varName).trim();
}

function chartDefaults() {
  return {
    plugins: {
      legend: {
        labels: { color: getCSS('--text-secondary'), font: { family: 'Inter', size: 11 }, boxWidth: 10 }
      },
      tooltip: {
        backgroundColor: getCSS('--bg-elevated'),
        borderColor: getCSS('--border-subtle'),
        borderWidth: 1,
        titleColor: getCSS('--text-primary'),
        bodyColor: getCSS('--text-secondary'),
        padding: 10,
        cornerRadius: 6
      }
    },
    scales: {
      x: {
        grid: { color: getCSS('--border-subtle'), drawBorder: false },
        ticks: { color: getCSS('--text-muted'), font: { family: 'JetBrains Mono', size: 10 } }
      },
      y: {
        grid: { color: getCSS('--border-subtle'), drawBorder: false },
        ticks: { color: getCSS('--text-muted'), font: { family: 'JetBrains Mono', size: 10 },
          callback: v => fmt(v) }
      }
    },
    animation: { duration: 600 }
  };
}

function buildKPICard({ label, value, prevValue, accent, format }) {
  const cur = value;
  const prv = prevValue;
  const chg = pctChange(cur, prv);

  let changeHTML = '';
  if (chg !== null) {
    const cls = chg > 0 ? 'up' : chg < 0 ? 'down' : 'neutral';
    const arrow = chg > 0 ? '▲' : chg < 0 ? '▼' : '—';
    changeHTML = `<span class="kpi-change ${cls}">${arrow} ${Math.abs(chg).toFixed(1)}%</span>`;
  }

  const prevHTML = prv !== null
    ? `<span class="kpi-prev">prev ${format ? format(prv) : fmt(prv)}</span>`
    : '';

  return `
    <div class="kpi-card" style="--kpi-accent:${accent || 'var(--accent-cyan)'}">
      <div class="kpi-label">${label}</div>
      <div class="kpi-value">${format ? format(cur) : fmt(cur)}</div>
      <div class="kpi-footer">
        ${prevHTML}
        ${changeHTML}
      </div>
    </div>`;
}

/* ─────────────────────────────────────────────────────────
   PAGE: OVERVIEW
───────────────────────────────────────────────────────── */
function renderOverview() {
  const { metrics, months } = getFilteredData();
  const container = document.getElementById('overviewKpis');
  const metricKeys = Object.keys(metrics);

  document.getElementById('overviewSubtitle').textContent =
    months.length ? `Latest period: ${months[months.length - 1]}` : 'No data';

  const kpiAccents = [
    'var(--accent-cyan)',
    'var(--accent-green)',
    'var(--accent-amber)',
    'var(--accent-purple)',
    'var(--accent-blue)',
    'var(--accent-orange)',
    'var(--accent-red)'
  ];

  container.innerHTML = metricKeys.map((k, i) => {
    const vals = metrics[k];
    return buildKPICard({
      label: k,
      value: latest(vals),
      prevValue: prev(vals),
      accent: kpiAccents[i % kpiAccents.length]
    });
  }).join('');
}

/* ─────────────────────────────────────────────────────────
   PAGE: ADOPTION
───────────────────────────────────────────────────────── */
function renderAdoption() {
  const { metrics, months } = getFilteredData();
  const container = document.getElementById('adoptionKpis');

  const get = key => metrics[key] ? latest(metrics[key]) : null;
  const getPrev = key => metrics[key] ? prev(metrics[key]) : null;

  const au  = get('Active Users'),  auP  = getPrev('Active Users');
  const ru  = get('Reporting Users'), ruP = getPrev('Reporting Users');
  const su  = get('Standard Users'), suP  = getPrev('Standard Users');
  const tl  = get('Total Logins'),  tlP  = getPrev('Total Logins');

  const reportingAdoption = (au && ru)       ? (ru / au * 100) : null;
  const reportingAdoptionP = (auP && ruP)    ? (ruP / auP * 100) : null;
  const stdPct     = (au && su)              ? (su / au * 100) : null;
  const stdPctP    = (auP && suP)            ? (suP / auP * 100) : null;
  const userGrowth    = pctChange(au, auP);
  const loginGrowth   = pctChange(tl, tlP);

  const cards = [];

  if (reportingAdoption !== null) {
    cards.push(buildKPICard({
      label: 'Reporting Adoption %',
      value: reportingAdoption,
      prevValue: reportingAdoptionP,
      accent: 'var(--accent-cyan)',
      format: v => v.toFixed(1) + '%'
    }));
  }

  if (stdPct !== null) {
    cards.push(buildKPICard({
      label: 'Standard User %',
      value: stdPct,
      prevValue: stdPctP,
      accent: 'var(--accent-blue)',
      format: v => v.toFixed(1) + '%'
    }));
  }

  if (au !== null && auP !== null) {
    cards.push(buildKPICard({
      label: 'User Growth %',
      value: userGrowth,
      prevValue: 0,
      accent: userGrowth >= 0 ? 'var(--accent-green)' : 'var(--accent-red)',
      format: v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%'
    }));
  }

  if (tl !== null && tlP !== null) {
    cards.push(buildKPICard({
      label: 'Login Growth %',
      value: loginGrowth,
      prevValue: 0,
      accent: loginGrowth >= 0 ? 'var(--accent-amber)' : 'var(--accent-red)',
      format: v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%'
    }));
  }

  // Add raw latest values too
  Object.keys(metrics).forEach((k, i) => {
    const vals = metrics[k];
    cards.push(buildKPICard({
      label: k,
      value: latest(vals),
      prevValue: prev(vals),
      accent: CHART_PALETTE[i % CHART_PALETTE.length]
    }));
  });

  container.innerHTML = cards.join('');
}

/* ─────────────────────────────────────────────────────────
   PAGE: HEALTH SCORE
───────────────────────────────────────────────────────── */
function renderHealth() {
  const { metrics, months } = getFilteredData();

  // Compute component growth rates
  const growthOf = key => {
    const vals = metrics[key];
    if (!vals || vals.length < 2) return 0;
    const c = latest(vals), p = prev(vals);
    return p === 0 ? 0 : ((c - p) / Math.abs(p)) * 100;
  };

  const userGrowth    = growthOf('Active Users');
  const reportingPct  = (() => {
    const au = metrics['Active Users'], ru = metrics['Reporting Users'];
    if (!au || !ru) return 0;
    return (latest(ru) / latest(au)) * 100;
  })();
  const loginGrowth   = growthOf('Total Logins');
  const dataGrowth    = growthOf('Data Loads');
  const apiGrowth     = growthOf('API Calls');

  // Normalize each component to 0-100 via sigmoid-like clamp
  const norm = v => Math.max(0, Math.min(100, 50 + v * 2));

  const components = {
    'User Growth (40%)'     : { weight: 0.40, raw: userGrowth,   normed: norm(userGrowth) },
    'Reporting Adoption (20%)': { weight: 0.20, raw: reportingPct, normed: Math.min(100, reportingPct) },
    'Login Growth (20%)'    : { weight: 0.20, raw: loginGrowth,  normed: norm(loginGrowth) },
    'Data Load Growth (10%)'  : { weight: 0.10, raw: dataGrowth,   normed: norm(dataGrowth) },
    'API Growth (10%)'      : { weight: 0.10, raw: apiGrowth,    normed: norm(apiGrowth) }
  };

  const score = Object.values(components).reduce((sum, c) => sum + c.normed * c.weight, 0);

  const { label, cls, glow, ringColor } = (() => {
    if (score >= 90) return { label: 'Excellent',  cls: 'health-excellent', glow: 'rgba(63,185,80,0.2)',  ringColor: '#3fb950' };
    if (score >= 75) return { label: 'Healthy',    cls: 'health-healthy',   glow: 'rgba(57,208,240,0.2)', ringColor: '#39d0f0' };
    if (score >= 60) return { label: 'Watchlist',  cls: 'health-watchlist', glow: 'rgba(240,160,48,0.2)', ringColor: '#f0a030' };
    return                  { label: 'At Risk',    cls: 'health-at-risk',   glow: 'rgba(248,81,73,0.2)',  ringColor: '#f85149' };
  })();

  // Score ring SVG
  const r = 60;
  const circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;

  document.getElementById('healthScoreCard').innerHTML = `
    <style>.health-score-card { --health-glow: ${glow}; }</style>
    <div class="health-score-label">Customer Health Score</div>
    <div class="health-score-ring">
      <svg viewBox="0 0 140 140">
        <circle class="health-ring-bg" cx="70" cy="70" r="${r}" />
        <circle class="health-ring-fill"
          cx="70" cy="70" r="${r}"
          stroke="${ringColor}"
          stroke-dasharray="${circ}"
          stroke-dashoffset="${circ - dash}"
        />
      </svg>
      <div class="health-score-number">
        <span class="score-val">${Math.round(score)}</span>
        <span class="score-unit">/ 100</span>
      </div>
    </div>
    <div class="health-badge ${cls}">${label}</div>
    <div style="font-size:12px;color:var(--text-muted);text-align:center;margin-top:4px">
      ${months.length ? `As of ${months[months.length - 1]}` : ''}
    </div>`;

  // Breakdown bars
  document.getElementById('healthBreakdown').innerHTML = `
    <div class="chart-header"><span class="chart-title">Score Components</span></div>
    ${Object.entries(components).map(([name, c]) => `
      <div class="breakdown-item">
        <div class="breakdown-header">
          <span class="breakdown-name">${name}</span>
          <span class="breakdown-val" style="color:${c.raw >= 0 ? 'var(--accent-green)' : 'var(--accent-red)'}">
            ${c.raw >= 0 ? '+' : ''}${c.raw.toFixed(1)}%
          </span>
        </div>
        <div class="breakdown-bar-bg">
          <div class="breakdown-bar-fill" style="width:${c.normed}%;background:${ringColor}"></div>
        </div>
      </div>`).join('')}`;

  // Health over time (compute for each month)
  if (months.length > 1) {
    const healthSeries = months.map((_, idx) => {
      const gOf = key => {
        const vals = metrics[key];
        if (!vals || idx < 1) return 0;
        const c = vals[idx], p = vals[idx - 1];
        return p === 0 ? 0 : ((c - p) / Math.abs(p)) * 100;
      };
      const uG = gOf('Active Users');
      const rP = (() => {
        const au = metrics['Active Users'], ru = metrics['Reporting Users'];
        if (!au || !ru || !au[idx] || !ru[idx]) return 0;
        return (ru[idx] / au[idx]) * 100;
      })();
      const lG = gOf('Total Logins');
      const dG = gOf('Data Loads');
      const aG = gOf('API Calls');
      const s = norm(uG) * 0.4 + Math.min(100, rP) * 0.2 + norm(lG) * 0.2 + norm(dG) * 0.1 + norm(aG) * 0.1;
      return Math.round(s);
    });

    destroyChart('healthChart');
    const ctx = document.getElementById('healthChart').getContext('2d');
    charts.healthChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: months,
        datasets: [{
          label: 'Health Score',
          data: healthSeries,
          borderColor: ringColor,
          backgroundColor: ringColor + '22',
          fill: true,
          tension: 0.4,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: ringColor
        }]
      },
      options: {
        ...chartDefaults(),
        scales: {
          ...chartDefaults().scales,
          y: { ...chartDefaults().scales.y, min: 0, max: 100,
               ticks: { ...chartDefaults().scales.y.ticks, callback: v => v } }
        }
      }
    });
  }
}

/* ─────────────────────────────────────────────────────────
   PAGE: TRENDS
───────────────────────────────────────────────────────── */
function renderTrends() {
  renderMultiChart();

  const { metrics, months } = getFilteredData();
  const container = document.getElementById('trendCharts');
  container.innerHTML = '';

  Object.keys(metrics).forEach((k, i) => {
    const card = document.createElement('div');
    card.className = 'chart-card';
    card.innerHTML = `
      <div class="chart-header"><span class="chart-title">${k}</span></div>
      <div class="chart-wrap"><canvas id="trend_${i}"></canvas></div>`;
    container.appendChild(card);

    const color = CHART_PALETTE[i % CHART_PALETTE.length];
    const id = `trend_${i}`;
    destroyChart(id);
    charts[id] = new Chart(document.getElementById(id).getContext('2d'), {
      type: 'line',
      data: {
        labels: months,
        datasets: [{
          label: k,
          data: metrics[k],
          borderColor: color,
          backgroundColor: color + '18',
          fill: true,
          tension: 0.4,
          pointRadius: 3,
          pointHoverRadius: 5,
          pointBackgroundColor: color
        }]
      },
      options: chartDefaults()
    });
  });
}

function renderMultiChart() {
  const { metrics, months } = getFilteredData();
  const checked = [...document.querySelectorAll('#metricCheckboxes input[type=checkbox]:checked')]
    .map(cb => cb.value);

  const datasets = checked.map((k, i) => ({
    label: k,
    data: metrics[k] || [],
    borderColor: CHART_PALETTE[i % CHART_PALETTE.length],
    backgroundColor: CHART_PALETTE[i % CHART_PALETTE.length] + '20',
    fill: false,
    tension: 0.4,
    pointRadius: 3,
    pointHoverRadius: 5,
    pointBackgroundColor: CHART_PALETTE[i % CHART_PALETTE.length]
  }));

  destroyChart('multiChart');
  charts.multiChart = new Chart(
    document.getElementById('multiChart').getContext('2d'),
    {
      type: 'line',
      data: { labels: months, datasets },
      options: {
        ...chartDefaults(),
        scales: {
          ...chartDefaults().scales,
          y: { ...chartDefaults().scales.y, beginAtZero: true }
        }
      }
    }
  );
}

/* ─────────────────────────────────────────────────────────
   PAGE: DISTRIBUTION
───────────────────────────────────────────────────────── */
function renderDistribution() {
  const { metrics, months } = getFilteredData();

  const userMetrics = ['Active Users', 'Reporting Users', 'Standard Users']
    .filter(k => metrics[k]);

  const values = userMetrics.map(k => latest(metrics[k]));
  const total  = values.reduce((a, b) => a + b, 0);
  const colors = [CHART_PALETTE[0], CHART_PALETTE[2], CHART_PALETTE[1]];

  destroyChart('donutChart');
  charts.donutChart = new Chart(
    document.getElementById('donutChart').getContext('2d'),
    {
      type: 'doughnut',
      data: {
        labels: userMetrics,
        datasets: [{
          data: values,
          backgroundColor: colors.map(c => c + 'cc'),
          borderColor: colors,
          borderWidth: 2,
          hoverOffset: 8
        }]
      },
      options: {
        ...chartDefaults(),
        cutout: '70%',
        scales: {},
        plugins: {
          ...chartDefaults().plugins,
          legend: { position: 'bottom', ...chartDefaults().plugins.legend }
        }
      }
    }
  );

  // Stats
  const statsEl = document.getElementById('donutStats');
  statsEl.innerHTML = `
    <div class="chart-header"><span class="chart-title">Breakdown — ${months[months.length - 1] || 'Latest'}</span></div>
    ${userMetrics.map((k, i) => `
      <div class="donut-stat-item">
        <div class="donut-dot" style="background:${colors[i]}"></div>
        <div class="donut-stat-info">
          <div class="donut-stat-name">${k}</div>
          <div class="donut-stat-val">${fmt(values[i])}</div>
        </div>
        <div class="donut-stat-pct">${total ? (values[i] / total * 100).toFixed(1) : 0}%</div>
      </div>`).join('')}`;
}

/* ─────────────────────────────────────────────────────────
   PAGE: INSIGHTS
───────────────────────────────────────────────────────── */
function renderInsights() {
  const { metrics, months } = getFilteredData();
  const container = document.getElementById('insightsGrid');
  const insights = [];

  const latestMonth = months[months.length - 1] || 'this period';
  const prevMonth   = months[months.length - 2] || 'last period';

  Object.entries(metrics).forEach(([k, vals]) => {
    if (vals.length < 2) return;
    const cur = latest(vals), prv = prev(vals);
    const chg = pctChange(cur, prv);
    if (chg === null) return;
    const abs = Math.abs(chg);
    const isUp = chg >= 0;

    if (abs >= 1) {
      insights.push({
        icon: isUp ? '📈' : '📉',
        type: isUp ? 'positive' : 'negative',
        title: `${k} ${isUp ? 'increased' : 'decreased'} by ${abs.toFixed(1)}%`,
        desc: `Moved from ${fmt(prv)} in ${prevMonth} to ${fmt(cur)} in ${latestMonth}.`
      });
    }
  });

  // Adoption insight
  const au = metrics['Active Users'], ru = metrics['Reporting Users'];
  if (au && ru && au.length > 1) {
    const curAdopt = latest(ru) / latest(au) * 100;
    const prvAdopt = ru[ru.length - 2] / au[au.length - 2] * 100;
    const adChg = curAdopt - prvAdopt;
    insights.push({
      icon: '👥',
      type: adChg >= 0 ? 'positive' : 'warning',
      title: `Reporting adoption ${adChg >= 0 ? 'improved' : 'declined'} by ${Math.abs(adChg).toFixed(1)}pp`,
      desc: `Now ${curAdopt.toFixed(1)}% of active users generate reports.`
    });
  }

  // Health summary
  const growthOf = key => {
    const vals = metrics[key];
    if (!vals || vals.length < 2) return 0;
    const c = latest(vals), p = prev(vals);
    return p === 0 ? 0 : ((c - p) / Math.abs(p)) * 100;
  };
  const norm = v => Math.max(0, Math.min(100, 50 + v * 2));
  const rP = (au && ru) ? Math.min(100, (latest(ru) / latest(au)) * 100) : 0;
  const score = norm(growthOf('Active Users')) * 0.4 + rP * 0.2 +
    norm(growthOf('Total Logins')) * 0.2 + norm(growthOf('Data Loads')) * 0.1 +
    norm(growthOf('API Calls')) * 0.1;
  const sLabel = score >= 90 ? 'Excellent' : score >= 75 ? 'Healthy' : score >= 60 ? 'Watchlist' : 'At Risk';
  insights.push({
    icon: '💚',
    type: score >= 75 ? 'positive' : score >= 60 ? 'warning' : 'negative',
    title: `Overall health is ${sLabel} (${Math.round(score)}/100)`,
    desc: 'Composite of user growth, adoption, login activity, data loads, and API calls.'
  });

  // High/low spotlights
  let maxGrowth = null, minGrowth = null;
  Object.entries(metrics).forEach(([k, vals]) => {
    if (vals.length < 2) return;
    const chg = pctChange(latest(vals), prev(vals));
    if (chg === null) return;
    if (maxGrowth === null || chg > maxGrowth.chg) maxGrowth = { k, chg };
    if (minGrowth === null || chg < minGrowth.chg) minGrowth = { k, chg };
  });
  if (maxGrowth) insights.push({
    icon: '🚀',
    type: 'positive',
    title: `Fastest growing: ${maxGrowth.k}`,
    desc: `Up ${maxGrowth.chg.toFixed(1)}% from prior period — highest growth rate across all metrics.`
  });
  if (minGrowth && minGrowth.chg < 0) insights.push({
    icon: '⚠️',
    type: 'warning',
    title: `Watch: ${minGrowth.k}`,
    desc: `Down ${Math.abs(minGrowth.chg).toFixed(1)}% — largest decline this period.`
  });

  container.innerHTML = insights.map(ins => `
    <div class="insight-card insight-${ins.type}">
      <div class="insight-icon">${ins.icon}</div>
      <div class="insight-body">
        <div class="insight-title">${ins.title}</div>
        <div class="insight-desc">${ins.desc}</div>
      </div>
    </div>`).join('');

  if (!insights.length) {
    container.innerHTML = `<div class="loading-state">Not enough data for insights — need at least 2 months.</div>`;
  }
}

/* ─────────────────────────────────────────────────────────
   PAGE: EXPLORER
───────────────────────────────────────────────────────── */
function renderExplorer() {
  const { metrics, months } = getFilteredData();
  const sel = document.getElementById('explorerMetric');
  const key = sel.value;
  if (!key || !metrics[key]) return;

  const vals = metrics[key];
  const cur  = latest(vals);
  const prv  = prev(vals);
  const maxV = Math.max(...vals);
  const minV = Math.min(...vals);
  const maxM = months[vals.indexOf(maxV)];
  const minM = months[vals.indexOf(minV)];
  const avg  = vals.reduce((a, b) => a + b, 0) / vals.length;

  document.getElementById('explorerChartTitle').textContent = key;

  document.getElementById('explorerKpis').innerHTML = [
    buildKPICard({ label: 'Latest Value', value: cur, prevValue: prv, accent: 'var(--accent-cyan)' }),
    buildKPICard({ label: 'Highest Month', value: maxV, prevValue: null, accent: 'var(--accent-green)',
      format: v => `${fmt(v)}\n` }),
    buildKPICard({ label: 'Lowest Month', value: minV, prevValue: null, accent: 'var(--accent-red)' }),
    buildKPICard({ label: 'Average', value: avg, prevValue: null, accent: 'var(--accent-amber)' })
  ].join('') +
  `<div class="kpi-card" style="--kpi-accent:var(--accent-green)">
    <div class="kpi-label">Peak Month</div>
    <div class="kpi-value" style="font-size:18px;font-family:var(--font-sans)">${maxM || '—'}</div>
  </div>
  <div class="kpi-card" style="--kpi-accent:var(--accent-red)">
    <div class="kpi-label">Trough Month</div>
    <div class="kpi-value" style="font-size:18px;font-family:var(--font-sans)">${minM || '—'}</div>
  </div>`;

  // Bar chart for explorer
  destroyChart('explorerChart');
  charts.explorerChart = new Chart(
    document.getElementById('explorerChart').getContext('2d'),
    {
      type: 'bar',
      data: {
        labels: months,
        datasets: [{
          label: key,
          data: vals,
          backgroundColor: months.map((m, i) => {
            if (vals[i] === maxV) return CHART_PALETTE[2] + 'cc';
            if (vals[i] === minV) return CHART_PALETTE[3] + 'cc';
            return CHART_PALETTE[0] + 'aa';
          }),
          borderColor: months.map((m, i) => {
            if (vals[i] === maxV) return CHART_PALETTE[2];
            if (vals[i] === minV) return CHART_PALETTE[3];
            return CHART_PALETTE[0];
          }),
          borderWidth: 1.5,
          borderRadius: 4
        }]
      },
      options: { ...chartDefaults(), plugins: { ...chartDefaults().plugins, legend: { display: false } } }
    }
  );
}

/* ─────────────────────────────────────────────────────────
   PAGE: HISTORICAL TABLE
───────────────────────────────────────────────────────── */
function renderHistorical() {
  const { metrics, months } = getFilteredData();
  const keys = Object.keys(metrics);

  // Build header
  const head = document.getElementById('historicalHead');
  head.innerHTML = `<tr>
    <th data-col="metric" class="${tableSortCol === 'metric' ? 'sort-' + tableSortDir : ''}">Metric</th>
    ${months.map((m, i) => `<th data-col="${i}" class="${tableSortCol === String(i) ? 'sort-' + tableSortDir : ''}">${m}</th>`).join('')}
  </tr>`;

  // Sort
  let sortedKeys = [...keys];
  if (tableSortCol === 'metric') {
    sortedKeys.sort((a, b) => tableSortDir === 'asc' ? a.localeCompare(b) : b.localeCompare(a));
  } else if (tableSortCol !== null) {
    const idx = parseInt(tableSortCol);
    sortedKeys.sort((a, b) => {
      const av = (metrics[a] || [])[idx] || 0;
      const bv = (metrics[b] || [])[idx] || 0;
      return tableSortDir === 'asc' ? av - bv : bv - av;
    });
  }

  // Search filter
  const q = (document.getElementById('tableSearch').value || '').toLowerCase();
  const filtered = sortedKeys.filter(k => k.toLowerCase().includes(q));

  const body = document.getElementById('historicalBody');
  body.innerHTML = filtered.map(k => `
    <tr>
      <td>${k}</td>
      ${months.map((m, i) => {
        const v = (metrics[k] || [])[i];
        const prev_v = (metrics[k] || [])[i - 1];
        const chg = pctChange(v, prev_v);
        const color = chg !== null
          ? (chg > 0 ? 'var(--accent-green)' : chg < 0 ? 'var(--accent-red)' : '')
          : '';
        return `<td style="${color ? 'color:' + color : ''}">${v !== undefined ? fmt(v) : '—'}</td>`;
      }).join('')}
    </tr>`).join('');

  // Sort click
  document.querySelectorAll('#historicalHead th').forEach(th => {
    th.style.cursor = 'pointer';
    th.addEventListener('click', () => {
      const col = th.dataset.col;
      if (tableSortCol === col) {
        tableSortDir = tableSortDir === 'asc' ? 'desc' : 'asc';
      } else {
        tableSortCol = col;
        tableSortDir = 'asc';
      }
      renderHistorical();
    });
  });

  // Search listener (add only once)
  const searchEl = document.getElementById('tableSearch');
  searchEl.onkeyup = () => renderHistorical();
}
