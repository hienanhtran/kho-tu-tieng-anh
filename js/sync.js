/* Bước 6: đồng bộ với Supabase.
   App vẫn chạy hoàn toàn từ IndexedDB. Mỗi thay đổi của bạn được ghi vào hàng chờ (bảng outbox);
   module này đẩy hàng chờ lên Supabase và kéo thay đổi từ máy khác về, chạy nền vài giây sau mỗi lần sửa,
   khi mở app, khi có mạng lại và mỗi phút một lần. Mất mạng thì hàng chờ cứ nằm đó, có mạng sẽ gửi tiếp.
   Xung đột: bản nào sửa sau (updated_at lớn hơn) thắng. */
(function () {
  const TABLES = ['entries', 'cards', 'review_log', 'settings', 'inbox'];
  const META_SYNCED = ['settings', 'gprog', 'newDay', 'lookups', 'phonStats', 'phonWords'];
  const CFG_KEY = 'kho-sb-config';
  const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
  // Điền sẵn dự án của bạn ở đây (khoá anon được phép công khai: dữ liệu đã khoá theo tài khoản).
  const DEFAULT_CFG = { url: 'https://mcynhcgacqcondbgnjyh.supabase.co', key: 'sb_publishable_o2vOR9AQT9wP4BBL8EKqDg_MSGX9o-O' };

  const Y = { client: null, user: null, busy: false, last: null, err: null, listeners: [] };
  const db = () => DB.db;

  Y.config = () => {
    try { return Object.assign({}, DEFAULT_CFG, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch (e) { return DEFAULT_CFG; }
  };
  Y.setConfig = (url, key) => {
    localStorage.setItem(CFG_KEY, JSON.stringify({ url: url.trim().replace(/\/+$/, ''), key: key.trim() }));
    Y.client = null;
  };
  Y.configured = () => { const c = Y.config(); return !!(c.url && c.key); };
  Y.onChange = (fn) => Y.listeners.push(fn);
  const emit = () => Y.listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

  async function client() {
    if (Y.client) return Y.client;
    if (!Y.configured()) throw new Error('Chưa nhập địa chỉ dự án Supabase');
    if (!window.supabase) await U.loadScript(SDK);
    const c = Y.config();
    Y.client = window.supabase.createClient(c.url, c.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'kho-sb-auth' } });
    Y.client.auth.onAuthStateChange((_ev, session) => { Y.user = session ? session.user : null; emit(); });
    return Y.client;
  }

  /* ───────── tài khoản ───────── */
  Y.init = async () => {
    if (!Y.configured()) { emit(); return; }
    try {
      const sb = await client();
      const { data } = await sb.auth.getSession();
      Y.user = data.session ? data.session.user : null;
      emit();
      if (Y.user) Y.sync();
    } catch (e) { Y.err = e.message; emit(); }
    window.addEventListener('online', () => Y.sync());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') Y.sync(); });
    setInterval(() => Y.sync(true), 60000);
  };
  Y.signIn = async (email, password) => {
    const sb = await client();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(viErr(error.message));
    Y.user = data.user; emit();
    return Y.sync();
  };
  Y.signUp = async (email, password) => {
    const sb = await client();
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) throw new Error(viErr(error.message));
    if (!data.session) return 'confirm';          // dự án đang bật xác nhận email
    Y.user = data.user; emit();
    await Y.sync();
    return 'ok';
  };
  Y.signOut = async () => {
    const sb = await client();
    await sb.auth.signOut();
    Y.user = null;
    await DB.setMeta('syncPull', {}); await DB.setMeta('syncUser', null);
    emit();
  };
  function viErr(m) {
    if (/invalid login/i.test(m)) return 'Sai email hoặc mật khẩu';
    if (/not confirmed/i.test(m)) return 'Email chưa được xác nhận: mở thư Supabase gửi và bấm link xác nhận';
    if (/already registered/i.test(m)) return 'Email này đã có tài khoản, hãy bấm Đăng nhập';
    if (/password should be/i.test(m)) return 'Mật khẩu cần ít nhất 6 ký tự';
    if (/fetch|network/i.test(m)) return 'Không kết nối được Supabase (kiểm tra mạng hoặc địa chỉ dự án)';
    return m;
  }

  /* ───────── hàng chờ ───────── */
  let timer = null;
  Y.mark = async (t, ids, deleted) => {
    const ts = Date.now();
    const rows = [].concat(ids).filter((x) => x != null).map((id) => ({ k: t + '|' + id, t, id: String(id), ts, deleted: !!deleted }));
    if (!rows.length) return;
    await db().outbox.bulkPut(rows);
    if (Y.user) { clearTimeout(timer); timer = setTimeout(() => Y.sync(), 4000); }
    emit();
  };
  Y.pending = () => db().outbox.count();

  // đánh dấu toàn bộ dữ liệu của bạn trên máy này để gửi lên (lần đầu đăng nhập trên máy)
  // Mỗi mục mang đúng thời điểm nó được sửa, để khi gộp với dữ liệu sẵn có trên mạng thì bản mới hơn thắng.
  // Cài đặt mang mốc 0: máy mới luôn nhận cài đặt từ mạng (nếu đã có).
  async function markAll() {
    const rows = [];
    const add = (t, id, ts) => rows.push({ k: t + '|' + id, t, id: String(id), ts: ts || 0, deleted: false });
    (await db().entries.filter((e) => e.edited).toArray()).forEach((e) => add('entries', e.id, e.updated));
    (await db().cards.toArray()).forEach((c) => add('cards', c.id, c.last || c.created));
    const revs = await db().reviews.toArray();
    const noUid = revs.filter((r) => !r.uid);
    for (const r of noUid) r.uid = crypto.randomUUID();
    if (noUid.length) await db().reviews.bulkPut(noUid);
    revs.forEach((r) => add('review_log', r.uid, r.ts));
    (await db().inbox.toArray()).forEach((x) => add('inbox', x.id, x.ts));
    META_SYNCED.forEach((k) => add('settings', k, 0));
    await db().outbox.bulkPut(rows);
  }

  /* ───────── chuyển dữ liệu ───────── */
  const strip = (e) => { const o = Object.assign({}, e); delete o._s; delete o._h; return o; };
  async function localRow(t, id) {
    if (t === 'entries') { const e = await db().entries.get(id); return e && e.edited ? strip(e) : null; }
    if (t === 'cards') return (await db().cards.get(id)) || null;
    if (t === 'review_log') { const r = await db().reviews.where('uid').equals(id).first(); if (!r) return null; const o = Object.assign({}, r); delete o.id; return o; }
    if (t === 'settings') { const m = await db().meta.get(id); return m ? { value: m.value } : null; }
    if (t === 'inbox') return (await db().inbox.get(id)) || null;
    return null;
  }
  const revive = (c) => {
    if (c && c.fsrs) for (const k of ['dueAt', 'lastReviewAt']) if (c.fsrs[k]) c.fsrs[k] = new Date(c.fsrs[k]);
    return c;
  };
  async function apply(t, row) {
    const d = row.data;
    if (t === 'entries') {
      if (row.deleted) return db().entries.delete(row.id);
      return db().entries.put(Object.assign(d, { edited: true }));
    }
    if (t === 'cards') {
      if (row.deleted) return db().cards.delete(row.id);
      return db().cards.put(revive(d));
    }
    if (t === 'review_log') {
      const old = await db().reviews.where('uid').equals(row.id).first();
      if (row.deleted) return old && db().reviews.delete(old.id);
      const r = Object.assign({}, d, { uid: row.id });
      if (old) r.id = old.id; else delete r.id;
      return db().reviews.put(r);
    }
    if (t === 'settings') {
      if (row.deleted) return db().meta.delete(row.id);
      return db().meta.put({ key: row.id, value: d.value });
    }
    if (t === 'inbox') {
      if (row.deleted) return db().inbox.delete(row.id);
      return db().inbox.put(Object.assign({}, d, { id: row.id }));
    }
  }

  const missing = (e) => e && (e.code === 'PGRST205' || e.code === '42P01' || /does not exist|schema cache/i.test(e.message || ''));

  /* ───────── đồng bộ ───────── */
  Y.sync = async (quiet) => {
    if (Y.busy || !Y.user || !navigator.onLine) return;
    Y.busy = true; Y.err = null; emit();
    let pulled = 0, pushed = 0;
    try {
      const sb = await client();
      const uid = Y.user.id;
      if ((await DB.getMeta('syncUser')) !== uid) {     // máy mới / tài khoản mới: gửi hết dữ liệu đang có
        await DB.setMeta('syncPull', {});
        await markAll();
        await DB.setMeta('syncUser', uid);
      }
      // 1) kéo thay đổi từ máy khác
      const since = await DB.getMeta('syncPull', {});
      const skip = new Set();
      const pend = new Map((await db().outbox.toArray()).map((o) => [o.k, o]));
      for (const t of TABLES) {
        let mark = since[t] || '1970-01-01T00:00:00Z';
        for (;;) {
          const { data, error } = await sb.from(t).select('id,data,deleted,updated_at,server_ts')
            .gt('server_ts', mark).order('server_ts').limit(1000);
          if (error && missing(error)) { skip.add(t); break; }   // bảng chưa tạo trên Supabase: bỏ qua, giữ hàng chờ
          if (error) throw error;
          for (const row of data) {
            const p = pend.get(t + '|' + row.id);
            if (p && p.ts > row.updated_at) continue;    // bản trong máy mới hơn: giữ, sẽ đẩy lên
            await apply(t, row);
            if (p) { await db().outbox.delete(p.k); pend.delete(p.k); }
            pulled++;
          }
          if (data.length) mark = data[data.length - 1].server_ts;
          since[t] = mark;
          if (data.length < 1000) break;
        }
      }
      await DB.setMeta('syncPull', since);
      // 2) đẩy hàng chờ lên
      const box = await db().outbox.toArray();
      for (const t of TABLES) {
        if (skip.has(t)) continue;
        const items = box.filter((o) => o.t === t);
        for (let i = 0; i < items.length; i += 400) {
          const chunk = items.slice(i, i + 400);
          const rows = [];
          for (const o of chunk) {
            const d = o.deleted ? null : await localRow(t, o.id);
            rows.push({ user_id: uid, id: o.id, data: d ? JSON.parse(JSON.stringify(d)) : {}, deleted: !d, updated_at: o.ts });
          }
          const { error } = await sb.from(t).upsert(rows, { onConflict: 'user_id,id' });
          if (error) throw error;
          // xoá khỏi hàng chờ, trừ mục vừa bị sửa tiếp trong lúc gửi
          for (const o of chunk) { const cur = await db().outbox.get(o.k); if (cur && cur.ts === o.ts) await db().outbox.delete(o.k); }
          pushed += rows.length;
        }
      }
      Y.last = Date.now();
      await DB.setMeta('syncLast', Y.last);
      if (pulled) {
        if (window.Kho) { await Kho.load(); Kho.render(); }
        if (window.Hoc) { Hoc.reset(); if (location.hash === '#hoc') Hoc.render(); }
        if (window.Ghi && location.hash === '#ghi') Ghi.render();
        const s = await DB.getMeta('settings', null);
        if (s && window.SRS) SRS.setConfig(s.srs);
        window.dispatchEvent(new Event('kho-synced'));
      }
      if (!quiet && (pulled || pushed)) U.toast(`Đã đồng bộ: gửi ${pushed}, nhận ${pulled} thay đổi`);
    } catch (e) {
      Y.err = viErr(e.message || String(e));
      console.error('sync', e);
    }
    Y.busy = false; emit();
    return { pulled, pushed };
  };

  window.Sync = Y;
})();
