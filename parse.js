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
    const res = { kind: 'task', date: null, time: null, followUp: null, priority: 'med', cat: null, waitingOn: null, understood: [] };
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

    // ---------- التاريخ ----------
    let date = null, deadline = false;
    const markDL = s => { if (/^(?:قبل|خلال|بحدود|حدود)/.test(s)) deadline = true; };
    const tries = [
      [PRE + '(?:و)?(?:بعد بكره|بعد بكرا|بعد باكر|بعد غد|بعد الغد)', s => { markDL(s); date = addDays(T, 2); }],
      [PRE + '(?:و)?(?:بكره|بكرا|باكر|غدا|بكرى|الغد|غدوه)', s => { markDL(s); date = addDays(T, 1); }],
      [PRE + '(?:و)?(?:اليوم|الليله|هالليله|هاليوم)', s => { markDL(s); date = T; }],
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
      [PRE + '(\\d{1,2})\\s+شهر\\s+(\\d{1,2})', s => {
        const mm = /(\d{1,2})\s+شهر\s+(\d{1,2})$/.exec(s); const d = resolveDM(+mm[1], +mm[2], null, T); if (!d) return false; markDL(s); date = d;
      }],
      [PRE + '(\\d{1,2})[/\\-](\\d{1,2})(?:[/\\-](\\d{2,4}))?', s => {
        const mm = /(\d{1,2})[/\-](\d{1,2})(?:[/\-](\d{2,4}))?$/.exec(s); let y = mm[3] ? +mm[3] : null; if (y && y < 100) y += 2000;
        const d = resolveDM(+mm[1], +mm[2], y, T); if (!d) return false; markDL(s); date = d;
      }],
      [PRE + '(?:يوم\\s+)?(?:و)?(?:ب)?(?:ال)?(' + DAYS.flat().join('|') + ')' + FUT, s => {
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
    if (time && !date) date = (time > nowHM(now)) ? T : addDays(T, 1);
    if (res.waitingOn) {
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
    if (time || has(APPT)) res.kind = 'appt';
    if (res.waitingOn && !time) res.kind = 'task';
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

  const api = { parse, parseLine, parseTime, isoOf, addDays, addWork, diff, dow, toD, thisThursday, nextDow, isWeekend, endOfMonth, nowHM, normalize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MahamiParse = api;
})(typeof self !== 'undefined' ? self : this);
