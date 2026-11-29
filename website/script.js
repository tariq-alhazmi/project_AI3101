// Baseera website: the model was trained in Python (export_for_website.py)
// and its numbers are saved in data/model.json. The browser applies the same equation.

// ===== Grab the page elements by their id =====
const adminSelect = document.getElementById('admin');
const schoolSelect = document.getElementById('school');
const schoolCard = document.getElementById('school-card');
const qudratInput = document.getElementById('qudrat');
const predictBtn = document.getElementById('predict-btn');
const errorBox = document.getElementById('error');
const resultBox = document.getElementById('result');

let model = null;          // numbers of the trained model
let admins = [];           // all administrations with their schools
let currentSchools = [];   // schools of the chosen administration

// Small helpers to show / hide elements
const show = (el) => el.classList.remove('hidden');
const hide = (el) => el.classList.add('hidden');

function showError(message) {
  errorBox.textContent = message;
  show(errorBox);
  hide(resultBox);
}

// ===== The model: the same calculation scikit-learn does =====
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

// ===== 1. When the page opens: load the model and the schools =====
async function loadData() {
  try {
    const [modelResponse, schoolsResponse] = await Promise.all([
      fetch('data/model.json'),
      fetch('data/schools.json'),
    ]);
    model = await modelResponse.json();
    admins = await schoolsResponse.json();
  } catch (err) {
    adminSelect.innerHTML = '<option value="">تعذّر تحميل البيانات</option>';
    showError('تعذّر تحميل البيانات، حدّث الصفحة');
    return;
  }

  adminSelect.innerHTML = '<option value="">اختر الإدارة</option>';
  admins.forEach((admin, index) => {
    adminSelect.add(new Option(admin.name, index));
  });
}

// ===== 2. When an administration is chosen: fill the schools list =====
adminSelect.addEventListener('change', () => {
  hide(schoolCard); hide(resultBox); hide(errorBox);
  qudratInput.value = '';
  qudratInput.disabled = true;
  predictBtn.disabled = true;

  if (adminSelect.value === '') {
    schoolSelect.innerHTML = '<option value="">اختر الإدارة أولاً</option>';
    schoolSelect.disabled = true;
    return;
  }

  currentSchools = admins[adminSelect.value].schools;
  schoolSelect.innerHTML = `<option value="">اختر المدرسة (${currentSchools.length} مدرسة)</option>`;
  currentSchools.forEach((school, index) => {
    schoolSelect.add(new Option(school.name, index));
  });
  schoolSelect.disabled = false;
});

// ===== 3. When a school is chosen: fill the school card =====
schoolSelect.addEventListener('change', () => {
  hide(resultBox); hide(errorBox);

  const school = currentSchools[schoolSelect.value];
  if (schoolSelect.value === '' || !school) {
    hide(schoolCard);
    qudratInput.disabled = true;
    predictBtn.disabled = true;
    return;
  }

  document.getElementById('region').textContent = school.region;
  document.getElementById('external').textContent = school.external.toFixed(1);
  document.getElementById('self').textContent = school.self.toFixed(1);
  show(schoolCard);

  qudratInput.disabled = false;
  qudratInput.placeholder = `قدرات المدرسة الفعلي في 1447: ${school.qudrat.toFixed(1)}`;
  predictBtn.disabled = false;
  qudratInput.focus();
});

// ===== 4. When "predict" is pressed: apply the model =====
function predict() {
  hide(errorBox);
  const qudrat = parseFloat(qudratInput.value);

  if (Number.isNaN(qudrat) || qudrat < 0 || qudrat > 100) {
    showError('أدخل درجة القدرات بين 0 و 100');
    return;
  }

  const school = currentSchools[schoolSelect.value];
  const prediction = predictTahsili(qudrat, school.external, school.self);
  const round1 = (x) => (Math.round(x * 10) / 10).toFixed(1);

  document.getElementById('prediction').textContent = round1(prediction);
  document.getElementById('range').textContent =
    `غالباً بين ${round1(prediction - model.mae)} و ${round1(prediction + model.mae)} (± ${model.mae} درجة)`;
  document.getElementById('actual').textContent =
    `التحصيلي الفعلي للمدرسة في 1447: ${school.tahsili.toFixed(1)}`;
  show(resultBox);
}

predictBtn.addEventListener('click', predict);

// Pressing Enter inside the Qudrat box also predicts
qudratInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') predict();
});

loadData();

// ===== 5. Light / dark mode button =====
const themeToggle = document.getElementById('theme-toggle');

themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('theme', next); } catch (e) {}   // remember the choice
});
