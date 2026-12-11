/* مسبحة المليون — منطق التطبيق (أذكار متعددة، لكل ذكر عدّاد مستقل) */
'use strict';

const BASE = { id: 'istighfar', text: 'أَسْتَغْفِرُ اللّٰهَ', goal: 1000000, daily: 2740 };
const KEY = 'msbaha.state.v1';
const APP_ID = 'masbaha-million';
const SUGGEST = [
  'سُبْحَانَ اللّٰهِ', 'الْحَمْدُ لِلّٰهِ', 'اللّٰهُ أَكْبَرُ', 'لَا إِلٰهَ إِلَّا اللّٰهُ',
  'سُبْحَانَ اللّٰهِ وَبِحَمْدِهِ', 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللّٰهِ',
  'اللّٰهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ وَآلِ مُحَمَّدٍ', 'أَسْتَغْفِرُ اللّٰهَ وَأَتُوبُ إِلَيْهِ',
];

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

/* ---------- التاريخ والأرقام ---------- */
const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const NF = { ar: new Intl.NumberFormat('ar-EG'), en: new Intl.NumberFormat('en-US') };
function fmt(n, opts) {
  const k = S.settings.arDigits ? 'ar' : 'en';
  if (!opts) return NF[k].format(n);
  return new Intl.NumberFormat(k === 'ar' ? 'ar-EG' : 'en-US', opts).format(n);
}
const toLatin = (t) => String(t)
  .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
  .replace(/[^0-9]/g, '');
const goalName = (d) => (d.goal === 1000000 ? 'المليون' : 'الهدف');
const uid = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- الحالة ---------- */
const newDhikr = (o) => ({
  id: o.id || uid(), text: o.text, goal: o.goal, daily: o.daily,
  total: 0, added: 0, adds: [], today: { date: dayKey(), count: 0 }, history: {},
  celebrated: '', goalDone: false, createdAt: Date.now(),
});
const defaults = () => ({
  v: 2,
  active: BASE.id,
  dhikrs: [newDhikr(BASE)],
  settings: { sound: true, haptic: true, arDigits: true, reminder: { on: false, time: '20:00' }, fri: { on: false } },
  lastBackup: 0, createdAt: Date.now(), updatedAt: 0,
});

/* ترحيل بيانات الإصدار الأول (ذكر واحد) */
function migrate(s) {
  if (!s || typeof s !== 'object') return null;
  if (s.v === 2 && Array.isArray(s.dhikrs) && s.dhikrs.length) return s;
  if (Number.isFinite(s.total) && s.today) {
    const d = newDhikr(BASE);
    Object.assign(d, {
      total: s.total, added: s.added || 0, adds: s.adds || [], today: s.today,
      history: s.history || {}, celebrated: s.celebrated || '', goalDone: !!s.millionDone,
    });
    const st = defaults();
    st.dhikrs = [d];
    st.settings = Object.assign(st.settings, s.settings || {});
    delete st.settings.mode;
    st.lastBackup = s.lastBackup || 0; st.createdAt = s.createdAt || Date.now(); st.updatedAt = s.updatedAt || 0;
    return st;
  }
  return null;
}
const validD = (d) => d && typeof d.text === 'string' && Number.isFinite(d.total) && d.goal > 0 && d.daily > 0 && d.today && Number.isFinite(d.today.count);
const valid = (s) => s && Array.isArray(s.dhikrs) && s.dhikrs.length > 0 && s.dhikrs.every(validD);

function normalize(s) {
  const base = defaults();
  s.settings = Object.assign(base.settings, s.settings || {});
  s.settings.reminder = Object.assign({ on: false, time: '20:00' }, s.settings.reminder || {});
  s.settings.fri = Object.assign({ on: false }, s.settings.fri || {});
  if (!s.dhikrs.some((d) => d.id === BASE.id)) s.dhikrs.unshift(newDhikr(BASE));
  s.dhikrs = s.dhikrs.map((d) => Object.assign(newDhikr(d), d));
  if (!s.dhikrs.some((d) => d.id === s.active)) s.active = BASE.id;
  return s;
}

let S = defaults();
const D = () => S.dhikrs.find((d) => d.id === S.active) || S.dhikrs[0];

/* ---------- IndexedDB: نسخة تلقائية ثانية ---------- */
const idb = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('msbaha', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res((this.db = r.result));
      r.onerror = () => rej(r.error);
    });
  },
  async get(k) {
    const db = await this.open();
    return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  },
  async set(k, v) {
    const db = await this.open();
    return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
  },
};

async function load() {
  let ls = null, db = null;
  try { ls = migrate(JSON.parse(localStorage.getItem(KEY))); } catch (_) {}
  try { db = migrate(await idb.get('state')); } catch (_) {}
  let src;
  if (valid(ls) && valid(db)) src = (db.updatedAt || 0) > (ls.updatedAt || 0) ? db : ls;
  else src = valid(ls) ? ls : valid(db) ? db : null;
  S = src ? normalize(JSON.parse(JSON.stringify(src))) : defaults();
  if (!valid(ls) && valid(db)) setTimeout(() => toast('تمت استعادة بياناتك تلقائياً من النسخة الاحتياطية'), 600);
  rollover(true);
  save(true);
}

let idbTimer = 0;
function save(now) {
  S.updatedAt = Date.now();
  for (const d of S.dhikrs) if (d.today.count > 0) d.history[d.today.date] = d.today.count;
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) {}
  clearTimeout(idbTimer);
  const write = () => {
    const d = D();
    idb.set('state', S).catch(() => {});
    idb.set('status', { date: d.today.date, count: d.today.count, daily: d.daily, reminder: S.settings.reminder, fri: S.settings.fri, arDigits: S.settings.arDigits }).catch(() => {});
  };
  now ? write() : (idbTimer = setTimeout(write, 700));
}

function rollover(silent) {
  const k = dayKey();
  let changed = false;
  for (const d of S.dhikrs) {
    if (d.today.date === k) continue;
    if (d.today.count > 0) d.history[d.today.date] = d.today.count;
    d.today = { date: k, count: 0 };
    changed = true;
  }
  if (!changed) return false;
  actions.length = 0;
  save(true);
  if (!silent) { render(); toast('يوم جديد — بدأ ورد اليوم'); }
  return true;
}

/* ---------- الصوت ---------- */
let ac = null, noise = null;
function audio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC({ latencyHint: 'interactive' });
    const len = Math.floor(ac.sampleRate * 0.06);
    noise = ac.createBuffer(1, len, ac.sampleRate);
    const ch = noise.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 5);
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function clack() {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const src = a.createBufferSource(); src.buffer = noise;
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600 + Math.random() * 500; bp.Q.value = 5;
  const g = a.createGain(); g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
  src.connect(bp).connect(g).connect(a.destination); src.start(t);
  const o = a.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(1150, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.05);
  const g2 = a.createGain(); g2.gain.setValueAtTime(0.18, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
  o.connect(g2).connect(a.destination); o.start(t); o.stop(t + 0.09);
}
function bell(big) {
  const a = audio(); if (!a) return;
  const t = a.currentTime, base = big ? 523.25 : 880, dur = big ? 2.4 : 1.3;
  [[1, 0.22], [2.01, 0.1], [3.02, 0.06], [4.2, 0.03]].forEach(([m, v]) => {
    const o = a.createOscillator(); o.type = 'sine'; o.frequency.value = base * m;
    const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.1);
  });
}
const vib = (p) => { if (S.settings.haptic && navigator.vibrate) try { navigator.vibrate(p); } catch (_) {} };

/* ---------- التسبيح ---------- */
const actions = [];
function pushAction(a) { actions.push(a); if (actions.length > 300) actions.shift(); }

function checkGoal(d) {
  if (d.total >= d.goal && !d.goalDone) {
    d.goalDone = true; save(true);
    const isM = d.goal === 1000000;
    celebrate(isM ? 'بلغت المليون' : 'بلغت هدفك',
      `${fmt(d.goal)} × ${d.text}\nهنيئاً لك — تقبّل الله منك وجعله في ميزان حسناتك`, true);
    return true;
  }
  return false;
}

function count() {
  rollover();
  const d = D();
  d.total++; d.today.count++;
  const c = d.today.count;
  const milestone = c % 100 === 0;
  if (S.settings.sound) milestone ? bell(false) : clack();
  vib(milestone ? [25, 50, 25] : 12);
  pushAction({ tap: d.id });
  render(true); save();

  if (c === d.daily && d.celebrated !== d.today.date) {
    d.celebrated = d.today.date; save(true);
    celebrate('أتممت ورد اليوم', `${fmt(d.daily)} × ${d.text}\nتقبّل الله منك`);
  } else if (!checkGoal(d) && d.goal >= 100000 && d.total % 10000 === 0) {
    toast(`ما شاء الله — المتبقي ${fmt(Math.max(0, d.goal - d.total))}`);
  }
}

function undo() {
  rollover();
  const d = D();
  // آخر عملية تخص الذكر الحالي
  let i = actions.length - 1;
  while (i >= 0 && (actions[i].tap || actions[i].dhikr) !== d.id) i--;
  const last = i >= 0 ? actions[i] : null;
  if (last && last.add) { actions.splice(i, 1); revertAdd(d, last.add, last.at); return; }
  if (d.today.count <= 0) { toast('لا توجد تسبيحة اليوم للتراجع عنها'); return; }
  if (last) actions.splice(i, 1);
  d.today.count--; d.total = Math.max(0, d.total - 1);
  if (d.total < d.goal) d.goalDone = false;
  vib(8); render(); save();
}

/* ---------- إضافة عدد من خارج التطبيق ---------- */
function addCount(n) {
  rollover();
  const d = D(), at = Date.now();
  d.total += n;
  d.added = (d.added || 0) + n;
  d.adds = (d.adds || []).concat({ n, at, d: d.today.date }).slice(-200);
  pushAction({ add: n, at, dhikr: d.id });
  if (S.settings.sound) bell(false);
  vib([20, 40, 20]);
  render(true); save(true);
  if (!checkGoal(d)) {
    toast(`أُضيف ${fmt(n)} — المتبقي ${fmt(Math.max(0, d.goal - d.total))}`, 'تراجع', () => {
      const i = actions.findIndex((a) => a.at === at);
      if (i > -1) actions.splice(i, 1);
      revertAdd(d, n, at);
    });
  }
}
function revertAdd(d, n, at) {
  d.total = Math.max(0, d.total - n);
  d.added = Math.max(0, (d.added || 0) - n);
  d.adds = (d.adds || []).filter((a) => a.at !== at);
  if (d.total < d.goal) d.goalDone = false;
  vib(8); render(); save(true);
  toast(`أُلغيت إضافة ${fmt(n)}`);
}

let addN = 0;
function updateAddPreview() {
  const d = D(), left = Math.max(0, d.goal - d.total);
  $('#addPreview').textContent = fmt(Math.max(0, left - addN));
  $('#addConfirm').textContent = addN > 0 ? `إضافة ${fmt(addN)}` : 'إضافة';
  $('#addErr').hidden = true;
}
function openAdd() {
  const d = D();
  addN = 0;
  $('#addInput').value = '';
  $$('#presets .pill').forEach((b) => b.classList.remove('sel'));
  $('#addTitle').textContent = d.id === BASE.id ? 'إضافة استغفار من خارج التطبيق' : 'إضافة عدد من خارج التطبيق';
  $('#addSub').textContent = `اختر رقماً جاهزاً أو اكتب العدد — يُخصم من ${goalName(d)} لا من ورد اليوم`;
  updateAddPreview();
  openPanel('#addSheet', 'add');
}
function bindAdd() {
  $('#btnAdd').addEventListener('click', openAdd);
  $$('#presets .pill').forEach((b) => b.addEventListener('click', () => {
    $$('#presets .pill').forEach((x) => x.classList.toggle('sel', x === b));
    addN = +b.dataset.n; $('#addInput').value = ''; vib(8); updateAddPreview();
  }));
  $('#addInput').addEventListener('input', (e) => {
    const v = toLatin(e.target.value).slice(0, 7);
    addN = v ? parseInt(v, 10) : 0;
    e.target.value = v ? fmt(addN) : '';
    $$('#presets .pill').forEach((x) => x.classList.toggle('sel', +x.dataset.n === addN));
    updateAddPreview();
  });
  $('#addConfirm').addEventListener('click', () => {
    const err = (m) => { $('#addErr').textContent = m; $('#addErr').hidden = false; };
    if (!addN || addN < 1) return err('اختر رقماً أو اكتب العدد أولاً');
    if (addN > 1000000) return err(`الحد الأعلى للإضافة الواحدة ${fmt(1000000)}`);
    const n = addN;
    $('#addInput').blur();
    popLayer('add');
    setTimeout(() => addCount(n), 180);
  });
}

/* ---------- قائمة الأذكار ---------- */
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function renderList() {
  $('#dlist').innerHTML = S.dhikrs.map((d) => {
    const left = Math.max(0, d.goal - d.total), pct = Math.min(100, (d.total / d.goal) * 100);
    return `<div class="ditem${d.id === S.active ? ' on' : ''}" data-id="${esc(d.id)}" role="button" tabindex="0">
      <span class="check"></span>
      <span class="dt">
        <span class="dn">${esc(d.text)}</span>
        <span class="ds"><span>المتبقي <b>${fmt(left)}</b> من ${fmt(d.goal)}</span><span>الورد اليومي ${fmt(d.daily)}</span></span>
        <span class="mini"><i style="width:${pct.toFixed(2)}%"></i></span>
      </span>
      <button class="dedit" data-edit="${esc(d.id)}" aria-label="تعديل"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg></button>
    </div>`;
  }).join('');
}
function openDhikrs() { renderList(); openPanel('#dhikrSheet', 'dhikrs'); }
function selectDhikr(id) {
  if (id === S.active) { popLayer('dhikrs'); return; }
  S.active = id;
  vib(10); save(true); render();
  popLayer('dhikrs');
  toast(`الذكر الحالي: ${D().text}`);
}

let editId = null;
function openEdit(id) {
  editId = id || null;
  const d = id ? S.dhikrs.find((x) => x.id === id) : null;
  const isBase = d && d.id === BASE.id;
  $('#editTitle').textContent = d ? 'تعديل الذكر' : 'ذكر جديد';
  $('#edText').value = d ? d.text : '';
  $('#edText').disabled = !!isBase;
  $('#edGoal').value = fmt(d ? d.goal : BASE.goal);
  $('#edDaily').value = fmt(d ? d.daily : BASE.daily);
  $('#suggest').hidden = !!d;
  $('#suggest').innerHTML = SUGGEST.filter((t) => !S.dhikrs.some((x) => x.text === t))
    .map((t) => `<button type="button">${esc(t)}</button>`).join('');
  $('#edDelete').hidden = !d || isBase;
  $('#edErr').hidden = true;
  editHint();
  openPanel('#editSheet', 'edit');
}
const numOf = (sel) => { const v = toLatin($(sel).value); return v ? parseInt(v, 10) : 0; };
function editHint() {
  const g = numOf('#edGoal'), w = numOf('#edDaily');
  const d = editId ? S.dhikrs.find((x) => x.id === editId) : null;
  let h = '';
  if (g > 0 && w > 0) {
    const left = Math.max(0, g - (d ? d.total : 0));
    h = `بهذا الورد تُتم الهدف خلال <b>${fmt(Math.ceil(left / w))}</b> يوماً تقريباً`;
    if (d && d.total) h += `<br>المنجز حتى الآن ${fmt(d.total)}`;
  }
  if (editId === BASE.id) h += (h ? '<br>' : '') + 'نص الذكر الأساسي ثابت، ويمكنك تعديل الهدف والورد';
  $('#edHint').innerHTML = h;
}
function bindDhikrs() {
  $('#btnDhikr').addEventListener('click', openDhikrs);
  $('#dlist').addEventListener('click', (e) => {
    const ed = e.target.closest('[data-edit]');
    if (ed) { e.stopPropagation(); openEdit(ed.dataset.edit); return; }
    const it = e.target.closest('.ditem');
    if (it) selectDhikr(it.dataset.id);
  });
  $('#dlist').addEventListener('keydown', (e) => {
    const it = e.target.closest('.ditem');
    if (it && e.target === it && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectDhikr(it.dataset.id); }
  });
  $('#btnNewDhikr').addEventListener('click', () => openEdit(null));
  $('#suggest').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $('#edText').value = b.textContent; $('#edErr').hidden = true;
  });
  ['#edGoal', '#edDaily'].forEach((sel) => $(sel).addEventListener('input', (e) => {
    const v = toLatin(e.target.value).slice(0, sel === '#edGoal' ? 10 : 7);
    e.target.value = v ? fmt(parseInt(v, 10)) : '';
    $('#edErr').hidden = true; editHint();
  }));
  $('#edSave').addEventListener('click', () => {
    const err = (m) => { $('#edErr').textContent = m; $('#edErr').hidden = false; };
    const text = $('#edText').value.trim().replace(/\s+/g, ' ');
    const goal = numOf('#edGoal'), daily = numOf('#edDaily');
    if (!text) return err('اكتب نص الذكر');
    if (!goal || goal < 1) return err('اكتب الهدف الكلي');
    if (!daily || daily < 1) return err('اكتب الورد اليومي');
    if (daily > goal) return err('الورد اليومي أكبر من الهدف الكلي');
    if (S.dhikrs.some((x) => x.text === text && x.id !== editId)) return err('هذا الذكر موجود في القائمة');
    if (editId) {
      const d = S.dhikrs.find((x) => x.id === editId);
      if (d.id !== BASE.id) d.text = text;
      d.goal = goal; d.daily = daily;
      d.goalDone = d.total >= d.goal;
      toast('تم حفظ التعديلات');
    } else {
      const d = newDhikr({ text, goal, daily });
      S.dhikrs.push(d);
      S.active = d.id;
      toast(`أُضيف الذكر وأصبح الحالي`);
    }
    save(true); render();
    popLayer('edit');
    setTimeout(() => { if (openPanel.cur === 'dhikrs') renderList(); }, 60);
  });
  $('#edDelete').addEventListener('click', async () => {
    const d = S.dhikrs.find((x) => x.id === editId);
    if (!d || d.id === BASE.id) return;
    if (!(await confirmBox('حذف هذا الذكر؟', `«${d.text}»\nسيُحذف عدّاده (${fmt(d.total)}) نهائياً.`))) return;
    S.dhikrs = S.dhikrs.filter((x) => x.id !== d.id);
    if (S.active === d.id) S.active = BASE.id;
    for (let i = actions.length - 1; i >= 0; i--) if ((actions[i].tap || actions[i].dhikr) === d.id) actions.splice(i, 1);
    save(true); render();
    popLayer('edit');
    setTimeout(() => { if (openPanel.cur === 'dhikrs') renderList(); }, 60);
    toast('حُذف الذكر');
  });
}

/* ---------- تسبيح الزهراء عليها السلام (مستقل عن عدّاد المليون) ---------- */
const ZAHRA = [
  { t: 'اللّٰهُ أَكْبَرُ', n: 34 },
  { t: 'الْحَمْدُ لِلّٰهِ', n: 33 },
  { t: 'سُبْحَانَ اللّٰهِ', n: 33 },
];
const Z_IDLE = 20 * 60 * 1000; // بعد ٢٠ دقيقة دون تسبيح تبدأ جولة جديدة
function Z() {
  if (!S.zahra || typeof S.zahra !== 'object') S.zahra = { stage: 0, count: 0, at: 0, rounds: {} };
  if (!S.zahra.rounds) S.zahra.rounds = {};
  return S.zahra;
}
function zIdleReset() {
  const z = Z();
  if ((z.stage || z.count) && z.at && Date.now() - z.at > Z_IDLE) { z.stage = 0; z.count = 0; return true; }
  return false;
}
let zDoneT = 0;
function zCount() {
  const z = Z();
  zIdleReset();
  z.count++; z.at = Date.now();
  const st = ZAHRA[z.stage];
  let swapped = false;
  if (z.count >= st.n) {
    if (z.stage < ZAHRA.length - 1) {
      // انتقال إلى الذكر التالي: نبضتان مميزتان + جرس
      z.stage++; z.count = 0; swapped = true;
      if (S.settings.sound) bell(false);
      vib([40, 70, 40]);
    } else {
      // اكتملت المئة: جولة جديدة تلقائياً
      const k = dayKey();
      z.rounds[k] = (z.rounds[k] || 0) + 1;
      z.stage = 0; z.count = 0; swapped = true;
      if (S.settings.sound) bell(true);
      vib([80, 60, 80, 60, 160]);
      const d = $('#zDone'); d.hidden = false;
      clearTimeout(zDoneT); zDoneT = setTimeout(() => (d.hidden = true), 2600);
    }
  } else {
    if (S.settings.sound) clack();
    vib(12);
  }
  save();
  renderZ(swapped);
}
function renderZ(swapped) {
  const z = Z();
  zIdleReset();
  const st = ZAHRA[z.stage];
  const ph = $('#zPhrase');
  ph.textContent = st.t;
  if (swapped) { ph.classList.remove('swap'); void ph.offsetWidth; ph.classList.add('swap'); }
  $('#zNum').textContent = fmt(z.count);
  $('#zOf').textContent = `من ${fmt(st.n)}`;
  $('#zTasbih').setAttribute('aria-label', `سبّح: ${st.t}`);
  $('#zRing').style.strokeDashoffset = CIRC * (1 - z.count / st.n);
  const stages = $('#zStages').children;
  let done = 0;
  ZAHRA.forEach((x, i) => {
    const el = stages[i];
    const v = i < z.stage ? x.n : i === z.stage ? z.count : 0;
    done += v;
    el.classList.toggle('on', i === z.stage);
    el.classList.toggle('done', i < z.stage);
    el.querySelector('i').style.width = (v / x.n) * 100 + '%';
    el.querySelector('.z-n').textContent = i === z.stage ? `${fmt(z.count)} / ${fmt(x.n)}` : fmt(x.n);
  });
  $('#zTotal').textContent = `${fmt(done)} من ${fmt(100)}`;
  const r = z.rounds[dayKey()] || 0;
  const times = r === 1 ? 'مرة واحدة' : r === 2 ? 'مرتين' : r <= 10 ? `${fmt(r)} مرات` : `${fmt(r)} مرة`;
  $('#zHint').textContent = r ? `أتممته اليوم ${times} — يبدأ من جديد تلقائياً` : 'يبدأ من جديد تلقائياً بعد المئة';
  if (swapped) { const n = $('#zNum'); n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
}

/* ---------- عدّاد الركعات بالكاميرا ---------- */
// الفكرة: الهاتف في موضع السجود والشاشة للأعلى؛ عند السجود يقترب الوجه فتُظلم الكاميرا الأمامية.
// لا تُحفظ أي صورة: نقيس متوسط الإضاءة في إطار صغير ٣٢×٢٤ فقط.
const SENS = { low: 0.42, mid: 0.56, high: 0.68 }; // نسبة الإظلام المطلوبة من الإضاءة المرجعية
const PRAYER_NAME = { 2: 'صلاة الصبح', 3: 'صلاة المغرب', 4: 'صلاة رباعية' };
const RK = () => { if (!S.rakat) S.rakat = { n: 4, sens: 'mid' }; return S.rakat; };
let P = null; // حالة الصلاة الجارية

function renderRakatPage() {
  const r = RK();
  $$('#rPrayers .pill').forEach((b) => b.classList.toggle('sel', +b.dataset.n === r.n));
  $$('#rSens button').forEach((b) => b.classList.toggle('on', b.dataset.s === r.sens));
}
function bindRakat() {
  $$('#rPrayers .pill').forEach((b) => b.addEventListener('click', () => { RK().n = +b.dataset.n; vib(8); save(); renderRakatPage(); }));
  $$('#rSens button').forEach((b) => b.addEventListener('click', () => { RK().sens = b.dataset.s; vib(8); save(); renderRakatPage(); }));
  $('#rStart').addEventListener('click', startPrayer);
  $('#pEnd').addEventListener('click', () => popLayer('prayer'));
  $('#pClose').addEventListener('click', () => popLayer('prayer'));
  $('#pToZahra').addEventListener('click', () => { popLayer('prayer'); setTimeout(() => setTab('zahra'), 60); });
  $('#pPlus').addEventListener('click', () => { if (!P) return; P.s = Math.min(P.n * 2, P.s + 1); P.inSujood = false; renderPrayer(); });
  $('#pMinus').addEventListener('click', () => { if (!P) return; P.s = Math.max(0, P.s - 1); P.inSujood = false; P.done = false; renderPrayer(); });
}

async function startPrayer() {
  const err = $('#rErr'); err.hidden = true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    err.textContent = 'هذا المتصفح لا يسمح باستخدام الكاميرا'; err.hidden = false; return;
  }
  const r = RK();
  P = { n: r.n, ratio: SENS[r.sens] || SENS.mid, s: 0, inSujood: false, done: false,
        base: null, calib: [], t0: performance.now(), darkSince: 0, lightSince: 0, lastStart: 0, stream: null, timer: 0, y: 0 };
  $('#pName').textContent = PRAYER_NAME[P.n];
  $('#pDone').hidden = true; $('#pBottom').hidden = false;
  $('#prayer').hidden = false;
  pushLayer('prayer', stopPrayer);
  renderPrayer();
  lockWake();
  try {
    P.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 160 }, height: { ideal: 120 }, frameRate: { ideal: 15 } }, audio: false });
    const v = $('#pVideo'); v.srcObject = P.stream; await v.play();
    P.track = P.stream.getVideoTracks()[0];
    camStatus('ok', 'المعايرة… ابقَ واقفاً');
    P.timer = setInterval(sample, 120);
  } catch (e) {
    const msg = e && e.name === 'NotAllowedError' ? 'اسمح للتطبيق باستخدام الكاميرا من إعدادات المتصفح ثم حاول مجدداً'
      : e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'لم يُعثر على كاميرا أمامية'
      : 'تعذّر تشغيل الكاميرا';
    popLayer('prayer');
    err.textContent = msg; err.hidden = false;
  }
}
function stopPrayer() {
  if (P) {
    clearInterval(P.timer);
    if (P.stream) P.stream.getTracks().forEach((t) => t.stop());
    P = null;
  }
  const v = $('#pVideo'); v.srcObject = null;
  $('#prayer').hidden = true;
  if (wakeLock && $('#focus').hidden) { wakeLock.release().catch(() => {}); wakeLock = null; }
}
/* تثبيت التعريض: الكاميرا تعوّض الإظلام تلقائياً فيضعف الفرق عند السجود (خصوصاً في ضوء النهار) */
async function lockExposure(track) {
  if (!track || !track.getCapabilities) return false;
  try {
    const cap = track.getCapabilities(), set = track.getSettings ? track.getSettings() : {};
    // نثبّت فقط إذا عرفنا زمن التعريض الحالي، حتى لا يقفز لقيمة افتراضية مظلمة
    if (!(cap.exposureMode && cap.exposureMode.includes('manual') && set.exposureTime)) return false;
    await track.applyConstraints({ advanced: [{ exposureMode: 'manual', exposureTime: set.exposureTime }] });
    return true;
  } catch (_) { return false; }
}
/* مقياس الإضاءة: الشريط يقصر عند السجود، والخط الذهبي حدّ احتساب السجدة */
function ready() {
  if (!P) return;
  P.darkSince = 0; P.lightSince = 0;
  camStatus('ok', P.base < 18 ? 'الإضاءة ضعيفة — قد تقلّ الدقة' : 'جاهز');
}
async function unlockExposure(track) {
  try { await track.applyConstraints({ advanced: [{ exposureMode: 'continuous', whiteBalanceMode: 'continuous' }] }); } catch (_) {}
}
function meter(y) {
  if (!P || !P.base) return;
  $('#pLvl').style.width = Math.min(100, (y / P.base) * 100) + '%';
  $('#pThr').style.right = (P.ratio * 100) + '%';
}
function camStatus(cls, txt) {
  const c = $('#pCam'); c.className = 'p-cam ' + cls; $('#pCamTxt').textContent = txt;
}

let pctx = null;
function sample() {
  if (!P || P.done) return;
  const v = $('#pVideo');
  if (v.readyState < 2) return;
  if (!pctx) pctx = $('#pCanvas').getContext('2d', { willReadFrequently: true });
  pctx.drawImage(v, 0, 0, 32, 24);
  const d = pctx.getImageData(0, 0, 32, 24).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const y = sum / (d.length / 4);
  P.y = y;
  const now = performance.now();

  // ١) تجاهل أول ثانية: الكاميرا تضبط إضاءتها عند التشغيل
  // ٢) معايرة ١٫٥ ثانية: الإضاءة المرجعية وأنت واقف
  // ٣) محاولة تثبيت التعريض ثم التحقق منه؛ إن غيّر الصورة كثيراً يُلغى
  const med = (a) => { const s = a.slice().sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
  if (P.phase !== 'run') {
    const t = now - P.t0;
    if (t < 1000) return;
    if (!P.phase) P.phase = 'calib';
    if (P.phase === 'calib') {
      P.calib.push(y);
      if (t > 2500) {
        P.base = Math.max(med(P.calib), 4);
        P.phase = 'lock'; P.calib = [];
        lockExposure(P.track).then((ok) => { if (P) { P.locked = ok; P.phase = ok ? 'settle' : 'run'; P.tl = performance.now(); if (!ok) ready(); } });
      }
      return;
    }
    if (P.phase === 'lock') return;
    if (P.phase === 'settle') {
      if (now - P.tl < 600) return;
      P.calib.push(y);
      if (now - P.tl > 1400) {
        const m = med(P.calib);
        if (m < P.base * 0.75 || m > P.base * 1.5) unlockExposure(P.track);   // التثبيت أفسد الصورة
        else P.base = Math.max(m, 4);
        P.phase = 'run'; ready();
      }
      return;
    }
  }
  // كاميرا متوقفة: الإطار لا يتغيّر إطلاقاً
  if (y === P.lastY) {
    if (P.phase === 'run' && ++P.same === 25) { camStatus('bad', 'الكاميرا متوقفة — أنهِ وأعد البدء'); $('#pVideo').play().catch(() => {}); }
    if (P.same >= 25) return;
  } else { P.same = 0; P.lastY = y; }
  meter(y);
  const darkT = P.base * P.ratio;
  const lightT = P.base * Math.min(0.92, P.ratio + 0.18);

  if (!P.inSujood) {
    // تحديث بطيء للإضاءة المرجعية (تتغير الإضاءة في الغرفة)
    if (y > lightT) P.base = P.base * 0.97 + y * 0.03;
    if (y < darkT) {
      if (!P.darkSince) P.darkSince = now;
      if (now - P.darkSince > 230 && now - P.lastStart > 1200) {
        P.inSujood = true; P.lastStart = now; P.lightSince = 0;
        P.s = Math.min(P.n * 2, P.s + 1);
        renderPrayer();
      }
    } else P.darkSince = 0;
  } else {
    if (y > lightT) {
      if (!P.lightSince) P.lightSince = now;
      if (now - P.lightSince > 450) {
        P.inSujood = false; P.darkSince = 0;
        renderPrayer();
      }
    } else P.lightSince = 0;
  }
  const dark = P.inSujood || y < darkT;
  if (P.base !== null) camStatus(dark ? 'dark' : 'ok', dark ? 'سجود' : (P.base < 18 ? 'الإضاءة ضعيفة' : 'جاهز'));
}

function renderPrayer() {
  if (!P) return;
  const { n, s, inSujood } = P;
  const full = Math.floor(s / 2);             // ركعات اكتملت سجدتاها
  let rak, sj = 0, tash = '';
  if (s % 2 === 1) { rak = full + 1; sj = 1; }                 // بين السجدتين
  else if (s > 0 && inSujood) { rak = full; sj = 2; }          // في السجدة الثانية
  else { rak = Math.min(n, full + 1); sj = 0; }                // قيام الركعة التالية
  if (!inSujood && s > 0 && s % 2 === 0) {
    if (full === n) {
      P.done = true;
    } else if (full === 2 && n > 2) {
      tash = 'التشهد أولاً ثم القيام';
    }
  }
  if (P.done && s < n * 2) P.done = false;
  $('#pNum').textContent = fmt(rak);
  $('#pOf').textContent = `من ${fmt(n)}`;
  $('#sj1').classList.toggle('on', sj >= 1);
  $('#sj2').classList.toggle('on', sj >= 2);
  $('#pTash').hidden = !tash; $('#pTash').textContent = tash;
  $('#pDone').hidden = !P.done; $('#pBottom').hidden = P.done;
  if (P.done) {
    $('.p-done-t').textContent = 'تمّت الركعات';
    $('.p-done-s').textContent = 'التشهد والتسليم — تقبّل الله';
  }
}

/* ---------- الزيارات (من مفاتيح الجنان) ---------- */
const MASOOM = [
  { n: 'النبي محمد', h: 'صلى الله عليه وآله', k: 'prophet', d: 6 },
  { n: 'الإمام علي أمير المؤمنين', h: 'عليه السلام', k: 'ali', d: 0 },
  { n: 'السيدة فاطمة الزهراء', h: 'عليها السلام', k: 'zahra', d: 0 },
  { n: 'الإمام الحسن المجتبى', h: 'عليه السلام', k: 'hasan', d: 1 },
  { n: 'الإمام الحسين الشهيد', h: 'عليه السلام', k: 'husain', d: 1 },
  { n: 'الإمام علي زين العابدين', h: 'عليه السلام', k: 'sajjad', d: 2 },
  { n: 'الإمام محمد الباقر', h: 'عليه السلام', k: 'baqir', d: 2 },
  { n: 'الإمام جعفر الصادق', h: 'عليه السلام', k: 'sadiq', d: 2 },
  { n: 'الإمام موسى الكاظم', h: 'عليه السلام', k: 'kadhim', d: 3 },
  { n: 'الإمام علي الرضا', h: 'عليه السلام', k: 'ridha', d: 3 },
  { n: 'الإمام محمد الجواد', h: 'عليه السلام', k: 'jawad', d: 3 },
  { n: 'الإمام علي الهادي', h: 'عليه السلام', k: 'hadi', d: 3 },
  { n: 'الإمام الحسن العسكري', h: 'عليه السلام', k: 'askari', d: 4 },
  { n: 'الإمام الحجة المهدي', h: 'عجّل الله فرجه', k: 'mahdi', d: 5 },
];
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const SHARED = { tue: 'مشتركة مع السجاد والباقر والصادق', wed: 'مشتركة مع الكاظم والرضا والجواد والهادي' };
const JAMIA = [
  { k: 'ashura', n: 'زيارة عاشوراء', h: 'زيارة الإمام الحسين عليه السلام' },
  { k: 'amin', n: 'زيارة أمين الله', h: 'زيارة الإمام علي أمير المؤمنين عليه السلام' },
  { k: 'yasin', n: 'زيارة آل ياسين', h: 'زيارة الإمام المهدي عجّل الله فرجه' },
];
let ZY = null, zyLoading = null;
function loadZiyarat() {
  if (ZY) return Promise.resolve(ZY);
  if (!zyLoading) zyLoading = fetch('data/ziyarat.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((j) => (ZY = j)).catch((e) => { zyLoading = null; throw e; });
  return zyLoading;
}
const CHEV = '<svg class="zy-chev" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>';
function renderZiyaratList() {
  $('#zyMasoom').innerHTML = MASOOM.map((m, i) => {
    return `<button class="zy-item" data-k="${m.k}" data-i="${i}">
      <span class="zy-num">${fmt(i + 1)}</span>
      <span class="zy-t"><b>${esc(m.n)}</b><small>${esc(m.h)}</small></span>${CHEV}</button>`;
  }).join('');
  $('#zyJamia').innerHTML = JAMIA.map((j) => `<button class="zy-item" data-k="${j.k}">
      <span class="zy-num">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 19V6a2 2 0 0 1 2-2h12v15H6a2 2 0 0 0-2 2"/></svg></span>
      <span class="zy-t"><b>${esc(j.n)}</b><small>${esc(j.h)}</small></span>${CHEV}</button>`).join('');
}
function zyFont() { const f = S.zyFont || 24; $('#rdBody').style.setProperty('--rd-size', f + 'px'); if (!$('#reader').hidden) zyProgress(); }
function zyLine(t) {
  // الأقواس في مفاتيح الجنان «نسخة بدل» أو زيادة في بعض النسخ: تُعرض أصغر وأخفّ
  return esc(t).replace(/(\([^)]*\)|\[[^\]]*\])/g, '<span class="var">$1</span>')
    // لفظ الجلالة بلون مميّز (دون «اللّهمّ»)
    .replace(/(ا?لل[\u064B-\u0652\u0670]*ه[\u064B-\u0652]*)(?![\u064B-\u0652]*م)/g, '<span class="al">$1</span>');
}
/* نمط «صفحة كتاب»: نص متصل، وفقرة جديدة عند مطالع المعاني (الشهادة، الدعاء، النداء…) لا عند كل سلام */
const ZY_STRIP = (s) => s.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا');
const ZY_PARA = /^(و?ا?شهد|اللهم|يا مولاي|يا ابا|بابي|الحمد|اتيتك|زرتك|اسال|انت الهي|سلام على|يا ولي|انا اصلي|صل عليه|اني|فعليك|السلام عليك حين|السلام عليك ايها الامام|السلام عليك ورحمة|والسلام عليك)/;
function zyBody(lines) {
  const out = []; let para = [], prevSalam = false;
  const flush = () => { if (para.length) out.push(`<p class="flow">${para.map(zyLine).join(' ')}</p>`); para = []; };
  for (const l of lines) {
    if (l.startsWith('#')) { flush(); prevSalam = false; out.push(`<p class="note">${esc(l.slice(1))}</p>`); continue; }
    const k = ZY_STRIP(l), salam = /^و?ا?لسلام علي/.test(k);
    // فقرة جديدة عند مطلع معنى جديد، أو عند بداية سلسلة السلامات
    if (para.length && (ZY_PARA.test(k) || (salam && !prevSalam))) flush();
    para.push(l); prevSalam = salam || (prevSalam && !ZY_PARA.test(k));
  }
  flush();
  return out.join('');
}
function zyProgress() {
  const b = $('#rdBody'), max = b.scrollHeight - b.clientHeight;
  $('#rdProg').style.transform = `scaleX(${max > 0 ? Math.min(1, b.scrollTop / max) : 1})`;
}
async function openZiyarah(k, idx) {
  let data;
  try { data = await loadZiyarat(); } catch (_) { toast('تعذّر تحميل الزيارات — تأكد من الاتصال مرة واحدة'); return; }
  const z = data.texts[k]; if (!z) return;
  const m = idx != null ? MASOOM[idx] : null;
  $('#rdTitle').textContent = m ? `زيارة ${m.n} ${m.h}` : z.t;
  $('#rdSub').textContent = z.s;
  $('#rdBody').innerHTML = '<p class="bsm">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيمِ</p>' + zyBody(z.l)
    + '<p class="orn">۞</p>' + (z.src ? `<p class="rd-end">المصدر: ${esc(z.src)}</p>` : '');
  zyFont();
  $('#rdBody').scrollTop = 0;
  $('#reader').hidden = false;
  zyProgress();
  lockWake();
  pushLayer('reader', closeReader);
}

function closeReader() {
  $('#reader').hidden = true;
  if (wakeLock && $('#focus').hidden && !P) { wakeLock.release().catch(() => {}); wakeLock = null; }
}
function bindZiyarat() {
  const onPick = (e) => { const b = e.target.closest('.zy-item'); if (b) openZiyarah(b.dataset.k, b.dataset.i != null ? +b.dataset.i : null); };
  $('#zyMasoom').addEventListener('click', onPick);
  $('#zyJamia').addEventListener('click', onPick);
  $('#rdBack').addEventListener('click', () => popLayer('reader'));
  $('#rdBody').addEventListener('scroll', zyProgress, { passive: true });
  const step = (d) => { S.zyFont = Math.max(18, Math.min(38, (S.zyFont || 24) + d)); zyFont(); save(); vib(8); };
  $('#rdMinus').addEventListener('click', () => step(-2));
  $('#rdPlus').addEventListener('click', () => step(2));
}

/* ---------- التبويب ---------- */
const curTab = () => (['zahra', 'rakat', 'ziyarat'].includes(S.tab) ? S.tab : 'main');
function setTab(t, silent) {
  S.tab = t;
  $$('.nav-btn').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $('#viewMain').hidden = t !== 'main';
  $('#viewZahra').hidden = t !== 'zahra';
  $('#viewRakat').hidden = t !== 'rakat';
  $('#viewZiyarat').hidden = t !== 'ziyarat';
  $('#btnFocus').hidden = t !== 'main';
  if (t === 'zahra') renderZ(); else if (t === 'rakat') renderRakatPage();
  else if (t === 'ziyarat') { renderZiyaratList(); loadZiyarat().catch(() => {}); }
  else render();
  if (!silent) { vib(8); save(); }
}

/* ---------- العرض ---------- */
const R = 88, CIRC = 2 * Math.PI * R;
function setupRing() { const p = $('#ringProg'); p.style.strokeDasharray = CIRC; p.style.strokeDashoffset = CIRC; }

function render(bump) {
  const d = D(), st = S.settings;
  const left = Math.max(0, d.goal - d.total);

  $('#leftCap').textContent = `المتبقي حتى ${goalName(d)}`;
  $('#leftNum').textContent = fmt(left);
  const pct = Math.min(100, (d.total / d.goal) * 100);
  $('#barFill').style.width = pct + '%';
  $('#pct').textContent = fmt(pct, { maximumFractionDigits: pct < 10 ? 2 : 1 }) + (st.arDigits ? '٪' : '%');
  $('#doneNum').textContent = fmt(d.total);
  $('#goalLbl').textContent = fmt(d.goal);

  const dt = $('#dhikrText');
  dt.textContent = d.text;
  const plain = d.text.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').length; // الطول دون التشكيل
  dt.className = 'dhikr-text' + (plain > 32 ? ' xlong' : plain > 16 ? ' long' : '');
  $('#tasbih').setAttribute('aria-label', `سبّح: ${d.text}`);

  const c = d.today.count, done = c >= d.daily;
  $('#todayNum').textContent = fmt(c);
  $('#dailyLbl').textContent = fmt(d.daily);
  $('#todayOk').hidden = !done;
  $('#ringProg').style.strokeDashoffset = CIRC * (1 - Math.min(1, c / d.daily));
  $('#remainToday').innerHTML = d.total >= d.goal
    ? `<b>اكتمل ${goalName(d)}</b> — تقبّل الله منك`
    : done ? `زيادة خير: <b>${fmt(c - d.daily)}</b> بعد الورد`
      : `تبقّى <b>${fmt(d.daily - c)}</b> لإتمام ورد اليوم`;

  if (bump) { const n = $('#todayNum'); n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }

  if (!$('#focus').hidden) {
    $('#focusDhikr').textContent = d.text;
    $('#focusNum').textContent = fmt(c);
    $('#focusSub').textContent = done ? `اكتمل الورد — زيادة ${fmt(c - d.daily)}` : `ورد اليوم من ${fmt(d.daily)}`;
    $('#focusBar').style.width = Math.min(100, (c / d.daily) * 100) + '%';
    $('#focusTotal').textContent = `المتبقي حتى ${goalName(d)} ${fmt(left)}`;
  }

  $('#dateLabel').textContent = new Intl.DateTimeFormat(st.arDigits ? 'ar-IQ-u-nu-arab' : 'ar-IQ-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const anyTotal = S.dhikrs.some((x) => x.total > 0);
  $('#backupDot').hidden = !(anyTotal && Date.now() - Math.max(S.lastBackup || 0, S.createdAt || 0) > 7 * 864e5);
}

function ripple(host, x, y, fixed) {
  const r = document.createElement('span');
  r.className = 'ripple';
  const rect = host.getBoundingClientRect();
  const size = fixed ? 260 : rect.width * 0.9;
  r.style.width = r.style.height = size + 'px';
  r.style.left = (fixed ? x : x - rect.left) + 'px';
  r.style.top = (fixed ? y : y - rect.top) + 'px';
  host.appendChild(r);
  setTimeout(() => r.remove(), 600);
}

function bindZahra() {
  const btn = $('#zTasbih');
  const p = $('#zRing'); p.style.strokeDasharray = CIRC; p.style.strokeDashoffset = CIRC;
  btn.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    btn.classList.add('press');
    ripple(btn, e.clientX, e.clientY);
    zCount();
  });
  const up = () => btn.classList.remove('press');
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => btn.addEventListener(ev, up));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); zCount(); } });
  $$('.nav-btn').forEach((b) => b.addEventListener('click', () => { if (b.dataset.tab !== curTab()) setTab(b.dataset.tab); }));
}

function bindTasbih() {
  const btn = $('#tasbih');
  btn.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    btn.classList.add('press');
    ripple(btn, e.clientX, e.clientY);
    count();
  });
  const up = () => btn.classList.remove('press');
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => btn.addEventListener(ev, up));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); count(); } });
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input,textarea') || e.repeat || openPanel.cur) return;
    if (e.code === 'Space' && document.activeElement !== btn && document.activeElement !== $('#zTasbih')) { e.preventDefault(); if (curTab() === 'zahra') zCount(); else if (curTab() === 'main') count(); }
  });
}

/* ---------- زر الرجوع (سلوك أندرويد) ---------- */
const layers = [];
function pushLayer(name, close) { layers.push({ name, close }); try { history.pushState({ layer: name }, ''); } catch (_) {} }
let pendingBack = 0, skipPop = 0;
function popLayer(name) {
  const top = layers[layers.length - 1];
  if (!top || top.name !== name) return;
  layers.pop(); top.close();
  // نُزيل مداخل السجل المؤقتة دفعة واحدة حتى لا تتعارض عمليات الرجوع المتتالية
  if (++pendingBack === 1) setTimeout(() => {
    const n = pendingBack; pendingBack = 0; skipPop++;
    try { history.go(-n); } catch (_) { skipPop--; }
  }, 0);
}
window.addEventListener('popstate', () => {
  if (skipPop > 0) { skipPop--; return; }
  const l = layers.pop(); if (l) l.close();
});

/* ---------- ملء الشاشة ---------- */
let wakeLock = null;
async function lockWake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => (wakeLock = null)); } } catch (_) {}
}
function openFocus() {
  $('#focus').hidden = false;
  render(); lockWake();
  try { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); } catch (_) {}
  const hint = $('#focusHint'); hint.style.opacity = 1;
  setTimeout(() => (hint.style.opacity = 0), 3500);
  pushLayer('focus', closeFocus);
}
function closeFocus() {
  $('#focus').hidden = true;
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
function bindFocus() {
  const f = $('#focus');
  f.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#focusExit')) return;
    e.preventDefault(); ripple(f, e.clientX, e.clientY, true); count();
  });
  f.addEventListener('contextmenu', (e) => e.preventDefault());
  $('#focusExit').addEventListener('click', () => popLayer('focus'));
  $('#btnFocus').addEventListener('click', openFocus);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { rollover(); if (curTab() === 'zahra') renderZ(); if (!f.hidden || P) lockWake(); } else save(true);
  });
}

/* ---------- اللوحات السفلية ---------- */
function openPanel(sel, name) {
  const prev = openPanel.cur ? openPanel.curSel : null;
  const el = $(sel);
  if (prev && prev !== sel) { $(prev).classList.remove('show'); }
  $('#scrim').hidden = false; el.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => { $('#scrim').classList.add('show'); el.classList.add('show'); }));
  const back = { cur: openPanel.cur, sel: openPanel.curSel };
  openPanel.cur = name; openPanel.curSel = sel;
  pushLayer(name, () => {
    closePanel(sel, !!back.cur);
    openPanel.cur = back.cur; openPanel.curSel = back.sel;
    if (back.sel) { const p = $(back.sel); p.hidden = false; requestAnimationFrame(() => p.classList.add('show')); }
  });
}
function closePanel(sel, keepScrim) {
  const el = $(sel);
  el.classList.remove('show');
  if (!keepScrim) $('#scrim').classList.remove('show');
  setTimeout(() => {
    if (!el.classList.contains('show')) el.hidden = true;
    if (!openPanel.cur) $('#scrim').hidden = true;
  }, 300);
}
function openSheet() { syncSettings(); openPanel('#sheet', 'sheet'); }

function syncSettings() {
  const st = S.settings;
  $('#setSound').checked = st.sound;
  $('#setHaptic').checked = st.haptic;
  $('#setDigits').checked = st.arDigits;
  $('#setRem').checked = st.reminder.on;
  $('#setFri').checked = st.fri.on;
  $('#setRemTime').value = st.reminder.time;
  $('#remTimeRow').classList.toggle('disabled', !st.reminder.on);
  $('#backupInfo').textContent = S.lastBackup
    ? `آخر نسخة: ${new Intl.DateTimeFormat(st.arDigits ? 'ar-IQ-u-nu-arab' : 'ar-IQ-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(S.lastBackup)}`
    : 'الحفظ تلقائي على الجهاز — يُنصح بحفظ نسخة خارجية';
  $('#btnShare').hidden = !navigator.canShare;
  $('#installGroup').hidden = !deferredInstall;
  if (!('vibrate' in navigator)) $('#setHaptic').closest('.row').querySelector('small').textContent = 'غير مدعوم في هذا المتصفح';
}
function bindSettings() {
  $('#btnMenu').addEventListener('click', openSheet);
  $('#scrim').addEventListener('click', () => openPanel.cur && popLayer(openPanel.cur));
  $('#setSound').addEventListener('change', (e) => { S.settings.sound = e.target.checked; if (e.target.checked) clack(); save(); });
  $('#setHaptic').addEventListener('change', (e) => { S.settings.haptic = e.target.checked; vib(30); save(); });
  $('#setDigits').addEventListener('change', (e) => { S.settings.arDigits = e.target.checked; save(); render(); syncSettings(); });
  $('#setRem').addEventListener('change', async (e) => { const ok = await setReminder(e.target.checked); e.target.checked = ok && e.target.checked; syncSettings(); });
  $('#setFri').addEventListener('change', async (e) => { const ok = await setFriday(e.target.checked); e.target.checked = ok && e.target.checked; syncSettings(); });
  $('#setRemTime').addEventListener('change', (e) => { S.settings.reminder.time = e.target.value || '20:00'; save(true); scheduleLocalReminder(); toast('تم ضبط وقت التذكير'); });
  $('#btnUndo').addEventListener('click', undo);
  $('#btnExport').addEventListener('click', exportBackup);
  $('#btnShare').addEventListener('click', shareBackup);
  $('#btnImport').addEventListener('click', () => $('#fileImport').click());
  $('#fileImport').addEventListener('change', importBackup);

  $('#btnResetToday').addEventListener('click', async () => {
    const d = D();
    if (!d.today.count) return toast('لا توجد تسبيحات اليوم لهذا الذكر');
    if (!(await confirmBox('مسح تسبيحات اليوم؟', `«${d.text}»\nستُحذف ${fmt(d.today.count)} تسبيحة من ورد اليوم وتعود إلى المتبقي.\nالأعداد المضافة يدوياً لا تتأثر.`))) return;
    d.total = Math.max(0, d.total - d.today.count); d.today.count = 0;
    delete d.history[d.today.date];
    if (d.celebrated === d.today.date) d.celebrated = '';
    if (d.total < d.goal) d.goalDone = false;
    for (let i = actions.length - 1; i >= 0; i--) if (actions[i].tap === d.id) actions.splice(i, 1);
    save(true); render(); toast('تم مسح تسبيحات اليوم');
  });
  $('#btnResetAll').addEventListener('click', async () => {
    const d = D();
    if (!(await confirmBox('تصفير عدّاد هذا الذكر؟', `«${d.text}»\nسيعود المتبقي إلى ${fmt(d.goal)} ويُحذف المنجز (${fmt(d.total)}).\nيُنصح بحفظ نسخة احتياطية أولاً.`))) return;
    Object.assign(d, { total: 0, added: 0, adds: [], today: { date: dayKey(), count: 0 }, history: {}, celebrated: '', goalDone: false });
    for (let i = actions.length - 1; i >= 0; i--) if ((actions[i].tap || actions[i].dhikr) === d.id) actions.splice(i, 1);
    save(true); render(); toast('بدأ العدّاد من جديد');
  });
}

/* ---------- نافذة تأكيد ---------- */
function confirmBox(title, body) {
  return new Promise((res) => {
    const m = $('#modal');
    $('#modalTitle').textContent = title;
    $('#modalBody').textContent = body;
    m.hidden = false;
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; m.hidden = true; res(v); };
    $('#modalYes').onclick = () => { done(true); popLayer('modal'); };
    $('#modalNo').onclick = () => { done(false); popLayer('modal'); };
    m.onclick = (e) => { if (e.target === m) { done(false); popLayer('modal'); } };
    pushLayer('modal', () => done(false));
  });
}

/* ---------- الاحتفال ---------- */
function celebrate(title, body, big) {
  $('#celTitle').textContent = title;
  $('#celBody').textContent = body;
  const cf = $('#confetti'); cf.innerHTML = '';
  for (let i = 0, n = big ? 90 : 50; i < n; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.animationDuration = 2.2 + Math.random() * 2.8 + 's';
    p.style.animationDelay = Math.random() * 0.8 + 's';
    const s = 5 + Math.random() * 8;
    p.style.width = s + 'px'; p.style.height = s * (0.5 + Math.random()) + 'px';
    p.style.opacity = 0.6 + Math.random() * 0.4;
    cf.appendChild(p);
  }
  $('#celebrate').hidden = false;
  if (S.settings.sound) setTimeout(() => bell(true), 120);
  vib(big ? [80, 60, 80, 60, 200] : [60, 60, 140]);
  pushLayer('cel', () => ($('#celebrate').hidden = true));
}

/* ---------- التنبيه ---------- */
let toastT = 0;
function toast(msg, action, fn) {
  const t = $('#toast');
  t.innerHTML = '';
  const s = document.createElement('span'); s.textContent = msg; t.appendChild(s);
  if (action) { const b = document.createElement('button'); b.textContent = action; b.onclick = () => { t.classList.remove('show'); fn(); }; t.appendChild(b); }
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), action ? 8000 : 2600);
}

/* ---------- النسخ الاحتياطي ---------- */
const backupBlob = () => new Blob([JSON.stringify({ app: APP_ID, format: 2, exportedAt: new Date().toISOString(), state: S }, null, 2)], { type: 'application/json' });
const backupName = () => `masbaha-backup-${dayKey()}.json`;
function markBackup() { S.lastBackup = Date.now(); save(true); syncSettings(); render(); }
function exportBackup() {
  const url = URL.createObjectURL(backupBlob());
  const a = document.createElement('a');
  a.href = url; a.download = backupName();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  markBackup(); toast('تم حفظ ملف النسخة الاحتياطية');
}
async function shareBackup() {
  const file = new File([backupBlob()], backupName(), { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'نسخة احتياطية — مسبحة المليون' }); markBackup(); toast('تمت مشاركة النسخة الاحتياطية'); }
    catch (e) { if (e.name !== 'AbortError') exportBackup(); }
  } else exportBackup();
}
async function importBackup(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const st = data && data.app === APP_ID ? migrate(data.state) : null;
    if (!valid(st)) throw new Error('bad');
    const lines = st.dhikrs.map((d) => `${d.text}: المتبقي ${fmt(Math.max(0, d.goal - d.total))}`).join('\n');
    if (!(await confirmBox('استعادة النسخة الاحتياطية؟', `${lines}\n\nستحلّ بيانات الملف محل البيانات الحالية.`))) return;
    S = normalize(JSON.parse(JSON.stringify(st)));
    S.lastBackup = Date.now();
    actions.length = 0;
    rollover(true); save(true); render(); syncSettings();
    toast('تمت استعادة بياناتك');
  } catch (_) {
    toast('الملف غير صالح — اختر ملف نسخة احتياطية من هذا التطبيق');
  }
}

/* ---------- التذكير اليومي ---------- */
let remTimer = 0;
async function swReg() {
  try { return 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null; } catch (_) { return null; }
}
async function askNotify() {
  if (!('Notification' in window)) { toast('الإشعارات غير مدعومة في هذا المتصفح'); return false; }
  let p = Notification.permission;
  if (p === 'default') p = await Notification.requestPermission();
  if (p !== 'granted') { toast('لم يُسمح بالإشعارات — فعّلها من إعدادات المتصفح'); return false; }
  return true;
}
/* المزامنة الدورية مشتركة بين التذكير اليومي وتذكير الجمعة */
async function syncPeriodic() {
  try {
    const reg = await swReg();
    if (reg && 'periodicSync' in reg) {
      if (S.settings.reminder.on || S.settings.fri.on) await reg.periodicSync.register('wird-reminder', { minInterval: 60 * 60 * 1000 });
      else await reg.periodicSync.unregister('wird-reminder');
    }
  } catch (_) {}
}
async function setReminder(on) {
  if (on && !(await askNotify())) return false;
  S.settings.reminder.on = on;
  save(true);
  await syncPeriodic();
  scheduleLocalReminder();
  if (on) toast(`سيصلك تذكير الساعة ${fmtTime(S.settings.reminder.time)} إن لم يكتمل الورد`);
  return true;
}
function fmtTime(t) {
  const [h, m] = t.split(':').map(Number);
  const d = new Date(); d.setHours(h, m, 0, 0);
  return new Intl.DateTimeFormat(S.settings.arDigits ? 'ar-IQ-u-nu-arab' : 'ar-IQ-u-nu-latn', { hour: 'numeric', minute: '2-digit' }).format(d);
}
function scheduleLocalReminder() {
  clearTimeout(remTimer);
  if (!S.settings.reminder.on) return;
  const [h, m] = S.settings.reminder.time.split(':').map(Number);
  const now = new Date(), at = new Date();
  at.setHours(h, m, 0, 0);
  if (at <= now) at.setDate(at.getDate() + 1);
  remTimer = setTimeout(async () => {
    rollover();
    const d = D();
    if (d.today.count < d.daily && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const reg = await swReg();
        const opts = { body: `تبقّى ${fmt(d.daily - d.today.count)} من ورد «${d.text}» لهذا اليوم`, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'wird', dir: 'rtl', lang: 'ar', vibrate: [100, 50, 100] };
        reg ? reg.showNotification('تذكير الورد اليومي', opts) : new Notification('تذكير الورد اليومي', opts);
        idb.set('lastNotified', dayKey()).catch(() => {});
      } catch (_) {}
    }
    scheduleLocalReminder();
  }, Math.min(at - now, 2147483000));
}

/* ---------- تذكير الجمعة ---------- */
const FRI_HOUR = 11; // قبل صلاة الظهر
async function setFriday(on) {
  if (on && !(await askNotify())) return false;
  S.settings.fri.on = on;
  save(true);
  await syncPeriodic();
  if (on) toast('سيصلك تذكير يوم الجمعة قبل صلاة الظهر');
  checkFriday();
  return true;
}
/* احتياط: إن كان التطبيق مفتوحاً يوم الجمعة بعد الوقت ولم يصل الإشعار بعد */
let friTimer = 0;
async function checkFriday() {
  clearTimeout(friTimer);
  if (!S.settings.fri.on || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date();
  if (now.getDay() !== 5) return;
  const at = new Date(); at.setHours(FRI_HOUR, 0, 0, 0);
  if (now < at) { friTimer = setTimeout(checkFriday, Math.min(at - now + 1000, 2147483000)); return; }
  try {
    const reg = await swReg();
    if (reg && reg.active) reg.active.postMessage('friday');
  } catch (_) {}
}
function openFromNotice(what) {
  if (what !== 'yasin') return;
  setTab('ziyarat', true);
  openZiyarah('yasin');
}

/* ---------- PWA ---------- */
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  try {
    if (!localStorage.getItem('msbaha.installHint')) {
      localStorage.setItem('msbaha.installHint', '1');
      setTimeout(() => toast('ثبّت المسبحة على شاشتك الرئيسية', 'تثبيت', doInstall), 2500);
    }
  } catch (_) {}
});
window.addEventListener('appinstalled', () => { deferredInstall = null; toast('تم تثبيت التطبيق — بارك الله فيك'); });
async function doInstall() {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice.catch(() => {});
  deferredInstall = null; syncSettings();
}
function registerSW() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const ask = (w) => toast('يتوفر تحديث جديد للتطبيق', 'تحديث', () => w.postMessage('skipWaiting'));
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); });
    });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.open) openFromNotice(e.data.open); });
}

/* ---------- التشغيل ---------- */
(async function init() {
  setupRing();
  await load();
  render();
  bindTasbih(); bindFocus(); bindSettings(); bindAdd(); bindDhikrs(); bindZahra(); bindRakat(); bindZiyarat();
  setTab(curTab(), true);
  $('#btnInstall').addEventListener('click', doInstall);
  $('#celOk').addEventListener('click', () => popLayer('cel'));
  registerSW();
  scheduleLocalReminder();
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (_) {}
  window.addEventListener('pagehide', () => save(true));
  setInterval(() => rollover(), 30000);
  const q = new URLSearchParams(location.search);
  if (q.get('focus') === '1') { setTab('main', true); openFocus(); }
  if (q.get('open')) { openFromNotice(q.get('open')); history.replaceState(history.state, '', location.pathname); }
  navigator.serviceWorker && navigator.serviceWorker.ready.then(checkFriday).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkFriday(); });
  const anyTotal = S.dhikrs.some((x) => x.total > 0);
  if (anyTotal && Date.now() - Math.max(S.lastBackup || 0, S.createdAt || 0) > 14 * 864e5 && !q.get('focus')) {
    setTimeout(() => toast('لم تحفظ نسخة احتياطية منذ مدة', 'احفظ الآن', shareBackup), 1800);
  }
})();
