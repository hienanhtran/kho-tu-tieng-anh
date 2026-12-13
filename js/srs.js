/* Bước 5: lịch ôn FSRS (thư viện ts-fsrs, mô hình FSRS-6) và dữ liệu thẻ trong IndexedDB.
   Mỗi NGHĨA của một từ là một "đơn vị học"; mỗi đơn vị có tối đa 4 kiểu thẻ:
     en_vi  Từ → Nghĩa (lật thẻ, tự chấm)
     vi_en  Nghĩa → Gõ từ
     listen Nghe → Gõ từ (chỉ nghĩa đầu của mỗi từ)
     cloze  Điền vào câu (khi ví dụ có chứa từ)
   Thẻ mới của cùng một nghĩa được giãn ra: en_vi hôm nay, vi_en sau 1 ngày, listen sau 2, cloze sau 3.
   Ngày học tính từ 4 giờ sáng (giống Anki). */
(function () {
  const { fold } = U;
  const TYPES = ['en_vi', 'vi_en', 'listen', 'cloze', 'colloc', 'family'];
  const TYPE_NAME = { en_vi: 'Từ → Nghĩa', vi_en: 'Nghĩa → Gõ từ', listen: 'Nghe → Gõ từ', cloze: 'Điền vào câu',
    colloc: 'Điền cụm đi kèm', family: 'Đổi dạng từ', gram: 'Ngữ pháp' };
  const STAGGER = { en_vi: 0, vi_en: 1, listen: 2, cloze: 3, colloc: 4, family: 5 };
  const DAY = 864e5, LEARN_AHEAD = 20 * 6e4;
  const DEFAULTS = {
    newPerDay: -1, maxReviews: 200,   // newPerDay -1 = không giới hạn (nạp dần từng đợt khi học hết) retention: 0.9, order: 'cefr',
    kinds: { word: true, phrase: true, specialized: false },
    types: { en_vi: true, vi_en: true, listen: true, cloze: true, colloc: true, family: true },
    autoAudio: true,
  };

  const S = { TYPES, TYPE_NAME, DEFAULTS, cfg: JSON.parse(JSON.stringify(DEFAULTS)), sched: null };

  /* ───────── cài đặt & bộ lập lịch ───────── */
  S.setConfig = async (cfg) => {
    S.cfg = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), cfg || {});
    S.cfg.kinds = Object.assign({}, DEFAULTS.kinds, (cfg || {}).kinds);
    S.cfg.types = Object.assign({}, DEFAULTS.types, (cfg || {}).types);
    // 12/2026: bạn muốn học không giới hạn; cài đặt cũ còn để mặc định 10 thì chuyển sang không giới hạn
    if ((cfg || {}).newPerDay === 10 && !(cfg || {}).v) S.cfg.newPerDay = -1;
    S.sched = null;
  };
  S.scheduler = async () => {
    if (S.sched) return S.sched;
    if (!window.FSRS) throw new Error('Chưa tải được thư viện FSRS (cần mạng ở lần mở đầu tiên)');
    S.sched = await FSRS.DefaultScheduler({
      version: 'FSRS-6', desiredRetention: S.cfg.retention, enableFuzz: true, enableShortTerm: true,
      learningSteps: ['1m', '10m'], relearningSteps: ['10m'], maximumInterval: 36500,
    });
    return S.sched;
  };

  // ngày học: đổi ngày lúc 4 giờ sáng
  S.dayKey = (t) => { const d = new Date((t || Date.now()) - 4 * 36e5); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  S.dayStart = (t) => { const d = new Date((t || Date.now()) - 4 * 36e5); d.setHours(4, 0, 0, 0); return d.getTime(); };

  /* ───────── đáp án và câu điền ───────── */
  // bỏ (…), sb/sth, dấu câu, viết thường: để so sánh đáp án gõ vào
  S.norm = (s) => fold(s).replace(/\(.*?\)/g, ' ')
    .replace(/\b(sb|sth|someone|something|somebody|one's|oneself)\b/g, ' ')
    .replace(/[^a-z0-9' -]/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  // các cách viết được chấp nhận của một từ ("colour / color" → 2 đáp án)
  S.answers = (head) => String(head).split(/\s*[\/;,]\s*(?=[a-z])/i).map(S.norm).filter(Boolean);
  S.typeable = (e) => {
    const a = S.answers(e.head);
    return a.length && a[0].split(' ').length <= 4 && a[0].length <= 40;
  };

  // khoảng cách sửa (để nhận ra gõ sai một chữ)
  function dist(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  // chấm câu gõ: 'ok' | 'close' (sai 1 chữ / đúng từ nhưng sai dạng) | 'bad'
  S.check = (given, answers, base) => {
    const g = S.norm(given);
    if (!g) return 'bad';
    if (answers.some((a) => a === g)) return 'ok';
    if (base && S.answers(base).some((a) => a === g)) return 'close';
    if (answers.some((a) => a.length > 3 && dist(a, g) <= 1)) return 'close';
    return 'bad';
  };

  // tìm dạng của từ trong câu ví dụ: abandon → "abandoned"
  S.findForm = (sentence, head) => {
    const h = S.answers(head)[0];
    if (!h || !sentence) return null;
    const words = h.split(' ');
    const toks = [...String(sentence).matchAll(/[A-Za-z][A-Za-z'’-]*/g)];
    const stem = (w) => (w.length > 4 ? w.replace(/(e|y)$/, '') : w);
    const fits = (tok, w, i) => {
      const t = fold(tok);
      if (t === w) return true;
      // từ đầu (động từ) được phép chia; các từ sau phải giống hệt
      return i === 0 && w.length >= 3 && t.startsWith(stem(w)) && t.length <= w.length + 4;
    };
    for (let i = 0; i + words.length <= toks.length; i++) {
      if (words.every((w, k) => fits(toks[i + k][0], w, k))) {
        const a = toks[i].index, last = toks[i + words.length - 1];
        return { start: a, end: last.index + last[0].length, text: sentence.slice(a, last.index + last[0].length) };
      }
    }
    return null;
  };
  const exOf = (s) => (s.examples || []).find((x) => x && x.en);
  S.clozeFor = (e, s) => {
    for (const x of (s.examples || [])) {
      const f = x && x.en && S.findForm(x.en, e.head);
      if (f && x.en.length <= 200) return Object.assign({ ex: x }, f);
    }
    return null;
  };

  // Điền cụm đi kèm: lấy một collocation có chứa từ, che giới từ / từ đi kèm. "avid for something" → "avid ___ something"
  const PREP = new Set('about above across after against along among around at before behind below beneath beside between beyond by down during for from in inside into like near of off on onto out over past since through throughout to toward towards under until up upon with within without'.split(' '));
  const SKIP = new Set('a an the sb sth someone something somebody one one\'s oneself your his her their my our its be is are was were do does did doing have has had having being getting to'.split(' '));
  S.collocFor = (e) => {
    const h = S.answers(e.head)[0];
    if (!h) return null;
    const hw = h.split(' ');
    for (const c of e.collocations || []) {
      const pat = String(c.pattern || '').split(/\s+[–—-]\s+/)[0].replace(/[()]/g, '').trim();
      if (!pat || pat.length > 60) continue;
      const toks = pat.split(/\s+/);
      if (toks.length < 2 || toks.length > 7) continue;
      const low = toks.map((t) => fold(t).replace(/[^a-z'-]/g, ''));
      if (!low.some((t) => hw.some((w) => w.length >= 3 && t.startsWith(w.slice(0, Math.max(3, w.length - 2)))))) continue;
      const isHead = (t) => hw.some((w) => w.length >= 3 && t.startsWith(w.slice(0, Math.max(3, w.length - 2))));
      let i = low.findIndex((t) => PREP.has(t) && !isHead(t));
      if (i < 0) i = low.findIndex((t) => t.length >= 3 && !SKIP.has(t) && !isHead(t) && !t.includes('/'));
      if (i < 0) continue;
      return { pattern: pat, i, answer: low[i], vi: c.vi || '', ex: c.ex || '' };
    }
    return null;
  };
  // Đổi dạng từ: lấy một dạng khác trong word family. "Danh từ của abort?" → abortion
  const POS_VI = { n: 'Danh từ', v: 'Động từ', adj: 'Tính từ', a: 'Tính từ', adv: 'Trạng từ' };
  S.familyFor = (e) => {
    const h = S.norm(e.head);
    for (const f of e.family || []) {
      const w = S.norm(f.w || ''), pos = String(f.pos || '').split(/[ ,/]/)[0].replace('.', '');
      if (!w || w === h || w.includes(' ') || !POS_VI[pos] || w.length > 25) continue;
      return { w: f.w.trim(), pos, posVi: POS_VI[pos], vi: f.vi || '' };
    }
    return null;
  };

  /* ───────── Học theo phạm vi / kiểu thẻ (chọn ở đầu trang Ôn tập) ───────── */
  // src: '' (theo Cài đặt) | word | phrase | specialized | dom:<chuyên ngành> | gram ; type: '' (trộn) | một kiểu thẻ
  S.focus = { src: '', type: '' };
  // "Bộ hôm nay": từ Claude chọn mỗi sáng (data/bo-hom-nay.json) + từ bạn hay sai 14 ngày qua + từ vừa tra 7 ngày qua.
  // Ở chế độ này mọi kiểu thẻ của từ được học ngay, trộn lẫn (không đợi lịch giãn).
  S.today = new Set(); S.todayInfo = { claude: 0, weak: 0, look: 0, date: '' };
  const eager = () => !!S.focus.type || S.focus.src === 'today';
  S.loadToday = async () => {
    const set = new Set(), info = { claude: 0, weak: 0, look: 0, date: '' };
    const have = (id) => !!entOf(id);
    try {
      const r = await fetch('data/bo-hom-nay.json?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) { const j = await r.json(); info.date = j.date || ''; (j.ids || []).forEach((id) => { if (have(id) && !set.has(id)) { set.add(id); info.claude++; } }); }
    } catch (e) { /* ngoại tuyến */ }
    const since = Date.now() - 14 * DAY;
    for (const r of await DB.db.reviews.where('ts').aboveOrEqual(since).toArray()) {
      if (r.rating === 1 && have(r.entryId) && !set.has(r.entryId)) { set.add(r.entryId); info.weak++; }
    }
    const look = (await DB.getMeta('lookups', {})).items || {};
    for (const [h, v] of Object.entries(look)) {
      if (v.last < Date.now() - 7 * DAY || !window.Kho || !Kho.byHead) continue;
      const e = Kho.byHead.get(U.fold ? U.fold(h) : h.toLowerCase());
      if (e && have(e.id) && !e.ref && !set.has(e.id)) { set.add(e.id); info.look++; }
    }
    S.today = set; S.todayInfo = info;
    return info;
  };
  let entMap = null, entSrc = null;
  const entOf = (id) => {
    if (!window.Kho || !Kho.data) return null;
    if (entSrc !== Kho.data) {
      entMap = new Map(); entSrc = Kho.data;
      for (const k of ['word', 'phrase', 'specialized']) for (const e of Kho.data[k]) entMap.set(e.id, e);
    }
    return entMap.get(id);
  };
  const single = (e) => !/\s/.test(String(e.head).trim());
  S.inSrc = (e, src) => {
    src = src == null ? S.focus.src : src;
    if (!src) return true;
    if (!e) return false;
    if (src === 'today') return S.today.has(e.id);
    if (src === 'word') return e.kind === 'word' || (e.kind === 'specialized' && single(e));
    if (src.startsWith('dom:')) return e.kind === 'specialized' && e.domain === src.slice(4);
    return e.kind === src;
  };
  S.match = (c) => {
    const { src, type } = S.focus;
    if (type && c.type !== type) return false;
    if (!src) return true;
    if (src === 'gram') return c.type === 'gram';
    if (c.type === 'gram') return false;
    return S.inSrc(entOf(c.entryId));
  };

  /* ───────── chọn từ mới ───────── */
  const CEFR = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const usable = (s) => s && (s.vi || s.en);

  // Danh sách từ mới theo thứ tự học. Từ vựng, cụm từ, chuyên ngành được xen kẽ 3 : 1 : 1.
  // Cụm từ và thuật ngữ có CEFR/tần suất chỉ là ước tính (tính theo từng chữ), nên giữ thứ tự trong kho.
  S.pool = () => {
    if (!window.Kho || !Kho.data) return [];
    const o = S.cfg.order;
    const lists = [];
    const src = S.focus.src;
    if (src === 'gram') return [];
    for (const [k, w] of [['word', 3], ['phrase', 1], ['specialized', 1]]) {
      if (src ? !Kho.data[k].some((e) => S.inSrc(e)) : !S.cfg.kinds[k]) continue;
      const list = Kho.data[k].filter((e) => !e.ref && (e.senses || []).some(usable) && S.inSrc(e));
      const by = o === 'random' ? (e) => hash(e.id)
        : o === 'source' || k !== 'word' ? null
        : o === 'freq' ? (e) => -(e.freq || 0)
        : (e) => (CEFR[e.cefr] || 7) * 100 - (e.freq || 0);
      list.sort(by ? (a, b) => by(a) - by(b) || (a.id < b.id ? -1 : 1) : (a, b) => (a.id < b.id ? -1 : 1));
      lists.push({ list, w, i: 0 });
    }
    const out = [];
    while (lists.some((l) => l.i < l.list.length)) {
      for (const l of lists) for (let n = 0; n < l.w && l.i < l.list.length; n++) out.push(l.list[l.i++]);
    }
    return out;
  };

  // các thẻ cần tạo cho một nghĩa
  function plan(e, s, idx) {
    const t = S.cfg.types, out = [];
    if (t.en_vi) out.push('en_vi');
    if (t.vi_en && S.typeable(e) && s.vi) out.push('vi_en');
    if (t.listen && idx === 0 && S.typeable(e) && e.kind !== 'specialized') out.push('listen');
    if (t.cloze && S.clozeFor(e, s)) out.push('cloze');
    if (t.colloc && idx === 0 && S.collocFor(e)) out.push('colloc');
    if (t.family && idx === 0 && S.familyFor(e)) out.push('family');
    if (!out.length) out.push('en_vi');
    return out;
  }

  // đưa một từ (mọi nghĩa còn chưa học) vào lịch ôn. Trả về số nghĩa mới.
  S.introduce = async (e, now) => {
    now = now || Date.now();
    const sch = await S.scheduler();
    const have = new Set((await DB.db.cards.where('entryId').equals(e.id).toArray()).map((c) => c.senseId));
    const rows = [];
    (e.senses || []).forEach((s, i) => {
      if (!usable(s) || have.has(s.id)) return;
      for (const type of plan(e, s, i)) {
        const due = now + STAGGER[type] * DAY;
        const fsrs = sch.newCard({ now: new Date(due) });
        rows.push({ id: s.id + ':' + type, entryId: e.id, senseId: s.id, type, due, state: 0, fsrs, created: now });
      }
    });
    if (!rows.length) return 0;
    await DB.db.cards.bulkPut(rows);
    DB.mark('cards', rows.map((r) => r.id));
    const n = new Set(rows.map((r) => r.senseId)).size;
    const d = await DB.getMeta('newDay', {});
    const key = S.dayKey(now);
    await DB.setMeta('newDay', { day: key, n: (d.day === key ? d.n : 0) + n });
    return n;
  };

  /* ───────── Luyện nhanh ngữ pháp trong lịch ôn (bật theo từng chủ điểm) ───────── */
  // mỗi câu bài tập là một thẻ; câu mới được rải 3 câu / ngày để không dồn
  S.addGrammar = async (t, now) => {
    now = now || Date.now();
    const sch = await S.scheduler();
    const have = new Set(await DB.db.cards.where('entryId').equals('G:' + t.id).primaryKeys());
    const rows = [];
    (t.practice || []).forEach((p, i) => {
      const id = `G:${t.id}:${i}`;
      if (have.has(id)) return;
      const due = now + Math.floor(rows.length / 3) * DAY;
      rows.push({ id, entryId: 'G:' + t.id, senseId: id, type: 'gram', due, state: 0, fsrs: sch.newCard({ now: new Date(due) }), created: now });
    });
    if (rows.length) { await DB.db.cards.bulkPut(rows); DB.mark('cards', rows.map((r) => r.id)); }
    return rows.length;
  };
  S.removeGrammar = async (tid) => {
    const ids = await DB.db.cards.where('entryId').equals('G:' + tid).primaryKeys();
    await DB.db.cards.bulkDelete(ids); DB.mark('cards', ids, true);
  };

  S.newToday = async () => { const d = await DB.getMeta('newDay', {}); return d.day === S.dayKey() ? d.n : 0; };

  // nạp thêm từ mới tới giới hạn trong ngày
  S.fillNew = async (force) => {
    let left;
    if (S.cfg.newPerDay < 0) {
      // không giới hạn: chỉ nạp thêm một đợt 10 nghĩa khi thẻ mới đang chờ còn ít
      const now = Date.now();
      const waiting = (await DB.db.cards.where('due').belowOrEqual(now + LEARN_AHEAD).toArray()).filter((c) => c.state === 0 && S.match(c)).length;
      left = waiting >= 5 && !force ? 0 : 10;
    } else left = S.cfg.newPerDay - await S.newToday();
    if (S.focus.src === 'today') left = Infinity;      // bộ hôm nay: đưa hết vào lịch
    if (left <= 0) return 0;
    const learned = new Set((await DB.db.cards.toArray()).map((c) => c.entryId));
    let added = 0;
    for (const e of S.pool()) {
      if (left <= 0) break;
      if (learned.has(e.id)) continue;
      const n = await S.introduce(e);
      left -= n; added += n;
    }
    return added;
  };

  /* ───────── hàng đợi ôn ───────── */
  S.todayReviews = () => DB.db.reviews.where('ts').aboveOrEqual(S.dayStart()).toArray();

  // thẻ tiếp theo: đang học lại trước, rồi thẻ ôn, rồi thẻ mới. Không xếp hai thẻ của cùng một từ trong ngày.
  S.next = async (skip) => {
    const now = Date.now();
    const done = await S.todayReviews();
    const reviewed = done.filter((r) => r.state !== 0).length;
    const seen = new Map();          // entryId → cardId đã ôn hôm nay
    for (const r of done) seen.set(r.entryId, r.cardId);
    let cand = (await DB.db.cards.where('due').belowOrEqual(now + LEARN_AHEAD).toArray()).filter(S.match);
    // chọn riêng một kiểu thẻ: thẻ mới của kiểu đó được học ngay, không phải đợi lịch giãn
    if (eager()) cand = cand.concat((await DB.db.cards.filter((c) => c.state === 0).toArray()).filter((c) => c.due > now + LEARN_AHEAD && S.match(c)));
    const ok = cand.filter((c) => {
      if (skip && skip.has(c.id)) return false;
      const learning = c.state === 1 || c.state === 3;
      if (!learning && c.due > now && !(eager() && c.state === 0)) return false;             // chỉ học trước thẻ đang trong bước học
      const sib = seen.get(c.entryId);
      if (sib && sib !== c.id && !learning && c.type !== 'gram' && !eager()) return false;     // chôn thẻ "anh em" tới mai
      if (c.state === 2 && reviewed >= S.cfg.maxReviews) return false;
      return true;
    });
    // thẻ đến hạn thật trước; thẻ đang học chưa tới giờ chỉ lấy khi đã hết thẻ khác
    const rank = (c) => (c.due > now && c.state !== 0 ? 3 : c.state === 1 || c.state === 3 ? 0 : c.state === 2 ? (c.type === 'en_vi' ? 1.5 : 1) : 2);
    // bộ hôm nay: thẻ mới xáo trộn (đổi mỗi ngày) để các kiểu thẻ và các từ xen kẽ nhau
    const mix = S.focus.src === 'today' && !S.focus.type, day = S.dayKey();
    const key = (c) => (mix && c.state === 0 ? hash(c.id + day) : c.due);
    ok.sort((a, b) => rank(a) - rank(b) || key(a) - key(b));
    // tránh trùng từ trong cùng lượt: bỏ các thẻ khác của từ đã chọn
    return ok[0] || null;
  };

  S.counts = async () => {
    const now = Date.now();
    const done = await S.todayReviews();
    const seen = new Set(done.map((r) => r.entryId));
    let due = (await DB.db.cards.where('due').belowOrEqual(now + LEARN_AHEAD).toArray()).filter(S.match);
    if (eager()) due = due.concat((await DB.db.cards.filter((c) => c.state === 0).toArray()).filter((x) => x.due > now + LEARN_AHEAD && S.match(x)).map((x) => Object.assign({}, x, { due: now })));
    const c = { learn: 0, review: 0, fresh: 0 };
    const ent = new Set();
    for (const x of due) {
      const learning = x.state === 1 || x.state === 3;
      if (!learning && x.due > now) continue;
      const g = x.type === 'gram';
      const free = g || !!eager();
      if (!learning && !free && seen.has(x.entryId)) continue;
      if (learning) c.learn++;
      else if (!free && ent.has(x.entryId)) continue;
      else { ent.add(x.entryId); x.state === 2 ? c.review++ : c.fresh++; }
    }
    c.review = Math.min(c.review, Math.max(0, S.cfg.maxReviews - done.filter((r) => r.state !== 0).length));
    c.doneToday = done.length;
    return c;
  };

  /* ───────── chấm điểm ───────── */
  S.preview = async (card) => {
    const sch = await S.scheduler();
    const now = new Date();
    const out = {};
    for (const p of sch.preview({ card: card.fsrs, now })) out[p.grade] = p.card.dueAt.getTime() - now.getTime();
    return out;
  };

  // Ưu tiên phản xạ chủ động (Việt → Anh): khi đã thạo chiều Anh → Việt (khoảng ôn ≥ 3 ngày) thì thẻ Việt → Anh
  // của nghĩa đó được đưa vào học ngay (tạo mới nếu chưa có). Khi đã tự viết ra được từ (Việt → Anh đúng),
  // thẻ Anh → Việt được lùi lịch theo (chỉ tính khi tự viết, không tính nghe), để thời gian ôn dồn vào chiều chủ động.
  const ACTIVE_AT = 3 * DAY;
  async function activeStep(card, next, grade, now, sch) {
    if (grade < 3 || String(card.entryId).startsWith('G:')) return;
    const t = now.getTime();
    if (card.type === 'en_vi' && next.due - t >= ACTIVE_AT) {
      const id = card.senseId + ':vi_en';
      const v = await DB.db.cards.get(id);
      if (v) {
        if (v.state === 0 && v.due > t) { await DB.db.cards.put(Object.assign(v, { due: t, fsrs: sch.newCard({ now }) })); DB.mark('cards', id); }
      } else {
        const e = entOf(card.entryId), s = e && (e.senses || []).find((x) => x.id === card.senseId);
        if (e && s && s.vi && S.typeable(e)) {
          await DB.db.cards.put({ id, entryId: e.id, senseId: s.id, type: 'vi_en', due: t, state: 0, fsrs: sch.newCard({ now }), created: t });
          DB.mark('cards', id);
        }
      }
    }
    if (card.type === 'vi_en') {
      const r = await DB.db.cards.get(card.senseId + ':en_vi');
      if (r && r.state === 2 && r.due < next.due) {
        const due = next.due, fsrs = Object.assign({}, r.fsrs, { dueAt: new Date(due) });
        await DB.db.cards.put(Object.assign(r, { due, fsrs })); DB.mark('cards', r.id);
      }
    }
  }

  let lastUndo = null;
  S.answer = async (card, grade, ms) => {
    const sch = await S.scheduler();
    const now = new Date();
    const r = sch.review({ card: card.fsrs, grade, now });
    const next = Object.assign({}, card, { fsrs: r.card, due: r.card.dueAt.getTime(), state: r.card.state, last: now.getTime() });
    const uid = crypto.randomUUID();
    const rid = await DB.db.reviews.add({
      uid, cardId: card.id, entryId: card.entryId, type: card.type, ts: now.getTime(), rating: grade,
      state: card.state, ms: ms || 0, log: r.revlog,
    });
    await DB.db.cards.put(next);
    DB.mark('cards', card.id); DB.mark('review_log', uid);
    try { await activeStep(card, next, grade, now, sch); } catch (e) { console.error(e); }
    lastUndo = { before: card, rid, uid };
    return next;
  };
  S.canUndo = () => !!lastUndo;
  S.undo = async () => {
    if (!lastUndo) return null;
    const { before, rid, uid } = lastUndo;
    lastUndo = null;
    await DB.db.reviews.delete(rid);
    await DB.db.cards.put(before);
    DB.mark('cards', before.id); DB.mark('review_log', uid, true);
    return before;
  };

  // bỏ một từ khỏi lịch ôn (xoá thẻ, giữ lịch sử)
  S.forget = async (entryId) => {
    const ids = await DB.db.cards.where('entryId').equals(entryId).primaryKeys();
    await DB.db.cards.bulkDelete(ids);
    DB.mark('cards', ids, true);
  };
  S.cardsOf = (entryId) => DB.db.cards.where('entryId').equals(entryId).toArray();

  /* ───────── thống kê ───────── */
  S.stats = async () => {
    const cards = await DB.db.cards.toArray();
    const words = cards.filter((c) => c.type !== 'gram');
    const senses = new Set(words.map((c) => c.senseId)).size;
    const entries = new Set(words.map((c) => c.entryId)).size;
    const mature = cards.filter((c) => c.state === 2 && c.fsrs && c.fsrs.stability >= 21).length;
    const start = S.dayStart();
    const fc = Array(7).fill(0);
    // Hôm nay chỉ tính thẻ thật sự còn ôn được hôm nay. Mỗi từ chỉ ôn một thẻ mỗi ngày
    // (các thẻ "anh em" khác của cùng từ, và từ đã ôn hôm nay, dời sang mai) nên chúng tính vào cột Mai.
    const done = await S.todayReviews();
    const seen = new Set(done.map((r) => r.entryId));
    const today = new Set();
    for (const c of cards) {
      let d = Math.max(0, Math.floor((c.due - start) / DAY));
      if (d === 0) {
        const learning = c.state === 1 || c.state === 3;
        if (!learning && c.type !== 'gram') {
          if (seen.has(c.entryId) || today.has(c.entryId)) d = 1;
          else today.add(c.entryId);
        }
      }
      if (d < 7) fc[d]++;
    }
    // chuỗi ngày học liên tiếp
    const all = await DB.db.reviews.orderBy('ts').reverse().limit(20000).toArray();
    const days = new Set(all.map((r) => S.dayKey(r.ts)));
    let streak = 0, t = Date.now();
    if (!days.has(S.dayKey(t))) t -= DAY;            // hôm nay chưa học thì tính tới hôm qua
    while (days.has(S.dayKey(t))) { streak++; t -= DAY; }
    return { cards: cards.length, senses, entries, mature, forecast: fc, streak, total: all.length };
  };

  S.fmtIvl = (ms) => {
    const m = ms / 6e4;
    if (m < 1) return '<1 ph';
    if (m < 60) return Math.round(m) + ' ph';
    const h = m / 60;
    if (h < 24) return Math.round(h) + ' giờ';
    const d = h / 24;
    if (d < 30) return Math.round(d) + ' ngày';
    if (d < 365) return Math.round(d / 30) + ' tháng';
    return (d / 365).toFixed(1).replace('.0', '') + ' năm';
  };

  window.SRS = S;
})();
