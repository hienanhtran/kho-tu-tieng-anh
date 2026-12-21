/* Lớp dữ liệu trong máy: IndexedDB qua Dexie.
   Dữ liệu tổng hợp (app/data/seed.js) được nạp một lần; bản ghi bạn sửa trong app có cờ `edited`
   và được giữ lại khi nạp lại dữ liệu tổng hợp. Thay đổi của bạn được ghi vào hàng chờ outbox để js/sync.js gửi lên Supabase. */
(function () {
  const db = new Dexie('kho-tu-tieng-anh');
  db.version(1).stores({
    entries: 'id, kind, head, cefr, domain, updated',   // từ, cụm từ, thuật ngữ học được
    sentences: 'id, type',
    grammar: 'id, group',
    glossary: 'id, field',                                // từ điển chuyên ngành tải về (chỉ tra cứu)
    cards: 'id, entryId, due',                            // thẻ ôn (bước 5)
    reviews: '++id, cardId, ts',                          // lịch sử ôn (bước 5)
    meta: 'key',
  });
  db.version(2).stores({ pron: 'w' });                   // bước 3: IPA + audio tự lấy (bộ nhớ đệm)
  db.version(3).stores({                                 // bước 6: đồng bộ Supabase
    reviews: '++id, cardId, ts, uid',
    outbox: 'k, t',                                     // hàng chờ gửi lên mạng
  });
  db.version(4).stores({ inbox: 'id, ts' });           // hộp từ mới bạn ghi lại (đồng bộ lên Supabase)

  const DB = { db };

  DB.getMeta = async (key, def) => {
    const r = await db.meta.get(key);
    return r ? r.value : def;
  };
  const SYNCED_META = ['settings', 'gprog', 'newDay', 'lookups', 'phonStats', 'phonWords'];
  DB.setMeta = async (key, value) => {
    await db.meta.put({ key, value });
    if (window.Sync && SYNCED_META.includes(key)) Sync.mark('settings', key);
  };
  // ghi lại từ bạn tra trong Kho (mở mục, hoặc gõ tìm), để Claude dựa vào khi chọn từ mỗi sáng. Giữ 400 từ gần nhất.
  let lookT = null, lookQ = {};
  DB.logLookup = (head, found) => {
    head = String(head || '').trim().slice(0, 80);
    if (head.length < 2) return;
    lookQ[head.toLowerCase()] = { h: head, found: found !== false };
    clearTimeout(lookT);
    lookT = setTimeout(async () => {
      const q = lookQ; lookQ = {};
      const m = await DB.getMeta('lookups', { items: {} });
      const items = m.items || {}, now = Date.now();
      for (const [k, v] of Object.entries(q)) {
        const o = items[k] || { n: 0 };
        items[k] = { h: v.h, n: o.n + 1, last: now, found: v.found };
      }
      const keep = Object.entries(items).sort((a, b) => b[1].last - a[1].last).slice(0, 400);
      await DB.setMeta('lookups', { items: Object.fromEntries(keep) });
    }, 1500);
  };
  const mark = (t, ids, del) => (window.Sync ? Sync.mark(t, ids, del) : null);
  DB.mark = mark;

  async function loadSeed() {
    if (!window.SEED) await U.loadScript('data/seed.js?v=' + Date.now());
    if (!window.SEED) throw new Error('Không đọc được dữ liệu tổng hợp');
    return window.SEED;
  }

  // Nạp dữ liệu tổng hợp. keepEdited = true: giữ các mục bạn đã sửa trong app.
  DB.seed = async (onStep) => {
    const step = onStep || (() => {});
    step('Đang tải dữ liệu tổng hợp…');
    const S = await loadSeed();
    const edited = await db.entries.filter((e) => e.edited).toArray();
    const keep = new Set(edited.map((e) => e.id));
    step('Đang ghi vào máy…');
    await db.transaction('rw', db.entries, db.sentences, db.grammar, db.glossary, db.meta, async () => {
      if (keep.size) await db.entries.where('id').noneOf([...keep]).delete();
      else await db.entries.clear();
      await db.entries.bulkPut(S.entries.filter((e) => !keep.has(e.id)));
      await db.sentences.clear(); await db.sentences.bulkPut(S.sentences);
      await db.grammar.clear(); await db.grammar.bulkPut(S.grammar_notes);
      await db.glossary.clear(); await db.glossary.bulkPut(S.specialized);
      await db.meta.put({ key: 'seedVersion', value: S.version });
      await db.meta.put({ key: 'seededAt', value: new Date().toISOString() });
    });
    window.SEED = null;   // giải phóng bộ nhớ, dữ liệu đã nằm trong IndexedDB
    await DB.pruneCards();
    return { entries: S.entries.length, kept: keep.size };
  };

  // Bỏ thẻ ôn của mục / nghĩa không còn trong kho (mục bị xoá hoặc nghĩa đổi sau khi cập nhật dữ liệu).
  DB.pruneCards = async () => {
    const senses = new Set();
    await db.entries.each((e) => (e.senses || []).forEach((x) => senses.add(x.id)));
    const gone = (await db.cards.toArray()).filter((c) => c.type !== 'gram' && !senses.has(c.senseId)).map((c) => c.id);
    if (gone.length) { await db.cards.bulkDelete(gone); mark('cards', gone, true); }
    return gone.length;
  };

  DB.ensureSeeded = async (onStep) => {
    const v = await DB.getMeta('seedVersion');
    // data/seed-rev.js cho biết bản dữ liệu mới nhất; có bản mới thì tự nạp lại (giữ mục bạn đã sửa)
    if (v && !(window.SEED_REV > v)) return false;
    await DB.seed(onStep);
    return v ? 'update' : true;
  };

  DB.counts = async () => ({
    word: await db.entries.where('kind').equals('word').count(),
    phrase: await db.entries.where('kind').equals('phrase').count(),
    specialized: await db.entries.where('kind').equals('specialized').count(),
    sentence: await db.sentences.count(),
    grammar: await db.grammar.count(),
    glossary: await db.glossary.count(),
    cards: await db.cards.count(),
  });

  DB.saveEntry = async (e) => {
    await db.entries.put(Object.assign(e, { edited: true, updated: Date.now() }));
    mark('entries', e.id);
  };

  DB.exportAll = async () => ({
    app: 'kho-tu-tieng-anh', exportedAt: new Date().toISOString(),
    seedVersion: await DB.getMeta('seedVersion'),
    edited: await db.entries.filter((e) => e.edited).toArray(),
    cards: await db.cards.toArray(),
    reviews: await db.reviews.toArray(),
    settings: await DB.getMeta('settings', {}),
  });

  DB.wipe = async () => { db.close(); await Dexie.delete('kho-tu-tieng-anh'); };

  window.DB = DB;
})();
