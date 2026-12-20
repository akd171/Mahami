/* مهامي — المزامنة بين الأجهزة عبر Firebase (بدون مكتبات خارجية، REST فقط).
   كل مستخدم يقرأ ويكتب مستنده الخاص users/{uid} فقط، والقواعد في Firebase تضمن ذلك. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MahamiSync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

/* إعدادات مشروع Firebase. هذي معلومات عامة بطبيعتها، والحماية من قواعد Firestore. */
const CFG = { apiKey: 'AIzaSyAcgiFBcOtRKMqauwBm__guSHxQ_us3Ufc', projectId: 'mahami-b91d0' };
const AUTH_KEY = 'mahami.auth';
const DAY = 864e5, TOMB_KEEP = 60 * DAY;
const SYNC_SETTINGS = ['remTime', 'reviewTime', 'lastCat', 'workWords', 'dayStart', 'dayEnd', 'workStart', 'workEnd', 'workDays', 'prayerMin', 'breakMin', 'city', 'planToCal'];

/* ---------- الدمج (دالة نقية، تنختبر لحالها) ---------- */
function pickSettings(s) { const o = {}; for (const k of SYNC_SETTINGS) if (s && s[k] !== undefined) o[k] = s[k]; return o; }

/* a = المحلي، b = البعيد. الأحدث تعديلاً يفوز، والحذف يفوز إذا كان أحدث من آخر تعديل. */
function merge(a, b, now) {
  now = now || Date.now(); a = a || {}; b = b || {};
  const tomb = {};
  for (const src of [a.deleted || {}, b.deleted || {}]) for (const id in src) tomb[id] = Math.max(tomb[id] || 0, Number(src[id]) || 0);
  const byId = new Map(), order = [];
  for (const list of [a.tasks || [], b.tasks || []]) for (const t of list) {
    if (!t || typeof t.id !== 'string') continue;
    const cur = byId.get(t.id);
    if (!cur) { byId.set(t.id, t); order.push(t.id); }
    else if ((t.updatedAt || 0) > (cur.updatedAt || 0)) byId.set(t.id, t);
  }
  const tasks = [];
  for (const id of order) {
    const t = byId.get(id);
    if (tomb[id] !== undefined && tomb[id] >= (t.updatedAt || 0)) continue;
    tasks.push(t); delete tomb[id];
  }
  for (const id in tomb) if (now - tomb[id] > TOMB_KEEP) delete tomb[id];
  const aw = (a.settingsAt || 0) >= (b.settingsAt || 0);
  return { tasks, deleted: tomb, settings: pickSettings(aw ? a.settings : b.settings), settingsAt: aw ? (a.settingsAt || 0) : (b.settingsAt || 0) };
}

function stable(x) {
  if (Array.isArray(x)) return '[' + x.map(stable).join(',') + ']';
  if (x && typeof x === 'object') return '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + stable(x[k])).join(',') + '}';
  return JSON.stringify(x === undefined ? null : x);
}
function canon(s) {
  s = s || {};
  return stable({ tasks: (s.tasks || []).slice().sort((p, q) => p.id < q.id ? -1 : 1), deleted: s.deleted || {}, settings: pickSettings(s.settings), settingsAt: s.settingsAt || 0 });
}

/* ---------- العميل ---------- */
function create(opts) {
  const store = opts.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const doFetch = opts.fetch || (typeof fetch !== 'undefined' ? fetch.bind(self) : null);
  let auth = null; try { auth = JSON.parse(store.getItem(AUTH_KEY)); } catch (e) {}
  if (!auth || !auth.refreshToken || !auth.uid) auth = null;
  let idToken = null, exp = 0, busy = false, again = false, timer = null;
  const st = { last: null, err: null, syncing: false };
  const emit = () => { try { opts.onStatus && opts.onStatus(status()); } catch (e) {} };
  const fail = (code, msg) => { const e = new Error(msg || code); e.code = code; return e; };

  async function jfetch(url, init) {
    const c = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const to = c ? setTimeout(() => c.abort(), 15000) : null;
    try {
      const r = await doFetch(url, Object.assign(c ? { signal: c.signal } : {}, init));
      let j = null; try { j = await r.json(); } catch (e) {}
      return { ok: r.ok, status: r.status, json: j };
    } catch (e) { throw fail('NET', 'no network'); }
    finally { if (to) clearTimeout(to); }
  }

  const AUTH_MSG = {
    EMAIL_NOT_FOUND: 'الإيميل أو كلمة المرور غلط', INVALID_PASSWORD: 'الإيميل أو كلمة المرور غلط', INVALID_LOGIN_CREDENTIALS: 'الإيميل أو كلمة المرور غلط',
    INVALID_EMAIL: 'صيغة الإيميل غير صحيحة', MISSING_PASSWORD: 'اكتب كلمة المرور', USER_DISABLED: 'هذا الحساب موقوف',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'محاولات كثيرة، جرّب بعد شوي', OPERATION_NOT_ALLOWED: 'الدخول بالإيميل مو مفعّل في Firebase'
  };

  async function signIn(email, password) {
    const r = await jfetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + CFG.apiKey, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: String(email).trim(), password: String(password), returnSecureToken: true })
    });
    if (!r.ok) {
      const m = String((r.json && r.json.error && r.json.error.message) || '').split(' ')[0];
      throw fail('LOGIN', AUTH_MSG[m] || 'ما قدرت أدخل (' + (m || r.status) + ')');
    }
    const j = r.json;
    auth = { email: j.email, uid: j.localId, refreshToken: j.refreshToken };
    try { store.setItem(AUTH_KEY, JSON.stringify(auth)); } catch (e) {}
    idToken = j.idToken; exp = Date.now() + (Number(j.expiresIn) - 120) * 1000;
    st.err = null; emit();
    return auth;
  }

  function signOut() {
    auth = null; idToken = null; exp = 0; st.last = null; st.err = null;
    try { store.removeItem(AUTH_KEY); } catch (e) {}
    emit();
  }

  async function token() {
    if (idToken && Date.now() < exp) return idToken;
    const r = await jfetch('https://securetoken.googleapis.com/v1/token?key=' + CFG.apiKey, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(auth.refreshToken)
    });
    if (!r.ok) {
      if (r.status === 400 || r.status === 401) throw fail('AUTH', 'session expired');
      throw fail('NET', 'token ' + r.status);
    }
    idToken = r.json.id_token; exp = Date.now() + (Number(r.json.expires_in) - 120) * 1000;
    if (r.json.refresh_token && r.json.refresh_token !== auth.refreshToken) {
      auth.refreshToken = r.json.refresh_token; try { store.setItem(AUTH_KEY, JSON.stringify(auth)); } catch (e) {}
    }
    return idToken;
  }

  const docUrl = () => 'https://firestore.googleapis.com/v1/projects/' + CFG.projectId + '/databases/(default)/documents/users/' + encodeURIComponent(auth.uid);

  async function pull(tk) {
    const r = await jfetch(docUrl(), { headers: { Authorization: 'Bearer ' + tk } });
    if (r.status === 404) return { state: null, updateTime: null };
    if (r.status === 401) throw fail('AUTH', 'unauthorized');
    if (r.status === 403) throw fail('RULES', 'forbidden');
    if (!r.ok) throw fail('SERVER', 'pull ' + r.status);
    let state = null;
    try { const s = r.json.fields && r.json.fields.data && r.json.fields.data.stringValue; if (s) state = JSON.parse(s); } catch (e) { throw fail('SERVER', 'bad data'); }
    return { state, updateTime: r.json.updateTime };
  }

  /* يرجّع false إذا تعارض مع كتابة من جهاز ثاني (نعيد الدورة) */
  async function push(tk, state, updateTime) {
    const q = 'updateMask.fieldPaths=data&updateMask.fieldPaths=updatedAt&' + (updateTime ? 'currentDocument.updateTime=' + encodeURIComponent(updateTime) : 'currentDocument.exists=false');
    const body = { fields: {
      data: { stringValue: JSON.stringify({ v: 1, tasks: state.tasks, deleted: state.deleted, settings: pickSettings(state.settings), settingsAt: state.settingsAt || 0 }) },
      updatedAt: { integerValue: String(Date.now()) } } };
    const r = await jfetch(docUrl() + '?' + q, { method: 'PATCH', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) return true;
    const es = r.json && r.json.error && r.json.error.status;
    if (r.status === 409 || es === 'ABORTED' || es === 'FAILED_PRECONDITION' || es === 'ALREADY_EXISTS') return false;
    if (r.status === 401) throw fail('AUTH', 'unauthorized');
    if (r.status === 403) throw fail('RULES', 'forbidden');
    throw fail('SERVER', 'push ' + r.status);
  }

  async function sync() {
    if (!auth) return;
    if (busy) { again = true; return; }
    busy = true; st.syncing = true; emit();
    try {
      let done = false;
      for (let i = 0; i < 4 && !done; i++) {
        const tk = await token();
        const r = await pull(tk);
        const local = opts.getState();
        const merged = merge(local, r.state);
        if (canon(merged) !== canon(local)) opts.applyState(merged);
        if (!r.state || canon(merged) !== canon(r.state)) { if (!(await push(tk, merged, r.updateTime))) continue; }
        done = true;
      }
      if (!done) throw fail('CONFLICT', 'conflict');
      st.last = Date.now(); st.err = null;
    } catch (e) {
      st.err = e.code || 'NET';
      if (e.code === 'AUTH') { signOut(); st.err = 'AUTH'; }
    } finally {
      busy = false; st.syncing = false; emit();
      if (again) { again = false; schedule(500); }
    }
  }

  function schedule(ms) { if (!auth) return; clearTimeout(timer); timer = setTimeout(sync, ms == null ? 1500 : ms); }

  function status() { return { signedIn: !!auth, email: auth && auth.email, last: st.last, err: st.err, syncing: st.syncing }; }

  function start() {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(200); });
    if (typeof window !== 'undefined') window.addEventListener('online', () => schedule(500));
    setInterval(() => { if (auth && !document.hidden) sync(); }, 60000);
    schedule(100);
  }

  return { signIn, signOut, sync, schedule, status, start, pull, token };
}

return { create, merge, canon, pickSettings, SYNC_SETTINGS };
});
