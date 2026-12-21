/* مهامي — التطبيق. كل البيانات في localStorage على الجهاز. */
(() => {
'use strict';
const P = window.MahamiParse;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = () => P.isoOf(new Date());
const KEY = 'mahami.v1';
const CATS = ['عمل', 'شخصي', 'المنزل'];
const prank = p => p === 'high' ? 0 : p === 'med' ? 1 : 2;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- التخزين ---------- */
let Sync = null;
function load() { try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch (e) {} return null; }
const S = load() || { v: 1, tasks: [] };
if (!Array.isArray(S.tasks)) S.tasks = [];
if (!S.deleted || typeof S.deleted !== 'object') S.deleted = {};
S.settingsAt = Number(S.settingsAt) || 0;
S.settings = Object.assign({ remTime: '07:30', reviewTime: '13:00', lastCat: 'عمل', lastBackup: null, installHidden: false, workWords: '',
  dayStart: '09:00', dayEnd: '00:00', workStart: '10:00', workEnd: '18:00', workDays: [0, 1, 2, 3, 4], prayerMin: 20, breakMin: 10, city: null, planToCal: true }, S.settings || {});
function saveLocal() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('ما قدرت أحفظ على الجهاز. تأكد إن «التصفح الخاص» مقفل.'); }
}
function save() { saveLocal(); if (Sync) Sync.schedule(); }
function setSetting(k, v) { S.settings[k] = v; S.settingsAt = Date.now(); save(); }
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
const get = id => S.tasks.find(t => t.id === id);
const workWords = () => String(S.settings.workWords || '').split(/[،,؛;\n]+/).map(w => P.normalize(w.trim()).n.replace(/\s+/g, ' ')).filter(w => w.length > 1);

/* ---------- التواريخ ---------- */
const gfmt = (s, o) => new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', Object.assign({ timeZone: 'UTC' }, o)).format(P.toD(s));
const hijri = (s, o) => { try { return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', Object.assign({ timeZone: 'UTC', day: 'numeric', month: 'long' }, o)).format(P.toD(s)).replace(/\s*هـ$/, ''); } catch (e) { return ''; } };
const wd = s => gfmt(s, { weekday: 'long' });
const longDay = s => gfmt(s, { weekday: 'long', day: 'numeric', month: 'long' });
const days = n => n === 1 ? 'يوم' : n === 2 ? 'يومين' : n <= 10 ? n + ' أيام' : n + ' يوم';
function rel(s) {
  const n = P.diff(s, T());
  if (n === 0) return 'اليوم'; if (n === 1) return 'بكرة'; if (n === -1) return 'أمس';
  if (n < 0) return 'قبل ' + days(-n); if (n < 7) return wd(s);
  return gfmt(s, { day: 'numeric', month: 'long' });
}
function t12(t) { if (!t) return ''; let [h, m] = t.split(':').map(Number); const ap = h < 12 ? 'ص' : 'م'; h = h % 12 || 12; return h + ':' + String(m).padStart(2, '0') + ' ' + ap; }
const sortT = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99').localeCompare(b.time || '99') || prank(a.priority) - prank(b.priority) || a.createdAt - b.createdAt;
const keyDate = t => t.date || (t.waitingOn ? t.followUp : null);

/* ---------- التكرار والوقت بالصلاة ---------- */
const DN = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const sameDays = (a, b) => (a || []).slice().sort().join() === (b || []).slice().sort().join();
function repText(r) {
  const n = r.n || 1, cnt = (one, two, few, many) => n === 1 ? 'كل ' + one : n === 2 ? 'كل ' + two : 'كل ' + n + ' ' + (n <= 10 ? few : many);
  if (r.every === 'day') return cnt('يوم', 'يومين', 'أيام', 'يوم');
  if (r.every === 'week') {
    if (n === 1 && r.days.length > 1 && sameDays(r.days, S.settings.workDays)) return 'أيام الدوام';
    const d = r.days.map(x => DN[x]).join(' و');
    return n === 1 ? 'كل ' + d : cnt('', 'أسبوعين', 'أسابيع', 'أسبوع') + ' (' + d + ')';
  }
  if (r.every === 'month') return r.dom === 'last' ? (n === 1 ? 'آخر كل شهر' : 'آخر ' + cnt('', 'شهرين', 'شهور', 'شهر')) : cnt('شهر', 'شهرين', 'شهور', 'شهر') + ' يوم ' + r.dom;
  return cnt('سنة', 'سنتين', 'سنوات', 'سنة');
}
const REPS = [['none', 'ما تتكرر'], ['day', 'كل يوم'], ['work', 'أيام الدوام'], ['week', 'كل أسبوع'], ['week2', 'كل أسبوعين'], ['month', 'كل شهر'], ['year', 'كل سنة']];
const repRule = k => ({ day: { every: 'day', n: 1 }, work: { every: 'week', n: 1, days: (S.settings.workDays || []).slice() }, week: { every: 'week', n: 1 }, week2: { every: 'week', n: 2 }, month: { every: 'month', n: 1 }, year: { every: 'year', n: 1 } })[k];
function repKey(r) {
  if (!r) return 'none';
  if (r.every === 'week') return r.days.length === 1 && r.n <= 2 ? (r.n === 1 ? 'week' : 'week2') : r.n === 1 && r.days.length > 1 && sameDays(r.days, S.settings.workDays) ? 'work' : 'x';
  return r.n === 1 && r.dom !== 'last' ? r.every : 'x';
}
const repSel = (id, r) => { const k = repKey(r); return `<div class="f"><label for="${id}">التكرار</label><select class="in" id="${id}" data-k="rep">${REPS.concat(k === 'x' ? [['x', repText(r)]] : []).map(([v, l]) => `<option value="${v}"${v === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`; };
const repNote = (r, date) => r && date !== r.cur ? '<p class="small" style="margin:-8px 0 12px">تغيّر هالمرة بس</p>' : '';
const missText = n => n === 1 ? 'فاتتك مرة' : n === 2 ? 'فاتتك مرتين' : `فاتتك ${n} ${n <= 10 ? 'مرات' : 'مرة'}`;
const PN = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء', jumuah: 'صلاة الجمعة' };
const PM = { 15: 'ربع ساعة', 20: '20 دقيقة', 30: 'نص ساعة', 60: 'ساعة', 75: 'ساعة وربع', 90: 'ساعة ونص', 120: 'ساعتين' };
const prayText = p => (p.op === 'before' ? 'قبل ' : 'بعد ') + PN[p.k] + (p.min != null ? ' ب' + (PM[p.min] && !/^\d/.test(PM[p.min]) ? PM[p.min] : 'ـ' + (p.min % 60 === 0 ? p.min / 60 + ' ساعات' : p.min + ' دقيقة')) : '');
const prayTag = p => p ? ` <span class="prayL">${esc(prayText(p))}</span>` : '';
const prayAt = (p, d) => P.prayTime(p, prayersOf(d), S.settings.prayerMin);
/* وقت المرة العادي في يوم معيّن: من الصلاة، أو وقت السلسلة */
const repTime = (t, d) => t.pray ? prayAt(t.pray, d) : (t.rep.time || null);
/* يعيد حساب وقت الصلاة لمهمة تغيّر يومها. يرجّع true إذا تغيّر الوقت */
function prayFix(t) {
  if (!t.pray || t.done) return false;
  const k = t.date || !t.waitingOn ? 'time' : 'followUpTime', d = keyDate(t), v = d ? prayAt(t.pray, d) : null;
  if ((t[k] || null) === v) return false;
  t[k] = v; return true;
}
function prayAll() { S.tasks.forEach(t => { if (prayFix(t)) t.updatedAt = Date.now(); }); save(); }
/* مدة ووقت خطة اليوم لهالمرة بس: يرجعون لأصلهم لما تنتقل */
function repTo(t, d, keep) {
  const r = t.rep = Object.assign({}, t.rep, { cur: d });
  if (keep) return;
  t.date = d; t.time = repTime(t, d); if (r.dur) { t.dur = r.dur; delete r.dur; }
}
/* المتكررة اللي جا موعدها الجديد وما أُنجزت: تنتقل لآخر موعد وصل */
function rollReps() {
  const Td = T(); let ch = false;
  S.tasks.forEach(t => {
    if (!t.rep || t.done || !(t.rep.cur < Td)) return;
    const { last, k } = P.rollTo(t.rep, Td); if (!k) return;
    repTo(t, last, t.date === last && t.rep.dur);
    t.rep.missed = (t.rep.missed || 0) + k; t.updatedAt = (t.updatedAt || 0) + 1; ch = true;
  });
  if (ch) save();
}
/* يحط قاعدة تكرار على مهمة موجودة */
function setRep(t, k) {
  if (k === 'x') return;
  if (k === 'none') { const o = { rep: null }; if (t.rep && t.rep.dur) o.dur = t.dur; upd(t, o); return; }
  const o = { followUp: null, followUpTime: null }, tm = t.date ? t.time : (t.waitingOn ? t.followUpTime || t.time : t.time);
  const r = P.mkRep(repRule(k), keyDate(t) || T()); r.time = tm || null;
  upd(t, Object.assign(o, { rep: r, date: r.cur, time: tm || null })); prayFix(t); save();
}
/* تغيير الوقت باليد: للمتكررة يصير لكل المرات الجاية */
function setTime(t, k, v) {
  const o = { [k]: v || null, pray: null };
  if (t.rep) { o.rep = Object.assign({}, t.rep, { time: v || null }); if (o.rep.dur) { o.dur = o.rep.dur; delete o.rep.dur; } } else o.cal = false;
  upd(t, o);
}

/* ---------- عناصر مشتركة ---------- */
function row(t, o) {
  o = o || {};
  const Td = T(), m = [];
  if (t.date) {
    const n = P.diff(t.date, Td);
    if (!t.done && n < 0) m.push(`<span class="pl late">متأخرة ${days(-n)}</span>`);
    else if (!o.noDate) m.push(`<span class="${!t.done && n <= 1 ? 'pl soon' : ''}">${esc(rel(t.date))}</span>`);
  }
  if (t.time) m.push(`<span class="tm">${t12(t.time)}</span>`);
  if (t.rep && !t.done) { m.push(`<span>${esc(repText(t.rep))}</span>`); if (t.rep.missed) m.push(`<span class="pl late">${missText(t.rep.missed)}</span>`); }
  if (t.waitingOn) {
    m.push(`<span>بانتظار: ${esc(t.waitingOn)}</span>`);
    if (t.followUp && !t.done && !o.noFup) { const n = P.diff(t.followUp, Td); m.push(`<span class="${n <= 0 ? 'pl soon' : ''}">${n <= 0 ? 'تابع اليوم' : 'متابعة ' + esc(rel(t.followUp))}</span>`); }
  }
  if (t.priority === 'high' && !t.done) m.push('<span class="hiTag">مهم</span>');
  if (t.steps && t.steps.length) m.push(`<span>الخطوات ${t.steps.filter(x => x.done).length}/${t.steps.length}</span>`);
  if (!o.noCat) m.push(`<span>${esc(t.cat)}</span>`);
  if (!t.done) { const cs = calStatus(t); if (cs === 'in') m.push('<span>في التقويم</span>'); else if (cs === 'stale') m.push('<span class="pl soon">حدّث التقويم</span>'); }
  const qa = o.qa ? o.qa(t) : '';
  return `<li class="it${t.done ? ' done' : ''}${t.priority === 'high' && !t.done ? ' hi' : ''}" data-id="${esc(t.id)}">
    <button type="button" class="ck" data-act="toggle" aria-label="${t.done ? 'رجّعها مفتوحة' : 'تم'}"></button>
    <div style="flex:1"><button type="button" class="bd" data-act="open"><div class="ti">${esc(t.title)}</div>${m.length ? `<div class="mt">${m.join('')}</div>` : ''}</button>${qa}</div></li>`;
}
const list = (items, o) => `<ul>${items.map(t => row(t, o)).join('')}</ul>`;
const sec = (title, items, o, cls) => items.length ? `<section><h3 class="${cls || ''}">${title} <span class="n">${items.length}</span></h3>${list(items, o)}</section>` : '';
const waitQA = t => `<div class="qa"><button type="button" class="chip" data-act="copyMsg">انسخ رسالة تذكير</button>${t.rep ? '' : '<button type="button" class="chip" data-act="nudged">تابعت، أجّل يومين</button>'}</div>`;
/* فلتر «عمل | شخصي | الكل» لتبويبي اليوم والقادم: محلي بس، وما يتزامن */
const FKEY = 'mahami.filter';
const fltMatch = (t, f) => f === 'all' || (f === 'work' ? t.cat === 'عمل' : t.cat !== 'عمل');
function fltPeriod() {
  const Td = T(), hm = s => { const [h, m] = String(s || '').split(':').map(Number); return h * 60 + m; };
  const now = hm(P.nowHM(new Date())), on = (S.settings.workDays || []).includes(P.dow(Td)) && now >= hm(S.settings.workStart) && now < hm(S.settings.workEnd);
  return Td + '|' + (on ? 'work' : 'off');
}
function flt() {
  const per = fltPeriod(); let o = null;
  try { o = JSON.parse(localStorage.getItem(FKEY)); } catch (e) {}
  if (o && o.period === per && ['work', 'personal', 'all'].includes(o.v)) return o.v;
  return per.endsWith('|work') ? 'work' : 'personal';
}
function setFlt(v) { try { localStorage.setItem(FKEY, JSON.stringify({ v, period: fltPeriod() })); } catch (e) {} render(); }
const fltChips = f => `<div class="chips" data-f="flt">${[['work', 'عمل'], ['personal', 'شخصي'], ['all', 'الكل']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${f === v}">${l}</button>`).join('')}</div>`;
const fltOther = (f, n) => f !== 'all' && n ? `<button type="button" class="link" data-act="fltOther">وفيه ${n} ${f === 'work' ? 'شخصي' : 'عمل'}</button>` : '';
const fltEmpty = (f, n) => `<div class="empty">ما فيه شي في «${f === 'work' ? 'عمل' : 'شخصي'}» هنا${n ? `<div>${fltOther(f, n)}</div>` : ''}</div>`;
const seg = (k, opts, val) => `<div class="seg" role="group" data-k="${k}">${opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === val}">${esc(l)}</button>`).join('')}</div>`;

/* ---------- التأجيل السريع ---------- */
let snzId = null; // المهمة اللي صف التأجيل مفتوح تحتها
const snzBtn = t => t.done || t.kind === 'appt' ? '' : `<button type="button" class="chip" data-act="snz" aria-expanded="${snzId === t.id}">أجّل</button>`;
function snzRow(t, noSun) {
  if (snzId !== t.id || t.done || t.kind === 'appt') return '';
  const Td = T(), tm = P.addDays(Td, 1), sun = P.nextDow(Td, 0), c = (d, l) => `<button type="button" class="chip" data-act="snzTo" data-day="${d}">${l}</button>`;
  return `<div class="qa snz">${c(tm, 'بكرة')}${noSun || sun === tm ? '' : c(sun, 'الأحد')}${c(P.addDays(Td, 7), 'بعد أسبوع')}<button type="button" class="chip" data-act="snzPick">اختر يوم</button></div>`;
}
const snzQA = t => { const b = snzBtn(t); return b ? `<div class="qa">${b}</div>${snzRow(t)}` : ''; };
const snzKey = t => t.date || !t.waitingOn ? 'date' : 'followUp';
function snooze(t, d) {
  const k = snzKey(t), prev = { [k]: t[k] || null, time: t.time || null, followUpTime: t.followUpTime || null }, r = rel(d);
  t[k] = d; prayFix(t); t.updatedAt = Date.now(); snzId = null; save(); render();
  toast('تأجلت ' + (/^ال/.test(r) ? 'لل' + r.slice(2) : 'لـ' + r), 'تراجع', () => { const x = get(t.id) || t; Object.assign(x, prev, { updatedAt: Date.now() }); save(); render(); });
}
function snzPick(t) {
  const Td = T(), k = snzKey(t); snzId = null; render(); openEd(t.id);
  dpId = k === 'date' ? 'eD' : 'eF'; dpMonth = (t[k] && t[k] > Td ? t[k] : Td).slice(0, 7); renderEd();
  const p = $('#edBody #dpBox'); if (p) p.scrollIntoView({ block: 'nearest' });
}

/* ---------- أهم 3 اليوم ----------
   المعتمد محفوظ في المهمة نفسها (topOn, topRank) ويتزامن. والمقترح محلي بس في mahami.top */
const TKEY = 'mahami.top';
let topEdit = null; // تاريخ اليوم إذا المستخدم يعدّل بعد الاعتماد
const fupDue = (t, Td) => !t.date && !!t.waitingOn && !!t.followUp && t.followUp <= Td;
function topCands() {
  const Td = T(), g = t => {
    const hi = t.priority === 'high';
    if (t.date && t.date <= Td) return hi ? 1 : t.date < Td ? 2 : 3;
    return fupDue(t, Td) ? 3 : hi && !t.date && !t.waitingOn ? 4 : 0;
  };
  return S.tasks.filter(t => !t.done && t.kind !== 'appt').map(t => [g(t), t]).filter(x => x[0])
    .sort(([a, x], [b, y]) => a - b || prank(x.priority) - prank(y.priority) || (keyDate(x) || '9999').localeCompare(keyDate(y) || '9999') || (x.createdAt || 0) - (y.createdAt || 0)).map(x => x[1]);
}
/* المعتمد اليوم. اللي تأجل موعدها ليوم جاي تطلع لحالها */
function topAgreed() {
  const Td = T();
  return S.tasks.filter(t => t.topOn === Td && (t.done || !(keyDate(t) > Td))).sort((a, b) => (a.topRank || 9) - (b.topRank || 9) || (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 3);
}
const setDraft = ids => { try { if (ids) localStorage.setItem(TKEY, JSON.stringify({ date: T(), ids })); else localStorage.removeItem(TKEY); } catch (e) {} };
function topState() {
  const Td = T(), ok = topAgreed(), edit = topEdit === Td;
  if (ok.length && !edit) return { ok: true, items: ok, cands: [] };
  const cands = topCands(), pool = new Map([...cands, ...(edit ? ok : [])].map(t => [t.id, t]));
  let d = null; try { d = JSON.parse(localStorage.getItem(TKEY)); } catch (e) {}
  let items = d && d.date === Td && Array.isArray(d.ids) ? [...new Set(d.ids)].map(id => pool.get(id)).filter(Boolean).slice(0, 3) : [];
  if (!items.length) items = cands.slice(0, 3);
  return { ok: false, items, cands };
}
const topName = n => n === 1 ? 'أهم مهمة اليوم' : n === 2 ? 'أهم مهمتين اليوم' : `أهم ${n} اليوم`;
function topSec(st) {
  const n = st.items.length; if (!n) return '';
  const spare = st.cands.some(c => !st.items.includes(c));
  const qa = t => {
    if (t.done) return '';
    const c = snzBtn(t) + (st.ok ? '' : (spare ? '<button type="button" class="chip" data-act="topSwap">بدّل</button>' : '') + (n > 1 ? '<button type="button" class="chip" data-act="topDel" aria-label="شيلها من أهم اليوم">×</button>' : '')) +
      (t.waitingOn ? '<button type="button" class="chip" data-act="copyMsg">انسخ رسالة تذكير</button>' : '');
    return (c ? `<div class="qa">${c}</div>` : '') + snzRow(t);
  };
  const head = st.ok ? `${topName(n)} <span class="n">أنجزت ${st.items.filter(t => t.done).length} من ${n}</span><button type="button" class="link topEd" data-act="topEdit">عدّل</button>` : 'مقترح: ' + topName(n);
  return `<section class="topS"><h3>${head}</h3>${list(st.items, { qa })}${st.ok ? '' : `<div class="qa">${n < 3 && spare ? '<button type="button" class="btn" data-act="topAdd">+ أضف</button>' : ''}<button type="button" class="btn pri" data-act="topOk">اعتمد</button></div>`}</section>`;
}
function topAct(act, t) {
  const st = topState(), ids = st.items.map(x => x.id), free = st.cands.filter(c => !ids.includes(c.id));
  snzId = null;
  if (act === 'topEdit') { topEdit = T(); setDraft(ids); return render(); }
  if (act === 'topAdd') { if (free[0] && ids.length < 3) setDraft(ids.concat(free[0].id)); return render(); }
  if (act === 'topOk') {
    const Td = T(), now = Date.now();
    S.tasks.forEach(x => {
      const i = ids.indexOf(x.id), on = i < 0 ? null : Td, rk = i < 0 ? null : i + 1;
      if (i < 0 ? x.topOn === Td : x.topOn !== on || x.topRank !== rk) { x.topOn = on; x.topRank = rk; x.updatedAt = now; }
    });
    topEdit = null; setDraft(null); save(); render(); return toast('اعتمدت ' + topName(ids.length) + ' ✓');
  }
  const i = t ? ids.indexOf(t.id) : -1; if (i < 0) return;
  if (act === 'topDel' && ids.length > 1) ids.splice(i, 1);
  if (act === 'topSwap') { // اللي بعدها في الترتيب، وبعد آخر وحدة ترجع للأولى
    const C = st.cands, k = C.indexOf(t);
    for (let j = 1; j <= C.length; j++) { const c = C[(k + j + C.length) % C.length]; if (!ids.includes(c.id)) { ids[i] = c.id; break; } }
  }
  setDraft(ids); render();
}

/* ---------- ملخص الأسبوع ---------- */
let sumF = 'work';
function sumText(f) {
  const Td = T(), ws = P.addDays(Td, -P.dow(Td)), we = P.addDays(ws, 6), nws = P.addDays(ws, 7), nwe = P.addDays(ws, 13);
  const dm = d => gfmt(d, { day: 'numeric', month: 'long' }), A = S.tasks.filter(t => fltMatch(t, f)), done = new Map(), next = [];
  A.filter(t => t.done && t.doneAt && P.isoOf(new Date(t.doneAt)) >= ws).sort((a, b) => a.doneAt - b.doneAt).forEach(t => {
    const m = /^(.+)-\d{4}-\d\d-\d\d$/.exec(t.id), k = m ? m[1] : t.id, x = done.get(k) || { n: 0 };
    x.n++; x.title = t.title; done.set(k, x);
  });
  A.filter(t => !t.done).forEach(t => {
    const inW = d => d && d >= nws && d <= nwe, ds = [keyDate(t)];
    if (t.rep) { const b = P.addDays(nws, -1); ds.push(P.nextOcc(t.rep, t.rep.cur > b ? t.rep.cur : b)); } // مرتها في الأسبوع الجاي، حتى لو الحالية هالأسبوع
    const d = ds.filter(inW).sort()[0]; if (d) next.push({ d, t });
  });
  next.sort((a, b) => a.d.localeCompare(b.d) || (a.t.time || '99').localeCompare(b.t.time || '99') || prank(a.t.priority) - prank(b.t.priority));
  const times = n => n === 1 ? '' : n === 2 ? ' (مرتين)' : ` (${n} ${n <= 10 ? 'مرات' : 'مرة'})`, L = a => a.length ? a.map(x => '• ' + x).join('\n') : 'ما فيه';
  return `ملخص الأسبوع: ${ws.slice(0, 7) === we.slice(0, 7) ? +ws.slice(8) : dm(ws)} – ${dm(we)}\n\nأنجزت:\n${L([...done.values()].map(x => x.title + times(x.n)))}\n\nخطة الأسبوع الجاي:\n${L(next.map(x => x.t.title + ' – ' + wd(x.d)))}`;
}
function renderSum() {
  $('#sumBody').innerHTML = `<div class="f">${seg('sumF', [['work', 'عمل'], ['personal', 'شخصي'], ['all', 'الكل']], sumF)}</div>
    <div class="f"><label for="sumT">تقدر تعدّل النص قبل النسخ</label><textarea class="in" id="sumT" rows="13">${esc(sumText(sumF))}</textarea></div>
    <button type="button" class="btn pri full" data-act="sumCopy">انسخ</button>`;
}

/* ---------- الشاشات ---------- */
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
let framed = false; try { framed = window.top !== window; } catch (e) { framed = true; }

function vToday() {
  const Td = T(), f = flt(), L0 = S.tasks.filter(t => !t.done), L = L0.filter(t => fltMatch(t, f));
  const attn = t => (t.date && t.date <= Td) || (t.waitingOn && t.followUp && t.followUp <= Td);
  const other = f === 'all' ? 0 : L0.filter(t => !fltMatch(t, f) && attn(t)).length;
  const hidAll = f !== 'all' && L0.some(t => !fltMatch(t, f) && (attn(t) || (t.date && P.diff(t.date, Td) >= 1 && P.diff(t.date, Td) <= 2) || (!t.date && !t.waitingOn && t.priority === 'high')));
  const late = L.filter(t => t.date && t.date < Td).sort(sortT);
  const appts = L.filter(t => t.date === Td && t.kind === 'appt').sort(sortT);
  const due = L.filter(t => t.date === Td && t.kind !== 'appt').sort(sortT);
  const fups = L.filter(t => t.waitingOn && t.followUp && t.followUp <= Td && !(t.date && t.date <= Td)).sort((a, b) => a.followUp.localeCompare(b.followUp));
  const soon = L.filter(t => t.date && P.diff(t.date, Td) >= 1 && P.diff(t.date, Td) <= 2).sort(sortT);
  const hiNo = L.filter(t => !t.date && !t.waitingOn && t.priority === 'high').sort(sortT);
  const n = late.length + appts.length + due.length + fups.length;
  const hid = hidAll && !n && !soon.length && !hiNo.length;
  let h = `<button type="button" class="btn full planBtn" data-act="plan">خطّط يومي</button>${fltChips(f)}${hid ? '' : fltOther(f, other)}<div class="att${n ? '' : ' calm'}"><b>${n}</b><span>${n ? 'تحتاج انتباهك اليوم' + (late.length ? `<br>منها ${late.length} متأخرة` : '') : 'ما فيه شي مطلوب<br>منك اليوم'}</span></div>`;
  if (isIOS && !standalone && !framed && !S.settings.installHidden) h += `<div class="banner"><span>ثبّته على جوالك: زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».</span><button type="button" data-act="hideInstall">تم</button></div>`;
  const lb = S.settings.lastBackup;
  if (!framed && S.tasks.length >= 5 && (!lb || Date.now() - lb > 30 * 864e5)) h += `<div class="banner"><span>${lb ? 'مر شهر على آخر نسخة احتياطية.' : 'ما سويت نسخة احتياطية للحين.'}</span><button type="button" data-act="backup">صدّر نسخة</button></div>`;
  const st = topState(), rest = a => a.filter(t => !st.items.includes(t)); // اللي في «أهم 3» ما تتكرر تحت
  h += topSec(st) + sec('متأخرة', rest(late), { qa: snzQA }, 'late') + sec('مواعيد اليوم', appts, { noDate: true }) + sec('مطلوبة اليوم', rest(due), { noDate: true, qa: snzQA }) +
    sec('تابع اليوم', rest(fups), { noFup: true, qa: waitQA }) + sec('بكرة وبعده', soon) + sec('مهمة وبدون موعد', rest(hiNo));
  if (!S.tasks.length) h += `<div class="empty"><b>أهلاً</b>اضغط «أضف» تحت واكتب أي مهمة أو موعد بكلامك العادي، ولو كذا وحدة مرة وحدة، كل وحدة في سطر.</div>`;
  else if (hid) h += fltEmpty(f, other);
  else if (!n && !soon.length && !hiNo.length) h += `<div class="empty"><b>يومك فاضي</b>شوف «القادم» أو «الكل» لباقي المهام.</div>`;
  return h;
}

const NKEY = 'mahami.nextView';
const nextMode = () => { try { return localStorage.getItem(NKEY) === 'cal' ? 'cal' : 'list'; } catch (e) { return 'list'; } };
function vNext() {
  const Td = T(), f = flt(), mode = nextMode();
  const top = `<div class="f" style="margin:6px 0 4px">${seg('nextView', [['list', 'قائمة'], ['cal', 'تقويم']], mode)}</div>`;
  if (mode === 'cal') { const cv = calView(); return top + `<div class="f" style="margin:6px 0 4px">${seg('calView', [['month', 'شهري'], ['week', 'أسبوعي']], cv)}</div>` + (cv === 'week' ? vWeek(f) : vMonth(f)); }
  const L0 = S.tasks.filter(t => !t.done && keyDate(t) && keyDate(t) > Td), L = L0.filter(t => fltMatch(t, f));
  const U0 = S.tasks.filter(t => !t.done && !keyDate(t) && !t.waitingOn), U = U0.filter(t => fltMatch(t, f));
  const other = L0.length + U0.length - L.length - U.length;
  if (!L0.length && !U0.length) return top + fltChips(f) + `<div class="empty"><b>ما فيه شي قادم</b>المهام اللي لها تاريخ بعد اليوم تطلع هنا.</div>`;
  if (!L.length && !U.length) return top + fltChips(f) + fltEmpty(f, other);
  const groups = new Map(), later = [];
  for (const t of L) { const k = keyDate(t); if (P.diff(k, Td) <= 14) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); } else later.push(t); }
  let h = top + fltChips(f) + fltOther(f, other);
  for (const k of [...groups.keys()].sort()) {
    const items = groups.get(k).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || prank(a.priority) - prank(b.priority));
    const n = P.diff(k, Td);
    const head = (n === 1 ? 'بكرة · ' : '') + longDay(k);
    h += `<section><h3>${esc(head)} <span class="n">${esc(hijri(k))}</span></h3>${list(items, { noDate: true, noFup: true })}</section>`;
  }
  if (later.length) h += sec('لاحقاً', later.sort((a, b) => keyDate(a).localeCompare(keyDate(b))));
  if (U.length) h += sec('بدون موعد', U.sort((a, b) => prank(a.priority) - prank(b.priority) || a.createdAt - b.createdAt));
  return h;
}

/* التقويم الشهري داخل «القادم». الشهر واليوم المختار في الذاكرة بس */
let calMonth = null, calSel = null;
const CVKEY = 'mahami.calView';
const calView = () => { try { return localStorage.getItem(CVKEY) === 'week' ? 'week' : 'month'; } catch (e) { return 'month'; } };
const calDots = its => its.length > 3 ? `<i class="more">+${its.length}</i>` : its.map(t => `<i class="cdot c-${calStatus(t)}"></i>`).join('');
const calCell = (d, its, Td) => `<button type="button" class="cd${d === Td ? ' today' : ''}${d === calSel ? ' sel' : ''}" data-act="calDay" data-day="${d}" aria-label="${esc(longDay(d))}${its.length ? '، ' + its.length : ''}" aria-pressed="${d === calSel}"><span>${+d.slice(8)}</span><b>${calDots(its)}</b></button>`;
const calWds = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'].map(x => `<div class="cw">${x}</div>`).join('');
/* مهام الفترة: M0 كلها، M بعد الفلتر، by مجمّعة حسب اليوم، sum سطر الملخص */
function calRange(from, to, f) {
  const M0 = S.tasks.filter(t => !t.done && keyDate(t) && keyDate(t) >= from && keyDate(t) <= to), M = M0.filter(t => fltMatch(t, f));
  const by = new Map(); M.forEach(t => { const k = keyDate(t); if (!by.has(k)) by.set(k, []); by.get(k).push(t); });
  const cnt = { in: 0, stale: 0, none: 0 }; M.forEach(t => cnt[calStatus(t)]++);
  const sum = [[cnt.in, 'في التقويم'], [cnt.stale, 'تحتاج تحديث'], [cnt.none, 'مو مضافة']].filter(([n]) => n).map(([n, l]) => n + ' ' + l).join(' · ');
  return { M0, M, by, sum };
}
function calHijri(first, last) {
  const hy = d => hijri(d, { day: undefined, month: undefined, year: 'numeric' }), hm = d => hijri(d, { day: undefined });
  const hs = hijri(first, { day: undefined, year: 'numeric' }), he = hijri(last, { day: undefined, year: 'numeric' });
  return hs === he ? hs : (hy(first) === hy(last) ? hm(first) + ' – ' + he : hs + ' – ' + he);
}
const calHead = (title, sub, unit) => `<div class="calHead"><div><h3 class="calT">${esc(title)}</h3><p class="small" style="margin:0">${esc(sub)}</p></div>
    <div class="calNav"><button type="button" class="chip" data-act="calPrev" aria-label="${unit} اللي قبل">›</button><button type="button" class="chip" data-act="calToday">اليوم</button><button type="button" class="chip" data-act="calNext" aria-label="${unit} اللي بعد">‹</button></div></div>`;
const calDaySec = (d, items, id) => `<section${id ? ` id="${id}" class="wkDay"` : ''}><h3>${esc(longDay(d))} <span class="n">${esc(hijri(d))}</span></h3>${items.length ? list(items.slice().sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || prank(a.priority) - prank(b.priority)), { noDate: true, noFup: true }) : '<p class="small" style="margin:6px 0">ما فيه مهام في هذا اليوم</p>'}</section>`;
function vMonth(f) {
  const Td = T();
  if (!calMonth) { calMonth = Td.slice(0, 7); calSel = Td; }
  const first = calMonth + '-01', last = P.endOfMonth(first);
  const g0 = P.addDays(first, -P.dow(first)), g1 = P.addDays(last, 6 - P.dow(last));
  const { M0, M, by, sum } = calRange(first, last, f);
  let cells = '';
  for (let d = g0; d <= g1; d = P.addDays(d, 1)) cells += d >= first && d <= last ? calCell(d, by.get(d) || [], Td) : `<div class="cd out"><span>${+d.slice(8)}</span></div>`;
  let h = fltChips(f) + fltOther(f, M0.length - M.length) + calHead(gfmt(first, { month: 'long', year: 'numeric' }), calHijri(first, last), 'الشهر') +
    (sum ? `<p class="small" style="margin:0 0 6px">هالشهر: ${esc(sum)}</p>` : '') + `<div class="calG">${calWds}${cells}</div>`;
  if (calSel && calSel >= first && calSel <= last) h += calDaySec(calSel, by.get(calSel) || []);
  return h;
}
/* العرض الأسبوعي: أسبوع اليوم المختار (الأحد – السبت)، وتحته مهام كل يوم */
function vWeek(f) {
  const Td = T();
  if (!calMonth) { calMonth = Td.slice(0, 7); calSel = Td; }
  const ws = P.addDays(calSel, -P.dow(calSel)), ds = [0, 1, 2, 3, 4, 5, 6].map(i => P.addDays(ws, i)), we = ds[6];
  const { M0, M, by, sum } = calRange(ws, we, f);
  const full = { day: 'numeric', month: 'long', year: 'numeric' };
  const from = ws.slice(0, 7) === we.slice(0, 7) ? String(+ws.slice(8)) : gfmt(ws, ws.slice(0, 4) === we.slice(0, 4) ? { day: 'numeric', month: 'long' } : full);
  return fltChips(f) + fltOther(f, M0.length - M.length) + calHead(from + ' – ' + gfmt(we, full), calHijri(ws, we), 'الأسبوع') +
    (sum ? `<p class="small" style="margin:0 0 6px">هالأسبوع: ${esc(sum)}</p>` : '') +
    `<div class="calG">${calWds}${ds.map(d => calCell(d, by.get(d) || [], Td)).join('')}</div>` + ds.map(d => calDaySec(d, by.get(d) || [], 'wk-' + d)).join('');
}
function calMove(n) {
  if (calView() === 'week') { calSel = P.addDays(calSel, 7 * n); calMonth = calSel.slice(0, 7); return render(); }
  const [y, m] = calMonth.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1)); calMonth = d.toISOString().slice(0, 7); render();
}

function vWait() {
  const Td = T(), L = S.tasks.filter(t => !t.done && t.waitingOn).sort((a, b) => (a.followUp || '9999').localeCompare(b.followUp || '9999'));
  if (!L.length) return `<div class="empty"><b>ما تنتظر أحد</b>اكتب مثلاً «أنتظر رد من الشركة على العرض» أو «أتابع مع سعد التقرير»، وتطلع هنا مع موعد متابعة.</div>`;
  const now = L.filter(t => t.followUp && t.followUp <= Td), rest = L.filter(t => !(t.followUp && t.followUp <= Td));
  return `<p class="small" style="margin:2px 0 0">موعد المتابعة يتحدد تلقائياً بعد يومين عمل. إذا تابعت، اضغط «تابعت» وينتقل يومين.</p>` +
    sec('تابع اليوم', now, { qa: waitQA }) + sec('لاحقاً', rest, { qa: waitQA });
}

let fCat = 'all', fScope = 'open', fQ = '';
function vAll() {
  const cats = [['all', 'الكل']].concat(CATS.map(c => [c, c]));
  const scopes = [['open', 'المفتوحة'], ['week', 'هذا الأسبوع'], ['nextweek', 'الأسبوع الجاي'], ['nodate', 'بدون موعد'], ['done', 'المنجزة']];
  return `<input type="search" class="search" id="q" placeholder="ابحث في مهامك" value="${esc(fQ)}" enterkeyhint="search">
    <div class="chips" data-f="cat">${cats.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${fCat === v}">${l}</button>`).join('')}</div>
    <div class="chips" data-f="scope">${scopes.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${fScope === v}">${l}</button>`).join('')}</div>
    <div id="allList">${allList()}</div>`;
}
function allList() {
  const Td = T(), ws = P.addDays(Td, -P.dow(Td)), we = P.addDays(ws, 6), nws = P.addDays(ws, 7), nwe = P.addDays(ws, 13);
  const q = P.normalize(fQ.trim()).n;
  let L = S.tasks.filter(t => {
    if (fCat !== 'all' && t.cat !== fCat) return false;
    const k = keyDate(t);
    if (fScope === 'open' && t.done) return false;
    if (fScope === 'done' && !t.done) return false;
    if (fScope === 'week' && (t.done || !k || k < ws || k > we)) return false;
    if (fScope === 'nextweek' && (t.done || !k || k < nws || k > nwe)) return false;
    if (fScope === 'nodate' && (t.done || k)) return false;
    if (q) { const hay = P.normalize([t.title, t.notes, t.waitingOn, (t.steps || []).map(s => s.t).join(' ')].join(' ')).n; if (!hay.includes(q)) return false; }
    return true;
  });
  L = fScope === 'done' ? L.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)) : L.sort(sortT);
  if (!L.length) return `<div class="empty">${q ? 'ما لقيت شي بهذي الكلمة.' : 'ما فيه مهام هنا.'}</div>`;
  return `<p class="small">${L.length} ${L.length === 1 ? 'مهمة' : L.length === 2 ? 'مهمتين' : L.length <= 10 ? 'مهام' : 'مهمة'}</p>` + list(L.slice(0, 300));
}

function vReview() {
  const Td = T(), ws = P.addDays(Td, -P.dow(Td)), we = P.addDays(ws, 6), nws = P.addDays(ws, 7), nwe = P.addDays(ws, 13);
  const L = S.tasks.filter(t => !t.done);
  const doneW = S.tasks.filter(t => t.done && t.doneAt && P.isoOf(new Date(t.doneAt)) >= ws).sort((a, b) => b.doneAt - a.doneAt);
  const late = L.filter(t => t.date && t.date < Td).sort(sortT);
  const wait = L.filter(t => t.waitingOn).sort((a, b) => (a.followUp || '9999').localeCompare(b.followUp || '9999'));
  const nextW = L.filter(t => { const k = keyDate(t); return k && k >= nws && k <= nwe; }).sort(sortT);
  const sun = P.nextDow(Td, 0);
  const lateQA = t => `<div class="qa"><button type="button" class="chip" data-act="toSun">انقلها للأحد</button><button type="button" class="chip" data-act="del">احذفها</button>${snzBtn(t)}</div>${snzRow(t, true)}`;
  let h = `<p class="small" style="margin:2px 0 8px">أسبوع ${esc(gfmt(ws, { day: 'numeric', month: 'long' }))} – ${esc(gfmt(we, { day: 'numeric', month: 'long' }))}</p>
    <div class="stats"><div class="stat"><b>${doneW.length}</b><span>أنجزت</span></div><div class="stat${late.length ? ' red' : ''}"><b>${late.length}</b><span>متأخرة</span></div><div class="stat"><b>${wait.length}</b><span>بانتظار</span></div><div class="stat"><b>${nextW.length}</b><span>قادمة</span></div></div>
    <button type="button" class="btn full" data-act="sum" style="margin-top:6px">ملخص الأسبوع</button>`;
  if (late.length) h += `<section><h3 class="late">متأخرة، قرّر فيها <span class="n">${late.length}</span></h3>${list(late, { qa: lateQA })}${late.length > 1 ? `<div class="qa"><button type="button" class="btn" data-act="allToSun">انقل كل المتأخر ليوم الأحد ${esc(gfmt(sun, { day: 'numeric', month: 'long' }))}</button></div>` : ''}</section>`;
  h += sec('بانتظار طرف آخر', wait, { qa: waitQA }) + sec('الأسبوع الجاي', nextW);
  if (doneW.length) h += `<section><details><summary>أنجزتها هذا الأسبوع (${doneW.length})</summary>${list(doneW)}</details></section>`;
  h += `<section><div class="box"><h4>تذكير المراجعة</h4><p>موعد متكرر في تقويمك كل خميس الساعة ${t12(S.settings.reviewTime)} يذكرك تفتح هذي الصفحة. تغيّر الوقت من الإعدادات.</p>${framed ? '<p style="margin:0">يشتغل بعد تثبيت التطبيق.</p>' : '<button type="button" class="btn pri full" data-act="calReview">أضف مراجعة الخميس للتقويم</button>'}</div></section>`;
  return h;
}

const VIEWS = { today: vToday, next: vNext, wait: vWait, all: vAll, review: vReview, plan: vPlan };
const TITLES = { today: 'اليوم', next: 'القادم', wait: 'بانتظار', all: 'الكل', review: 'المراجعة', plan: 'خطة اليوم' };
let tab = location.hash.slice(1); if (!VIEWS[tab]) tab = 'today';

function render(keepEd) {
  rollReps();
  const Td = T();
  $('#h').textContent = TITLES[tab];
  $('#sub').textContent = tab === 'today' ? `${longDay(Td)} · ${hijri(Td, { year: 'numeric' })}` :
    tab === 'next' ? 'من بكرة وطالع' : tab === 'wait' ? 'اللي تنتظر منهم رد أو شي' : tab === 'all' ? 'بحث وفلترة' : tab === 'plan' ? `${longDay(plan().date)} · ${hijri(plan().date, { year: 'numeric' })}` : 'مراجعة الأسبوع';
  $('#view').innerHTML = VIEWS[tab]();
  document.querySelectorAll('.tabs button').forEach(b => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const L = S.tasks.filter(t => !t.done);
  const fl = flt(), nT = L.filter(t => fltMatch(t, fl) && ((t.date && t.date <= Td) || (t.waitingOn && t.followUp && t.followUp <= Td))).length;
  const nW = L.filter(t => t.waitingOn && t.followUp && t.followUp <= Td).length;
  const d1 = $('#dotToday'), d2 = $('#dotWait');
  d1.textContent = nT; d1.classList.toggle('on', nT > 0);
  d2.textContent = nW; d2.classList.toggle('on', nW > 0);
  if (edId && keepEd !== true && !$('#edSheet').hidden) renderEd();
}
function go(t) { tab = t; dpId = null; snzId = null; topEdit = null; try { history.replaceState(null, '', '#' + t); } catch (e) {} render(); window.scrollTo(0, 0); }
document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) go(b.dataset.tab); });
window.addEventListener('scroll', () => $('.top').classList.toggle('shadow', window.scrollY > 4), { passive: true });

/* ---------- الإجراءات ---------- */
function toggle(t) {
  if (t.rep && !t.done) return doneRep(t);
  const prev = { done: t.done, doneAt: t.doneAt };
  t.done = !t.done; t.doneAt = t.done ? Date.now() : null; t.updatedAt = Date.now();
  save(); render();
  toast(t.done ? 'تم ✓ ' + t.title.slice(0, 28) : 'رجعت مفتوحة', 'تراجع', () => { const x = get(t.id) || t; Object.assign(x, prev, { updatedAt: Date.now() }); save(); render(); });
}
/* إنجاز مرة من متكررة: نسخة منجزة، والأصلية تنتقل للموعد الجاي */
function doneRep(t) {
  const prev = JSON.parse(JSON.stringify(t)), id = t.id + '-' + t.rep.cur, now = Date.now(), Td = T();
  const c = Object.assign(JSON.parse(JSON.stringify(t)), { id, rep: null, done: true, doneAt: now, cal: false, calSent: null, updatedAt: Math.max(now, (S.deleted[id] || 0) + 1) });
  delete S.deleted[id]; S.tasks = S.tasks.filter(x => x.id !== id); S.tasks.push(c);
  repTo(t, P.nextOcc(t.rep, t.rep.cur > Td ? t.rep.cur : Td));
  if (t.topOn) { t.topOn = null; t.topRank = null; } // الاعتماد راح للنسخة المنجزة
  t.rep.missed = 0; t.nudges = 0; (t.steps || []).forEach(x => { x.done = false; }); t.updatedAt = now;
  save(); render();
  toast('تم ✓ المرة الجاية ' + rel(t.date), 'تراجع', () => {
    const n = Date.now(); S.tasks = S.tasks.filter(x => x.id !== id); S.deleted[id] = Math.max(n, c.updatedAt);
    const x = get(t.id); if (x) Object.assign(x, prev, { updatedAt: n });
    save(); render();
  });
}
const delText = t => 'تحذف «' + t.title.slice(0, 40) + '»؟' + (t.rep ? ' بتوقف كل مراتها الجاية، والمنجز يبقى. إذا أضفتها للتقويم، احذفها منه بنفسك.' : '');
function del(t) {
  const i = S.tasks.indexOf(t); if (i < 0) return;
  S.tasks.splice(i, 1); S.deleted[t.id] = Date.now(); save();
  if (edId === t.id) { edId = null; hide('#edSheet'); }
  render();
  toast('انحذفت: ' + t.title.slice(0, 28), 'تراجع', () => { delete S.deleted[t.id]; t.updatedAt = Date.now(); S.tasks.splice(Math.min(i, S.tasks.length), 0, t); save(); render(); });
}
function nudged(t) { t.followUp = P.addWork(T(), 2); t.nudges = (t.nudges || 0) + 1; prayFix(t); t.updatedAt = Date.now(); save(); render(); toast('المتابعة الجاية ' + rel(t.followUp)); }

const TRIG = new Set(['اتابع', 'تابع', 'نتابع', 'بتابع', 'متابعه', 'مع', 'انتظر', 'ننتظر', 'بانتظار', 'انتظار', 'منتظر', 'استنى', 'رد', 'ردهم', 'رده', 'ردها', 'من', 'موافقه', 'اعتماد', 'توقيع', 'تعليق', 'ملاحظات', 'جواب', 'ذكر', 'اذكر', 'على', 'عن', 'بخصوص', 'اتواصل', 'تواصل']);
function topicOf(t) {
  let s = t.title; if (t.waitingOn) s = s.split(t.waitingOn).join(' ');
  const w = s.trim().split(/\s+/); while (w.length && TRIG.has(P.normalize(w[0]).n)) w.shift();
  return w.join(' ').trim() || t.title;
}
function msgFor(t) {
  const name = (t.waitingOn || '').trim();
  const person = name && !/^[a-z0-9 ]+$/i.test(name) && (!/^ال/.test(name) || /^(?:المهندس|الدكتور|الأستاذ|الاستاذ|الأخ|الاخ|الأخت|الاخت|الشيخ)/.test(name));
  return `السلام عليكم${person ? ' ' + name : ''}،\nحبيت أتابع معك بخصوص ${topicOf(t)}.\nإذا فيه أي تحديث أكون شاكر لك.`;
}
function copy(text, msg) {
  msg = msg || 'نسخت الرسالة، الصقها في الواتساب أو الإيميل';
  let done = false;
  try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => toast(msg), () => fallback()); done = true; } } catch (e) {}
  if (!done) fallback();
  function fallback() {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, 99999);
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove();
    toast(ok ? msg : 'ما قدرت أنسخ تلقائياً');
  }
}

$('#view').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, li = b.closest('li[data-id]'), t = li ? get(li.dataset.id) : null;
  if (act === 'toggle' && t) return toggle(t);
  if (act === 'open' && t) return openEd(t.id);
  if (act === 'copyMsg' && t) return copy(msgFor(t));
  if (act === 'nudged' && t) return nudged(t);
  if (act === 'del' && t) { if (t.rep) { confirmBox(delText(t), 'احذف').then(ok => { if (ok) del(t); }); return; } return del(t); }
  if (act === 'toSun' && t) { const prev = t.date; t.date = P.nextDow(T(), 0); t.cal = false; prayFix(t); t.updatedAt = Date.now(); save(); render(); return toast('انتقلت للأحد', 'تراجع', () => { const x = get(t.id) || t; x.date = prev; prayFix(x); x.updatedAt = Date.now(); save(); render(); }); }
  if (act === 'allToSun') {
    const Td = T(), sun = P.nextDow(Td, 0), late = S.tasks.filter(x => !x.done && x.date && x.date < Td), prev = late.map(x => [x, x.date]);
    late.forEach(x => { x.date = sun; x.cal = false; prayFix(x); x.updatedAt = Date.now(); }); save(); render();
    return toast(`انتقلت ${late.length} للأحد`, 'تراجع', () => { prev.forEach(([o, d]) => { const x = get(o.id) || o; x.date = d; prayFix(x); x.updatedAt = Date.now(); }); save(); render(); });
  }
  if (act === 'snz' && t) { snzId = snzId === t.id ? null : t.id; return render(); }
  if (act === 'snzTo' && t) return snooze(t, b.dataset.day);
  if (act === 'snzPick' && t) return snzPick(t);
  if (/^top/.test(act)) return topAct(act, t);
  if (act === 'sum' && sumEl) { sumF = 'work'; renderSum(); show('#sumSheet'); $('#sumSheet .panel').scrollTop = 0; return; }
  if (act === 'hideInstall') { S.settings.installHidden = true; save(); return render(); }
  if (act === 'backup') return exportBackup();
  if (act === 'calReview') return calReview();
  if (act === 'calPrev' || act === 'calNext') return calMove(act === 'calPrev' ? -1 : 1);
  if (act === 'calToday') { calMonth = T().slice(0, 7); calSel = T(); return render(); }
  if (act === 'calDay') { calSel = b.dataset.day; render(); const w = $('#wk-' + calSel); if (w) w.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (act === 'fltOther') return setFlt(flt() === 'work' ? 'personal' : 'work');
  planAct(act, b, t);
});
$('#view').addEventListener('click', e => {
  const sb = e.target.closest('.seg[data-k="nextView"] button'); if (!sb) return;
  try { localStorage.setItem(NKEY, sb.dataset.v); } catch (err) {}
  render();
});
$('#view').addEventListener('click', e => {
  const sb = e.target.closest('.seg[data-k="calView"] button'); if (!sb) return;
  if (sb.dataset.v === 'week') { if (calSel.slice(0, 7) !== calMonth) calSel = calMonth + '-01'; } else calMonth = calSel.slice(0, 7);
  try { localStorage.setItem(CVKEY, sb.dataset.v); } catch (err) {}
  render();
});
$('#view').addEventListener('input', e => { if (e.target.id === 'q') { fQ = e.target.value; $('#allList').innerHTML = allList(); } });
$('#view').addEventListener('click', e => {
  const b = e.target.closest('.chips button'); if (!b) return;
  if (b.parentElement.dataset.f === 'flt') return setFlt(b.dataset.v);
  const f = b.parentElement.dataset.f; if (f === 'cat') fCat = b.dataset.v; else fScope = b.dataset.v;
  b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  $('#allList').innerHTML = allList();
});

const sumEl = $('#sumSheet');
if (sumEl) sumEl.addEventListener('click', e => {
  const sb = e.target.closest('.seg button'); if (sb) { sumF = sb.dataset.v; return renderSum(); }
  if (e.target.closest('[data-act="sumCopy"]')) copy($('#sumT').value, 'نسخت الملخص ✓');
});

/* ---------- الأوراق ---------- */
function show(sel) { const el = $(sel); el.hidden = false; document.body.style.overflow = 'hidden'; }
function hide(sel) { $(sel).hidden = true; if ([...document.querySelectorAll('.sheet')].every(s => s.hidden)) document.body.style.overflow = ''; }
document.querySelectorAll('.sheet').forEach(sh => sh.addEventListener('click', e => {
  if (e.target === sh || e.target.closest('[data-close]')) { if (sh.id === 'cfm') return; hide('#' + sh.id); if (sh.id === 'edSheet') edId = null; }
}));
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const open = [...document.querySelectorAll('.sheet')].filter(s => !s.hidden).pop(); if (open && open.id !== 'cfm') { hide('#' + open.id); if (open.id === 'edSheet') edId = null; } });

/* لما يطلع الكيبورد: نافذة المهمة تاخذ المساحة اللي فوقه بس، والخانة اللي تكتب فيها تطلع فوق */
const vv = window.visualViewport;
let kbOn = false;
const typing = () => { const a = document.activeElement; return a && a.matches && a.matches('#addSheet textarea, #addSheet input, #edSheet textarea, #edSheet input, #sumSheet textarea') ? a : null; };
function fieldUp() {
  const a = typing(); if (!kbOn || !a) return;
  const p = a.closest('.panel'), box = a.closest('.f') || a;
  p.scrollTop += box.getBoundingClientRect().top - p.querySelector('.bar').getBoundingClientRect().bottom - 8;
}
function fitKb() {
  const on = !!typing() && vv.scale < 1.05 && document.documentElement.clientHeight - vv.height > 120, r = document.documentElement, was = kbOn, h = r.style.getPropertyValue('--vh');
  kbOn = on; r.classList.toggle('kb', on);
  if (!on) return;
  r.style.setProperty('--vt', vv.offsetTop + 'px'); r.style.setProperty('--vh', vv.height + 'px');
  if (!was || h !== vv.height + 'px') fieldUp();
}
if (vv) {
  vv.addEventListener('resize', fitKb); vv.addEventListener('scroll', fitKb);
  document.addEventListener('focusin', () => { fitKb(); fieldUp(); });
  document.addEventListener('focusout', () => setTimeout(fitKb, 60));
}

function confirmBox(text, yes) {
  return new Promise(res => {
    $('#cfmT').textContent = text; $('#cfmYes').textContent = yes || 'نعم'; show('#cfm');
    const done = v => { hide('#cfm'); $('#cfmYes').onclick = $('#cfmNo').onclick = null; res(v); };
    $('#cfmYes').onclick = () => done(true); $('#cfmNo').onclick = () => done(false);
  });
}

let toastTimer = 0, toastFn = null;
function toast(text, label, fn, ms) {
  $('#toastT').textContent = text; $('#toastA').textContent = label || ''; toastFn = fn || null;
  $('#toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('show'), ms || (fn ? 6000 : 3000));
}
$('#toastA').addEventListener('click', () => { const f = toastFn; toastFn = null; $('#toast').classList.remove('show'); if (f) f(); });

/* ---------- اختيار التاريخ ----------
   بدل نافذة التاريخ حقت الآيفون: هي تعبّي تاريخ اليوم من نفسها أول ما تنفتح، وما تخلّيك تمسح التاريخ */
let dpId = null, dpMonth = null;
const dpText = d => gfmt(d, Object.assign({ day: 'numeric', month: 'long' }, d.slice(0, 4) === T().slice(0, 4) ? {} : { year: 'numeric' }));
const dpField = (id, k, v, keep) => `<div class="dpF"><button type="button" class="in dpB${v ? (keep ? '' : ' hasX') : ' none'}" id="${id}" data-dp="open" data-k="${k}" data-val="${esc(v || '')}" aria-expanded="${dpId === id}">${v ? esc(dpText(v)) : 'بدون تاريخ'}</button>${v && !keep ? `<button type="button" class="dpX" data-dp="clear" data-k="${k}" aria-label="شيل التاريخ">×</button>` : ''}</div>`;
function dpCal(id, k, v) {
  if (dpId !== id) return '';
  const Td = T(), first = dpMonth + '-01', last = P.endOfMonth(first);
  let c = '<i></i>'.repeat(P.dow(first));
  for (let d = first; d <= last; d = P.addDays(d, 1)) c += `<button type="button" class="cd${d === Td ? ' today' : ''}${d === v ? ' on' : ''}" data-dp="day" data-k="${k}" data-day="${d}" aria-label="${esc(longDay(d))}" aria-pressed="${d === v}"><span>${+d.slice(8)}</span></button>`;
  return `<div class="box dp" id="dpBox"><div class="calHead"><h4>${esc(gfmt(first, { month: 'long', year: 'numeric' }))}</h4><div class="calNav"><button type="button" class="chip" data-dp="prev" aria-label="الشهر اللي قبل">›</button><button type="button" class="chip" data-dp="next" aria-label="الشهر اللي بعد">‹</button></div></div><div class="calG">${calWds}${c}</div></div>`;
}
/* الوقت بنفس الطريقة: الضغط على الساعة أو الدقايق يحفظ على طول، والفتح لحاله ما يغيّر شي */
let tpAp = null;
const tpField = (id, k, v, o) => { o = o || {}; return `<div class="dpF"><button type="button" class="in dpB${v ? (o.x ? ' hasX' : '') : ' none'}" id="${id}" data-dp="topen" data-k="${k}"${o.lbl ? ` aria-label="${o.lbl}${v ? ' ' + t12(v) : ''}"` : ''} aria-expanded="${dpId === id}">${v ? t12(v) : (o.none || 'بدون وقت')}</button>${v && o.x ? `<button type="button" class="dpX" data-dp="clear" data-k="${k}" aria-label="شيل الوقت">×</button>` : ''}</div>`; };
function tpBox(id, k, v) {
  if (dpId !== id) return '';
  const [H, M] = v ? v.split(':').map(Number) : [null, null], ap = v ? (H < 12 ? 'am' : 'pm') : tpAp;
  const bt = (part, n, txt, on, lbl) => `<button type="button" class="cd${on ? ' on' : ''}" data-dp="tset" data-k="${k}" data-val="${esc(v || '')}" data-part="${part}" data-n="${n}" aria-label="${lbl}" aria-pressed="${on}"${part === 'm' && !v ? ' disabled' : ''}><span>${txt}</span></button>`;
  const hs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(h => bt('h', h, h, v != null && v !== '' && (H % 12 || 12) === h, 'الساعة ' + h)).join('');
  const ms = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map(m => { const x = String(m).padStart(2, '0'); return bt('m', m, x, M === m, 'الدقيقة ' + x); }).join('');
  return `<div class="box dp tp" id="dpBox"><div class="tpAp">${bt('ap', 'am', 'صباحاً', ap === 'am', 'صباحاً')}${bt('ap', 'pm', 'مساءً', ap === 'pm', 'مساءً')}</div>
    <h4>الساعة</h4><div class="calG">${hs}</div><h4>الدقايق</h4><div class="calG">${ms}</div>
    <button type="button" class="btn full" data-dp="tclose">تم</button></div>`;
}
/* ترجع الوقت الجديد "HH:MM"، أو null إذا للحين ما اختار ساعة */
function tpNext(v, part, n) {
  if (part === 'ap' && !v) { tpAp = n; return null; }
  const [H, M] = v ? v.split(':').map(Number) : [null, 0];
  if (part === 'm') return v ? v.slice(0, 3) + String(n).padStart(2, '0') : null;
  const h12 = (part === 'h' ? +n : H) % 12;
  // بدون صباح أو مساء: من 1 إلى 6 و12 مساءً، والباقي صباحاً (نفس قاعدة الإضافة بالكلام)
  const pm = part === 'ap' ? n === 'pm' : v ? H >= 12 : tpAp ? tpAp === 'pm' : h12 <= 6;
  return String(h12 + (pm ? 12 : 0)).padStart(2, '0') + ':' + String(M).padStart(2, '0');
}
/* set(k, v) يحفظ القيمة، وdraw يعيد الرسم */
function dpWire(box, set, draw) {
  $(box).addEventListener('click', e => {
    const b = e.target.closest('[data-dp]'); if (!b) return;
    const { dp, k, day, val, part, n } = b.dataset, id = b.id;
    const a = document.activeElement; if (a && a !== b && /^(INPUT|TEXTAREA)$/.test(a.tagName)) a.blur(); // يحفظ اللي انكتب ويسكّر الكيبورد
    if (dp === 'open') { if (dpId === id) dpId = null; else { dpId = id; dpMonth = (val || T()).slice(0, 7); } draw(); }
    else if (dp === 'prev' || dp === 'next') { const [y, m] = dpMonth.split('-').map(Number); dpMonth = new Date(Date.UTC(y, m - 1 + (dp === 'prev' ? -1 : 1), 1)).toISOString().slice(0, 7); draw(); }
    else if (dp === 'topen') { tpAp = null; dpId = dpId === id ? null : id; draw(); }
    else if (dp === 'tset') { const v = tpNext(val, part, n); if (v) set(k, v); else draw(); }
    else if (dp === 'tclose') { dpId = null; draw(); }
    else { dpId = null; set(k, dp === 'day' ? day : null); }
    const p = $(box + ' #dpBox'); if (p && (dp === 'open' || dp === 'topen')) p.scrollIntoView({ block: 'nearest' });
  });
}

/* ---------- الإضافة ---------- */
let addOv = {};
function parsedAdd() {
  const items = P.parse($('#addIn').value, { defaultCat: S.settings.lastCat, extraWork: workWords(), prayers: prayersOf, prayerMin: S.settings.prayerMin, workDays: S.settings.workDays });
  if (items.length === 1) applyOv(items[0], addOv);
  return items;
}
/* تعديلات المعاينة فوق اللي انفهم من الكلام */
function applyOv(it, ov) {
  const { rep, ...o } = ov, d0 = it.date; Object.assign(it, o);
  if ('time' in ov) it.pray = null;
  if (rep === 'none') it.rep = it.rule = null;
  else if (rep && rep !== 'x') it.rule = repRule(rep);
  if (it.rule) {
    if ((rep && rep !== 'x') || ov.date) {
      it.rep = P.mkRep(it.rule, ov.date || d0 || it.followUp || T());
      it.date = ov.date || it.rep.cur;
    } else it.date = d0;
    it.followUp = null;
  }
  if (it.pray) { const d = it.date || it.followUp; it.time = d ? prayAt(it.pray, d) : null; }
  if (it.rep) it.rep.time = it.time || null;
}
function openAdd() { $('#addIn').value = ''; addOv = {}; dpId = null; renderPrev(); show('#addSheet'); setTimeout(() => $('#addIn').focus(), 80); }
$('#addBtn').addEventListener('click', openAdd);
$('#addIn').addEventListener('input', () => { if (!$('#addIn').value.trim()) addOv = {}; renderPrev(); });
function tagsOf(it) {
  const g = [];
  g.push(`<span class="tag">${it.kind === 'appt' ? 'موعد' : 'مهمة'}</span>`);
  if (it.date) g.push(`<span class="tag">${esc(longDay(it.date))}</span>`);
  if (it.time) g.push(`<span class="tag">${t12(it.time)}</span>`);
  if (it.pray) g.push(`<span class="tag">${esc(prayText(it.pray))}</span>`);
  if (it.rep) g.push(`<span class="tag">${esc(repText(it.rep))}</span>`);
  if (it.priority === 'high') g.push('<span class="tag hi">مهم</span>'); else if (it.priority === 'low') g.push('<span class="tag">غير مستعجل</span>');
  g.push(`<span class="tag">${esc(it.cat)}</span>`);
  if (it.waitingOn) g.push(`<span class="tag">بانتظار: ${esc(it.waitingOn)}</span>`);
  return `<div class="tags">${g.join('')}</div>${prevNotes(it)}`;
}
const prevNotes = it => (it.pray && !it.time && !prayersOf(T()) ? '<p class="small warn">اختر مدينتك من الإعدادات عشان ينحسب وقت الصلاة</p>' : '') + (it.hijriRep && !it.rep ? '<p class="small warn">التكرار بالهجري مو مدعوم الحين</p>' : '');
function renderPrev() {
  const items = parsedAdd(), box = $('#addPrev');
  $('#addSave').disabled = !items.length;
  if (!items.length) { box.innerHTML = ''; return; }
  if (items.length > 1) { box.innerHTML = `<p class="small">${items.length} مهام. تقدر تعدّل أي وحدة بعد الحفظ.</p>` + items.map(it => `<div class="pv"><div class="ti">${esc(it.title)}</div>${tagsOf(it)}</div>`).join(''); return; }
  const it = items[0];
  box.innerHTML = `<div class="pv"><p class="small" style="margin:0 0 2px">بتنحفظ كذا:</p><div class="ti">${esc(it.title)}</div>
    <div class="f">${seg('kind', [['task', 'مهمة'], ['appt', 'موعد']], it.kind)}</div>
    <div class="two"><div class="f"><label for="pD">التاريخ</label>${dpField('pD', 'date', it.date, !!it.rep)}</div>
    <div class="f"><label for="pT">الوقت${prayTag(it.pray)}</label>${tpField('pT', 'time', it.time, { x: 1 })}</div></div>
    ${dpCal('pD', 'date', it.date)}${tpBox('pT', 'time', it.time)}
    ${it.date ? `<p class="small" style="margin:-8px 0 12px">${esc(longDay(it.date))}${it.time ? ' · ' + t12(it.time) : ''} · ${esc(hijri(it.date))}</p>` : ''}
    ${repNote(it.rep, it.date)}${prevNotes(it)}
    ${repSel('pR', it.rep)}
    <div class="f"><span class="lb">الأهمية</span>${seg('priority', [['high', 'عالية'], ['med', 'عادية'], ['low', 'منخفضة']], it.priority)}</div>
    <div class="f"><span class="lb">المجال</span>${seg('cat', CATS.map(c => [c, c]), it.cat)}</div>
    <div class="f" style="margin:0"><label for="pW">بانتظار مين؟</label><input class="in" id="pW" data-k="waitingOn" value="${esc(it.waitingOn || '')}" placeholder="اتركه فاضي إذا ما تنتظر أحد"></div></div>`;
}
$('#addPrev').addEventListener('click', e => { const b = e.target.closest('.seg button'); if (!b) return; addOv[b.parentElement.dataset.k] = b.dataset.v; renderPrev(); });
$('#addPrev').addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return; addOv[k] = e.target.value.trim() || null; renderPrev(); });
dpWire('#addPrev', (k, v) => { addOv[k] = v; renderPrev(); }, renderPrev);
$('#addSave').addEventListener('click', () => {
  const items = parsedAdd(); if (!items.length) return;
  const now = Date.now(), Td = T(), added = [];
  items.forEach((it, i) => {
    const t = { id: uid(), title: it.title, kind: it.kind === 'appt' ? 'appt' : 'task', date: it.date || null, time: it.time || null, dur: 60,
      followUp: it.waitingOn && !it.rep ? (it.followUp || P.addWork(Td, 2)) : null, priority: ['high', 'med', 'low'].includes(it.priority) ? it.priority : 'med',
      cat: CATS.includes(it.cat) ? it.cat : S.settings.lastCat, waitingOn: it.waitingOn || null, followUpTime: null, rep: it.rep || null, pray: it.pray || null, load: null, est: null, notes: '', steps: [],
      done: false, doneAt: null, createdAt: now + i, updatedAt: now, cal: false, nudges: 0 };
    if (t.pray && !t.date && t.waitingOn) { t.time = null; prayFix(t); }
    S.tasks.push(t); added.push(t);
  });
  if (items.length === 1 && addOv.cat) { S.settings.lastCat = addOv.cat; S.settingsAt = Date.now(); }
  save(); hide('#addSheet'); render();
  const t = added[0];
  if (added.length === 1) toast('انحفظت ✓', (t.date || t.followUp) ? 'أضف للتقويم' : null, (t.date || t.followUp) ? () => openEd(t.id) : null);
  else toast(`انحفظت ${added.length} مهام ✓`);
});

/* ---------- التفاصيل ---------- */
const durs = [[15, 'ربع ساعة'], [30, 'نص ساعة'], [45, '45 دقيقة'], [60, 'ساعة'], [90, 'ساعة ونص'], [120, 'ساعتين'], [180, '3 ساعات']];
let edId = null;
function openEd(id) { edId = id; dpId = null; renderEd(); show('#edSheet'); $('#edSheet .panel').scrollTop = 0; }
function renderEd() {
  const t = get(edId); if (!t) { hide('#edSheet'); return; }
  const steps = (t.steps || []).map(s => `<li class="${s.done ? 'done' : ''}" data-step="${esc(s.id)}"><button type="button" class="ck" data-act="stepToggle" aria-label="${s.done ? 'رجّعها' : 'تم'}" style="${s.done ? 'background:var(--ink);border-color:var(--ink)' : ''}"></button><span>${esc(s.t)}</span><button type="button" class="x" data-act="stepDel" aria-label="حذف الخطوة">×</button></li>`).join('');
  $('#edBody').innerHTML = `
    <div class="f"><label for="eTi">المهمة</label><textarea class="in" id="eTi" data-k="title" rows="2">${esc(t.title)}</textarea></div>
    <div class="f"><span class="lb">النوع</span>${seg('kind', [['task', 'مهمة'], ['appt', 'موعد']], t.kind)}</div>
    <div class="two"><div class="f"><label for="eD">التاريخ</label>${dpField('eD', 'date', t.date, !!t.rep)}</div>
      <div class="f"><label for="eT">الوقت${t.date || !t.waitingOn ? prayTag(t.pray) : ''}</label>${tpField('eT', 'time', t.time, { x: 1 })}</div></div>
    ${dpCal('eD', 'date', t.date)}${tpBox('eT', 'time', t.time)}
    ${t.date ? `<p class="small" style="margin:-8px 0 12px">${esc(longDay(t.date))} · ${esc(hijri(t.date, { year: 'numeric' }))}</p>` : ''}
    ${repNote(t.rep, t.date)}${repSel('eR', t.rep)}
    ${t.time ? `<div class="f"><label for="eDur">المدة</label><select class="in" id="eDur" data-k="dur">${durs.map(([v, l]) => `<option value="${v}"${(t.dur || 60) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
    <div class="f"><span class="lb">الأهمية</span>${seg('priority', [['high', 'عالية'], ['med', 'عادية'], ['low', 'منخفضة']], t.priority)}</div>
    <div class="f"><span class="lb">نوعها</span>${seg('load', LOADS, loadOf(t))}</div>
    <div class="f"><span class="lb">المجال</span>${seg('cat', CATS.map(c => [c, c]), t.cat)}</div>
    <div class="f"><label for="eW">بانتظار مين؟</label><input class="in" id="eW" data-k="waitingOn" value="${esc(t.waitingOn || '')}" placeholder="اتركه فاضي إذا ما تنتظر أحد"></div>
    ${t.waitingOn && t.rep ? `<div class="row2" style="margin:-4px 0 14px"><button type="button" class="btn" data-act="copyMsg">انسخ رسالة تذكير</button></div>` : t.waitingOn ? `<div class="f"><label for="eF">أتابعها يوم</label>${dpField('eF', 'followUp', t.followUp)}</div>
      ${dpCal('eF', 'followUp', t.followUp)}
      <div class="row2" style="margin:-4px 0 14px"><button type="button" class="btn" data-act="copyMsg">انسخ رسالة تذكير</button><button type="button" class="btn" data-act="nudged">تابعت، أجّل يومين</button></div>` : ''}
    <div class="f"><span class="lb">الخطوات</span>${steps ? `<ul class="steps">${steps}</ul>` : ''}
      <div class="addStep"><input class="in" id="stepIn" placeholder="أضف خطوة" enterkeyhint="done"><button type="button" class="btn" data-act="stepAdd">أضف</button></div></div>
    <div class="f"><label for="eN">ملاحظات</label><textarea class="in" id="eN" data-k="notes" rows="3">${esc(t.notes || '')}</textarea></div>
    ${calBox(t)}
    <div class="row2"><button type="button" class="btn ${t.done ? '' : 'pri'}" data-act="toggle">${t.done ? 'رجّعها مفتوحة' : 'تم ✓'}</button><button type="button" class="btn danger" data-act="del">حذف</button></div>`;
}
function calTarget(t) { return t.rep ? { date: t.rep.cur, time: repTime(t, t.rep.cur), fup: false } : t.date ? { date: t.date, time: t.time, fup: false } : (t.waitingOn && t.followUp ? { date: t.followUp, time: t.followUpTime || null, fup: true } : null); }
function calStatus(t) {
  const c = calTarget(t), x = t.calSent;
  if (t.rep) { // السلسلة: نفس القاعدة والوقت، حتى لو تغيّر تاريخ هالمرة. وقت الصلاة يتسامح فيه 15 دقيقة
    if (!x) return t.cal === true ? 'stale' : 'none';
    return x.rule === calRule(t.rep) && !x.time === !c.time && (!c.time || Math.abs(toMin(x.time) - toMin(c.time)) <= (t.pray ? 15 : 0)) ? 'in' : 'stale';
  }
  if (x && x.rule) return 'stale';
  if (x) return c && x.date === c.date && (x.time || null) === (c.time || null) ? 'in' : 'stale';
  return t.cal === true ? 'in' : 'none';
}
const calRule = r => P.rrule(r) + (r.n > 1 ? ';FROM=' + r.from : ''); // نص القاعدة المحفوظ في calSent، للمقارنة بس
const calMark = (t, c) => Object.assign({ date: c.date, time: c.time || null }, t.rep ? { rule: calRule(t.rep), txt: repText(t.rep) } : {});
function calBox(t) {
  const c = calTarget(t);
  if (c && framed) return `<div class="box"><h4>التقويم</h4><p style="margin:0">زر «أضف للتقويم» يشتغل بعد ما تثبّت التطبيق على جوالك. هذي معاينة بس.</p></div>`;
  if (!c) return `<div class="box"><h4>التقويم</h4><p style="margin:0">حدد تاريخ عشان تقدر تضيفها لتقويم الآيفون وينبهك.</p></div>`;
  const opts = c.time ? [['0', 'وقت الموعد'], ['15', 'قبل 15 دقيقة'], ['60', 'قبل ساعة'], ['1440', 'قبل يوم']]
    : [['day', `يومها الساعة ${t12(S.settings.remTime)}`], ['before', `قبلها بيوم الساعة ${t12(S.settings.remTime)}`]];
  const def = c.time ? (t.kind === 'appt' ? '15' : '0') : 'day';
  const tk = c.fup ? 'followUpTime' : 'time';
  return `<div class="box"><h4>${c.fup ? 'تذكير المتابعة في التقويم' : 'التقويم'}</h4>
    <p>${calStatus(t) === 'stale' ? `تغيّر موعدها بعد ما أضفتها ${t.calSent ? `(كانت: ${esc(t.calSent.txt || longDay(t.calSent.date))}${t.calSent.time ? ' ' + t12(t.calSent.time) : ''})` : ''}. اضغط «أضف للتقويم» عشان تحدّثها.` : t.rep ? (calStatus(t) === 'in' ? 'أضفتها للتقويم قبل، وتتكرر فيه لحالها.' : `تنضاف موعد متكرر (${esc(repText(t.rep))}) في تقويم الآيفون.`) : t.cal ? 'أضفتها للتقويم قبل. إذا غيّرت الموعد، أضفها مرة ثانية واحذف القديمة من التقويم.' : (c.fup ? `ينضاف تذكير يوم ${esc(rel(c.date))} تتابع فيه مع ${esc(t.waitingOn)}.` : 'أضفها لتقويم الآيفون عشان ينبهك في وقتها.')}</p>
    <div class="f">${seg('calMode', [['allday', 'كامل اليوم'], ['timed', 'بوقت']], c.time ? 'timed' : 'allday')}</div>
    ${c.time ? (() => { const tf = `<div class="f"><label for="calT">الوقت${prayTag(t.pray)}</label>${tpField('calT', tk, c.time)}</div>`, tb = tpBox('calT', tk, c.time);
      return c.fup ? tf + tb : `<div class="two">${tf}<div class="f"><label for="calDur">المدة</label><select class="in" id="calDur" data-k="dur">${durs.map(([v, l]) => `<option value="${v}"${(t.dur || 60) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>${tb}`; })() : ''}
    <div class="f"><label for="calAl">التنبيه</label><select class="in" id="calAl">${opts.map(([v, l]) => `<option value="${v}"${v === def ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    <button type="button" class="btn pri full" data-act="cal">أضف للتقويم</button>
    <button type="button" class="link" data-act="calShare">ما طلعت لك نافذة التقويم؟ جرّب من هنا</button></div>`;
}
const upd = (t, o) => { Object.assign(t, o, { updatedAt: Date.now() }); save(); };
$('#edBody').addEventListener('click', e => {
  const t = get(edId); if (!t) return;
  const sb = e.target.closest('.seg button');
  if (sb && sb.parentElement.dataset.k === 'calMode') {
    const c = calTarget(t); if (!c) return;
    const f = c.fup ? 'followUpTime' : 'time';
    if (sb.dataset.v === 'timed' && !c.time) setTime(t, f, S.settings.remTime);
    else if (sb.dataset.v === 'allday' && (c.time || t[f])) setTime(t, f, null);
    render(); return;
  }
  if (sb) { const k = sb.parentElement.dataset.k; upd(t, { [k]: sb.dataset.v }); if (k === 'cat') { setSetting('lastCat', sb.dataset.v); } render(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'toggle') { toggle(t); hide('#edSheet'); edId = null; return; }
  if (act === 'del') { confirmBox(delText(t), 'احذف').then(ok => { if (ok) del(t); }); return; }
  if (act === 'copyMsg') return copy(msgFor(t));
  if (act === 'nudged') return nudged(t);
  if (act === 'stepAdd') return addStep(t);
  if (act === 'stepToggle' || act === 'stepDel') {
    const id = b.closest('[data-step]').dataset.step, i = t.steps.findIndex(s => s.id === id); if (i < 0) return;
    if (act === 'stepDel') t.steps.splice(i, 1); else t.steps[i].done = !t.steps[i].done;
    upd(t, {}); render(); return;
  }
  if (act === 'cal' || act === 'calShare') return addToCal(t, $('#calAl').value, act === 'calShare');
});
function addStep(t) { const v = $('#stepIn').value.trim(); if (!v) return; t.steps = t.steps || []; t.steps.push({ id: uid(), t: v, done: false }); upd(t, {}); render(); setTimeout(() => { const i = $('#stepIn'); if (i) i.focus(); }, 30); }
$('#edBody').addEventListener('keydown', e => { if (e.target.id === 'stepIn' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const t = get(edId); if (t) addStep(t); } });
$('#edBody').addEventListener('change', e => {
  const t = get(edId), k = e.target.dataset.k; if (!t || !k) return;
  let v = e.target.value; if (typeof v === 'string') v = v.trim();
  if (k === 'title') { if (!v) { e.target.value = t.title; return; } upd(t, { title: v }); render(true); return; } // بدون إعادة رسم النافذة عشان ما تضيع الضغطة الجاية
  if (k === 'dur') { const o = { dur: +v || 60 }; if (t.rep && t.rep.dur) { o.rep = Object.assign({}, t.rep); delete o.rep.dur; } upd(t, o); render(); return; }
  if (k === 'rep') { setRep(t, v); render(); return; }
  if (k === 'notes') { upd(t, { notes: v }); return; }
  if (k === 'waitingOn') { const had = !t.date && t.waitingOn; upd(t, v ? { waitingOn: v, followUp: t.rep ? null : t.followUp || P.addWork(T(), 2) } : Object.assign({ waitingOn: null, followUp: null, followUpTime: null }, had ? { pray: null } : {})); if (v && !t.date && t.pray) { t.time = null; prayFix(t); save(); } render(); return; }
});

dpWire('#edBody', (k, v) => { const t = get(edId); if (!t) return; if (k === 'time' || k === 'followUpTime') setTime(t, k, v);
  else { upd(t, Object.assign({ [k]: v }, t.rep ? {} : { cal: false }, k === 'followUp' && !v ? { followUpTime: null, pray: null } : {})); if (prayFix(t)) save(); }
  render(); }, renderEd);

/* ---------- التقويم ---------- */
const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  const enc = new TextEncoder(); let out = '', cur = '', n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 73) { out += cur + '\r\n '; cur = ''; n = 1; } cur += ch; n += b; }
  return out + cur;
}
const TZL = ['BEGIN:VTIMEZONE', 'TZID:Asia/Riyadh', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:+03', 'END:STANDARD', 'END:VTIMEZONE'];
const stamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function vevent(ev) {
  const L = ['BEGIN:VEVENT', 'UID:' + ev.uid, 'DTSTAMP:' + stamp(new Date())];
  if (ev.time && ev.local) { // المتكرر بتوقيت الرياض، عشان يوم التكرار ينحسب صح
    const e = new Date(new Date(ev.date + 'T' + ev.time + ':00Z').getTime() + (ev.dur || 60) * 60000);
    L.push('DTSTART;TZID=Asia/Riyadh:' + ev.date.replace(/-/g, '') + 'T' + ev.time.replace(':', '') + '00', 'DTEND;TZID=Asia/Riyadh:' + stamp(e).slice(0, 15));
  } else if (ev.time) { const s = new Date(ev.date + 'T' + ev.time + ':00+03:00'); L.push('DTSTART:' + stamp(s), 'DTEND:' + stamp(new Date(s.getTime() + (ev.dur || 60) * 60000))); }
  else L.push('DTSTART;VALUE=DATE:' + ev.date.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + P.addDays(ev.date, 1).replace(/-/g, ''));
  if (ev.rrule) L.push('RRULE:' + ev.rrule);
  L.push('SUMMARY:' + icsEsc(ev.title));
  if (ev.desc) L.push('DESCRIPTION:' + icsEsc(ev.desc));
  L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(ev.title), 'TRIGGER:' + ev.trigger, 'END:VALARM', 'END:VEVENT');
  return L;
}
function buildICS(ev) { return buildICSAll([ev]); }
function buildICSAll(evs) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mahami//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  if (evs.some(ev => ev.time && ev.local)) L.push(...TZL);
  evs.forEach(ev => L.push(...vevent(ev)));
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
function b64u(str) { const by = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < by.length; i++) s += String.fromCharCode(by[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function openICS(ics, name) {
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) { location.href = 'cal/' + name + '.ics?d=' + b64u(ics); return; }
  const a = document.createElement('a'); a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics); a.download = name + '.ics';
  document.body.appendChild(a); a.click(); a.remove();
}
async function shareICS(ics, name) {
  try {
    const f = new File([ics], name + '.ics', { type: 'text/calendar' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics); a.target = '_blank'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}
function calEvent(t, c, trigger) {
  const desc = [t.waitingOn ? 'بانتظار: ' + t.waitingOn : '', t.notes || '', (t.steps || []).filter(s => !s.done).map(s => '• ' + s.t).join('\n'), 'من تطبيق مهامي'].filter(Boolean).join('\n');
  return { uid: t.id + (c.fup ? '-fup' : '') + '@mahami', title: (c.fup ? 'متابعة مع ' + t.waitingOn + ': ' : '') + t.title, desc, date: c.date, time: c.time, dur: c.fup ? 15 : (t.rep && t.rep.dur) || t.dur || 60, trigger };
}
function remParts() { const [h, m] = S.settings.remTime.split(':').map(Number); return { h, m, min: h * 60 + m }; }
function addToCal(t, alert, viaShare) {
  const c = calTarget(t); if (!c) return;
  let trigger;
  if (c.time) trigger = alert === '0' ? 'PT0S' : '-PT' + (+alert || 15) + 'M';
  else { const r = remParts(); trigger = alert === 'before' ? '-PT' + (1440 - r.min) + 'M' : 'PT' + r.h + 'H' + r.m + 'M'; }
  const ics = buildICS(Object.assign(calEvent(t, c, trigger), t.rep ? { rrule: P.rrule(t.rep), local: true } : {}));
  upd(t, { cal: true, calSent: calMark(t, c) }); renderEd(); render();
  if (viaShare) shareICS(ics, 'mahami-' + t.id); else openICS(ics, 'mahami-' + t.id);
  toast('اضغط «إضافة» في نافذة التقويم');
}
function calReview() {
  const ics = buildICS({ uid: 'weekly-review@mahami', title: 'مراجعة الأسبوع — مهامي', desc: 'افتح تطبيق مهامي ← المراجعة', date: P.nextDow(T(), 4, true), time: S.settings.reviewTime, dur: 30, rrule: 'FREQ=WEEKLY;BYDAY=TH', trigger: 'PT0S' });
  openICS(ics, 'mahami-review'); toast('اضغط «إضافة» في نافذة التقويم');
}

/* ---------- خطة اليوم ---------- */
const CITIES = [['makkah', 'مكة', 21.4225, 39.8262], ['madinah', 'المدينة', 24.4672, 39.6111], ['riyadh', 'الرياض', 24.7136, 46.6753], ['jeddah', 'جدة', 21.4858, 39.1925],
  ['dammam', 'الدمام', 26.4207, 50.0888], ['taif', 'الطائف', 21.2703, 40.4158], ['tabuk', 'تبوك', 28.3835, 36.5662], ['abha', 'أبها', 18.2164, 42.5053],
  ['buraydah', 'بريدة', 26.3260, 43.9750], ['hail', 'حائل', 27.5114, 41.7208], ['jazan', 'جازان', 16.8892, 42.5511], ['najran', 'نجران', 17.4924, 44.1277]];
const WDAYS = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const LOADS = [['heavy', 'ثقيلة'], ['coord', 'تنسيقية'], ['light', 'خفيفة']];
const LOAD_L = { heavy: 'ثقيلة', coord: 'تنسيقية', light: 'خفيفة' };
const LOAD_MIN = { heavy: 60, coord: 15, light: 30 };
const EST = [15, 30, 45, 60, 90, 120];
const kw = a => a.map(w => P.normalize(w).n);
const COORD_W = kw(['اتصل', 'كلم', 'أرسل', 'ارسل', 'رد', 'تابع', 'ذكّر', 'نسّق', 'اجتماع', 'ايميل', 'إيميل', 'واتساب', 'احجز', 'اطلب', 'اسأل']);
const HEAVY_W = kw(['تقرير', 'دراسة', 'اكتب', 'كتابة', 'حلل', 'تحليل', 'عرض', 'مذكرة', 'مقترح', 'خطة', 'برمجة', 'مراجعة ملف', 'صياغة']);
function guessLoad(t) {
  if (t.waitingOn) return 'coord';
  const n = P.normalize(t.title || '').n;
  if (COORD_W.some(w => n.includes(w))) return 'coord';
  if (HEAVY_W.some(w => n.includes(w))) return 'heavy';
  return 'light';
}
const loadOf = t => t.load || guessLoad(t);
const toMin = s => { if (!s) return null; const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const hmOf = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const durL = n => { const d = durs.find(x => x[0] === n); return d ? d[1] : n + ' دقيقة'; };
const lockSvg = '<svg class="lock" viewBox="0 0 24 24" width="14" height="14" aria-label="ثابت"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

function newPlan(d) { return { date: d, givens: { dayType: null, start: null, end: null, workStart: null, workEnd: null, busy: [], energy: 'normal' }, order: [], excluded: [], added: [] }; }
function plan() {
  const Td = T();
  if (!S.plan || (S.plan.date !== Td && S.plan.date !== P.addDays(Td, 1))) S.plan = newPlan(Td);
  const p = S.plan; p.givens = p.givens || newPlan(p.date).givens;
  ['order', 'excluded', 'added'].forEach(k => { if (!Array.isArray(p[k])) p[k] = []; });
  if (!Array.isArray(p.givens.busy)) p.givens.busy = [];
  return p;
}
const savePlan = () => saveLocal();

function prayersOf(D) {
  const c = CITIES.find(x => x[0] === S.settings.city);
  if (!c || !window.adhan) return null;
  const [y, m, d] = D.split('-').map(Number);
  const pt = new adhan.PrayerTimes(new adhan.Coordinates(c[2], c[3]), new Date(y, m - 1, d), adhan.CalculationMethod.UmmAlQura());
  const mins = k => toMin(P.nowHM(pt[k]));
  return { fajr: mins('fajr'), dhuhr: mins('dhuhr'), asr: mins('asr'), maghrib: mins('maghrib'), isha: mins('isha') };
}

/* يحسب الخطة: الثابت، والمرن اللي انحط، واللي ما لقى له وقت */
function computePlan() {
  const p = plan(), D = p.date, g = p.givens, st = S.settings, Td = T();
  const pr = prayersOf(D);
  if (!pr) return null;
  const start = toMin(g.start || st.dayStart); let end = toMin(g.end || st.dayEnd); if (end <= start) end += 1440;
  const work = g.dayType ? g.dayType === 'work' : (st.workDays || []).includes(P.dow(D));
  const ws = toMin(g.workStart || st.workStart); let we = toMin(g.workEnd || st.workEnd); if (we <= ws) we += 1440;
  const pm = Number(st.prayerMin) || 0, brk = Number(st.breakMin) || 0, fri = P.dow(D) === 5;
  const fixed = [];
  [['fajr', 'الفجر'], ['dhuhr', fri ? 'الجمعة' : 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء']].forEach(([k, l]) => {
    const a = pr[k]; if (a >= start && a < end) fixed.push({ kind: 'prayer', title: l, a, b: a + (k === 'dhuhr' && fri ? 60 : pm) });
  });
  g.busy.forEach(x => { const a = toMin(x.from), b = toMin(x.to); if (a != null && b != null && b > a) fixed.push({ kind: 'busy', title: 'مشغول', a, b }); });
  const open = S.tasks.filter(t => !t.done);
  const isFup = t => !t.date && t.waitingOn && t.followUp;
  open.forEach(t => {
    if (t.date === D && t.time) { const a = toMin(t.time); fixed.push({ kind: t.kind === 'appt' ? 'appt' : 'task', title: t.title, a, b: a + (t.dur || 60), t }); }
    else if (isFup(t) && t.followUp === D && t.followUpTime) { const a = toMin(t.followUpTime); fixed.push({ kind: 'fup', title: 'متابعة مع ' + t.waitingOn + ': ' + t.title, a, b: a + 15, t }); }
  });
  const ex = new Set(p.excluded), seen = new Set(), flex = [];
  const addF = (t, fup) => { if (seen.has(t.id) || ex.has(t.id)) return; seen.add(t.id); flex.push({ t, fup, late: fup ? t.followUp < D : (t.date && t.date < D) }); };
  open.forEach(t => {
    if (t.date && (t.date < D || (t.date === D && !t.time))) addF(t, false);
    else if (isFup(t) && t.followUp <= D && !(t.followUp === D && t.followUpTime)) addF(t, true);
  });
  p.added.forEach(id => { const t = get(id); if (t && !t.done && !t.date && !t.waitingOn) addF(t, false); });
  flex.forEach(f => { f.load = f.fup ? 'coord' : loadOf(f.t); f.dur = f.fup ? 15 : (f.t.est || LOAD_MIN[f.load]); });
  const def = (x, y) => (x.t.priority === 'high' ? 0 : 1) - (y.t.priority === 'high' ? 0 : 1) || (x.late ? 0 : 1) - (y.late ? 0 : 1) || (x.t.createdAt || 0) - (y.t.createdAt || 0);
  const oi = id => { const i = p.order.indexOf(id); return i < 0 ? Infinity : i; };
  flex.sort((x, y) => (oi(x.t.id) - oi(y.t.id)) || (oi(x.t.id) === Infinity ? def(x, y) : 0));

  // المناطق
  let from = start;
  if (D === Td) { const now = toMin(P.nowHM(new Date())); const r = Math.ceil(now / 5) * 5; if (r > from) from = r; }
  const Z = (a, b) => [Math.max(a, from), Math.min(b, end)];
  const z = work
    ? { before: Z(start, ws), work: Z(ws, we), workAsr: Z(pr.asr + pm, we), after: Z(we, end), isha: Z(pr.isha + pm, end) }
    : { morning: Z(start, pr.dhuhr), asr: Z(pr.asr + pm, end), isha: Z(pr.isha + pm, end), any: Z(start, end) };
  const PREF = work
    ? { 'w-heavy': ['before', 'work'], 'w-coord': ['workAsr', 'before', 'work'], 'w-light': ['work'], 'p-heavy': ['before', 'isha'], 'p-coord': ['before', 'after'], 'p-light': ['after', 'before'] }
    : { 'w-heavy': ['morning', 'isha', 'any'], 'w-coord': ['asr', 'any'], 'w-light': ['any'], 'p-heavy': ['morning', 'isha', 'any'], 'p-coord': ['asr', 'any'], 'p-light': ['any'] };
  const occ = fixed.map(f => [f.a, f.b]);
  const fit = ([za, zb], dur) => {
    let t = za, moved = true;
    while (moved) { moved = false; for (const [a, b] of occ) if (t < b && a < t + dur) { t = b; moved = true; } }
    return t + dur <= zb ? t : null;
  };
  const placed = [], unplaced = []; let heavyN = 0;
  for (const f of flex) {
    if (g.energy === 'low' && f.load === 'heavy' && heavyN >= 1) { unplaced.push(f); continue; }
    let at = null;
    for (const k of PREF[(f.t.cat === 'عمل' ? 'w-' : 'p-') + f.load]) { at = fit(z[k], f.dur); if (at != null) break; }
    if (at == null) { unplaced.push(f); continue; }
    f.a = at; f.b = at + f.dur; occ.push([f.a, f.b + brk]); placed.push(f);
    if (f.load === 'heavy') heavyN++;
  }
  const rows = fixed.map(f => Object.assign({ fixed: true }, f)).concat(placed).sort((x, y) => x.a - y.a || (x.fixed ? -1 : 1));
  return { D, work, start, end, rows, placed, unplaced, flex };
}

let planText = '', planHeard = null, planICS = null, planOpenG = true;
function vPlan() {
  const p = plan(), D = p.date, Td = T(), g = p.givens, st = S.settings;
  let h = `<div class="f" style="margin-top:6px">${seg('planD', [[Td, 'اليوم'], [P.addDays(Td, 1), 'بكرة']], D)}</div>`;
  if (!prayersOf(D)) return h + `<div class="banner"><span>اختر مدينتك من الإعدادات عشان تنحسب أوقات الصلاة</span><button type="button" data-act="goSet">الإعدادات</button></div>`;
  const R = computePlan();
  const tIn = (id, k, v, lbl) => `<div class="f"><label for="${id}">${lbl}</label>${tpField(id, 'g:' + k, v)}</div>`;
  const vS = g.start || st.dayStart, vE = g.end || st.dayEnd, vWS = g.workStart || st.workStart, vWE = g.workEnd || st.workEnd;
  h += `<details class="box givens"${planOpenG ? ' open' : ''}><summary>معطيات اليوم</summary>
    <div class="f" style="margin-top:10px">${seg('g_dayType', [['work', 'دوام'], ['off', 'إجازة']], R.work ? 'work' : 'off')}</div>
    <div class="two">${tIn('gS', 'start', vS, 'أبدأ')}${tIn('gE', 'end', vE, 'أخلص')}</div>${tpBox('gS', 'g:start', vS)}${tpBox('gE', 'g:end', vE)}
    ${R.work ? `<div class="two">${tIn('gWS', 'workStart', vWS, 'الدوام من')}${tIn('gWE', 'workEnd', vWE, 'إلى')}</div>${tpBox('gWS', 'g:workStart', vWS)}${tpBox('gWE', 'g:workEnd', vWE)}` : ''}
    <div class="f"><span class="lb">مشغول</span>${g.busy.map((x, i) => `<div class="busy" data-bi="${i}">${tpField('gB' + i + 'f', `b:${i}:from`, x.from, { none: 'من', lbl: 'من' })}<span>–</span>${tpField('gB' + i + 't', `b:${i}:to`, x.to, { none: 'إلى', lbl: 'إلى' })}<button type="button" class="x" data-act="busyDel" aria-label="حذف الفترة">×</button></div>${tpBox('gB' + i + 'f', `b:${i}:from`, x.from)}${tpBox('gB' + i + 't', `b:${i}:to`, x.to)}`).join('')}
      <button type="button" class="chip" data-act="busyAdd" style="justify-self:start">أضف فترة</button></div>
    <div class="f"><span class="lb">طاقتي اليوم</span>${seg('g_energy', [['high', 'عالية'], ['normal', 'عادية'], ['low', 'منخفضة']], g.energy || 'normal')}</div>
    <div class="f" style="margin:0"><label for="gTxt">اكتب بكلامك</label><div class="addStep" style="margin:0"><input class="in" id="gTxt" value="${esc(planText)}" placeholder="مثلاً: مشغول من 9 إلى 10 الصبح وتعبان" enterkeyhint="done"><button type="button" class="btn" data-act="planApply">طبّق</button></div>
      ${planHeard ? `${planHeard.ok.length ? `<p class="small" style="margin:6px 0 0">فهمت: ${esc(planHeard.ok.join('، '))}</p>` : ''}${planHeard.no.length ? `<p class="small" style="margin:4px 0 0;color:var(--red)">ما فهمت: ${esc(planHeard.no.join('، '))}</p>` : ''}` : ''}</div>
  </details>`;
  const range = (a, b) => `${t12(hmOf(a))} – ${t12(hmOf(b))}`;
  const fixK = { prayer: 'صلاة', busy: 'مشغول', appt: 'موعد', task: 'مهمة', fup: 'متابعة' };
  const flexRows = R.rows.filter(r => !r.fixed);
  h += R.rows.length ? `<ul class="plan">${R.rows.map(r => {
    if (r.fixed) return `<li class="pr fixed"${r.t ? ` data-id="${esc(r.t.id)}"` : ''}><span class="pt">${range(r.a, r.b)}</span><div class="pb">${r.t ? `<button type="button" class="bd" data-act="open">` : '<div>'}<div class="ti">${lockSvg}${esc(r.title)}</div>${r.t ? '</button>' : '</div>'}<div class="mt"><span>${fixK[r.kind]}</span><span>${esc(durL(r.b - r.a))}</span></div></div></li>`;
    const i = flexRows.indexOf(r), t = r.t;
    return `<li class="pr" data-id="${esc(t.id)}"><span class="pt">${range(r.a, r.b)}</span><div class="pb"><button type="button" class="bd" data-act="open"><div class="ti">${esc(r.fup ? 'متابعة مع ' + t.waitingOn + ': ' + t.title : t.title)}</div></button>
      <div class="qa"><button type="button" class="chip" data-act="planType"${r.fup ? ' disabled' : ''}>${LOAD_L[r.load]}</button>
      ${r.fup ? `<span class="chip ro">${durL(15)}</span>` : `<select class="chip" data-pdur aria-label="المدة">${EST.map(v => `<option value="${v}"${v === r.dur ? ' selected' : ''}>${durL(v)}</option>`).join('')}${EST.includes(r.dur) ? '' : `<option value="${r.dur}" selected>${durL(r.dur)}</option>`}</select>`}
      <button type="button" class="chip" data-act="planUp" aria-label="قدّمها"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" class="chip" data-act="planDown" aria-label="أخّرها"${i === flexRows.length - 1 ? ' disabled' : ''}>↓</button>
      <button type="button" class="chip" data-act="planEx">شيلها اليوم</button></div></div></li>`;
  }).join('')}</ul>` : `<div class="empty">ما فيه شي في خطة هذا اليوم.</div>`;
  h += `<section><button type="button" class="btn pri full" data-act="planApprove"${R.placed.length ? '' : ' disabled'}>اعتمد الخطة</button>
    <label class="cbx"><input type="checkbox" id="planCal"${st.planToCal ? ' checked' : ''}> وأضفها للتقويم</label>
    ${planICS && planICS.D === D ? '<button type="button" class="link" data-act="planShare">ما طلعت لك نافذة التقويم؟ جرّب من هنا</button>' : ''}</section>`;
  if (R.unplaced.length) h += `<section><h3 class="late">ما لقيت لها وقت اليوم <span class="n">${R.unplaced.length}</span></h3><ul>${R.unplaced.map(f => `<li class="pr" data-id="${esc(f.t.id)}"><div class="pb"><button type="button" class="bd" data-act="open"><div class="ti">${esc(f.t.title)}</div><div class="mt"><span>${LOAD_L[f.load]}</span><span>${esc(durL(f.dur))}</span></div></button>
    <div class="qa"><button type="button" class="chip" data-act="planTmrw">انقلها لبكرة</button></div></div></li>`).join('')}</ul></section>`;
  const und = S.tasks.filter(t => !t.done && !t.date && !t.waitingOn && !p.added.includes(t.id)).sort(sortT);
  if (und.length) h += `<section><h3>أضف من المهام اللي بدون تاريخ <span class="n">${und.length}</span></h3><ul>${und.map(t => `<li class="pr" data-id="${esc(t.id)}"><div class="pb" style="display:flex;gap:10px;align-items:center"><button type="button" class="bd" data-act="open" style="flex:1"><div class="ti">${esc(t.title)}</div></button><button type="button" class="chip" data-act="planAdd" aria-label="أضفها للخطة">+</button></div></li>`).join('')}</ul></section>`;
  return h;
}

/* «اكتب بكلامك»: يفهم صيغ محددة بس */
function heard(src) {
  const { n, map } = P.normalize(src), used = [], ok = [], res = {};
  const take = (a, b) => used.push([a, b]);
  const TM = /(?:(?:الساعه|ساعه)\s*)?\d{1,2}(?::\d{2})?(?:\s*(?:ونص|ونصف|وربع|وثلث|الا ربع|الا ثلث))?/y;
  const timeAt = i => {
    TM.lastIndex = i; const m = TM.exec(n); if (!m) return null;
    let e = i + m[0].length; const w = /\s*(\S+)/y; w.lastIndex = e; const mw = w.exec(n);
    if (mw) { const word = mw[1].replace(/[،,.؛;!?]+$/, ''); const r = P.parseTime(m[0] + ' ' + word); if (r) return { hm: r, end: e + mw[0].length - (mw[1].length - word.length), per: word }; }
    const r = P.parseTime(m[0]); return r ? { hm: r, end: e, per: null } : null;
  };
  let m; const rb = /(?:مشغول|عندي)(?:\s+\S+){0,6}?\s+من\s+/g;
  while ((m = rb.exec(n))) {
    const x = timeAt(m.index + m[0].length); if (!x) continue;
    const sep = /\s*(?:الي|لين|ل)\s*/y; sep.lastIndex = x.end; const ms = sep.exec(n); if (!ms) continue;
    const y = timeAt(x.end + ms[0].length); if (!y) continue;
    let a = x.hm; if (!x.per && y.per) { const a2 = P.parseTime(n.slice(m.index + m[0].length, x.end) + ' ' + y.per); if (a2 && a2 <= y.hm) a = a2; }
    (res.busy = res.busy || []).push({ from: a, to: y.hm }); ok.push(`مشغول ${t12(a)} – ${t12(y.hm)}`); take(m.index, y.end); rb.lastIndex = y.end;
  }
  const one = (rx, fn) => { const r = new RegExp(rx, 'g'); let q; while ((q = r.exec(n))) { if (used.some(([a, b]) => q.index < b && a < q.index + q[0].length)) continue; if (fn(q) !== false) return true; } return false; };
  one('(?:ابدا|اصحي)\\s+', q => { const x = timeAt(q.index + q[0].length); if (!x) return false; res.start = x.hm; ok.push('أبدأ ' + t12(x.hm)); take(q.index, x.end); });
  one('(?:اخلص|انام)\\s+', q => { const x = timeAt(q.index + q[0].length); if (!x) return false; res.end = x.hm; ok.push('أخلص ' + t12(x.hm)); take(q.index, x.end); });
  if (one('ما عندي دوام|اجازه', q => { take(q.index, q.index + q[0].length); })) { res.dayType = 'off'; ok.push('إجازة'); }
  else if (one('دوام', q => { take(q.index, q.index + q[0].length); })) { res.dayType = 'work'; ok.push('دوام'); }
  if (one('تعبان|طاقتي قليله|مرهق', q => { take(q.index, q.index + q[0].length); })) { res.energy = 'low'; ok.push('طاقتي منخفضة'); }
  else if (one('نشيط|طاقتي عاليه', q => { take(q.index, q.index + q[0].length); })) { res.energy = 'high'; ok.push('طاقتي عالية'); }
  // الباقي من النص الأصلي
  let rest = '', last = 0; used.sort((x, y) => x[0] - y[0]);
  for (const [a, b] of used) { const oa = map[a], ob = map[b]; if (oa < last) continue; rest += src.slice(last, oa) + '|'; last = ob; }
  rest += src.slice(last);
  const FILL = new Set(['و', 'ثم', 'بعدين', 'اليوم', 'بس', 'انا', 'وانا']);
  const no = rest.split(/[|،,.؛;\n]+/).map(s => s.trim().split(/\s+/).filter(w => w && !FILL.has(P.normalize(w).n)).join(' ')).filter(Boolean);
  return { res, ok, no };
}

function planApply() {
  const p = plan(), g = p.givens, h = heard(planText);
  if (h.res.busy) h.res.busy.forEach(b => { if (!g.busy.some(x => x.from === b.from && x.to === b.to)) g.busy.push(b); });
  ['start', 'end', 'dayType', 'energy'].forEach(k => { if (h.res[k]) g[k] = h.res[k]; });
  planHeard = { ok: h.ok, no: h.no }; savePlan(); render();
}
function planMove(t, dir) {
  const p = plan(), R = computePlan(), rows = R.rows.filter(r => !r.fixed), i = rows.findIndex(r => r.t.id === t.id), j = i + dir;
  if (i < 0 || j < 0 || j >= rows.length) return;
  p.order = R.flex.map(f => f.t.id);
  const a = p.order.indexOf(rows[i].t.id), b = p.order.indexOf(rows[j].t.id);
  [p.order[a], p.order[b]] = [p.order[b], p.order[a]];
  savePlan(); render();
}
function planApprove() {
  const p = plan(), R = computePlan(); if (!R || !R.placed.length) return;
  const toCal = !!S.settings.planToCal, evs = [];
  R.placed.forEach(f => {
    const t = f.t, d = f.a >= 1440 ? P.addDays(p.date, 1) : p.date, tm = hmOf(f.a);
    if (t.rep) { // الوقت والمدة لهالمرة بس. وإذا السلسلة في التقويم ما نرسلها، عشان ما تنمسح
      upd(t, { date: d, time: tm, dur: f.dur, rep: Object.assign({}, t.rep, { dur: t.rep.dur || t.dur || 60 }) });
      if (toCal && !(t.calSent && t.calSent.rule)) evs.push(Object.assign(calEvent(t, { date: d, time: tm }, t.kind === 'appt' ? '-PT15M' : 'PT0S'), { uid: t.id + '-' + t.rep.cur + '@mahami', dur: f.dur }));
      return;
    }
    if (f.fup) upd(t, { followUp: d, followUpTime: tm, pray: null, cal: toCal });
    else upd(t, { date: d, time: tm, dur: f.dur, pray: null, cal: toCal });
    if (toCal) { const c = calTarget(t); evs.push(calEvent(t, c, t.kind === 'appt' ? '-PT15M' : 'PT0S')); upd(t, { calSent: { date: c.date, time: c.time || null } }); }
  });
  const n = R.placed.length;
  if (evs.length) {
    const ics = buildICSAll(evs); planICS = { D: p.date, ics };
    render(); openICS(ics, 'mahami-plan-' + p.date);
    toast(`انحطت أوقات ${n} مهام ✓ اضغط «إضافة الكل» في نافذة التقويم`);
  } else { planICS = null; render(); toast(`انحطت أوقات ${n} مهام ✓`); }
}
function planAct(act, b, t) {
  const p = plan();
  if (act === 'plan') return go('plan');
  if (act === 'goSet') { renderSet(); show('#setSheet'); return; }
  if (act === 'planApply') { const i = $('#gTxt'); if (i) planText = i.value; return planApply(); }
  if (act === 'busyAdd') { p.givens.busy.push({ from: null, to: null }); savePlan(); return render(); }
  if (act === 'busyDel') { dpId = null; p.givens.busy.splice(+b.closest('[data-bi]').dataset.bi, 1); savePlan(); return render(); }
  if (act === 'planApprove') return planApprove();
  if (act === 'planShare') return planICS && shareICS(planICS.ics, 'mahami-plan-' + planICS.D);
  if (!t) return;
  if (act === 'planUp' || act === 'planDown') return planMove(t, act === 'planUp' ? -1 : 1);
  if (act === 'planType') { const ks = ['heavy', 'coord', 'light']; upd(t, { load: ks[(ks.indexOf(loadOf(t)) + 1) % 3] }); return render(); }
  if (act === 'planEx') { p.excluded.push(t.id); savePlan(); render(); return toast('شلتها من خطة اليوم', 'تراجع', () => { const q = plan(), i = q.excluded.indexOf(t.id); if (i >= 0) q.excluded.splice(i, 1); savePlan(); render(); }); }
  if (act === 'planAdd') { p.added.push(t.id); savePlan(); return render(); }
  if (act === 'planTmrw') {
    const d = P.addDays(p.date, 1);
    if (!t.date && t.waitingOn) upd(t, { followUp: d, cal: false }); else upd(t, { date: d, cal: false }); if (prayFix(t)) save();
    render(); return toast('انتقلت لـ' + rel(d));
  }
}
$('#view').addEventListener('click', e => {
  const sb = e.target.closest('.seg button'); if (!sb || tab !== 'plan') return;
  const k = sb.parentElement.dataset.k, v = sb.dataset.v, p = plan();
  if (k === 'planD') { if (v !== p.date) { S.plan = newPlan(v); planHeard = null; planText = ''; planICS = null; savePlan(); } return render(); }
  if (k === 'g_dayType' || k === 'g_energy') { p.givens[k.slice(2)] = v; savePlan(); render(); }
});
$('#view').addEventListener('change', e => {
  if (tab !== 'plan') return;
  const el = e.target;
  if (el.id === 'planCal') return setSetting('planToCal', el.checked);
  if (el.hasAttribute('data-pdur')) { const t = get(el.closest('li[data-id]').dataset.id); if (t) { upd(t, { est: +el.value }); render(); } }
});
dpWire('#view', (k, v) => { const [w, a, b] = k.split(':'), g = plan().givens; if (w === 'g') g[a] = v; else if (g.busy[+a]) g.busy[+a][b] = v; savePlan(); render(); }, render);
$('#view').addEventListener('input', e => { if (e.target.id === 'gTxt') planText = e.target.value; });
$('#view').addEventListener('keydown', e => { if (e.target.id === 'gTxt' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); planText = e.target.value; planApply(); } });
$('#view').addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('givens')) planOpenG = e.target.open; }, true);

/* ---------- الإعدادات والنسخ الاحتياطي ---------- */
$('#gear').addEventListener('click', () => { renderSet(); show('#setSheet'); });
function renderSet() {
  const s = S.settings, lb = s.lastBackup ? gfmt(P.isoOf(new Date(s.lastBackup)), { day: 'numeric', month: 'long', year: 'numeric' }) : 'ما فيه';
  $('#setBody').innerHTML = `
    <div class="f"><label for="sRem">وقت تنبيه المهام اللي ما لها وقت</label><input type="time" class="in" id="sRem" data-s="remTime" value="${s.remTime}"></div>
    <div class="f"><label for="sRev">وقت مراجعة الخميس</label><input type="time" class="in" id="sRev" data-s="reviewTime" value="${s.reviewTime}"></div>
    <button type="button" class="btn full" data-act="calReview" style="margin-bottom:16px"${framed ? ' hidden' : ''}>أضف مراجعة الخميس للتقويم</button>
    <div class="f"><label for="sWW">كلمات تخص شغلك</label><input class="in" id="sWW" data-s="workWords" value="${esc(s.workWords || '')}" placeholder="مثلاً: اسم جهتك، شركات تتعامل معها"></div>
    <p class="small" style="margin:-8px 0 14px">افصل بينها بفاصلة. المهمة اللي فيها وحدة منها تتصنف «عمل». تتزامن مع حسابك إذا دخلت.</p>
    <div class="f"><span class="lb">المجال لما ما أعرف أصنّف</span>${seg('lastCat', CATS.map(c => [c, c]), s.lastCat)}</div>
    <div class="box"><h4>خطة اليوم</h4>
      <div class="f"><label for="sCity">مدينتي</label><select class="in" id="sCity" data-s="city"><option value=""${s.city ? '' : ' selected'}>اختر مدينتك</option>${CITIES.map(([k, l]) => `<option value="${k}"${s.city === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <p class="small" style="margin:-8px 0 14px">أوقات الصلاة تنحسب بتقويم أم القرى.</p>
      <div class="two"><div class="f"><label for="sDS">بداية يومي</label><input type="time" class="in" id="sDS" data-s="dayStart" value="${s.dayStart}"></div>
        <div class="f"><label for="sDE">نهاية يومي</label><input type="time" class="in" id="sDE" data-s="dayEnd" value="${s.dayEnd}"></div></div>
      <div class="two"><div class="f"><label for="sWS">الدوام من</label><input type="time" class="in" id="sWS" data-s="workStart" value="${s.workStart}"></div>
        <div class="f"><label for="sWE">إلى</label><input type="time" class="in" id="sWE" data-s="workEnd" value="${s.workEnd}"></div></div>
      <div class="f"><span class="lb">أيام الدوام</span><div class="seg wdays" role="group" data-k="workDays">${WDAYS.map((l, i) => `<button type="button" data-v="${i}" aria-pressed="${(s.workDays || []).includes(i)}">${l}</button>`).join('')}</div></div>
      <div class="two"><div class="f"><label for="sPM">مدة الصلاة (دقيقة)</label><input type="number" inputmode="numeric" min="0" max="120" class="in" id="sPM" data-s="prayerMin" value="${s.prayerMin}"></div>
        <div class="f" style="margin-bottom:0"><label for="sBM">استراحة بعد كل مهمة (دقيقة)</label><input type="number" inputmode="numeric" min="0" max="120" class="in" id="sBM" data-s="breakMin" value="${s.breakMin}"></div></div></div>
    ${framed || !Sync ? '' : `<div class="box" id="syncBox">${syncBoxHTML()}</div>`}
    <div class="box"><h4>النسخة الاحتياطية</h4><p>${Sync && Sync.status().signedIn ? 'مهامك تتزامن مع حسابك، وهذي النسخة احتياط إضافي.' : 'مهامك محفوظة في هذا الجوال بس.'} إذا حذفت التطبيق أو مسحت بيانات Safari تروح، فصدّر نسخة كل فترة واحفظها في «الملفات» أو iCloud. آخر نسخة: ${esc(lb)}.</p>
      ${framed ? '<p style="margin:0">التصدير والاستيراد يشتغلون بعد تثبيت التطبيق.</p>' : ''}<div class="row2"${framed ? ' hidden' : ''}><button type="button" class="btn pri" data-act="export">صدّر نسخة</button><label class="btn" style="display:grid;place-items:center;cursor:pointer">استورد نسخة<input type="file" id="impIn" accept="application/json,.json" hidden></label></div></div>
    <div class="box"><h4>التثبيت على الآيفون</h4><p style="margin:0">افتح رابط التطبيق في Safari، اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».</p></div>
    <button type="button" class="btn danger full" data-act="wipe">حذف كل المهام</button>
    <p class="small" style="text-align:center;margin-top:14px">مهامي 1.1 · ${S.tasks.length} مهمة</p>`;
}
$('#setBody').addEventListener('change', e => {
  if (e.target.id === 'impIn') return importBackup(e.target.files && e.target.files[0]);
  const k = e.target.dataset.s; if (k === 'workWords') { setSetting('workWords', e.target.value.trim()); toast('انحفظت الكلمات'); return; }
  if (k === 'city') { setSetting('city', e.target.value || null); prayAll(); render(); return; }
  if (k === 'prayerMin' || k === 'breakMin') { const n = Math.round(+e.target.value); if (e.target.value !== '' && n >= 0 && n <= 120) { setSetting(k, n); if (k === 'prayerMin') prayAll(); render(); } else e.target.value = S.settings[k]; return; }
  if (k && /^\d{2}:\d{2}$/.test(e.target.value)) { setSetting(k, e.target.value); render(); }
});
$('#setBody').addEventListener('click', e => {
  const sb = e.target.closest('.seg button');
  if (sb && sb.parentElement.dataset.k === 'workDays') { const d = +sb.dataset.v, cur = (S.settings.workDays || []).slice(), i = cur.indexOf(d); if (i < 0) cur.push(d); else cur.splice(i, 1); setSetting('workDays', cur.sort()); renderSet(); render(); return; }
  if (sb) { setSetting('lastCat', sb.dataset.v); renderSet(); return; }
  const b = e.target.closest('[data-act]'); if (!b || b.closest('#syncBox')) return;
  if (b.dataset.act === 'export') exportBackup();
  if (b.dataset.act === 'calReview') calReview();
  if (b.dataset.act === 'wipe') confirmBox(`تحذف كل المهام (${S.tasks.length})؟${Sync && Sync.status().signedIn ? ' بتنحذف من كل أجهزتك.' : ''} ما ينفع التراجع إلا من نسخة احتياطية.`, 'احذف الكل').then(ok => { if (ok) { const now = Date.now(); S.tasks.forEach(t => { S.deleted[t.id] = now; }); S.tasks = []; save(); renderSet(); render(); toast('انحذفت كل المهام'); } });
});
/* ---------- المزامنة ---------- */
const SYNC_ERR = { NET: 'ما فيه اتصال، بنعيد المحاولة تلقائي', AUTH: 'انتهت الجلسة، ادخل من جديد', RULES: 'قواعد Firestore ما تسمح، راجع الإعداد', SERVER: 'مشكلة عند الخدمة، بنعيد المحاولة', CONFLICT: 'تعارض مؤقت، بنعيد المحاولة' };
function syncWhen(st) {
  if (st.syncing) return 'جاري المزامنة…';
  if (st.err) return SYNC_ERR[st.err] || 'تعذرت المزامنة';
  if (st.last) return 'آخر مزامنة ' + t12(new Date(st.last).toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' }));
  return 'لسا ما تمت';
}
function syncBoxHTML() {
  const st = Sync.status();
  if (!st.signedIn) return `<h4>المزامنة بين الأجهزة</h4><p>ادخل بحسابك عشان تتزامن مهامك بين الجوال والكمبيوتر. مهامك الحالية تنرفع للحساب أول مرة.</p>
    ${st.err === 'AUTH' ? '<p class="small" style="color:var(--bad,#c0392b)">انتهت الجلسة، ادخل من جديد.</p>' : ''}
    <div class="f"><label for="sEm">الإيميل</label><input class="in" id="sEm" type="email" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" dir="ltr"></div>
    <div class="f"><label for="sPw">كلمة المرور</label><input class="in" id="sPw" type="password" autocomplete="current-password" dir="ltr"></div>
    <p class="small" id="syncMsg" style="margin:0 0 8px;min-height:1.2em"></p>
    <button type="button" class="btn pri full" data-act="syncIn">ادخل</button>`;
  return `<h4>المزامنة بين الأجهزة</h4><p dir="auto" style="margin:0 0 4px">مسجّل بحساب <b dir="ltr">${esc(st.email)}</b></p><p class="small" id="syncWhen" style="margin:0 0 10px">${esc(syncWhen(st))}</p>
    <div class="row2"><button type="button" class="btn pri" data-act="syncNow">زامن الحين</button><button type="button" class="btn" data-act="syncOut">اطلع</button></div>`;
}
function refreshSyncBox() {
  if ($('#setSheet').hidden) return;
  const st = Sync.status(), el = $('#syncWhen');
  if (st.signedIn && el) el.textContent = syncWhen(st);
  else if (!st.signedIn && !$('#syncBox [data-act="syncIn"]')) renderSet();
}
async function doSyncIn() {
  const em = $('#sEm').value.trim(), pw = $('#sPw').value, msg = $('#syncMsg'), btn = $('#syncBox [data-act="syncIn"]');
  if (!em || !pw) { msg.textContent = 'اكتب الإيميل وكلمة المرور'; return; }
  btn.disabled = true; msg.textContent = 'جاري الدخول…';
  try { await Sync.signIn(em, pw); } catch (e) { btn.disabled = false; msg.textContent = e.code === 'NET' ? 'ما فيه اتصال بالإنترنت' : e.message; return; }
  renderSet(); toast('دخلت ✓ جاري المزامنة'); Sync.sync();
}
$('#setBody').addEventListener('click', e => {
  const b = e.target.closest('#syncBox [data-act]'); if (!b) return;
  if (b.dataset.act === 'syncIn') doSyncIn();
  if (b.dataset.act === 'syncNow') { Sync.sync(); toast('جاري المزامنة…'); }
  if (b.dataset.act === 'syncOut') confirmBox('تطلع من الحساب؟ مهامك تبقى على هذا الجهاز، لكن ما تتزامن لين تدخل من جديد.', 'اطلع').then(ok => { if (ok) { Sync.signOut(); renderSet(); toast('طلعت من الحساب'); } });
});
$('#setBody').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'sPw') { e.preventDefault(); doSyncIn(); } });

async function exportBackup() {
  const data = JSON.stringify({ app: 'mahami', v: 1, exportedAt: new Date().toISOString(), tasks: S.tasks, settings: S.settings }, null, 1);
  const name = 'mahami-backup-' + T() + '.json';
  const mark = () => { S.settings.lastBackup = Date.now(); save(); render(); if (!$('#setSheet').hidden) renderSet(); };
  try {
    const f = new File([data], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); mark(); toast('انحفظت النسخة ✓'); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try {
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000); mark(); toast('نزلت النسخة: ' + name);
  } catch (e) { toast('ما قدرت أصدّر النسخة هنا'); }
}
function importBackup(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    let d; try { d = JSON.parse(r.result); } catch (e) { return toast('الملف هذا مو نسخة من مهامي'); }
    if (!d || d.app !== 'mahami' || !Array.isArray(d.tasks)) return toast('الملف هذا مو نسخة من مهامي');
    let added = 0, updated = 0;
    for (const x of d.tasks) {
      if (!x || typeof x.id !== 'string' || typeof x.title !== 'string') continue;
      const cur = get(x.id);
      if (!cur) { S.tasks.push(x); added++; }
      else if ((x.updatedAt || 0) > (cur.updatedAt || 0)) { Object.assign(cur, x); updated++; }
    }
    save(); render(); renderSet(); toast(`انضافت ${added} وتحدثت ${updated}`);
  };
  r.readAsText(file);
}

/* ---------- التشغيل ---------- */
if (!framed && window.MahamiSync && window.fetch) {
  Sync = window.MahamiSync.create({
    getState: () => ({ tasks: S.tasks, deleted: S.deleted, settings: S.settings, settingsAt: S.settingsAt }),
    applyState: m => {
      S.tasks = m.tasks; S.deleted = m.deleted; S.settingsAt = m.settingsAt;
      Object.assign(S.settings, m.settings);
      saveLocal(); render(); if (!$('#setSheet').hidden && !$('#syncBox [data-act="syncIn"]')) renderSet();
    },
    onStatus: () => { if (Sync) refreshSyncBox(); }
  });
}
/* ---------- السحب للتحديث (التطبيق المثبّت بس) ---------- */
async function pullRefresh() {
  let ok = true;
  if (Sync && Sync.status().signedIn) {
    const run = (async () => { await Sync.sync(); while (Sync.status().syncing) await new Promise(r => setTimeout(r, 200)); return !Sync.status().err; })();
    ok = await Promise.race([run, new Promise(r => setTimeout(() => r(false), 10000))]);
  }
  render(); toast(ok ? 'تحدّث ✓' : 'ما قدرت أزامن، جرّب بعدين');
}
if (standalone) {
  const ptr = document.createElement('div'); ptr.id = 'ptr'; ptr.setAttribute('role', 'status'); document.body.appendChild(ptr);
  let y0 = null, dy = 0, busy = false;
  const setP = txt => { ptr.textContent = txt; ptr.classList.toggle('on', !!txt); };
  const reset = () => { y0 = null; dy = 0; setP(''); };
  document.addEventListener('touchstart', e => {
    y0 = null; dy = 0;
    if (busy || e.touches.length !== 1 || window.scrollY !== 0) return;
    if ([...document.querySelectorAll('.sheet')].some(x => !x.hidden)) return;
    if (e.target.closest && e.target.closest('input, textarea, select, .tabs')) return;
    y0 = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy < 0 || window.scrollY !== 0) return reset();
    if (dy < 8) return;
    e.preventDefault();
    setP(dy > 70 ? 'اترك للتحديث' : 'اسحب للتحديث');
  }, { passive: false });
  document.addEventListener('touchcancel', reset, { passive: true });
  document.addEventListener('touchend', () => {
    if (y0 == null) return;
    const go = dy > 70; y0 = null; dy = 0;
    if (!go) return setP('');
    busy = true; setP('جاري التحديث…');
    pullRefresh().finally(() => { busy = false; setP(''); });
  }, { passive: true });
}
render();
if (Sync) Sync.start();
let lastDay = T();
const tick = () => { if (T() !== lastDay && [...document.querySelectorAll('.sheet')].every(s => s.hidden)) { lastDay = T(); render(); } };
setInterval(tick, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastDay = ''; tick(); } });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) { navigator.serviceWorker.register('sw.js').catch(() => {}); }
})();
