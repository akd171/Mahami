/* مهامي — محلل نصوص المهام بالعربي (بدون ذكاء اصطناعي)
   يفهم: التاريخ، الوقت، الأهمية، بانتظار مين، المجال، ونوع البند (مهمة أو موعد). */
(function (root) {
  'use strict';

  // ---------- تواريخ ----------
  const TZ = 'Asia/Riyadh';
  const isoOf = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const toD = s => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => { const d = toD(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dow = s => toD(s).getUTCDay(); // 0 الأحد .. 6 السبت
  const diff = (a, b) => Math.round((toD(a) - toD(b)) / 864e5);
  const isWeekend = s => { const w = dow(s); return w === 5 || w === 6; };
  const addWork = (s, n) => { let d = s; while (n > 0) { d = addDays(d, 1); if (!isWeekend(d)) n--; } return d; };
  const nextDow = (from, w, allowToday) => { const k = (w - dow(from) + 7) % 7; return addDays(from, k === 0 && !allowToday ? 7 : k); };
  const thisThursday = t => (dow(t) === 5 || dow(t) === 6) ? nextDow(t, 4) : nextDow(t, 4, true);
  const endOfMonth = t => { const d = toD(t); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10); };
  const ymd = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return (x.getUTCMonth() === m - 1 && x.getUTCDate() === d) ? x.toISOString().slice(0, 10) : null; };
  const nowHM = now => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);

  // ---------- التاريخ الهجري (أم القرى، من Intl) ----------
  let hFmt = null;
  function hOf(s) {
    hFmt = hFmt || new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
    const o = {}; hFmt.formatToParts(toD(s)).forEach(x => { o[x.type] = parseInt(x.value, 10); });
    return { y: o.year, m: o.month, d: o.day };
  }
  // أول يوم في الشهر الهجري بالميلادي
  function hFirst(y, m) {
    let g = addDays('1979-11-20', Math.round(((y - 1400) * 12 + (m - 1)) * 29.530588) + 14);
    for (let i = 0; i < 6; i++) { const h = hOf(g), k = (y - h.y) * 12 + (m - h.m); if (!k) return addDays(g, 1 - h.d); g = addDays(g, Math.round(k * 29.53)); }
    return null;
  }
  // d رقم اليوم أو 'last'. null إذا اليوم مو موجود في الشهر
  function hijriToIso(y, m, d) {
    if (y < 1300 || y > 1600 || m < 1 || m > 12) return null;
    const a = hFirst(y, m), z = a && hFirst(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1); if (!z) return null;
    const len = diff(z, a); if (d === 'last') return addDays(z, -1);
    return d >= 1 && d <= len ? addDays(a, d - 1) : null;
  }
  function resolveHijri(d, m, y, T) {
    if (y) return hijriToIso(y, m, d);
    const ty = hOf(T).y, s = hijriToIso(ty, m, d) || hijriToIso(ty, m, 'last');
    return hijriToIso(s && diff(s, T) < -30 ? ty + 1 : ty, m, d);
  }

  // ---------- التكرار ----------
  // القاعدة: { every: 'day'|'week'|'month'|'year', n, days, dom }، ومنها { from, cur } بالتواريخ
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m من 1 إلى 12
  const parts = s => s.split('-').map(Number);
  const mkIso = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  function monthOcc(r, i) { // الموعد رقم i من شهر البداية
    const [y, m, d] = parts(r.from), k = m - 1 + i * r.n, yy = y + Math.floor(k / 12), mm = k % 12 + 1, L = lastDay(yy, mm), dom = r.dom || d;
    return mkIso(yy, mm, dom === 'last' ? L : Math.min(dom, L));
  }
  function yearOcc(r, i) { const [y, m, d] = parts(r.from), yy = y + i * r.n; return mkIso(yy, m, Math.min(r.dom && r.dom !== 'last' ? r.dom : d, lastDay(yy, m))); }
  // أول موعد في d أو بعده
  function occFrom(r, d) {
    if (d <= r.from) return r.from;
    if (r.every === 'day') return addDays(r.from, Math.ceil(diff(d, r.from) / r.n) * r.n);
    if (r.every === 'week') {
      const w0 = addDays(r.from, -dow(r.from)), days = r.days && r.days.length ? r.days : [dow(r.from)];
      for (let x = d, i = 0; i < 7 * r.n + 7; i++, x = addDays(x, 1)) if (Math.floor(diff(x, w0) / 7) % r.n === 0 && days.includes(dow(x))) return x;
      return null;
    }
    const [y, m] = parts(r.from), [y2, m2] = parts(d), f = r.every === 'month' ? monthOcc : yearOcc;
    let i = Math.max(0, Math.floor((r.every === 'month' ? (y2 - y) * 12 + m2 - m : y2 - y) / r.n));
    while (f(r, i) < d) i++;
    return f(r, i);
  }
  const nextOcc = (r, d) => occFrom(r, addDays(d, 1));
  // قاعدة + تاريخ بداية ← قاعدة كاملة، وأول موعد في البداية أو بعدها
  function mkRep(rule, start) {
    const r = { every: rule.every, n: rule.n || 1, days: null, dom: null, from: start, cur: start, time: null, missed: 0 };
    if (r.every === 'week') { r.days = (rule.days && rule.days.length ? rule.days.slice() : [dow(start)]).sort(); for (let i = 0; i < 7 && !r.days.includes(dow(r.from)); i++) r.from = addDays(r.from, 1); }
    if (r.every === 'month') { r.dom = rule.dom || parts(start)[2]; if (monthOcc(r, 0) < start) r.from = monthOcc({ from: start, n: 1, dom: r.dom }, 1); else r.from = monthOcc(r, 0); }
    if (r.every === 'year') r.dom = parts(start)[2];
    r.cur = r.from; return r;
  }
  // آخر موعد وصل (اليوم أو قبله) بعد cur، وعدد المواعيد بينهم
  function rollTo(r, T) {
    let last = r.cur, k = 0;
    for (let x = nextOcc(r, r.cur); x && x <= T && k < 5000; x = nextOcc(r, x)) { last = x; k++; }
    return { last, k };
  }
  function rrule(r) {
    const iv = r.n > 1 ? ';INTERVAL=' + r.n : '', by = d => d === 'last' || d > 28 ? ';BYMONTHDAY=' + [28, 29, 30, 31].filter(x => d === 'last' || x <= d).join(',') + ';BYSETPOS=-1' : ';BYMONTHDAY=' + d;
    if (r.every === 'day') return 'FREQ=DAILY' + iv;
    if (r.every === 'week') return 'FREQ=WEEKLY' + iv + ';WKST=SU;BYDAY=' + r.days.map(d => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',');
    if (r.every === 'month') return 'FREQ=MONTHLY' + iv + by(r.dom);
    const m = parts(r.from)[1]; return 'FREQ=YEARLY' + iv + ';BYMONTH=' + m + (m === 2 && r.dom === 29 ? by(29) : ';BYMONTHDAY=' + r.dom);
  }

  // ---------- الوقت بالصلاة ----------
  // p: { k, op, min }، pr: دقايق الأذان { fajr… } أو null، pm: مدة الصلاة ← "HH:MM" أو null
  function prayTime(p, pr, pm) {
    if (!p || !pr) return null;
    const a = pr[p.k === 'jumuah' ? 'dhuhr' : p.k]; if (a == null) return null;
    let x = p.op === 'before' ? (p.min != null ? a - p.min : Math.floor((a - 30) / 5) * 5)
      : p.min != null ? a + p.min : p.k === 'jumuah' ? a + 60 : Math.ceil((a + (Number(pm) || 0)) / 5) * 5;
    x = Math.max(0, Math.min(1435, x));
    return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
  }

  // ---------- تطبيع النص مع خريطة المواقع ----------
  const DIAC = /[ً-ْـٰ]/;
  function normalize(src) {
    let out = '', map = [];
    for (let i = 0; i < src.length; i++) {
      let c = src[i];
      if (DIAC.test(c)) continue;
      const code = c.charCodeAt(0);
      if (code >= 0x660 && code <= 0x669) c = String(code - 0x660);
      else if (code >= 0x6F0 && code <= 0x6F9) c = String(code - 0x6F0);
      else if ('إأآٱ'.includes(c)) c = 'ا';
      else if (c === 'ى') c = 'ي';
      else if (c === 'ة') c = 'ه';
      else if (c === '؟') c = '?';
      else c = c.toLowerCase();
      out += c; map.push(i);
    }
    map.push(src.length);
    return { n: out, map };
  }

  const SEP = '[\\s،,.؛;:!?()\\[\\]"«»\\-–—/]';
  const re = core => new RegExp('(^|' + SEP + ')(' + core + ')(?=' + SEP + '|$)', 'g');

  // ---------- قوائم الكلمات ----------
  const DAYS = [
    ['احد'], ['اثنين', 'اتنين', 'ثنين'], ['ثلاثاء', 'ثلاثا', 'ثلوث'], ['اربعاء', 'اربعا', 'ربوع'],
    ['خميس'], ['جمعه'], ['سبت']
  ];
  const MONTHS = [['يناير'], ['فبراير', 'فبرير'], ['مارس'], ['ابريل', 'ابريل'], ['مايو', 'ماي'], ['يونيو', 'يونيه'],
    ['يوليو', 'يوليه'], ['اغسطس'], ['سبتمبر'], ['اكتوبر'], ['نوفمبر'], ['ديسمبر', 'دسمبر']];
  // الأشهر الهجرية بعد التطبيع
  const HMON = ['محرم', 'صفر', 'ربيع\\s+(?:ال)?اول', 'ربيع\\s+(?:ال)?(?:ثاني|اخر)', 'جماد[يه]?\\s+(?:ال)?اول[يه]?', 'جماد[يه]?\\s+(?:ال)?(?:اخره|اخر|ثانيه|ثاني)',
    'رجب', 'شعبان', 'رمضان', 'شوال', '(?:ذو|ذي)\\s+القعده', '(?:ذو|ذي)\\s+الحجه'];
  const HM = '(?:' + HMON.join('|') + ')';
  const hMonth = w => HMON.findIndex(x => new RegExp('^' + x + '$').test(w)) + 1;
  const PRAY = { 'فجر': 'fajr', 'ظهر': 'dhuhr', 'عصر': 'asr', 'مغرب': 'maghrib', 'عشاء': 'isha', 'عشا': 'isha' };
  const PR = 'ال(?:فجر|ظهر|عصر|مغرب|عشاء|عشا)';
  const PDUR = '(?:\\s+ب\\s*(?:ساعه(?:\\s+(?:ونص|ونصف|وربع))?|ساعتين|(?:نص|نصف|ربع|ثلث)\\s+ساعه|\\d{1,3}\\s*(?:دقيقه|دقايق|دقائق|ساعات)))?';
  function durOf(s) { // «بعد المغرب بنص ساعه» ← 30، وبدون مدة null
    const m = /\sب\s*(?:(ساعه(?:\s+(ونص|ونصف|وربع))?)|(ساعتين)|(نص|نصف|ربع|ثلث)\s+ساعه|(\d{1,3})\s*(\S+))$/.exec(s); if (!m) return null;
    if (m[1]) return 60 + (m[2] ? (m[2] === 'وربع' ? 15 : 30) : 0);
    if (m[3]) return 120;
    if (m[4]) return m[4] === 'ربع' ? 15 : m[4] === 'ثلث' ? 20 : 30;
    return +m[5] * (m[6] === 'ساعات' ? 60 : 1);
  }
  const NUMW = { 'يوم': 1, 'يومين': 2, 'ثلاث': 3, 'ثلاثه': 3, 'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5, 'سته': 6, 'ست': 6, 'سبع': 7, 'سبعه': 7, 'عشر': 10, 'عشره': 10, 'اسبوع': 7, 'اسبوعين': 14, 'شهر': 30, 'شهرين': 60 };
  const FUT = '(?:\\s+(?:الجاي|الياي|القادم|الجايه|القادمه|اللي جاي))?';
  const PRE = '(?:(?:قبل|يوم|في|على|بتاريخ|تاريخ|خلال|بحدود|حدود|موعدها|موعده|موعد|الموعد)\\s+)*';

  const HIGH = ['مهم', 'مهم جدا', 'مهم مره', 'ضروري', 'ضروريه', 'مستعجل', 'مستعجله', 'عاجل', 'عاجله', 'بسرعه', 'اولويه', 'اولويه قصوى', 'اولويه عاليه', 'لا يفوتني', 'لازم اليوم'];
  const LOW = ['اذا فضيت', 'لو فضيت', 'اذا تيسر', 'اذا سمح الوقت', 'مو مستعجل', 'مب مستعجل', 'مش مستعجل', 'غير مستعجل', 'مو ضروري', 'مب ضروري', 'مش ضروري', 'غير ضروري', 'على راحتي', 'مو مهم', 'مب مهم', 'اولويه منخفضه'];

  const CAT = {
    'عمل': ['اجتماع', 'الاجتماع', 'تقرير', 'التقرير', 'دراسه', 'الدراسه', 'مذكره', 'المذكره', 'عرض', 'العرض', 'المدير', 'مديري', 'الاداره', 'اداره', 'ايميل', 'الايميل', 'استشاره', 'الاستشاره', 'المستشار', 'ورشه', 'الورشه', 'العقد', 'الفريق', 'زميل', 'زميلي', 'الزملاء', 'الدوام', 'المكتب', 'خطاب', 'الخطاب', 'معامله', 'المعامله', 'ميزانيه', 'الميزانيه', 'بوربوينت', 'اكسل', 'مشروع', 'المشروع', 'مبادره', 'المبادره', 'لجنه', 'اللجنه', 'تعميم', 'سياسه', 'السياسه', 'لائحه', 'اللائحه', 'تنظيم', 'التنظيم', 'مسوده', 'المسوده'],
    'المنزل': ['البيت', 'بيت', 'المنزل', 'منزل', 'المقاول', 'مقاول', 'الكهربائي', 'كهربائي', 'السباك', 'سباك', 'صيانه', 'الصيانه', 'تنظيف', 'التنظيف', 'الحوش', 'المجلس', 'الاثاث', 'اثاث', 'المكيف', 'مكيف', 'المكيفات', 'الاناره', 'اناره', 'الستائر', 'ستائر', 'المطبخ', 'الحديقه', 'النجار', 'الدهان', 'البلاط', 'السيراميك', 'الكاميرات', 'الانتركم', 'الراوتر', 'الغساله', 'الثلاجه', 'العامل', 'العماله', 'الخادمه', 'السواق', 'المفاتيح', 'الفلتر', 'السخان', 'الخزان'],
    'شخصي': ['دكتور', 'الدكتور', 'طبيب', 'عياده', 'العياده', 'المستشفى', 'اسنان', 'الاسنان', 'نادي', 'النادي', 'جيم', 'السياره', 'سياره', 'الوالد', 'الوالده', 'امي', 'ابوي', 'اخوي', 'اختي', 'العيال', 'المدرسه', 'بنك', 'البنك', 'سفر', 'السفر', 'رحله', 'الرحله', 'حجز', 'تجديد', 'الجواز', 'رخصه', 'الرخصه', 'تداول', 'اسهم', 'الاسهم', 'هديه', 'عزيمه', 'العزيمه', 'زواج', 'عرس', 'العرس', 'صلاه', 'عمره', 'العمره', 'اشتراك', 'فاتوره', 'الفاتوره', 'تامين', 'التامين']
  };
  const APPT = ['اجتماع', 'الاجتماع', 'موعد', 'الموعد', 'لقاء', 'اللقاء', 'مقابله', 'المقابله', 'زياره', 'عياده', 'العياده', 'دكتور', 'طبيب', 'رحله', 'طياره', 'الطياره', 'طيران', 'رحلتي', 'ورشه', 'محاضره', 'عزيمه', 'حفل', 'مناسبه', 'مكالمه', 'اتصال', 'كول', 'call', 'meeting', 'zoom', 'teams'];

  const TITLES = ['ابو', 'ام', 'بن', 'بنت', 'د', 'م', 'المهندس', 'مهندس', 'م.', 'د.', 'الدكتور', 'الاستاذ', 'استاذ', 'الاخ', 'الاخت', 'شركه', 'فريق', 'اداره', 'قسم', 'مكتب', 'الشيخ', 'الامير'];
  const STOP = ['في', 'على', 'عن', 'بخصوص', 'خصوص', 'حول', 'قبل', 'بعد', 'يوم', 'الساعه', 'ساعه', 'و', 'عشان', 'لاجل', 'من', 'الى', 'الين', 'لين', 'حتى', 'اذا', 'لو', 'ان', 'انه', 'بشان', 'فيما', 'بالنسبه', 'وش', 'ليش', 'متى', 'ب', 'ل', 'مع', 'او', 'ثم', 'اللي', 'الي'];

  // ---------- الوقت (مشترك بين المحلل و parseTime) ----------
  const AM = 'الصبح|الصباح|صباحا|صباح|ص|الفجر|فجرا|بدري';
  const NOON = 'الظهر|ظهرا|الظهريه|ظهر';
  const PM = 'العصر|عصرا|عصر|المغرب|مغرب|العشاء|عشاء|الليل|بالليل|بليل|ليلا|مساء|مساءا|م|المسا|بالمسا';
  // s نص مطبّع. bare: يقبل رقم لحاله (مثل «9») بدون «الساعة» أو فترة
  function timeOf(s, bare) {
    const mm = /^(?:(?:الساعه|ساعه|بالساعه|على الساعه|عالساعه)\s*)?(\d{1,2})(?::(\d{2}))?(?:\s*(ونص|ونصف|وربع|وثلث|الا ربع|الا ثلث))?(?:\s*((?:ال)?\S+))?$/.exec(s);
    if (!mm) return null;
    const hasPre = /^(?:الساعه|ساعه|بالساعه|على الساعه|عالساعه)/.test(s);
    let h = +mm[1], mi = mm[2] ? +mm[2] : 0; const frac = mm[3], per = mm[4] || '';
    if (!bare && !hasPre && !mm[2] && !frac && !per) return null;
    if (h > 23 || mi > 59) return null;
    if (frac === 'ونص' || frac === 'ونصف') mi = 30; else if (frac === 'وربع') mi = 15; else if (frac === 'وثلث') mi = 20;
    else if (frac === 'الا ربع') { h -= 1; mi = 45; } else if (frac === 'الا ثلث') { h -= 1; mi = 40; }
    if (h < 0) h = 23;
    const p = per.replace(/^ال/, '');
    if (new RegExp('^(?:' + AM + ')$').test(per) || new RegExp('^(?:' + AM + ')$').test(p)) { if (h === 12) h = 0; }
    else if (new RegExp('^(?:' + NOON + ')$').test(per) || new RegExp('^(?:' + NOON + ')$').test(p)) { if (h < 11) h += 12; }
    else if (new RegExp('^(?:' + PM + ')$').test(per) || new RegExp('^(?:' + PM + ')$').test(p)) { if (h < 12) h += 12; }
    else if (per) return null;
    else if (h >= 1 && h <= 6) h += 12;
    return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
  }
  // وقت لحاله، مثل «9 الصبح» أو «3 العصر» أو «10 ونص» ← "HH:MM" أو null
  function parseTime(str) {
    const s = normalize(String(str == null ? '' : str)).n.replace(/[،,.؛;!?]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    const hm = timeOf(s, true);
    // «12 بالليل» تعني نص الليل
    if (hm && /^12:/.test(hm) && /(?:^|\s)(?:ال)?(?:الليل|بالليل|بليل|ليلا)$/.test(s)) return '00' + hm.slice(2);
    return hm;
  }

  // ---------- المحلل ----------
  function parseLine(src, opts) {
    opts = opts || {};
    const now = opts.now || new Date();
    const T = isoOf(now);
    const { n, map } = normalize(src);
    const used = [];           // [start,end) في النص المطبّع
    const free = (a, b) => used.every(([x, y]) => b <= x || a >= y);
    const take = (a, b) => used.push([a, b]);
    const res = { kind: 'task', date: null, time: null, followUp: null, priority: 'med', cat: null, waitingOn: null, rep: null, rule: null, pray: null, hijriRep: false, understood: [] };
    const say = s => res.understood.push(s);

    function scan(core, fn) {
      const r = re(core); let m, hit = false;
      while ((m = r.exec(n))) {
        const a = m.index + m[1].length, b = a + m[2].length;
        if (!free(a, b)) { r.lastIndex = m.index + 1; continue; }
        const ok = fn(m[2], a, b, m);
        if (ok !== false) { take(a, b); hit = true; return true; }
        r.lastIndex = m.index + 1;
      }
      return hit;
    }

    // ذكرني / لا تنساني (يُحذف من العنوان)
    let remind = false;
    scan('(?:ذكرني|ذكرني ان|ذكرني اني|نبهني|لا تنساني|لا تنسى|لا انسى|تذكير)', () => { remind = true; });

    // الأهمية: المنخفضة أولاً لأن فيها نفي
    if (scan('(?:' + LOW.join('|') + ')', () => { res.priority = 'low'; })) say('أهمية منخفضة');
    else if (scan('(?:' + HIGH.join('|') + ')(?:\\s+(?:جدا|مره|حيل))?', () => { res.priority = 'high'; })) say('مهمة مهمة');
    if (res.priority === 'med' && /!{2,}/.test(n)) { res.priority = 'high'; say('مهمة مهمة'); }

    // ---------- التكرار ----------
    let rule = null, dayEnd = -1, hij = false, hijRep = false, pray = null;   // dayEnd: نهاية كلمة اليوم، عشان «بكرة العصر»
    const DW = '(?:ال)?(?:' + DAYS.flat().join('|') + ')', MU = '(?:شهرين|(?:\\d{1,2}|ثلاث|ثلاثه|اربع|اربعه|خمس|خمسه|ست|سته)\\s+(?:شهور|اشهر|شهر)|شهر)';
    const num = w => /^\d+$/.test(w) ? +w : NUMW[w];
    const mN = s => /شهرين/.test(s) ? 2 : (m => m ? num(m[1]) : 1)(/كل\s+(\S+)\s+(?:شهور|اشهر|شهر)/.exec(s));
    // الرقم هذا وقت («5 العصر») أو تاريخ («27 مارس»)، مو يوم من الشهر؟
    const notDom = b => new RegExp('^(?::\\d|\\s*(?:ونص|ونصف|وربع|وثلث|الا ربع|الا ثلث|(?:ال)?(?:' + AM + '|' + NOON + '|' + PM + ')|' + MONTHS.flat().join('|') + '|' + HM + ')(?=' + SEP + '|$))').test(n.slice(b));
    const setDom = (d, k) => { if (d < 1 || d > 31 || !k) return false; rule = { every: 'month', n: k, dom: d }; };
    const reps = [
      ['(?:في\\s+)?(?:اخر|نهايه|بنهايه)\\s+(?:يوم\\s+(?:من|في)\\s+)?كل\\s+شهر', () => { rule = { every: 'month', n: 1, dom: 'last' }; }],
      ['(?:في\\s+)?(?:اول|بدايه|ببدايه)\\s+(?:يوم\\s+(?:من|في)\\s+)?كل\\s+شهر', () => setDom(1, 1)],
      ['(?:في\\s+)?(?:يوم\\s+\\d{1,2}\\s+(?:من\\s+)?|\\d{1,2}\\s+من\\s+)كل\\s+' + MU, s => setDom(+/\d+/.exec(s)[0], mN(s))],
      ['كل\\s+' + MU + '\\s+(?:في\\s+)?يوم\\s+\\d{1,2}', (s, a, b) => notDom(b) ? false : setDom(+/\d+$/.exec(s)[0], mN(s))],
      ['كل\\s+(?:يوم\\s+دوام|ايام\\s+الدوام)', (s, a, b) => { const w = opts.workDays && opts.workDays.length ? opts.workDays : [0, 1, 2, 3, 4]; rule = { every: 'week', n: 1, days: w.slice().sort() }; dayEnd = b; }],
      ['كل\\s+(?:يوم\\s+)?' + DW + '(?:(?:\\s*[،,]\\s*و?|\\s+و)\\s*(?:كل\\s+)?(?:يوم\\s+)?' + DW + ')*', (s, a, b) => {
        const ds = new Set(), rx = new RegExp(DAYS.flat().sort((x, y) => y.length - x.length).join('|'), 'g'); let m;
        while ((m = rx.exec(s))) ds.add(DAYS.findIndex(x => x.includes(m[0])));
        rule = { every: 'week', n: 1, days: [...ds].sort() }; dayEnd = b;
      }],
      ['كل\\s+يوم\\s+\\d{1,2}', (s, a, b) => notDom(b) ? false : setDom(+/\d+$/.exec(s)[0], 1)],
      ['كل\\s+(?:\\d{1,2}|ثلاث|ثلاثه|اربع|اربعه|خمس|خمسه|ست|سته|سبع|سبعه|عشر|عشره)\\s+(?:ايام|يوم|اسابيع|اسبوع|شهور|اشهر|شهر|سنوات|سنين|سنه)', s => {
        const m = /كل\s+(\S+)\s+(\S+)/.exec(s), k = num(m[1]); if (!k) return false;
        rule = { every: /يوم|ايام/.test(m[2]) ? 'day' : /سبوع|سابيع/.test(m[2]) ? 'week' : /شه/.test(m[2]) ? 'month' : 'year', n: k };
      }],
      ['كل\\s+(?:يومين|اسبوعين|شهرين|سنتين|يوم|اسبوع|شهر|سنه|عام)', (s, a, b) => {
        const w = /\S+$/.exec(s)[0]; rule = { every: /^يوم/.test(w) ? 'day' : /^اسب/.test(w) ? 'week' : /^شهر/.test(w) ? 'month' : 'year', n: /ين$/.test(w) ? 2 : 1 };
        if (rule.every === 'day' && (new RegExp('^\\s+(?:\\d{1,2})\\s+(?:' + MONTHS.flat().join('|') + '|' + HM + ')').test(n.slice(b)))) { rule = null; return false; }
        if (rule.every === 'day') dayEnd = b;
      }],
      ['(?:يوميا|اسبوعيا|شهريا|سنويا)', (s, a, b) => { rule = { every: { 'يوميا': 'day', 'اسبوعيا': 'week', 'شهريا': 'month', 'سنويا': 'year' }[s], n: 1 }; if (rule.every === 'day') dayEnd = b; }],
      ['كل(?=\\s+(?:\\d{1,2}|اول|اخر|نهايه)\\s+(?:من\\s+)?' + HM + '(?:' + SEP + '|$))', () => { hijRep = true; }]
    ];
    for (const [core, fn] of reps) { if (scan(core, fn)) break; }
    // «بعد صلاة الجمعة» قبل التاريخ، عشان «الجمعة» ما تنحسب تاريخ لحالها
    scan('(?:بعد|قبل)\\s+صلاه\\s+الجمعه' + PDUR, s => { pray = { k: 'jumuah', op: /^بعد/.test(s) ? 'after' : 'before', min: durOf(s) }; });

    // ---------- التاريخ ----------
    let date = null, deadline = false;
    const markDL = s => { if (/^(?:قبل|خلال|بحدود|حدود)/.test(s)) deadline = true; };
    const tries = [
      [PRE + '(?:و)?(?:بعد بكره|بعد بكرا|بعد باكر|بعد غد|بعد الغد)', (s, a, b) => { dayEnd = b; markDL(s); date = addDays(T, 2); }],
      [PRE + '(?:و)?(?:بكره|بكرا|باكر|غدا|بكرى|الغد|غدوه)', (s, a, b) => { dayEnd = b; markDL(s); date = addDays(T, 1); }],
      [PRE + '(?:و)?(?:اليوم|الليله|هالليله|هاليوم)', (s, a, b) => { dayEnd = b; markDL(s); date = T; }],
      [PRE + 'بعد\\s+(\\d{1,3}|' + Object.keys(NUMW).join('|') + ')(?:\\s+(يوم|ايام|اسبوع|اسابيع|شهر|شهور|اشهر))?', (s, a, b, m) => {
        const mm = /بعد\s+(\S+)(?:\s+(\S+))?$/.exec(s); if (!mm) return false;
        let k = /^\d+$/.test(mm[1]) ? +mm[1] : NUMW[mm[1]]; if (!k) return false;
        const u = mm[2] || '';
        if (/^\d+$/.test(mm[1])) { if (/اسبوع|اسابيع/.test(u)) k *= 7; else if (/شهر|شهور|اشهر/.test(u)) k *= 30; else if (!u) return false; }
        if (k > 400) return false; markDL(s); date = addDays(T, k);
      }],
      [PRE + 'خلال\\s+(\\d{1,3}|يومين|اسبوع|اسبوعين)(?:\\s+(?:يوم|ايام))?', s => {
        const mm = /خلال\s+(\S+)/.exec(s); const k = /^\d+$/.test(mm[1]) ? +mm[1] : NUMW[mm[1]]; if (!k) return false; deadline = true; date = addDays(T, k);
      }],
      [PRE + '(?:نهايه|اخر|بنهايه|اخير)\\s+(?:هال|هذا\\s+ال|ال)?اسبوع', s => { markDL(s); deadline = true; date = thisThursday(T); }],
      [PRE + '(?:هالاسبوع|هذا الاسبوع|بهالاسبوع)', s => { markDL(s); deadline = true; date = thisThursday(T); }],
      [PRE + '(?:ال)?اسبوع\\s+(?:الجاي|الياي|القادم|اللي جاي)', s => { markDL(s); deadline = true; date = addDays(thisThursday(T), 7); }],
      [PRE + '(?:نهايه|اخر|بنهايه)\\s+(?:هال|هذا\\s+ال|ال)?شهر', s => { markDL(s); deadline = true; date = endOfMonth(T); }],
      [PRE + '(?:بدايه|اول)\\s+(?:ال)?شهر\\s+(?:الجاي|الياي|القادم)', s => { markDL(s); date = addDays(endOfMonth(T), 1); }],
      [PRE + '(?:ال)?شهر\\s+(?:الجاي|الياي|القادم)', s => { markDL(s); deadline = true; date = endOfMonth(addDays(endOfMonth(T), 1)); }],
      [PRE + '(\\d{1,2})\\s+(?:من\\s+)?(?:شهر\\s+)?(' + MONTHS.flat().join('|') + ')(?:\\s+(\\d{4}))?', (s) => {
        const mm = /(\d{1,2})\s+(?:من\s+)?(?:شهر\s+)?(\S+)(?:\s+(\d{4}))?$/.exec(s); if (!mm) return false;
        const mi = MONTHS.findIndex(a => a.includes(mm[2])); if (mi < 0) return false;
        const d = resolveDM(+mm[1], mi + 1, mm[3] ? +mm[3] : null, T); if (!d) return false; markDL(s); date = d;
      }],
      [PRE + '\\d{1,2}\\s+(?:من\\s+)?(?:شهر\\s+)?' + HM + '(?:\\s+\\d{4}(?:\\s*ه)?)?', s => {
        const mm = new RegExp('(\\d{1,2})\\s+(?:من\\s+)?(?:شهر\\s+)?(' + HM + ')(?:\\s+(\\d{4})(?:\\s*ه)?)?$').exec(s); if (!mm) return false;
        const d = resolveHijri(+mm[1], hMonth(mm[2]), mm[3] ? +mm[3] : null, T); if (!d) return false; markDL(s); date = d; hij = true;
      }],
      [PRE + '(?:اول|اخر|نهايه|بنهايه)\\s+(?:شهر\\s+)?' + HM + '(?:\\s+\\d{4}(?:\\s*ه)?)?', s => {
        const mm = new RegExp('(\\S+)\\s+(?:شهر\\s+)?(' + HM + ')(?:\\s+(\\d{4})(?:\\s*ه)?)?$').exec(s); if (!mm) return false;
        const one = mm[1] === 'اول', d = resolveHijri(one ? 1 : 'last', hMonth(mm[2]), mm[3] ? +mm[3] : null, T); if (!d) return false;
        markDL(s); if (!one) deadline = true; date = d; hij = true;
      }],
      [PRE + '(\\d{1,2})\\s+شهر\\s+(\\d{1,2})', s => {
        const mm = /(\d{1,2})\s+شهر\s+(\d{1,2})$/.exec(s); const d = resolveDM(+mm[1], +mm[2], null, T); if (!d) return false; markDL(s); date = d;
      }],
      [PRE + '(\\d{1,2})[/\\-](\\d{1,2})(?:[/\\-](\\d{2,4}))?', s => {
        const mm = /(\d{1,2})[/\-](\d{1,2})(?:[/\-](\d{2,4}))?$/.exec(s); let y = mm[3] ? +mm[3] : null; if (y && y < 100) y += 2000;
        const h = y >= 1300 && y <= 1600;
        const d = h ? hijriToIso(y, +mm[2], +mm[1]) : resolveDM(+mm[1], +mm[2], y, T); if (!d) return false; markDL(s); date = d; hij = h;
      }],
      [PRE + '(?:يوم\\s+)?(?:و)?(?:ب)?(?:ال)?(' + DAYS.flat().join('|') + ')' + FUT, (s, a, b) => {
        dayEnd = b;
        const mm = new RegExp('(' + DAYS.flat().join('|') + ')').exec(s); const w = DAYS.findIndex(a => a.includes(mm[1]));
        markDL(s); date = nextDow(T, w);
      }]
    ];
    for (const [core, fn] of tries) { if (scan(core, fn)) break; }

    // ---------- الوقت ----------
    let time = null;
    scan('(?:(?:الساعه|ساعه|بالساعه|على الساعه|عالساعه)\\s*)?(\\d{1,2})(?::(\\d{2}))?(?:\\s*(ونص|ونصف|وربع|وثلث|الا ربع|الا ثلث))?(?:\\s*(?:ال)?(' + AM + '|' + NOON + '|' + PM + '))?', (s) => {
      const hm = timeOf(s, false);
      if (!hm) return false;
      time = hm;
    });
    // الوقت بالصلاة، إذا ما فيه ساعة مكتوبة
    if (time) pray = null;
    else if (!pray) {
      const key = s => PRAY[new RegExp('ال(فجر|ظهر|عصر|مغرب|عشاء|عشا)(?=\\s|$)').exec(s)[1]];
      scan('(?:بعد|قبل)\\s+(?:صلاه\\s+)?' + PR + PDUR, (s, a) => {
        if (/\d\s*$/.test(n.slice(0, a))) return false; // «3 بعد الظهر» ساعة، مو صلاة
        pray = { k: key(s), op: /^بعد/.test(s) ? 'after' : 'before', min: durOf(s) };
      });
      if (!pray && dayEnd >= 0) scan('(?:صلاه\\s+)?' + PR, (s, a) => { if (a < dayEnd || n.slice(dayEnd, a).trim()) return false; pray = { k: key(s), op: 'after', min: null }; });
    }

    // ---------- بانتظار مين ----------
    function nameAfter(nEnd) {
      // الاسم = ألقاب متتالية (أبو، المهندس، د.) ثم كلمة واحدة
      const rest = n.slice(nEnd), toks = [], rx = /\S+/g; let m;
      while ((m = rx.exec(rest))) {
        const a = nEnd + m.index;
        const w = m[0].replace(/[،,.؛;:!?]+$/, '');
        if (!w || !free(a, a + w.length) || STOP.includes(w)) break;
        const isTitle = TITLES.includes(w) || TITLES.includes(w + '.');
        const ended = w.length !== m[0].length && !isTitle;
        toks.push({ w, a, b: a + w.length, isTitle });
        if (ended || toks.length >= 4) break;
        if (!isTitle) {
          // صفة بعد اسم معرّف: «الإدارة القانونية»، «الفريق الفني»
          const nx = rx.exec(rest);
          if (nx && /^ال/.test(w)) {
            const w2 = nx[0].replace(/[،,.؛;:!?]+$/, ''), a2 = nEnd + nx.index;
            if (/^ال\S{2,}/.test(w2) && !STOP.includes(w2) && free(a2, a2 + w2.length) && !Object.values(CAT).some(l => l.includes(w2))) toks.push({ w: w2, a: a2, b: a2 + w2.length, isTitle: false });
          }
          break;
        }
      }
      while (toks.length > 1 && toks[toks.length - 1].isTitle) toks.pop();
      if (!toks.length) return null;
      return src.slice(map[toks[0].a], map[toks[toks.length - 1].b - 1] + 1).trim();
    }

    let waitEnd = -1;
    scan('(?:اتابع|نتابع|تابع|بتابع|راح اتابع|متابعه|المتابعه|تواصل|اتواصل|نتواصل)\\s+(?:مع)', (s, a, b) => { waitEnd = b; });
    if (waitEnd < 0) scan('(?:انتظر|ننتظر|بانتظار|منتظر|استنى|استني|انتظار|ناطر|انطر)(?:\\s+(?:رد|ردهم|رده|ردها|ردود|موافقه|اعتماد|توقيع|تعليق|ملاحظات|جواب))?(?:\\s+(?:من))?', (s, a, b) => { waitEnd = b; });
    if (waitEnd < 0) scan('(?:ذكر|اذكر|اذكره|ذكري)', (s, a, b) => { waitEnd = b; });
    if (waitEnd >= 0) {
      const nm = nameAfter(waitEnd);
      if (nm) { res.waitingOn = nm; say('بانتظار ' + nm); }
    }
    // الكلمات المستخدمة لاكتشاف الانتظار تبقى في العنوان، فنحذفها من قائمة المحذوفات
    // (scan يضيفها لـ used؛ نزيل آخر مدخلات الانتظار)
    const keepRanges = [];
    if (waitEnd >= 0) { for (let i = used.length - 1; i >= 0; i--) { if (used[i][1] === waitEnd) { keepRanges.push(used[i]); used.splice(i, 1); break; } } }

    // ---------- التاريخ النهائي والمتابعة ----------
    if ((hij || hijRep) && ((rule && (rule.every === 'month' || rule.every === 'year')) || hijRep)) { rule = null; res.hijriRep = true; }
    const hm0 = nowHM(now), tOn = d => pray ? prayTime(pray, opts.prayers ? opts.prayers(d) : null, opts.prayerMin) : time;
    const past = d => { const x = tOn(d); return d === T && !!x && x <= hm0; };
    if (rule) {
      let r = mkRep(rule, date || T);
      if (!date && past(r.cur)) r = rule.every === 'day' ? mkRep(rule, addDays(T, 1)) : Object.assign(r, (x => ({ from: x, cur: x }))(nextOcc(r, T)));
      date = r.cur; r.time = tOn(date); res.rep = r; res.rule = rule;
    } else if (pray && !date) {
      if (pray.k === 'jumuah') { date = nextDow(T, 5, true); if (past(date)) date = addDays(T, 7); }
      else date = past(T) ? addDays(T, 1) : T;
    }
    if (time && !date) date = (time > hm0) ? T : addDays(T, 1);
    if (pray) { time = tOn(date); res.pray = pray; }
    if (res.waitingOn && !res.rep) {
      if (date && !deadline) { res.followUp = date; date = null; }
      else {
        let f = addWork(T, 2);
        if (date && f >= date) { f = addDays(date, -1); if (f < T) f = T; }
        res.followUp = f;
      }
    }
    res.date = date; res.time = time;
    if (date) say((deadline ? 'قبل ' : '') + 'التاريخ');
    if (time) say('الساعة ' + time);

    // ---------- النوع والمجال ----------
    const toks = n.split(new RegExp(SEP + '+')).filter(Boolean);
    const strip = w => w.replace(/^(?:و|ف)/, '').replace(/^(?:بال|لل)/, 'ال').replace(/^(?:ب|ل)(?=ال)/, '');
    const has = list => toks.some(w => list.includes(w) || list.includes(strip(w)));
    if ((time && !pray) || has(APPT)) res.kind = 'appt'; // وقت الصلاة لحاله ما يخليها موعد
    if (res.waitingOn && !time && !pray) res.kind = 'task';
    let best = null, bestN = 0;
    const extra = (opts.extraWork || []).filter(Boolean);
    const extraN = extra.filter(w => w.includes(' ') ? n.includes(w) : toks.some(t => t === w || strip(t) === w)).length;
    for (const c in CAT) {
      let k = toks.filter(w => CAT[c].includes(w) || CAT[c].includes(strip(w))).length;
      if (c === 'عمل') k += extraN * 2;
      if (k > bestN) { best = c; bestN = k; }
    }
    res.cat = best || opts.defaultCat || 'عمل';
    res.catGuessed = !best;

    // ---------- العنوان ----------
    used.sort((x, y) => x[0] - y[0]);
    let title = '', last = 0;
    for (const [a, b] of used) { const oa = map[a], ob = map[b]; if (oa < last) continue; title += src.slice(last, oa) + ' '; last = ob; }
    title += src.slice(last);
    title = title.replace(/!+/g, ' ').replace(/\s+/g, ' ').trim();
    const junk = /^(?:[،,.؛;:\-–—]|و|في|على|قبل|يوم|الساعة|الساعه|ان|أن|إن)\s+|\s+(?:[،,.؛;:\-–—]|و|في|على|قبل|يوم|الساعة|الساعه|بتاريخ)$|[،,.؛;:\-–—]+$|^[،,.؛;:\-–—]+/;
    for (let i = 0; i < 6; i++) { const t2 = title.replace(junk, '').trim(); if (t2 === title) break; title = t2; }
    res.title = title || src.trim();
    res.remind = remind;
    return res;
  }

  function resolveDM(d, m, y, T) {
    const ty = +T.slice(0, 4);
    if (y) return ymd(y, m, d);
    let s = ymd(ty, m, d); if (!s) return null;
    if (diff(s, T) < -30) s = ymd(ty + 1, m, d);
    return s;
  }

  function parse(text, opts) {
    return String(text || '').split(/\n+/).map(l => l.replace(/^\s*(?:[-•*·▪●]|\d{1,2}[.)\-]|[٠-٩]{1,2}[.)\-])\s*/, '').trim()).filter(Boolean).map(l => parseLine(l, opts));
  }

  const api = { parse, parseLine, parseTime, isoOf, addDays, addWork, diff, dow, toD, thisThursday, nextDow, isWeekend, endOfMonth, nowHM, normalize, hijriToIso, mkRep, nextOcc, rollTo, rrule, prayTime };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MahamiParse = api;
})(typeof self !== 'undefined' ? self : this);
