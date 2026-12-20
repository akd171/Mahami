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
S.settings = Object.assign({ remTime: '07:30', reviewTime: '13:00', lastCat: 'عمل', lastBackup: null, installHidden: false, workWords: '' }, S.settings || {});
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
  if (t.waitingOn) {
    m.push(`<span>بانتظار: ${esc(t.waitingOn)}</span>`);
    if (t.followUp && !t.done && !o.noFup) { const n = P.diff(t.followUp, Td); m.push(`<span class="${n <= 0 ? 'pl soon' : ''}">${n <= 0 ? 'تابع اليوم' : 'متابعة ' + esc(rel(t.followUp))}</span>`); }
  }
  if (t.priority === 'high' && !t.done) m.push('<span class="hiTag">مهم</span>');
  if (t.steps && t.steps.length) m.push(`<span>الخطوات ${t.steps.filter(x => x.done).length}/${t.steps.length}</span>`);
  if (!o.noCat) m.push(`<span>${esc(t.cat)}</span>`);
  if (t.cal && !t.done) m.push('<span>في التقويم</span>');
  const qa = o.qa ? o.qa(t) : '';
  return `<li class="it${t.done ? ' done' : ''}${t.priority === 'high' && !t.done ? ' hi' : ''}" data-id="${esc(t.id)}">
    <button type="button" class="ck" data-act="toggle" aria-label="${t.done ? 'رجّعها مفتوحة' : 'تم'}"></button>
    <div style="flex:1"><button type="button" class="bd" data-act="open"><div class="ti">${esc(t.title)}</div>${m.length ? `<div class="mt">${m.join('')}</div>` : ''}</button>${qa}</div></li>`;
}
const list = (items, o) => `<ul>${items.map(t => row(t, o)).join('')}</ul>`;
const sec = (title, items, o, cls) => items.length ? `<section><h3 class="${cls || ''}">${title} <span class="n">${items.length}</span></h3>${list(items, o)}</section>` : '';
const waitQA = t => `<div class="qa"><button type="button" class="chip" data-act="copyMsg">انسخ رسالة تذكير</button><button type="button" class="chip" data-act="nudged">تابعت، أجّل يومين</button></div>`;
const seg = (k, opts, val) => `<div class="seg" role="group" data-k="${k}">${opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === val}">${esc(l)}</button>`).join('')}</div>`;

/* ---------- الشاشات ---------- */
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
let framed = false; try { framed = window.top !== window; } catch (e) { framed = true; }

function vToday() {
  const Td = T(), L = S.tasks.filter(t => !t.done);
  const late = L.filter(t => t.date && t.date < Td).sort(sortT);
  const appts = L.filter(t => t.date === Td && t.kind === 'appt').sort(sortT);
  const due = L.filter(t => t.date === Td && t.kind !== 'appt').sort(sortT);
  const fups = L.filter(t => t.waitingOn && t.followUp && t.followUp <= Td && !(t.date && t.date <= Td)).sort((a, b) => a.followUp.localeCompare(b.followUp));
  const soon = L.filter(t => t.date && P.diff(t.date, Td) >= 1 && P.diff(t.date, Td) <= 2).sort(sortT);
  const hiNo = L.filter(t => !t.date && !t.waitingOn && t.priority === 'high').sort(sortT);
  const n = late.length + appts.length + due.length + fups.length;
  let h = `<div class="att${n ? '' : ' calm'}"><b>${n}</b><span>${n ? 'تحتاج انتباهك اليوم' + (late.length ? `<br>منها ${late.length} متأخرة` : '') : 'ما فيه شي مطلوب<br>منك اليوم'}</span></div>`;
  if (isIOS && !standalone && !framed && !S.settings.installHidden) h += `<div class="banner"><span>ثبّته على جوالك: زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».</span><button type="button" data-act="hideInstall">تم</button></div>`;
  const lb = S.settings.lastBackup;
  if (!framed && S.tasks.length >= 5 && (!lb || Date.now() - lb > 30 * 864e5)) h += `<div class="banner"><span>${lb ? 'مر شهر على آخر نسخة احتياطية.' : 'ما سويت نسخة احتياطية للحين.'}</span><button type="button" data-act="backup">صدّر نسخة</button></div>`;
  h += sec('متأخرة', late, null, 'late') + sec('مواعيد اليوم', appts, { noDate: true }) + sec('مطلوبة اليوم', due, { noDate: true }) +
    sec('تابع اليوم', fups, { noFup: true, qa: waitQA }) + sec('بكرة وبعده', soon) + sec('مهمة وبدون موعد', hiNo);
  if (!S.tasks.length) h += `<div class="empty"><b>أهلاً</b>اضغط «أضف» تحت واكتب أي مهمة أو موعد بكلامك العادي، ولو كذا وحدة مرة وحدة، كل وحدة في سطر.</div>`;
  else if (!n && !soon.length && !hiNo.length) h += `<div class="empty"><b>يومك فاضي</b>شوف «القادم» أو «الكل» لباقي المهام.</div>`;
  return h;
}

function vNext() {
  const Td = T(), L = S.tasks.filter(t => !t.done && keyDate(t) && keyDate(t) > Td);
  if (!L.length) return `<div class="empty"><b>ما فيه شي قادم</b>المهام اللي لها تاريخ بعد اليوم تطلع هنا.</div>`;
  const groups = new Map(), later = [];
  for (const t of L) { const k = keyDate(t); if (P.diff(k, Td) <= 14) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); } else later.push(t); }
  let h = '';
  for (const k of [...groups.keys()].sort()) {
    const items = groups.get(k).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || prank(a.priority) - prank(b.priority));
    const n = P.diff(k, Td);
    const head = (n === 1 ? 'بكرة · ' : '') + longDay(k);
    h += `<section><h3>${esc(head)} <span class="n">${esc(hijri(k))}</span></h3>${list(items, { noDate: true, noFup: true })}</section>`;
  }
  if (later.length) h += sec('لاحقاً', later.sort((a, b) => keyDate(a).localeCompare(keyDate(b))));
  return h;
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
  const lateQA = () => `<div class="qa"><button type="button" class="chip" data-act="toSun">انقلها للأحد</button><button type="button" class="chip" data-act="del">احذفها</button></div>`;
  let h = `<p class="small" style="margin:2px 0 8px">أسبوع ${esc(gfmt(ws, { day: 'numeric', month: 'long' }))} – ${esc(gfmt(we, { day: 'numeric', month: 'long' }))}</p>
    <div class="stats"><div class="stat"><b>${doneW.length}</b><span>أنجزت</span></div><div class="stat${late.length ? ' red' : ''}"><b>${late.length}</b><span>متأخرة</span></div><div class="stat"><b>${wait.length}</b><span>بانتظار</span></div><div class="stat"><b>${nextW.length}</b><span>قادمة</span></div></div>`;
  if (late.length) h += `<section><h3 class="late">متأخرة، قرّر فيها <span class="n">${late.length}</span></h3>${list(late, { qa: lateQA })}${late.length > 1 ? `<div class="qa"><button type="button" class="btn" data-act="allToSun">انقل كل المتأخر ليوم الأحد ${esc(gfmt(sun, { day: 'numeric', month: 'long' }))}</button></div>` : ''}</section>`;
  h += sec('بانتظار طرف آخر', wait, { qa: waitQA }) + sec('الأسبوع الجاي', nextW);
  if (doneW.length) h += `<section><details><summary>أنجزتها هذا الأسبوع (${doneW.length})</summary>${list(doneW)}</details></section>`;
  h += `<section><div class="box"><h4>تذكير المراجعة</h4><p>موعد متكرر في تقويمك كل خميس الساعة ${t12(S.settings.reviewTime)} يذكرك تفتح هذي الصفحة. تغيّر الوقت من الإعدادات.</p>${framed ? '<p style="margin:0">يشتغل بعد تثبيت التطبيق.</p>' : '<button type="button" class="btn pri full" data-act="calReview">أضف مراجعة الخميس للتقويم</button>'}</div></section>`;
  return h;
}

const VIEWS = { today: vToday, next: vNext, wait: vWait, all: vAll, review: vReview };
const TITLES = { today: 'اليوم', next: 'القادم', wait: 'بانتظار', all: 'الكل', review: 'المراجعة' };
let tab = location.hash.slice(1); if (!VIEWS[tab]) tab = 'today';

function render() {
  const Td = T();
  $('#h').textContent = TITLES[tab];
  $('#sub').textContent = tab === 'today' ? `${longDay(Td)} · ${hijri(Td, { year: 'numeric' })}` :
    tab === 'next' ? 'من بكرة وطالع' : tab === 'wait' ? 'اللي تنتظر منهم رد أو شي' : tab === 'all' ? 'بحث وفلترة' : 'مراجعة الأسبوع';
  $('#view').innerHTML = VIEWS[tab]();
  document.querySelectorAll('.tabs button').forEach(b => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const L = S.tasks.filter(t => !t.done);
  const nT = L.filter(t => (t.date && t.date <= Td) || (t.waitingOn && t.followUp && t.followUp <= Td)).length;
  const nW = L.filter(t => t.waitingOn && t.followUp && t.followUp <= Td).length;
  const d1 = $('#dotToday'), d2 = $('#dotWait');
  d1.textContent = nT; d1.classList.toggle('on', nT > 0);
  d2.textContent = nW; d2.classList.toggle('on', nW > 0);
  if (edId && !$('#edSheet').hidden) renderEd();
}
function go(t) { tab = t; try { history.replaceState(null, '', '#' + t); } catch (e) {} render(); window.scrollTo(0, 0); }
document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) go(b.dataset.tab); });
window.addEventListener('scroll', () => $('.top').classList.toggle('shadow', window.scrollY > 4), { passive: true });

/* ---------- الإجراءات ---------- */
function toggle(t) {
  const prev = { done: t.done, doneAt: t.doneAt };
  t.done = !t.done; t.doneAt = t.done ? Date.now() : null; t.updatedAt = Date.now();
  save(); render();
  toast(t.done ? 'تم ✓ ' + t.title.slice(0, 28) : 'رجعت مفتوحة', 'تراجع', () => { Object.assign(t, prev); save(); render(); });
}
function del(t) {
  const i = S.tasks.indexOf(t); if (i < 0) return;
  S.tasks.splice(i, 1); S.deleted[t.id] = Date.now(); save();
  if (edId === t.id) { edId = null; hide('#edSheet'); }
  render();
  toast('انحذفت: ' + t.title.slice(0, 28), 'تراجع', () => { delete S.deleted[t.id]; t.updatedAt = Date.now(); S.tasks.splice(Math.min(i, S.tasks.length), 0, t); save(); render(); });
}
function nudged(t) { t.followUp = P.addWork(T(), 2); t.nudges = (t.nudges || 0) + 1; t.updatedAt = Date.now(); save(); render(); toast('المتابعة الجاية ' + rel(t.followUp)); }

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
function copy(text) {
  let done = false;
  try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => toast('نسخت الرسالة، الصقها في الواتساب أو الإيميل'), () => fallback()); done = true; } } catch (e) {}
  if (!done) fallback();
  function fallback() {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, 99999);
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove();
    toast(ok ? 'نسخت الرسالة، الصقها في الواتساب أو الإيميل' : 'ما قدرت أنسخ تلقائياً');
  }
}

$('#view').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, li = b.closest('li[data-id]'), t = li ? get(li.dataset.id) : null;
  if (act === 'toggle' && t) return toggle(t);
  if (act === 'open' && t) return openEd(t.id);
  if (act === 'copyMsg' && t) return copy(msgFor(t));
  if (act === 'nudged' && t) return nudged(t);
  if (act === 'del' && t) return del(t);
  if (act === 'toSun' && t) { const prev = t.date; t.date = P.nextDow(T(), 0); t.cal = false; save(); render(); return toast('انتقلت للأحد', 'تراجع', () => { t.date = prev; save(); render(); }); }
  if (act === 'allToSun') {
    const Td = T(), sun = P.nextDow(Td, 0), late = S.tasks.filter(x => !x.done && x.date && x.date < Td), prev = late.map(x => [x, x.date]);
    late.forEach(x => { x.date = sun; x.cal = false; }); save(); render();
    return toast(`انتقلت ${late.length} للأحد`, 'تراجع', () => { prev.forEach(([x, d]) => x.date = d); save(); render(); });
  }
  if (act === 'hideInstall') { S.settings.installHidden = true; save(); return render(); }
  if (act === 'backup') return exportBackup();
  if (act === 'calReview') return calReview();
});
$('#view').addEventListener('input', e => { if (e.target.id === 'q') { fQ = e.target.value; $('#allList').innerHTML = allList(); } });
$('#view').addEventListener('click', e => {
  const b = e.target.closest('.chips button'); if (!b) return;
  const f = b.parentElement.dataset.f; if (f === 'cat') fCat = b.dataset.v; else fScope = b.dataset.v;
  b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  $('#allList').innerHTML = allList();
});

/* ---------- الأوراق ---------- */
function show(sel) { const el = $(sel); el.hidden = false; document.body.style.overflow = 'hidden'; }
function hide(sel) { $(sel).hidden = true; if ([...document.querySelectorAll('.sheet')].every(s => s.hidden)) document.body.style.overflow = ''; }
document.querySelectorAll('.sheet').forEach(sh => sh.addEventListener('click', e => {
  if (e.target === sh || e.target.closest('[data-close]')) { if (sh.id === 'cfm') return; hide('#' + sh.id); if (sh.id === 'edSheet') edId = null; }
}));
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const open = [...document.querySelectorAll('.sheet')].filter(s => !s.hidden).pop(); if (open && open.id !== 'cfm') { hide('#' + open.id); if (open.id === 'edSheet') edId = null; } });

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

/* ---------- الإضافة ---------- */
let addOv = {};
function parsedAdd() {
  const items = P.parse($('#addIn').value, { defaultCat: S.settings.lastCat, extraWork: workWords() });
  if (items.length === 1) Object.assign(items[0], addOv);
  return items;
}
function openAdd() { $('#addIn').value = ''; addOv = {}; renderPrev(); show('#addSheet'); setTimeout(() => $('#addIn').focus(), 80); }
$('#addBtn').addEventListener('click', openAdd);
$('#addIn').addEventListener('input', () => { if (!$('#addIn').value.trim()) addOv = {}; renderPrev(); });
function tagsOf(it) {
  const g = [];
  g.push(`<span class="tag">${it.kind === 'appt' ? 'موعد' : 'مهمة'}</span>`);
  if (it.date) g.push(`<span class="tag">${esc(longDay(it.date))}</span>`);
  if (it.time) g.push(`<span class="tag">${t12(it.time)}</span>`);
  if (it.priority === 'high') g.push('<span class="tag hi">مهم</span>'); else if (it.priority === 'low') g.push('<span class="tag">غير مستعجل</span>');
  g.push(`<span class="tag">${esc(it.cat)}</span>`);
  if (it.waitingOn) g.push(`<span class="tag">بانتظار: ${esc(it.waitingOn)}</span>`);
  return `<div class="tags">${g.join('')}</div>`;
}
function renderPrev() {
  const items = parsedAdd(), box = $('#addPrev');
  $('#addSave').disabled = !items.length;
  if (!items.length) { box.innerHTML = ''; return; }
  if (items.length > 1) { box.innerHTML = `<p class="small">${items.length} مهام. تقدر تعدّل أي وحدة بعد الحفظ.</p>` + items.map(it => `<div class="pv"><div class="ti">${esc(it.title)}</div>${tagsOf(it)}</div>`).join(''); return; }
  const it = items[0];
  box.innerHTML = `<div class="pv"><p class="small" style="margin:0 0 2px">بتنحفظ كذا:</p><div class="ti">${esc(it.title)}</div>
    <div class="f">${seg('kind', [['task', 'مهمة'], ['appt', 'موعد']], it.kind)}</div>
    <div class="two"><div class="f"><label for="pD">التاريخ</label><input type="date" class="in" id="pD" data-k="date" value="${it.date || ''}"></div>
    <div class="f"><label for="pT">الوقت</label><input type="time" class="in" id="pT" data-k="time" value="${it.time || ''}"></div></div>
    ${it.date ? `<p class="small" style="margin:-8px 0 12px">${esc(longDay(it.date))}${it.time ? ' · ' + t12(it.time) : ''} · ${esc(hijri(it.date))}</p>` : ''}
    <div class="f"><span class="lb">الأهمية</span>${seg('priority', [['high', 'عالية'], ['med', 'عادية'], ['low', 'منخفضة']], it.priority)}</div>
    <div class="f"><span class="lb">المجال</span>${seg('cat', CATS.map(c => [c, c]), it.cat)}</div>
    <div class="f" style="margin:0"><label for="pW">بانتظار مين؟</label><input class="in" id="pW" data-k="waitingOn" value="${esc(it.waitingOn || '')}" placeholder="اتركه فاضي إذا ما تنتظر أحد"></div></div>`;
}
$('#addPrev').addEventListener('click', e => { const b = e.target.closest('.seg button'); if (!b) return; addOv[b.parentElement.dataset.k] = b.dataset.v; renderPrev(); });
$('#addPrev').addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return; addOv[k] = e.target.value.trim() || null; renderPrev(); });
$('#addSave').addEventListener('click', () => {
  const items = parsedAdd(); if (!items.length) return;
  const now = Date.now(), Td = T(), added = [];
  items.forEach((it, i) => {
    const t = { id: uid(), title: it.title, kind: it.kind === 'appt' ? 'appt' : 'task', date: it.date || null, time: it.time || null, dur: 60,
      followUp: it.waitingOn ? (it.followUp || P.addWork(Td, 2)) : null, priority: ['high', 'med', 'low'].includes(it.priority) ? it.priority : 'med',
      cat: CATS.includes(it.cat) ? it.cat : S.settings.lastCat, waitingOn: it.waitingOn || null, followUpTime: null, notes: '', steps: [],
      done: false, doneAt: null, createdAt: now + i, updatedAt: now, cal: false, nudges: 0 };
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
function openEd(id) { edId = id; renderEd(); show('#edSheet'); $('#edSheet .panel').scrollTop = 0; }
function renderEd() {
  const t = get(edId); if (!t) { hide('#edSheet'); return; }
  const steps = (t.steps || []).map(s => `<li class="${s.done ? 'done' : ''}" data-step="${esc(s.id)}"><button type="button" class="ck" data-act="stepToggle" aria-label="${s.done ? 'رجّعها' : 'تم'}" style="${s.done ? 'background:var(--ink);border-color:var(--ink)' : ''}"></button><span>${esc(s.t)}</span><button type="button" class="x" data-act="stepDel" aria-label="حذف الخطوة">×</button></li>`).join('');
  $('#edBody').innerHTML = `
    <div class="f"><label for="eTi">المهمة</label><textarea class="in" id="eTi" data-k="title" rows="2">${esc(t.title)}</textarea></div>
    <div class="f"><span class="lb">النوع</span>${seg('kind', [['task', 'مهمة'], ['appt', 'موعد']], t.kind)}</div>
    <div class="two"><div class="f"><label for="eD">التاريخ</label><input type="date" class="in" id="eD" data-k="date" value="${t.date || ''}"></div>
      <div class="f"><label for="eT">الوقت</label><input type="time" class="in" id="eT" data-k="time" value="${t.time || ''}"></div></div>
    ${t.date ? `<p class="small" style="margin:-8px 0 12px">${esc(longDay(t.date))} · ${esc(hijri(t.date, { year: 'numeric' }))}</p>` : ''}
    ${t.time ? `<div class="f"><label for="eDur">المدة</label><select class="in" id="eDur" data-k="dur">${durs.map(([v, l]) => `<option value="${v}"${(t.dur || 60) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
    <div class="f"><span class="lb">الأهمية</span>${seg('priority', [['high', 'عالية'], ['med', 'عادية'], ['low', 'منخفضة']], t.priority)}</div>
    <div class="f"><span class="lb">المجال</span>${seg('cat', CATS.map(c => [c, c]), t.cat)}</div>
    <div class="f"><label for="eW">بانتظار مين؟</label><input class="in" id="eW" data-k="waitingOn" value="${esc(t.waitingOn || '')}" placeholder="اتركه فاضي إذا ما تنتظر أحد"></div>
    ${t.waitingOn ? `<div class="f"><label for="eF">أتابعها يوم</label><input type="date" class="in" id="eF" data-k="followUp" value="${t.followUp || ''}"></div>
      <div class="row2" style="margin:-4px 0 14px"><button type="button" class="btn" data-act="copyMsg">انسخ رسالة تذكير</button><button type="button" class="btn" data-act="nudged">تابعت، أجّل يومين</button></div>` : ''}
    <div class="f"><span class="lb">الخطوات</span>${steps ? `<ul class="steps">${steps}</ul>` : ''}
      <div class="addStep"><input class="in" id="stepIn" placeholder="أضف خطوة" enterkeyhint="done"><button type="button" class="btn" data-act="stepAdd">أضف</button></div></div>
    <div class="f"><label for="eN">ملاحظات</label><textarea class="in" id="eN" data-k="notes" rows="3">${esc(t.notes || '')}</textarea></div>
    ${calBox(t)}
    <div class="row2"><button type="button" class="btn ${t.done ? '' : 'pri'}" data-act="toggle">${t.done ? 'رجّعها مفتوحة' : 'تم ✓'}</button><button type="button" class="btn danger" data-act="del">حذف</button></div>`;
}
function calTarget(t) { return t.date ? { date: t.date, time: t.time, fup: false } : (t.waitingOn && t.followUp ? { date: t.followUp, time: t.followUpTime || null, fup: true } : null); }
function calBox(t) {
  const c = calTarget(t);
  if (c && framed) return `<div class="box"><h4>التقويم</h4><p style="margin:0">زر «أضف للتقويم» يشتغل بعد ما تثبّت التطبيق على جوالك. هذي معاينة بس.</p></div>`;
  if (!c) return `<div class="box"><h4>التقويم</h4><p style="margin:0">حدد تاريخ عشان تقدر تضيفها لتقويم الآيفون وينبهك.</p></div>`;
  const opts = c.time ? [['0', 'وقت الموعد'], ['15', 'قبل 15 دقيقة'], ['60', 'قبل ساعة'], ['1440', 'قبل يوم']]
    : [['day', `يومها الساعة ${t12(S.settings.remTime)}`], ['before', `قبلها بيوم الساعة ${t12(S.settings.remTime)}`]];
  const def = c.time ? (t.kind === 'appt' ? '15' : '0') : 'day';
  const tk = c.fup ? 'followUpTime' : 'time';
  return `<div class="box"><h4>${c.fup ? 'تذكير المتابعة في التقويم' : 'التقويم'}</h4>
    <p>${t.cal ? 'أضفتها للتقويم قبل. إذا غيّرت الموعد، أضفها مرة ثانية واحذف القديمة من التقويم.' : (c.fup ? `ينضاف تذكير يوم ${esc(rel(c.date))} تتابع فيه مع ${esc(t.waitingOn)}.` : 'أضفها لتقويم الآيفون عشان ينبهك في وقتها.')}</p>
    <div class="f">${seg('calMode', [['allday', 'كامل اليوم'], ['timed', 'بوقت']], c.time ? 'timed' : 'allday')}</div>
    ${c.time ? (() => { const tf = `<div class="f"><label for="calT">الوقت</label><input type="time" class="in" id="calT" data-k="${tk}" value="${c.time}"></div>`;
      return c.fup ? tf : `<div class="two">${tf}<div class="f"><label for="calDur">المدة</label><select class="in" id="calDur" data-k="dur">${durs.map(([v, l]) => `<option value="${v}"${(t.dur || 60) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>`; })() : ''}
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
    if (sb.dataset.v === 'timed' && !t[f]) upd(t, { [f]: S.settings.remTime, cal: false });
    else if (sb.dataset.v === 'allday' && t[f]) upd(t, { [f]: null, cal: false });
    render(); return;
  }
  if (sb) { const k = sb.parentElement.dataset.k; upd(t, { [k]: sb.dataset.v }); if (k === 'cat') { setSetting('lastCat', sb.dataset.v); } render(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'toggle') { toggle(t); hide('#edSheet'); edId = null; return; }
  if (act === 'del') { confirmBox('تحذف «' + t.title.slice(0, 40) + '»؟', 'احذف').then(ok => { if (ok) del(t); }); return; }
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
  if (k === 'title') { if (!v) { e.target.value = t.title; return; } upd(t, { title: v }); render(); return; }
  if (k === 'dur') { upd(t, { dur: +v || 60 }); render(); return; }
  if (k === 'notes') { upd(t, { notes: v }); return; }
  if (k === 'waitingOn') { upd(t, v ? { waitingOn: v, followUp: t.followUp || P.addWork(T(), 2) } : { waitingOn: null, followUp: null, followUpTime: null }); render(); return; }
  if (k === 'followUp' && !v) { upd(t, { followUp: null, followUpTime: null, cal: false }); render(); return; }
  if (k === 'date' || k === 'time' || k === 'followUp' || k === 'followUpTime') { upd(t, { [k]: v || null, cal: false }); render(); }
});

/* ---------- التقويم ---------- */
const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  const enc = new TextEncoder(); let out = '', cur = '', n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 73) { out += cur + '\r\n '; cur = ''; n = 1; } cur += ch; n += b; }
  return out + cur;
}
const stamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function buildICS(ev) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mahami//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', 'UID:' + ev.uid, 'DTSTAMP:' + stamp(new Date())];
  if (ev.time) { const s = new Date(ev.date + 'T' + ev.time + ':00+03:00'); L.push('DTSTART:' + stamp(s), 'DTEND:' + stamp(new Date(s.getTime() + (ev.dur || 60) * 60000))); }
  else L.push('DTSTART;VALUE=DATE:' + ev.date.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + P.addDays(ev.date, 1).replace(/-/g, ''));
  if (ev.rrule) L.push('RRULE:' + ev.rrule);
  L.push('SUMMARY:' + icsEsc(ev.title));
  if (ev.desc) L.push('DESCRIPTION:' + icsEsc(ev.desc));
  L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(ev.title), 'TRIGGER:' + ev.trigger, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR');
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
function remParts() { const [h, m] = S.settings.remTime.split(':').map(Number); return { h, m, min: h * 60 + m }; }
function addToCal(t, alert, viaShare) {
  const c = calTarget(t); if (!c) return;
  let trigger;
  if (c.time) trigger = alert === '0' ? 'PT0S' : '-PT' + (+alert || 15) + 'M';
  else { const r = remParts(); trigger = alert === 'before' ? '-PT' + (1440 - r.min) + 'M' : 'PT' + r.h + 'H' + r.m + 'M'; }
  const desc = [t.waitingOn ? 'بانتظار: ' + t.waitingOn : '', t.notes || '', (t.steps || []).filter(s => !s.done).map(s => '• ' + s.t).join('\n'), 'من تطبيق مهامي'].filter(Boolean).join('\n');
  const ics = buildICS({ uid: t.id + (c.fup ? '-fup' : '') + '@mahami', title: (c.fup ? 'متابعة مع ' + t.waitingOn + ': ' : '') + t.title, desc, date: c.date, time: c.time, dur: c.fup ? 15 : (t.dur || 60), trigger });
  upd(t, { cal: true }); renderEd(); render();
  if (viaShare) shareICS(ics, 'mahami-' + t.id); else openICS(ics, 'mahami-' + t.id);
  toast('اضغط «إضافة» في نافذة التقويم');
}
function calReview() {
  const ics = buildICS({ uid: 'weekly-review@mahami', title: 'مراجعة الأسبوع — مهامي', desc: 'افتح تطبيق مهامي ← المراجعة', date: P.nextDow(T(), 4, true), time: S.settings.reviewTime, dur: 30, rrule: 'FREQ=WEEKLY;BYDAY=TH', trigger: 'PT0S' });
  openICS(ics, 'mahami-review'); toast('اضغط «إضافة» في نافذة التقويم');
}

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
  if (k && /^\d{2}:\d{2}$/.test(e.target.value)) { setSetting(k, e.target.value); render(); }
});
$('#setBody').addEventListener('click', e => {
  const sb = e.target.closest('.seg button'); if (sb) { setSetting('lastCat', sb.dataset.v); renderSet(); return; }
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
render();
if (Sync) Sync.start();
let lastDay = T();
const tick = () => { if (T() !== lastDay && [...document.querySelectorAll('.sheet')].every(s => s.hidden)) { lastDay = T(); render(); } };
setInterval(tick, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastDay = ''; tick(); } });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) { navigator.serviceWorker.register('sw.js').catch(() => {}); }
})();
