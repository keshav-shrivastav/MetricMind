/* ═══════════════════════════════════════════════════════════
   UsageIQ — Analytics Dashboard  (multi-customer edition)
   app.js — Pure browser JS, no dependencies except Chart.js
   ═══════════════════════════════════════════════════════════ */

'use strict';

/* ─────────────────────────────────────────────────────────
   GLOBAL STATE
───────────────────────────────────────────────────────── */

// Registry of all loaded customers
// { id: string, name: string, color: string, metrics: {}, months: [] }
const customers = [];

// Which customer is currently "active" for single-customer pages
let activeCustomerId = null;

const CHART_PALETTE = [
  '#39d0f0','#f0a030','#3fb950','#f85149',
  '#bc8cff','#58a6ff','#ff8c42','#79c0ff',
  '#e879f9','#34d399','#fbbf24','#f472b6'
];

const SAMPLE_CUSTOMERS = [
  {
    name: 'Acme Corp',
    csv: `Metric,Jan-26,Feb-26,Mar-26,Apr-26,May-26
Active Users,120,135,140,138,145
Reporting Users,35,38,41,42,46
Standard Users,85,97,99,96,99
Total Logins,4500,4700,5200,5100,5600
Reports Generated,1100,1150,1200,1300,1400
Data Loads,450,470,500,490,550
API Calls,15000,17000,18000,21000,25000`
  },
  {
    name: 'Globex Ltd',
    csv: `Metric,Jan-26,Feb-26,Mar-26,Apr-26,May-26
Active Users,80,85,90,95,102
Reporting Users,20,22,25,28,31
Standard Users,60,63,65,67,71
Total Logins,3100,3300,3500,3800,4100
Reports Generated,700,750,800,870,940
Data Loads,300,310,330,350,380
API Calls,9000,9800,10500,11200,12800`
  },
  {
    name: 'Initech SA',
    csv: `Metric,Jan-26,Feb-26,Mar-26,Apr-26,May-26
Active Users,200,195,190,188,210
Reporting Users,60,58,55,57,65
Standard Users,140,137,135,131,145
Total Logins,7200,7000,6800,7100,8000
Reports Generated,1800,1750,1700,1780,1950
Data Loads,600,580,560,575,640
API Calls,22000,21000,20500,21500,24000`
  }
];

const charts = {};
let tableSortCol = null;
let tableSortDir = 'asc';
let currentPage  = 'overview';
let filterRange  = null;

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
      navigateTo(link.dataset.page);
      if (window.innerWidth <= 900) document.getElementById('sidebar').classList.remove('open');
    });
  });
}

function navigateTo(page) {
  document.querySelectorAll('.nav-item').forEach(l =>
    l.classList.toggle('active', l.dataset.page === page));
  document.querySelectorAll('.page').forEach(p =>
    p.classList.toggle('active', p.id === `page-${page}`));

  const label = document.querySelector(`[data-page="${page}"] .nav-label`);
  if (label) document.getElementById('breadcrumbCurrent').textContent = label.textContent;

  currentPage = page;
  if (customers.length > 0) renderCurrentPage();
}

/* ─────────────────────────────────────────────────────────
   HAMBURGER
───────────────────────────────────────────────────────── */
function initHamburger() {
  document.getElementById('hamburger').addEventListener('click', () =>
    document.getElementById('sidebar').classList.toggle('open'));
}

/* ─────────────────────────────────────────────────────────
   THEME
───────────────────────────────────────────────────────── */
function initTheme() {
  const btn = document.getElementById('themeToggle');
  const icon = document.getElementById('themeIcon');
  let dark = !window.matchMedia('(prefers-color-scheme: light)').matches;

  document.body.classList.toggle('dark', dark);
  document.body.classList.toggle('light', !dark);
  icon.textContent = dark ? '☀' : '☾';

  btn.addEventListener('click', () => {
    dark = !dark;
    document.body.classList.toggle('dark', dark);
    document.body.classList.toggle('light', !dark);
    icon.textContent = dark ? '☀' : '☾';
    if (customers.length > 0) renderCurrentPage();
  });
}

/* ─────────────────────────────────────────────────────────
   FILTERS
───────────────────────────────────────────────────────── */
function initFilters() {
  document.getElementById('dateRangeFilter').addEventListener('change', e => {
    filterRange = e.target.value === 'all' ? null : parseInt(e.target.value);
    if (customers.length > 0) renderCurrentPage();
  });
}

function getFilteredData(customer) {
  const c = customer || getActiveCustomer();
  if (!c) return { months: [], metrics: {} };
  if (!filterRange) return { months: c.months, metrics: c.metrics };
  const months = c.months.slice(-filterRange);
  const metrics = {};
  Object.keys(c.metrics).forEach(k => { metrics[k] = c.metrics[k].slice(-filterRange); });
  return { months, metrics };
}

function getActiveCustomer() {
  return customers.find(c => c.id === activeCustomerId) || customers[0] || null;
}

/* ─────────────────────────────────────────────────────────
   FILE UPLOAD + CSV PARSING
───────────────────────────────────────────────────────── */
function initUpload() {
  const zone  = document.getElementById('uploadZone');
  const input = document.getElementById('fileInput');

  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', e => {
    [...e.target.files].forEach(f => readFile(f));
    input.value = '';
  });

  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    [...e.dataTransfer.files].filter(f => f.name.endsWith('.csv')).forEach(f => readFile(f));
  });

  document.getElementById('loadSample').addEventListener('click', () => {
    SAMPLE_CUSTOMERS.forEach(sc => {
      const parsed = parseCSV(sc.csv);
      if (parsed) addCustomer(sc.name, parsed);
    });
    activateDashboard();
  });
}

function readFile(file) {
  const reader = new FileReader();
  reader.onload = e => {
    const parsed = parseCSV(e.target.result);
    if (parsed) {
      const name = file.name.replace(/\.csv$/i, '');
      addCustomer(name, parsed);
      activateDashboard();
    }
  };
  reader.readAsText(file);
}

function parseCSV(text) {
  const lines = text.trim().split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const headers = lines[0].split(',').map(h => h.trim());
  const months  = headers.slice(1);
  const metrics = {};
  for (let i = 1; i < lines.length; i++) {
    const cols   = lines[i].split(',').map(c => c.trim());
    const metric = cols[0];
    const values = cols.slice(1).map(v => parseFloat(v.replace(/[^0-9.-]/g, '')) || 0);
    metrics[metric] = values;
  }
  return { months, metrics };
}

function generateId() { return '_' + Math.random().toString(36).slice(2, 9); }

function addCustomer(name, data) {
  // dedupe name
  let finalName = name;
  let n = 2;
  while (customers.find(c => c.name === finalName)) finalName = `${name} (${n++})`;

  const idx = customers.length;
  const id  = generateId();
  customers.push({
    id, name: finalName,
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
    months: data.months,
    metrics: data.metrics
  });

  if (!activeCustomerId) activeCustomerId = id;
  renderCustomerRoster();
  updateStatusBar();
  populateMetricSelectors();
}

function removeCustomer(id) {
  const idx = customers.findIndex(c => c.id === id);
  if (idx === -1) return;
  customers.splice(idx, 1);
  if (activeCustomerId === id) {
    activeCustomerId = customers[0]?.id || null;
  }
  renderCustomerRoster();
  updateStatusBar();
  populateMetricSelectors();
  if (customers.length === 0) {
    document.getElementById('mainContent').style.display = 'none';
    document.getElementById('uploadBanner').style.display = 'flex';
    const dot = document.querySelector('.status-dot');
    dot.className = 'status-dot status-empty';
    document.querySelector('.status-text').textContent = 'No data loaded';
  } else {
    renderCurrentPage();
  }
}

function renameCustomer(id, newName) {
  const c = customers.find(c => c.id === id);
  if (c) { c.name = newName; renderCustomerRoster(); renderCurrentPage(); }
}

/* ─────────────────────────────────────────────────────────
   CUSTOMER ROSTER (sidebar panel)
───────────────────────────────────────────────────────── */
function renderCustomerRoster() {
  const roster = document.getElementById('customerRoster');
  if (!roster) return;

  if (customers.length === 0) {
    roster.innerHTML = '<div class="roster-empty">No customers loaded</div>';
    return;
  }

  roster.innerHTML = customers.map(c => `
    <div class="roster-item ${c.id === activeCustomerId ? 'active' : ''}" data-id="${c.id}">
      <div class="roster-dot" style="background:${c.color}"></div>
      <span class="roster-name" title="${c.name}">${c.name}</span>
      <div class="roster-actions">
        <button class="roster-btn roster-rename" data-id="${c.id}" title="Rename">✎</button>
        <button class="roster-btn roster-remove" data-id="${c.id}" title="Remove">✕</button>
      </div>
    </div>`).join('');

  roster.querySelectorAll('.roster-item').forEach(el => {
    el.addEventListener('click', e => {
      if (e.target.closest('.roster-btn')) return;
      const id = el.dataset.id;
      activeCustomerId = id;
      renderCustomerRoster();
      renderCurrentPage();
    });
  });

  roster.querySelectorAll('.roster-remove').forEach(btn => {
    btn.addEventListener('click', e => { e.stopPropagation(); removeCustomer(btn.dataset.id); });
  });

  roster.querySelectorAll('.roster-rename').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const c = customers.find(c => c.id === btn.dataset.id);
      if (!c) return;
      const newName = prompt('Rename customer:', c.name);
      if (newName && newName.trim()) renameCustomer(c.id, newName.trim());
    });
  });

  // Also update the compare customer selector if on compare page
  renderCompareSelectors();
}

/* ─────────────────────────────────────────────────────────
   STATUS BAR
───────────────────────────────────────────────────────── */
function updateStatusBar() {
  const dot = document.querySelector('.status-dot');
  dot.className = 'status-dot ' + (customers.length > 0 ? 'status-loaded' : 'status-empty');
  const ac = getActiveCustomer();
  document.querySelector('.status-text').textContent = customers.length === 0
    ? 'No data loaded'
    : `${customers.length} customer${customers.length > 1 ? 's' : ''} · ${ac ? ac.name : ''}`;
}

/* ─────────────────────────────────────────────────────────
   ACTIVATE DASHBOARD
───────────────────────────────────────────────────────── */
function activateDashboard() {
  document.getElementById('uploadBanner').style.display = 'none';
  document.getElementById('mainContent').style.display = 'block';
  updateStatusBar();
  renderCurrentPage();
}

/* ─────────────────────────────────────────────────────────
   POPULATE SELECTORS
───────────────────────────────────────────────────────── */
function populateMetricSelectors() {
  const ac = getActiveCustomer();
  if (!ac) return;
  const metrics = Object.keys(ac.metrics);

  // Explorer dropdown
  const explorerSel = document.getElementById('explorerMetric');
  explorerSel.innerHTML = '';
  metrics.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m; opt.textContent = m;
    explorerSel.appendChild(opt);
  });
  explorerSel.onchange = () => renderExplorer();

  // Multi-metric checkboxes (trends page)
  const cbContainer = document.getElementById('metricCheckboxes');
  cbContainer.innerHTML = '';
  metrics.forEach((m, i) => {
    const label = document.createElement('label');
    label.className = 'metric-cb-label' + (i < 3 ? ' checked' : '');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.value = m; cb.checked = i < 3;
    cb.addEventListener('change', () => {
      label.classList.toggle('checked', cb.checked);
      renderMultiChart();
    });
    label.appendChild(cb);
    label.appendChild(document.createTextNode(m));
    cbContainer.appendChild(label);
  });

  // Date range options
  const months = ac.months;
  const drFilter = document.getElementById('dateRangeFilter');
  const savedVal = drFilter.value;
  drFilter.innerHTML = '<option value="all">All Months</option>';
  if (months.length >= 3) { const o = document.createElement('option'); o.value = 3; o.textContent = 'Last 3 Months'; drFilter.appendChild(o); }
  if (months.length >= 6) { const o = document.createElement('option'); o.value = 6; o.textContent = 'Last 6 Months'; drFilter.appendChild(o); }
  drFilter.value = savedVal;
}

/* ─────────────────────────────────────────────────────────
   RENDER DISPATCHER
───────────────────────────────────────────────────────── */
function renderCurrentPage() {
  if (customers.length === 0) return;
  switch (currentPage) {
    case 'overview':     renderOverview();     break;
    case 'adoption':     renderAdoption();     break;
    case 'health':       renderHealth();       break;
    case 'trends':       renderTrends();       break;
    case 'distribution': renderDistribution(); break;
    case 'insights':     renderInsights();     break;
    case 'explorer':     renderExplorer();     break;
    case 'historical':   renderHistorical();   break;
    case 'compare':      renderCompare();      break;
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
  if (Math.abs(n) >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (Math.abs(n) >= 1_000)     return (n / 1_000).toFixed(1) + 'K';
  return n.toFixed(n % 1 !== 0 ? 1 : 0);
}
function destroyChart(id) { if (charts[id]) { charts[id].destroy(); delete charts[id]; } }
function getCSS(v) { return getComputedStyle(document.body).getPropertyValue(v).trim(); }

function chartDefaults() {
  return {
    plugins: {
      legend: { labels: { color: getCSS('--text-secondary'), font: { family: 'Inter', size: 11 }, boxWidth: 10 } },
      tooltip: {
        backgroundColor: getCSS('--bg-elevated'), borderColor: getCSS('--border-subtle'), borderWidth: 1,
        titleColor: getCSS('--text-primary'), bodyColor: getCSS('--text-secondary'), padding: 10, cornerRadius: 6
      }
    },
    scales: {
      x: { grid: { color: getCSS('--border-subtle'), drawBorder: false },
           ticks: { color: getCSS('--text-muted'), font: { family: 'JetBrains Mono', size: 10 } } },
      y: { grid: { color: getCSS('--border-subtle'), drawBorder: false },
           ticks: { color: getCSS('--text-muted'), font: { family: 'JetBrains Mono', size: 10 }, callback: v => fmt(v) } }
    },
    animation: { duration: 600 }
  };
}

function buildKPICard({ label, value, prevValue, accent, format, subtitle }) {
  const chg = pctChange(value, prevValue);
  let changeHTML = '';
  if (chg !== null) {
    const cls   = chg > 0 ? 'up' : chg < 0 ? 'down' : 'neutral';
    const arrow = chg > 0 ? '▲' : chg < 0 ? '▼' : '—';
    changeHTML = `<span class="kpi-change ${cls}">${arrow} ${Math.abs(chg).toFixed(1)}%</span>`;
  }
  const prevHTML = prevValue !== null
    ? `<span class="kpi-prev">prev ${format ? format(prevValue) : fmt(prevValue)}</span>` : '';
  const subHTML  = subtitle ? `<div class="kpi-subtitle">${subtitle}</div>` : '';
  return `
    <div class="kpi-card" style="--kpi-accent:${accent || 'var(--accent-cyan)'}">
      ${subHTML}
      <div class="kpi-label">${label}</div>
      <div class="kpi-value">${format ? format(value) : fmt(value)}</div>
      <div class="kpi-footer">${prevHTML}${changeHTML}</div>
    </div>`;
}

function customerTabBar(activeCid) {
  if (customers.length <= 1) return '';
  return `<div class="customer-tabs">
    ${customers.map(c => `
      <button class="cust-tab ${c.id === activeCid ? 'active' : ''}"
        data-cid="${c.id}"
        style="--tab-color:${c.color}">
        <span class="cust-tab-dot" style="background:${c.color}"></span>${c.name}
      </button>`).join('')}
  </div>`;
}

function bindCustomerTabs(container, callback) {
  container.querySelectorAll('.cust-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      activeCustomerId = btn.dataset.cid;
      renderCustomerRoster();
      updateStatusBar();
      callback(btn.dataset.cid);
    });
  });
}

/* ─────────────────────────────────────────────────────────
   PAGE: OVERVIEW
───────────────────────────────────────────────────────── */
function renderOverview() {
  const ac = getActiveCustomer(); if (!ac) return;
  const { metrics, months } = getFilteredData(ac);
  const container = document.getElementById('overviewKpis');
  const tabBar    = document.getElementById('overviewTabs');

  document.getElementById('overviewSubtitle').textContent =
    months.length ? `${ac.name} · Latest period: ${months[months.length - 1]}` : 'No data';

  tabBar.innerHTML = customerTabBar(ac.id);
  bindCustomerTabs(tabBar, () => renderOverview());

  const accents = ['var(--accent-cyan)','var(--accent-green)','var(--accent-amber)',
                   'var(--accent-purple)','var(--accent-blue)','var(--accent-orange)','var(--accent-red)'];
  container.innerHTML = Object.keys(metrics).map((k, i) => buildKPICard({
    label: k, value: latest(metrics[k]), prevValue: prev(metrics[k]),
    accent: accents[i % accents.length]
  })).join('');
}

/* ─────────────────────────────────────────────────────────
   PAGE: ADOPTION
───────────────────────────────────────────────────────── */
function renderAdoption() {
  const ac = getActiveCustomer(); if (!ac) return;
  const { metrics } = getFilteredData(ac);
  const container   = document.getElementById('adoptionKpis');
  const tabBar      = document.getElementById('adoptionTabs');

  tabBar.innerHTML = customerTabBar(ac.id);
  bindCustomerTabs(tabBar, () => renderAdoption());

  const get    = k => metrics[k] ? latest(metrics[k]) : null;
  const getPrev= k => metrics[k] ? prev(metrics[k])   : null;
  const au = get('Active Users'), auP = getPrev('Active Users');
  const ru = get('Reporting Users'), ruP = getPrev('Reporting Users');
  const su = get('Standard Users'), suP = getPrev('Standard Users');
  const tl = get('Total Logins'),  tlP = getPrev('Total Logins');

  const rAdopt = au && ru   ? ru/au*100 : null;
  const rAdoptP= auP && ruP ? ruP/auP*100 : null;
  const sPct   = au && su   ? su/au*100 : null;
  const sPctP  = auP && suP ? suP/auP*100 : null;

  const cards = [];
  if (rAdopt  !== null) cards.push(buildKPICard({ label:'Reporting Adoption %', value:rAdopt,  prevValue:rAdoptP, accent:'var(--accent-cyan)',   format:v=>v.toFixed(1)+'%' }));
  if (sPct    !== null) cards.push(buildKPICard({ label:'Standard User %',      value:sPct,    prevValue:sPctP,   accent:'var(--accent-blue)',   format:v=>v.toFixed(1)+'%' }));
  if (au!==null && auP!==null) {
    const ug = pctChange(au,auP);
    cards.push(buildKPICard({ label:'User Growth %', value:ug, prevValue:0, accent: ug>=0?'var(--accent-green)':'var(--accent-red)', format:v=>(v>=0?'+':'')+v.toFixed(1)+'%' }));
  }
  if (tl!==null && tlP!==null) {
    const lg = pctChange(tl,tlP);
    cards.push(buildKPICard({ label:'Login Growth %', value:lg, prevValue:0, accent: lg>=0?'var(--accent-amber)':'var(--accent-red)', format:v=>(v>=0?'+':'')+v.toFixed(1)+'%' }));
  }
  Object.keys(metrics).forEach((k,i) => cards.push(buildKPICard({
    label:k, value:latest(metrics[k]), prevValue:prev(metrics[k]), accent:CHART_PALETTE[i%CHART_PALETTE.length]
  })));

  container.innerHTML = cards.join('');
}

/* ─────────────────────────────────────────────────────────
   HEALTH SCORE CALCULATOR (shared)
───────────────────────────────────────────────────────── */
function calcHealth(metrics) {
  const gOf = key => {
    const v = metrics[key];
    if (!v || v.length < 2) return 0;
    const c = latest(v), p = prev(v);
    return p === 0 ? 0 : ((c-p)/Math.abs(p))*100;
  };
  const norm = v => Math.max(0, Math.min(100, 50 + v*2));
  const au = metrics['Active Users'], ru = metrics['Reporting Users'];
  const rP = (au && ru) ? Math.min(100, (latest(ru)/latest(au))*100) : 0;
  const score = norm(gOf('Active Users'))*0.4 + rP*0.2 +
    norm(gOf('Total Logins'))*0.2 + norm(gOf('Data Loads'))*0.1 + norm(gOf('API Calls'))*0.1;
  return Math.round(score);
}

function healthMeta(score) {
  if (score >= 90) return { label:'Excellent', cls:'health-excellent', glow:'rgba(63,185,80,0.2)',  color:'#3fb950' };
  if (score >= 75) return { label:'Healthy',   cls:'health-healthy',   glow:'rgba(57,208,240,0.2)', color:'#39d0f0' };
  if (score >= 60) return { label:'Watchlist', cls:'health-watchlist', glow:'rgba(240,160,48,0.2)', color:'#f0a030' };
  return                  { label:'At Risk',   cls:'health-at-risk',   glow:'rgba(248,81,73,0.2)',  color:'#f85149' };
}

/* ─────────────────────────────────────────────────────────
   PAGE: HEALTH
───────────────────────────────────────────────────────── */
function renderHealth() {
  const ac = getActiveCustomer(); if (!ac) return;
  const { metrics, months } = getFilteredData(ac);
  const tabBar = document.getElementById('healthTabs');

  tabBar.innerHTML = customerTabBar(ac.id);
  bindCustomerTabs(tabBar, () => renderHealth());

  const gOf = key => {
    const v = metrics[key];
    if (!v || v.length < 2) return 0;
    const c = latest(v), p = prev(v);
    return p === 0 ? 0 : ((c-p)/Math.abs(p))*100;
  };
  const norm = v => Math.max(0, Math.min(100, 50 + v*2));
  const au = metrics['Active Users'], ru = metrics['Reporting Users'];
  const rPct = (au && ru) ? Math.min(100, (latest(ru)/latest(au))*100) : 0;

  const components = {
    'User Growth (40%)'       :{ weight:0.40, raw:gOf('Active Users'),    normed:norm(gOf('Active Users')) },
    'Reporting Adoption (20%)':{ weight:0.20, raw:rPct,                   normed:rPct },
    'Login Growth (20%)'      :{ weight:0.20, raw:gOf('Total Logins'),    normed:norm(gOf('Total Logins')) },
    'Data Load Growth (10%)'  :{ weight:0.10, raw:gOf('Data Loads'),      normed:norm(gOf('Data Loads')) },
    'API Growth (10%)'        :{ weight:0.10, raw:gOf('API Calls'),       normed:norm(gOf('API Calls')) }
  };

  const score = Object.values(components).reduce((s,c) => s + c.normed * c.weight, 0);
  const meta  = healthMeta(Math.round(score));
  const r = 60, circ = 2*Math.PI*r, dash = (score/100)*circ;

  document.getElementById('healthScoreCard').innerHTML = `
    <style>.health-score-card{--health-glow:${meta.glow}}</style>
    <div class="health-score-label">${ac.name}</div>
    <div class="health-score-ring">
      <svg viewBox="0 0 140 140">
        <circle class="health-ring-bg" cx="70" cy="70" r="${r}"/>
        <circle class="health-ring-fill" cx="70" cy="70" r="${r}"
          stroke="${meta.color}" stroke-dasharray="${circ}" stroke-dashoffset="${circ-dash}"/>
      </svg>
      <div class="health-score-number">
        <span class="score-val">${Math.round(score)}</span>
        <span class="score-unit">/ 100</span>
      </div>
    </div>
    <div class="health-badge ${meta.cls}">${meta.label}</div>
    <div style="font-size:12px;color:var(--text-muted);text-align:center;margin-top:4px">
      ${months.length ? `As of ${months[months.length-1]}` : ''}
    </div>`;

  document.getElementById('healthBreakdown').innerHTML = `
    <div class="chart-header"><span class="chart-title">Score Components</span></div>
    ${Object.entries(components).map(([name,c]) => `
      <div class="breakdown-item">
        <div class="breakdown-header">
          <span class="breakdown-name">${name}</span>
          <span class="breakdown-val" style="color:${c.raw>=0?'var(--accent-green)':'var(--accent-red)'}">
            ${c.raw>=0?'+':''}${c.raw.toFixed(1)}%
          </span>
        </div>
        <div class="breakdown-bar-bg">
          <div class="breakdown-bar-fill" style="width:${c.normed}%;background:${meta.color}"></div>
        </div>
      </div>`).join('')}`;

  if (months.length > 1) {
    const series = months.map((_,idx) => {
      const g = key => {
        const v = metrics[key]; if (!v || idx<1) return 0;
        const c=v[idx], p=v[idx-1]; return p===0?0:((c-p)/Math.abs(p))*100;
      };
      const rP2 = (au && ru && au[idx] && ru[idx]) ? (ru[idx]/au[idx])*100 : 0;
      return Math.round(norm(g('Active Users'))*0.4 + Math.min(100,rP2)*0.2 +
        norm(g('Total Logins'))*0.2 + norm(g('Data Loads'))*0.1 + norm(g('API Calls'))*0.1);
    });
    destroyChart('healthChart');
    charts.healthChart = new Chart(document.getElementById('healthChart').getContext('2d'), {
      type:'line', data:{ labels:months, datasets:[{
        label:'Health Score', data:series, borderColor:meta.color,
        backgroundColor:meta.color+'22', fill:true, tension:0.4, pointRadius:4,
        pointHoverRadius:6, pointBackgroundColor:meta.color
      }]},
      options:{ ...chartDefaults(), scales:{ ...chartDefaults().scales,
        y:{ ...chartDefaults().scales.y, min:0, max:100,
            ticks:{...chartDefaults().scales.y.ticks, callback:v=>v} } } }
    });
  }
}

/* ─────────────────────────────────────────────────────────
   PAGE: TRENDS
───────────────────────────────────────────────────────── */
function renderTrends() {
  renderMultiChart();
  const ac = getActiveCustomer(); if (!ac) return;
  const { metrics, months } = getFilteredData(ac);
  const container = document.getElementById('trendCharts');
  container.innerHTML = '';

  Object.keys(metrics).forEach((k,i) => {
    const card = document.createElement('div');
    card.className = 'chart-card';
    card.innerHTML = `<div class="chart-header"><span class="chart-title">${k}</span></div>
      <div class="chart-wrap"><canvas id="trend_${i}"></canvas></div>`;
    container.appendChild(card);
    const color = CHART_PALETTE[i % CHART_PALETTE.length];
    const id = `trend_${i}`;
    destroyChart(id);
    charts[id] = new Chart(document.getElementById(id).getContext('2d'), {
      type:'line', data:{ labels:months, datasets:[{
        label:k, data:metrics[k], borderColor:color, backgroundColor:color+'18',
        fill:true, tension:0.4, pointRadius:3, pointHoverRadius:5, pointBackgroundColor:color
      }]}, options:chartDefaults()
    });
  });
}

function renderMultiChart() {
  const ac = getActiveCustomer(); if (!ac) return;
  const { metrics, months } = getFilteredData(ac);
  const checked = [...document.querySelectorAll('#metricCheckboxes input[type=checkbox]:checked')]
    .map(cb => cb.value);
  destroyChart('multiChart');
  charts.multiChart = new Chart(document.getElementById('multiChart').getContext('2d'), {
    type:'line',
    data:{ labels:months, datasets: checked.map((k,i) => ({
      label:k, data:metrics[k]||[], borderColor:CHART_PALETTE[i%CHART_PALETTE.length],
      backgroundColor:CHART_PALETTE[i%CHART_PALETTE.length]+'20', fill:false,
      tension:0.4, pointRadius:3, pointHoverRadius:5,
      pointBackgroundColor:CHART_PALETTE[i%CHART_PALETTE.length]
    }))},
    options:{ ...chartDefaults(), scales:{ ...chartDefaults().scales, y:{...chartDefaults().scales.y, beginAtZero:true} } }
  });
}

/* ─────────────────────────────────────────────────────────
   PAGE: DISTRIBUTION
───────────────────────────────────────────────────────── */
function renderDistribution() {
  const ac = getActiveCustomer(); if (!ac) return;
  const { metrics, months } = getFilteredData(ac);
  const tabBar = document.getElementById('distTabs');
  tabBar.innerHTML = customerTabBar(ac.id);
  bindCustomerTabs(tabBar, () => renderDistribution());

  const keys   = ['Active Users','Reporting Users','Standard Users'].filter(k => metrics[k]);
  const values = keys.map(k => latest(metrics[k]));
  const total  = values.reduce((a,b) => a+b, 0);
  const colors = [CHART_PALETTE[0], CHART_PALETTE[2], CHART_PALETTE[1]];

  destroyChart('donutChart');
  charts.donutChart = new Chart(document.getElementById('donutChart').getContext('2d'), {
    type:'doughnut',
    data:{ labels:keys, datasets:[{
      data:values, backgroundColor:colors.map(c=>c+'cc'), borderColor:colors, borderWidth:2, hoverOffset:8
    }]},
    options:{ ...chartDefaults(), cutout:'70%', scales:{},
      plugins:{ ...chartDefaults().plugins, legend:{ position:'bottom', ...chartDefaults().plugins.legend } } }
  });

  document.getElementById('donutStats').innerHTML = `
    <div class="chart-header"><span class="chart-title">${ac.name} · ${months[months.length-1]||'Latest'}</span></div>
    ${keys.map((k,i) => `
      <div class="donut-stat-item">
        <div class="donut-dot" style="background:${colors[i]}"></div>
        <div class="donut-stat-info">
          <div class="donut-stat-name">${k}</div>
          <div class="donut-stat-val">${fmt(values[i])}</div>
        </div>
        <div class="donut-stat-pct">${total?(values[i]/total*100).toFixed(1):0}%</div>
      </div>`).join('')}`;
}

/* ─────────────────────────────────────────────────────────
   PAGE: INSIGHTS
───────────────────────────────────────────────────────── */
function renderInsights() {
  const ac = getActiveCustomer(); if (!ac) return;
  const { metrics, months } = getFilteredData(ac);
  const tabBar  = document.getElementById('insightsTabs');
  const container = document.getElementById('insightsGrid');

  tabBar.innerHTML = customerTabBar(ac.id);
  bindCustomerTabs(tabBar, () => renderInsights());

  const latestM = months[months.length-1]||'this period';
  const prevM   = months[months.length-2]||'last period';
  const insights = [];

  Object.entries(metrics).forEach(([k,vals]) => {
    if (vals.length < 2) return;
    const cur = latest(vals), prv = prev(vals), chg = pctChange(cur,prv);
    if (chg === null || Math.abs(chg) < 1) return;
    const isUp = chg >= 0;
    insights.push({ icon:isUp?'📈':'📉', type:isUp?'positive':'negative',
      title:`${k} ${isUp?'increased':'decreased'} by ${Math.abs(chg).toFixed(1)}%`,
      desc:`Moved from ${fmt(prv)} (${prevM}) to ${fmt(cur)} (${latestM}).` });
  });

  const au = metrics['Active Users'], ru = metrics['Reporting Users'];
  if (au && ru && au.length > 1) {
    const ca = latest(ru)/latest(au)*100;
    const pa = ru[ru.length-2]/au[au.length-2]*100;
    const d  = ca - pa;
    insights.push({ icon:'👥', type:d>=0?'positive':'warning',
      title:`Reporting adoption ${d>=0?'improved':'declined'} by ${Math.abs(d).toFixed(1)}pp`,
      desc:`Now ${ca.toFixed(1)}% of active users generate reports.` });
  }

  const score = calcHealth(metrics);
  const meta  = healthMeta(score);
  insights.push({ icon:'💚', type:score>=75?'positive':score>=60?'warning':'negative',
    title:`Health is ${meta.label} (${score}/100)`,
    desc:`Composite of user growth, reporting adoption, logins, data loads, and API calls.` });

  let maxG = null, minG = null;
  Object.entries(metrics).forEach(([k,v]) => {
    if (v.length < 2) return;
    const c = pctChange(latest(v),prev(v));
    if (c===null) return;
    if (maxG===null||c>maxG.c) maxG={k,c};
    if (minG===null||c<minG.c) minG={k,c};
  });
  if (maxG) insights.push({ icon:'🚀', type:'positive', title:`Fastest growing: ${maxG.k}`, desc:`Up ${maxG.c.toFixed(1)}% — highest growth rate this period.` });
  if (minG && minG.c < 0) insights.push({ icon:'⚠️', type:'warning', title:`Watch: ${minG.k}`, desc:`Down ${Math.abs(minG.c).toFixed(1)}% — largest decline this period.` });

  container.innerHTML = insights.length
    ? insights.map(ins => `<div class="insight-card insight-${ins.type}">
        <div class="insight-icon">${ins.icon}</div>
        <div class="insight-body">
          <div class="insight-title">${ins.title}</div>
          <div class="insight-desc">${ins.desc}</div>
        </div></div>`).join('')
    : '<div class="loading-state">Not enough data — need at least 2 months.</div>';
}

/* ─────────────────────────────────────────────────────────
   PAGE: EXPLORER
───────────────────────────────────────────────────────── */
function renderExplorer() {
  const ac = getActiveCustomer(); if (!ac) return;
  const { metrics, months } = getFilteredData(ac);
  const key = document.getElementById('explorerMetric').value;
  if (!key || !metrics[key]) return;

  const vals = metrics[key];
  const cur  = latest(vals), prv = prev(vals);
  const maxV = Math.max(...vals), minV = Math.min(...vals);
  const avg  = vals.reduce((a,b)=>a+b,0)/vals.length;
  const maxM = months[vals.indexOf(maxV)], minM = months[vals.indexOf(minV)];

  document.getElementById('explorerChartTitle').textContent = `${ac.name} · ${key}`;
  document.getElementById('explorerKpis').innerHTML = [
    buildKPICard({ label:'Latest Value', value:cur, prevValue:prv, accent:'var(--accent-cyan)' }),
    buildKPICard({ label:'Peak Value',   value:maxV, prevValue:null, accent:'var(--accent-green)' }),
    buildKPICard({ label:'Trough Value', value:minV, prevValue:null, accent:'var(--accent-red)' }),
    buildKPICard({ label:'Average',      value:avg,  prevValue:null, accent:'var(--accent-amber)' })
  ].join('') +
  `<div class="kpi-card" style="--kpi-accent:var(--accent-green)">
    <div class="kpi-label">Peak Month</div>
    <div class="kpi-value" style="font-size:18px;font-family:var(--font-sans)">${maxM||'—'}</div>
  </div>
  <div class="kpi-card" style="--kpi-accent:var(--accent-red)">
    <div class="kpi-label">Trough Month</div>
    <div class="kpi-value" style="font-size:18px;font-family:var(--font-sans)">${minM||'—'}</div>
  </div>`;

  destroyChart('explorerChart');
  charts.explorerChart = new Chart(document.getElementById('explorerChart').getContext('2d'), {
    type:'bar',
    data:{ labels:months, datasets:[{ label:key, data:vals,
      backgroundColor: vals.map(v => v===maxV?CHART_PALETTE[2]+'cc':v===minV?CHART_PALETTE[3]+'cc':CHART_PALETTE[0]+'aa'),
      borderColor:      vals.map(v => v===maxV?CHART_PALETTE[2]:v===minV?CHART_PALETTE[3]:CHART_PALETTE[0]),
      borderWidth:1.5, borderRadius:4 }]},
    options:{ ...chartDefaults(), plugins:{ ...chartDefaults().plugins, legend:{ display:false } } }
  });
}

/* ─────────────────────────────────────────────────────────
   PAGE: HISTORICAL TABLE
───────────────────────────────────────────────────────── */
function renderHistorical() {
  const ac = getActiveCustomer(); if (!ac) return;
  const { metrics, months } = getFilteredData(ac);
  const tabBar = document.getElementById('historicalTabs');
  tabBar.innerHTML = customerTabBar(ac.id);
  bindCustomerTabs(tabBar, () => renderHistorical());

  let keys = Object.keys(metrics);
  const head = document.getElementById('historicalHead');
  head.innerHTML = `<tr>
    <th data-col="metric" class="${tableSortCol==='metric'?'sort-'+tableSortDir:''}">Metric</th>
    ${months.map((m,i)=>`<th data-col="${i}" class="${tableSortCol===String(i)?'sort-'+tableSortDir:''}">${m}</th>`).join('')}
  </tr>`;

  if (tableSortCol==='metric') keys.sort((a,b)=>tableSortDir==='asc'?a.localeCompare(b):b.localeCompare(a));
  else if (tableSortCol!==null) {
    const idx = parseInt(tableSortCol);
    keys.sort((a,b)=>{ const av=(metrics[a]||[])[idx]||0, bv=(metrics[b]||[])[idx]||0; return tableSortDir==='asc'?av-bv:bv-av; });
  }

  const q = (document.getElementById('tableSearch').value||'').toLowerCase();
  const filtered = keys.filter(k => k.toLowerCase().includes(q));
  document.getElementById('historicalBody').innerHTML = filtered.map(k => `
    <tr><td>${k}</td>
    ${months.map((m,i)=>{
      const v=(metrics[k]||[])[i], pv=(metrics[k]||[])[i-1];
      const chg=pctChange(v,pv);
      const color=chg!==null?(chg>0?'var(--accent-green)':chg<0?'var(--accent-red)':''):'';
      return `<td style="${color?'color:'+color:''}">${v!==undefined?fmt(v):'—'}</td>`;
    }).join('')}</tr>`).join('');

  document.querySelectorAll('#historicalHead th').forEach(th => {
    th.style.cursor='pointer';
    th.addEventListener('click', () => {
      const col=th.dataset.col;
      if (tableSortCol===col) tableSortDir=tableSortDir==='asc'?'desc':'asc';
      else { tableSortCol=col; tableSortDir='asc'; }
      renderHistorical();
    });
  });
  document.getElementById('tableSearch').onkeyup = () => renderHistorical();
}

/* ─────────────────────────────────────────────────────────
   PAGE: COMPARE (new)
───────────────────────────────────────────────────────── */

let compareMetric = null;
let compareC1 = null;
let compareC2 = null;

function renderCompareSelectors() {
  const s1 = document.getElementById('compareC1');
  const s2 = document.getElementById('compareC2');
  const sm = document.getElementById('compareMetricSel');
  if (!s1 || !s2 || !sm) return;

  // Build options
  const opts = customers.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  s1.innerHTML = opts;
  s2.innerHTML = opts;

  // Default selections
  if (customers.length >= 2) {
    s1.value = compareC1 || customers[0].id;
    s2.value = compareC2 || customers[1].id;
  } else if (customers.length === 1) {
    s1.value = customers[0].id;
    s2.value = customers[0].id;
  }
  compareC1 = s1.value;
  compareC2 = s2.value;

  // Metric options from first customer
  const c1 = customers.find(c => c.id === compareC1);
  if (c1) {
    const mKeys = Object.keys(c1.metrics);
    sm.innerHTML = mKeys.map(m => `<option value="${m}">${m}</option>`).join('');
    sm.value = compareMetric || mKeys[0];
    compareMetric = sm.value;
  }
}

function renderCompare() {
  if (customers.length === 0) return;

  renderCompareSelectors();

  const s1  = document.getElementById('compareC1');
  const s2  = document.getElementById('compareC2');
  const sm  = document.getElementById('compareMetricSel');
  if (!s1||!s2||!sm) return;

  s1.onchange = () => { compareC1 = s1.value; renderCompare(); };
  s2.onchange = () => { compareC2 = s2.value; renderCompare(); };
  sm.onchange = () => { compareMetric = sm.value; renderCompare(); };

  const c1 = customers.find(c => c.id === compareC1);
  const c2 = customers.find(c => c.id === compareC2);
  const metric = compareMetric || sm.value;

  // ── Health score comparison ──
  const healthGrid = document.getElementById('compareHealthGrid');
  healthGrid.innerHTML = customers.map(c => {
    const score = calcHealth(c.metrics);
    const meta  = healthMeta(score);
    const r = 50, circ = 2*Math.PI*r, dash = (score/100)*circ;
    return `<div class="compare-health-card">
      <div class="compare-health-name" style="color:${c.color}">${c.name}</div>
      <div class="health-score-ring" style="width:110px;height:110px">
        <svg viewBox="0 0 140 140">
          <circle class="health-ring-bg" cx="70" cy="70" r="${r}"/>
          <circle class="health-ring-fill" cx="70" cy="70" r="${r}"
            stroke="${meta.color}" stroke-dasharray="${circ}" stroke-dashoffset="${circ-dash}"/>
        </svg>
        <div class="health-score-number">
          <span class="score-val" style="font-size:24px">${score}</span>
          <span class="score-unit">/100</span>
        </div>
      </div>
      <div class="health-badge ${meta.cls}" style="font-size:11px">${meta.label}</div>
    </div>`;
  }).join('');

  // ── Metric trend comparison chart ──
  if (c1 && c2 && metric) {
    const months = c1.months;
    const d1 = getFilteredData(c1);
    const d2 = getFilteredData(c2);
    const v1 = d1.metrics[metric] || [];
    const v2 = d2.metrics[metric] || [];
    const sharedMonths = d1.months;

    destroyChart('compareChart');
    charts.compareChart = new Chart(document.getElementById('compareChart').getContext('2d'), {
      type:'line',
      data:{ labels: sharedMonths, datasets:[
        { label:c1.name, data:v1, borderColor:c1.color, backgroundColor:c1.color+'20',
          fill:true, tension:0.4, pointRadius:4, pointHoverRadius:6, pointBackgroundColor:c1.color },
        { label:c2.name, data:v2, borderColor:c2.color, backgroundColor:c2.color+'20',
          fill:true, tension:0.4, pointRadius:4, pointHoverRadius:6, pointBackgroundColor:c2.color,
          borderDash: c1.id===c2.id?[6,3]:[] }
      ]},
      options:{ ...chartDefaults(), scales:{ ...chartDefaults().scales, y:{...chartDefaults().scales.y, beginAtZero:true} } }
    });

    // Latest value comparison KPIs
    document.getElementById('compareKpis').innerHTML = customers.map(c => {
      const fd = getFilteredData(c);
      const vals = fd.metrics[metric] || [];
      if (!vals.length) return '';
      return buildKPICard({
        label: metric,
        value: latest(vals),
        prevValue: prev(vals),
        accent: c.color,
        subtitle: `<span style="color:${c.color};font-weight:600">${c.name}</span>`
      });
    }).join('');
  }

  // ── All-metrics side-by-side table ──
  const allMetrics = [...new Set(customers.flatMap(c => Object.keys(c.metrics)))];
  const tableEl = document.getElementById('compareTable');
  tableEl.innerHTML = `
    <thead><tr>
      <th>Metric</th>
      ${customers.map(c=>`<th style="color:${c.color}">${c.name}</th>`).join('')}
    </tr></thead>
    <tbody>
    ${allMetrics.map(m => {
      const vals = customers.map(c => {
        const v = c.metrics[m];
        return v ? latest(v) : null;
      });
      const maxVal = Math.max(...vals.filter(v=>v!==null));
      return `<tr>
        <td style="font-family:var(--font-sans);font-weight:500;color:var(--text-primary)">${m}</td>
        ${vals.map(v => {
          if (v===null) return `<td style="color:var(--text-muted)">—</td>`;
          const isBest = v === maxVal && vals.filter(x=>x===maxVal).length < vals.length;
          return `<td style="${isBest?'color:var(--accent-green);font-weight:600':''}">${fmt(v)}${isBest?' ▲':''}</td>`;
        }).join('')}
      </tr>`;
    }).join('')}
    </tbody>`;
}
