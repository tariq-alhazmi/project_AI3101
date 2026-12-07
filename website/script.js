// Baseera website: the model was trained in Python (export_for_website.py) and its numbers
// are saved in data/model.json. The browser applies the same equation, no server needed.

// ===================== Data =====================
let model = null;         // numbers of the trained model + comparison results
let admins = [];          // all administrations with their schools
let regionsData = null;   // statistics for each region + the whole kingdom
let mapShapes = null;     // approximate region shapes for the map (data/map.json)

const FEATURE_LABELS = ['القدرات', 'التقويم الخارجي', 'التقويم الذاتي'];
const fmt = (x, digits = 1) => Number(x).toFixed(digits);
const show = (el) => el.classList.remove('hidden');
const hide = (el) => el.classList.add('hidden');

// Read a data file from the data/ folder, or from next to this page if it isn't there
async function loadJson(name) {
  for (const path of [`data/${name}`, name]) {
    try {
      const res = await fetch(path, { cache: 'no-cache' });
      if (res.ok) return await res.json();
    } catch (err) { /* try the next place */ }
  }
  throw new Error(`Couldn't load ${name}`);
}

async function loadData() {
  try {
    const [m, s, r, shapes] = await Promise.all([
      loadJson('model.json'),
      loadJson('schools.json'),
      loadJson('regions.json'),
      loadJson('map.json'),
    ]);
    model = m; admins = s; regionsData = r; mapShapes = shapes;
  } catch (err) {
    document.getElementById('admin').innerHTML = '<option value="">تعذّر تحميل البيانات</option>';
    return;
  }
  setupPredict();
  setupMap();
  setupAbout();
  route();
}

// The model: the same calculation scikit-learn does
// 1) MinMaxScaler: scaled = (value - min) / (max - min)
// 2) LinearRegression: prediction = intercept + sum(weight * scaled)
function predictTahsili(qudrat, external, self) {
  const values = [qudrat, external, self];
  let prediction = model.intercept;
  values.forEach((value, i) => {
    const scaled = (value - model.min[i]) / (model.max[i] - model.min[i]);
    prediction += model.weights[i] * scaled;
  });
  return prediction;
}

// ===================== Pages (#home, #predict, #map, #about) =====================
const VIEWS = ['home', 'predict', 'map', 'about'];

function route() {
  const wanted = location.hash.slice(1);
  const view = VIEWS.includes(wanted) ? wanted : 'home';

  VIEWS.forEach((name) => {
    document.getElementById(`view-${name}`).classList.toggle('hidden', name !== view);
  });
  document.getElementById('topbar').classList.toggle('hidden', view === 'home');
  document.querySelectorAll('.topbar-nav a').forEach((link) => {
    link.classList.toggle('active', link.dataset.view === view);
  });
  window.scrollTo(0, 0);
  if (view === 'map' && regionsData) renderMap();
}
window.addEventListener('hashchange', route);

// ===================== Light / dark mode =====================
document.querySelectorAll('.theme-toggle').forEach((button) => {
  button.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}   // remember the choice
    if (regionsData && !document.getElementById('view-map').classList.contains('hidden')) renderMap();
  });
});

// ===================== Prediction page =====================
const adminSelect = document.getElementById('admin');
const schoolSearch = document.getElementById('school-search');
const schoolSelect = document.getElementById('school');
const schoolCard = document.getElementById('school-card');
const qudratInput = document.getElementById('qudrat');
const predictBtn = document.getElementById('predict-btn');
const errorBox = document.getElementById('error');
const resultBox = document.getElementById('result');
let currentSchools = [];   // schools of the chosen administration

function showError(message) {
  errorBox.textContent = message;
  show(errorBox);
  hide(resultBox);
}

function resetSchool() {
  hide(schoolCard); hide(resultBox); hide(errorBox);
  qudratInput.value = '';
  qudratInput.disabled = true;
  predictBtn.disabled = true;
}

function setupPredict() {
  adminSelect.innerHTML = '<option value="">اختر الإدارة</option>';
  admins.forEach((admin, index) => adminSelect.add(new Option(admin.name, index)));
}

// Fill the schools list (only the ones matching the search box)
function fillSchools() {
  const query = schoolSearch.value.trim();
  const matches = currentSchools
    .map((school, index) => ({ school, index }))
    .filter(({ school }) => school.name.includes(query));

  schoolSelect.innerHTML = query
    ? `<option value="">اختر المدرسة (${matches.length} نتيجة)</option>`
    : `<option value="">اختر المدرسة (${currentSchools.length} مدرسة)</option>`;
  matches.forEach(({ school, index }) => schoolSelect.add(new Option(school.name, index)));
}

adminSelect.addEventListener('change', () => {
  resetSchool();
  schoolSearch.value = '';

  if (adminSelect.value === '') {
    schoolSelect.innerHTML = '<option value="">اختر الإدارة أولاً</option>';
    schoolSelect.disabled = true;
    schoolSearch.disabled = true;
    return;
  }
  currentSchools = admins[adminSelect.value].schools;
  fillSchools();
  schoolSelect.disabled = false;
  schoolSearch.disabled = false;
});

schoolSearch.addEventListener('input', () => {
  resetSchool();
  fillSchools();
});

schoolSelect.addEventListener('change', () => {
  hide(resultBox); hide(errorBox);
  const school = currentSchools[schoolSelect.value];
  if (schoolSelect.value === '' || !school) { resetSchool(); return; }

  document.getElementById('region').textContent = school.region;
  document.getElementById('external').textContent = fmt(school.external);
  document.getElementById('self').textContent = fmt(school.self);

  // How the school did compared with what the model expects from its real numbers
  const expected = predictTahsili(school.qudrat, school.external, school.self);
  const diff = school.tahsili - expected;
  const verdict = document.getElementById('verdict');
  verdict.className = 'verdict';
  if (diff > model.mae) {
    verdict.classList.add('good');
    verdict.textContent = `▲ أداء المدرسة أعلى من المتوقع بـ ${fmt(diff)} درجة`;
  } else if (diff < -model.mae) {
    verdict.classList.add('warn');
    verdict.textContent = `▼ أداء المدرسة أقل من المتوقع بـ ${fmt(-diff)} درجة، وتحتاج متابعة`;
  } else {
    verdict.textContent = `● أداء المدرسة ضمن المتوقع (الفرق ${fmt(Math.abs(diff))} درجة)`;
  }
  show(schoolCard);

  qudratInput.disabled = false;
  qudratInput.placeholder = `قدرات المدرسة الفعلي في 1447: ${fmt(school.qudrat)}`;
  predictBtn.disabled = false;
  qudratInput.focus();
});

function predict() {
  hide(errorBox);
  const qudrat = parseFloat(qudratInput.value);
  if (Number.isNaN(qudrat) || qudrat < 0 || qudrat > 100) {
    showError('أدخل درجة القدرات بين 0 و 100');
    return;
  }
  const school = currentSchools[schoolSelect.value];
  const prediction = predictTahsili(qudrat, school.external, school.self);

  document.getElementById('prediction').textContent = fmt(prediction);
  document.getElementById('range').textContent =
    `غالباً بين ${fmt(prediction - model.mae)} و ${fmt(prediction + model.mae)} (± ${model.mae} درجة)`;
  document.getElementById('actual').textContent =
    `التحصيلي الفعلي للمدرسة في 1447: ${fmt(school.tahsili)}`;
  show(resultBox);
}

predictBtn.addEventListener('click', predict);
qudratInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') predict(); });

// ===================== Map page =====================
// What the map can show
const METRICS = [
  { key: 'tahsili',  label: 'متوسط التحصيلي',     unit: 'درجة', digits: 1, note: 'متوسط درجة التحصيلي في 1447' },
  { key: 'qudrat',   label: 'متوسط القدرات',      unit: 'درجة', digits: 1, note: 'متوسط درجة القدرات في 1447' },
  { key: 'external', label: 'التقويم الخارجي',    unit: 'درجة', digits: 1, note: 'متوسط التقويم الخارجي في 1447' },
  { key: 'advanced', label: 'المدارس المتقدمة',   unit: '%',    digits: 1, note: 'نسبة المدارس بتقييم "متقدم" أو "متميز"' },
  { key: 'progress', label: 'تقدم التحصيلي',      unit: '%',    digits: 2, note: 'نسبة تغيّر متوسط التحصيلي من 1443 إلى 1447', diverging: true },
  { key: 'share',    label: 'حصة المدارس',        unit: '%',    digits: 1, note: 'نسبة مدارس المنطقة من إجمالي مدارس المملكة' },
];

// Color ramps (light -> dark in light mode, dark -> bright in dark mode)
const RAMPS = {
  light: { seq: ['#CDE8DE', '#4FA88B', '#14513F'], div: ['#B5651D', '#C3CCC8', '#1F6F5C'] },
  dark:  { seq: ['#24433A', '#3F9C80', '#A3E6CF'], div: ['#E09A55', '#56635E', '#4FC3A1'] },
};

let metricKey = 'tahsili';
let selectedRegion = null;

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const ca = hexToRgb(a), cb = hexToRgb(b);
  return `rgb(${ca.map((v, i) => Math.round(v + (cb[i] - v) * t)).join(',')})`;
}
// Pick a color from a 3-stop ramp, t from 0 to 1
function rampColor(stops, t) {
  t = Math.max(0, Math.min(1, t));
  return t < 0.5 ? mix(stops[0], stops[1], t * 2) : mix(stops[1], stops[2], (t - 0.5) * 2);
}

function currentMetric() { return METRICS.find((m) => m.key === metricKey); }

// Function that gives each value its color, plus the legend's min and max
function colorScale(metric) {
  const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const values = regionsData.regions.map((r) => r[metric.key]);
  if (metric.diverging) {
    const maxAbs = Math.max(...values.map(Math.abs));
    const stops = RAMPS[theme].div;
    return { color: (v) => rampColor(stops, 0.5 + v / (2 * maxAbs)), min: -maxAbs, max: maxAbs, stops };
  }
  const min = Math.min(...values), max = Math.max(...values);
  const stops = RAMPS[theme].seq;
  return { color: (v) => rampColor(stops, (v - min) / (max - min)), min, max, stops };
}

function setupMap() {
  const chips = document.getElementById('metric-chips');
  METRICS.forEach((metric) => {
    const chip = document.createElement('button');
    chip.className = 'chip';
    chip.type = 'button';
    chip.textContent = metric.label;
    chip.dataset.key = metric.key;
    chip.addEventListener('click', () => { metricKey = metric.key; renderMap(); });
    chips.appendChild(chip);
  });
}

function selectRegion(name) {
  selectedRegion = selectedRegion === name ? null : name;
  renderMap();
}

function renderMap() {
  const metric = currentMetric();
  const scale = colorScale(metric);
  const svg = document.getElementById('map-svg');
  const unit = (v) => metric.unit === '%' ? `${fmt(v, metric.digits)}%` : fmt(v, metric.digits);

  document.querySelectorAll('.chip').forEach((chip) => chip.classList.toggle('active', chip.dataset.key === metricKey));
  document.getElementById('map-title').textContent = metric.label;
  document.getElementById('map-subtitle').textContent = metric.note;
  document.getElementById('ranking-title').textContent = `ترتيب المناطق حسب ${metric.label}`;

  // --- The map drawing: each region filled with its color ---
  svg.setAttribute('viewBox', `0 0 ${mapShapes.width} ${mapShapes.height}`);
  const points = (list) => list.map(([x, y]) => `${x},${y}`).join(' ');
  const tooltip = document.getElementById('tooltip');
  const wrap = document.getElementById('map-wrap');
  const compact = wrap.clientWidth < 520;   // phones: bigger names, values in the list below
  const byName = Object.fromEntries(regionsData.regions.map((r) => [r.name, r]));

  let html = `<defs><clipPath id="country"><polygon points="${points(mapShapes.outline)}"/></clipPath></defs>
    <polygon points="${points(mapShapes.outline)}" fill="var(--land)"/>
    <g clip-path="url(#country)">`;
  mapShapes.regions.forEach((shape) => {
    const region = byName[shape.name];
    const color = scale.color(region[metric.key]);
    const dim = selectedRegion && selectedRegion !== shape.name ? ' dim' : '';
    html += `<g class="region${dim}" data-name="${shape.name}">` +
      shape.cells.map((cell) => `<polygon points="${points(cell)}" fill="${color}" stroke="${color}" stroke-width="2.2"/>`).join('') +
      '</g>';
  });
  html += mapShapes.borders.map(([x1, y1, x2, y2]) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="region-border"/>`).join('');
  html += `</g><polygon points="${points(mapShapes.outline)}" fill="none" stroke="var(--land-stroke)" stroke-width="1.5" stroke-linejoin="round"/>`;

  // Labels: region name + value (small regions get a short line from the sea)
  mapShapes.regions.forEach((shape) => {
    const region = byName[shape.name];
    const [x, y] = (compact && shape.phoneLabel) || shape.label;
    if (shape.anchor) {
      html += `<line x1="${x}" y1="${y - 4}" x2="${shape.anchor[0]}" y2="${shape.anchor[1]}" class="leader"/>`;
    }
    html += `<text x="${x}" y="${y}" text-anchor="middle" font-size="${compact ? 18 : 13}" font-weight="700" class="map-label">${shape.name}</text>`;
    if (!compact) {
      html += `<text x="${x}" y="${y + 15}" text-anchor="middle" font-size="12" class="map-value">${unit(region[metric.key])}</text>`;
    }
  });
  svg.innerHTML = html;

  // Hover: tooltip · Click: show the region's details
  svg.querySelectorAll('.region').forEach((group) => {
    const region = byName[group.dataset.name];
    group.addEventListener('click', () => selectRegion(region.name));
    group.addEventListener('mousemove', (event) => {
      const box = wrap.getBoundingClientRect();
      tooltip.innerHTML = `<strong>${region.name}</strong>
        <div class="tip-row"><span>${metric.label}</span><b>${unit(region[metric.key])}</b></div>
        <div class="tip-row"><span>عدد المدارس</span><b>${region.schools}</b></div>`;
      show(tooltip);
      const left = Math.min(event.clientX - box.left + 14, box.width - tooltip.offsetWidth - 4);
      tooltip.style.left = `${Math.max(4, left)}px`;
      tooltip.style.top = `${event.clientY - box.top + 14}px`;
    });
    group.addEventListener('mouseleave', () => hide(tooltip));
  });

  // --- Legend ---
  const legend = document.getElementById('map-legend');
  const lo = metric.diverging ? `${fmt(scale.min, 2)}%` : unit(scale.min);
  const hi = metric.diverging ? `+${fmt(scale.max, 2)}%` : unit(scale.max);
  legend.innerHTML = `<span>${lo}</span>
    <span class="legend-bar" style="background: linear-gradient(to left, ${scale.stops.join(', ')})"></span>
    <span>${hi}</span>`;

  renderRanking(metric, scale, unit);
  renderRegionPanel();
}

// Ranked list of all regions for the chosen metric (also works as the table view)
// Averages (Tahsili, Qudrat, evaluation): a dot for each region, joined to the kingdom's average.
// Percentages: bars that start from zero.
function renderRanking(metric, scale, unit) {
  const national = regionsData.national[metric.key];
  const regions = [...regionsData.regions].sort((a, b) => b[metric.key] - a[metric.key]);
  const values = regions.map((r) => r[metric.key]);
  const isAverage = metric.unit === 'درجة';

  let lo, hi;
  if (isAverage) {
    lo = Math.min(...values, national); hi = Math.max(...values, national);
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  } else if (metric.diverging) {
    const maxAbs = Math.max(...values.map(Math.abs)) * 1.05; lo = -maxAbs; hi = maxAbs;
  } else {
    lo = 0; hi = Math.max(...values) * 1.05;
  }
  const pos = (v) => ((v - lo) / (hi - lo)) * 100;
  const showAverage = metric.key !== 'share';

  const ranking = document.getElementById('ranking');
  ranking.innerHTML = '';
  regions.forEach((region) => {
    const v = region[metric.key];
    let marks;
    if (isAverage) {
      const a = pos(national), b = pos(v);
      marks = `<span class="rank-stem" style="inset-inline-start: ${Math.min(a, b)}%; width: ${Math.abs(b - a)}%"></span>
        <span class="rank-dot" style="inset-inline-start: ${b}%; background: ${scale.color(v)}"></span>`;
    } else {
      const zero = metric.diverging ? pos(0) : 0;
      const from = Math.min(zero, pos(v)), to = Math.max(zero, pos(v));
      marks = `<span class="rank-bar" style="inset-inline-start: ${from}%; width: ${Math.max(to - from, 0.8)}%; background: ${scale.color(v)}"></span>`;
    }
    const avgMark = showAverage ? `<span class="rank-avg" style="inset-inline-start: ${pos(national)}%"></span>` : '';
    const row = document.createElement('div');
    row.className = 'rank-row' + (region.name === selectedRegion ? ' selected' : '');
    row.innerHTML = `<span>${region.name}</span>
      <span class="rank-track ${isAverage ? 'line' : ''}">${avgMark}${marks}</span>
      <span class="rank-value">${unit(v)}</span>`;
    row.addEventListener('click', () => selectRegion(region.name));
    ranking.appendChild(row);
  });
  document.getElementById('ranking-note').textContent = isAverage
    ? 'النقطة = متوسط المنطقة · الخط المتقطع = متوسط المملكة'
    : (showAverage ? 'الخط المتقطع = نسبة المملكة' : 'مجموع النسب = 100%');
}

// Details of the selected region (or the whole kingdom when nothing is selected)
function renderRegionPanel() {
  const panel = document.getElementById('region-panel');
  const national = regionsData.national;
  const region = regionsData.regions.find((r) => r.name === selectedRegion);
  const data = region || national;
  const diff = (key) => {
    if (!region) return '';
    const d = region[key] - national[key];
    return `<small><bdi dir="ltr">${d >= 0 ? '+' : ''}${fmt(d)}</bdi> عن المملكة</small>`;
  };

  const ratingRows = Object.entries(data.ratings).map(([name, pct]) => `
    <div class="rating-row">
      <span>${name}</span>
      <span class="rating-track"><span class="rating-fill" style="width: ${pct}%"></span></span>
      <b>${fmt(pct)}%</b>
    </div>`).join('');

  panel.innerHTML = `
    <h3>${region ? region.name : 'المملكة كاملة'}</h3>
    <p class="region-sub">${region
      ? `${data.schools} مدرسة (${fmt(data.share)}% من مدارس المملكة)`
      : `${data.schools.toLocaleString('en-US')} مدرسة · اضغط على أي منطقة لعرض تفاصيلها`}</p>
    <div class="stat-grid">
      <div class="stat"><span>متوسط التحصيلي</span><b>${fmt(data.tahsili)}</b> ${diff('tahsili')}</div>
      <div class="stat"><span>متوسط القدرات</span><b>${fmt(data.qudrat)}</b> ${diff('qudrat')}</div>
      <div class="stat"><span>التقويم الخارجي</span><b>${fmt(data.external)}</b> ${diff('external')}</div>
      <div class="stat"><span>التقويم الذاتي</span><b>${fmt(data.self)}</b> ${diff('self')}</div>
      <div class="stat"><span>الفرق بين التقويمين</span><b>${fmt(data.gap)}</b> <small>الذاتي − الخارجي</small></div>
      <div class="stat"><span>تقدم التحصيلي</span><b dir="ltr">${data.progress >= 0 ? '+' : ''}${fmt(data.progress, 2)}%</b> <small>من 1443 إلى 1447</small></div>
    </div>
    <p class="panel-title">تقييم هيئة تقويم التعليم والتدريب</p>
    ${ratingRows}`;
}

// ===================== About page =====================
function setupAbout() {
  // Comparison table
  const best = model.comparison.find((row) => row.used) || model.comparison.reduce((a, b) => (b.mae < a.mae ? b : a));
  const rows = model.comparison.map((row) => `
    <tr class="${row === best ? 'best' : ''}">
      <td>${row.model}${row === best ? '<span class="badge">المستخدم في الموقع</span>' : ''}</td>
      <td>${fmt(row.mae, 3)}</td>
      <td>${fmt(row.rmse, 3)}</td>
      <td>${fmt(row.r2_test, 3)}</td>
      <td>${fmt(row.r2_cv, 3)}</td>
    </tr>`).join('');
  document.getElementById('compare-table').innerHTML = `
    <thead><tr><th>الخوارزمية</th><th>MAE</th><th>RMSE</th><th>R² (اختبار)</th><th>R² (5-fold)</th></tr></thead>
    <tbody>${rows}</tbody>`;

  // Feature importance bars
  const box = document.getElementById('importance');
  box.innerHTML = Object.entries(model.importance).map(([name, values]) => `
    <div class="importance-model">
      <h4>${name}</h4>
      ${values.map((v, i) => `
        <div class="imp-row">
          <span>${FEATURE_LABELS[i]}</span>
          <span class="imp-track"><span class="imp-fill" style="width: ${v * 100}%; display: block"></span></span>
          <b>${Math.round(v * 100)}%</b>
        </div>`).join('')}
    </div>`).join('');

  // Numbers on the landing page
  const total = admins.reduce((sum, admin) => sum + admin.schools.length, 0);
  document.getElementById('stat-schools').textContent = total.toLocaleString('en-US');
  document.getElementById('tile-schools').textContent = total.toLocaleString('en-US');
  document.getElementById('stat-regions').textContent = regionsData.regions.length;
  document.getElementById('stat-admins').textContent = admins.length;
}

route();
loadData();
