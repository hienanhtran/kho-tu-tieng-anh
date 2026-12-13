/* Hộp từ mới: bạn ghi lại từ / cụm từ gặp mà chưa hiểu. Danh sách được đồng bộ lên Supabase (bảng inbox);
   Claude đọc danh sách, phân tích (nghĩa, word family, cụm động từ, câu ví dụ) rồi đưa vào kho ở bản dữ liệu sau.
   Mục nào đã có trong kho thì hiện "Đã vào kho" và mở được ngay. */
(function () {
  const { $, esc } = U;
  const G = {};
  const DICT = 'https://api.dictionaryapi.dev/api/v2/entries/en/';
  const norm = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');

  function inKho(head) {
    if (!window.Kho || !Kho.data) return null;
    const k = norm(head);
    for (const t of ['word', 'phrase', 'specialized']) {
      const e = Kho.data[t].find((x) => norm(x.head) === k);
      if (e) return e;
    }
    return null;
  }

  /* ───────── xem trước từ điển khi gõ ───────── */
  let tPrev = null, lastQ = '';
  async function preview() {
    const q = norm($('#ghiWord').value);
    const box = $('#ghiPrev');
    if (q === lastQ) return;
    lastQ = q;
    if (!q) { box.innerHTML = ''; return; }
    const e = inKho(q);
    if (e) {
      box.innerHTML = `<div class="ghi__have">“${esc(e.head)}” đã có trong kho. <button class="linkbtn" data-open="${e.id}">Xem ›</button></div>`;
      return;
    }
    if (q.split(' ').length > 4 || !navigator.onLine) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="hint">Đang tra từ điển…</div>';
    try {
      const res = await fetch(DICT + encodeURIComponent(q));
      if (q !== lastQ) return;
      if (!res.ok) { box.innerHTML = '<div class="hint">Từ điển chưa có mục này. Bạn cứ lưu, Claude sẽ phân tích.</div>'; return; }
      const d = (await res.json())[0] || {};
      const ipa = (d.phonetics || []).map((p) => p.text).find(Boolean) || d.phonetic || '';
      const defs = [];
      for (const m of d.meanings || []) for (const x of (m.definitions || []).slice(0, 2)) if (defs.length < 3) defs.push({ pos: m.partOfSpeech, def: x.definition });
      box.innerHTML = `<div class="ghi__dict"><div><b>${esc(d.word || q)}</b> <span class="ipa">${esc(ipa)}</span>
        <button class="btn btn--icon btn--sm" data-say="${esc(d.word || q)}" title="Nghe">🔊</button></div>
        <ol>${defs.map((x) => `<li><span class="tag">${esc(x.pos)}</span> ${esc(x.def)}</li>`).join('')}</ol>
        <div class="hint">Nghĩa tiếng Anh từ Free Dictionary. Claude sẽ bổ sung nghĩa tiếng Việt, word family, cụm từ và câu ví dụ.</div></div>`;
    } catch (err) { box.innerHTML = ''; }
  }

  /* ───────── danh sách ───────── */
  G.render = async () => {
    const all = (await DB.db.inbox.toArray()).sort((a, b) => b.ts - a.ts);
    const wait = all.filter((x) => !inKho(x.head)), done = all.filter((x) => inKho(x.head));
    $('#ghiCount').textContent = wait.length ? `${wait.length} từ đang chờ phân tích` : 'Không có từ nào đang chờ';
    const row = (x) => {
      const e = inKho(x.head);
      return `<div class="ghi__item">
        <div class="ghi__main"><b>${esc(x.head)}</b>${x.context ? `<div class="ghi__ctx">“${esc(x.context)}”</div>` : ''}${x.note ? `<div class="hint">${esc(x.note)}</div>` : ''}</div>
        <div class="ghi__side">${e ? `<button class="chip chip--ok" data-open="${e.id}">Đã vào kho ›</button>` : '<span class="chip">Chờ phân tích</span>'}
        <button class="btn btn--icon btn--sm" data-del="${x.id}" title="Xoá">✕</button></div></div>`;
    };
    $('#ghiList').innerHTML = (wait.length ? wait.map(row).join('') : '') +
      (done.length ? `<div class="ghi__sep">Đã vào kho</div>${done.map(row).join('')}` : '') ||
      '<div class="hint">Chưa có từ nào. Gặp từ lạ khi đọc hay nghe, ghi vào đây.</div>';
  };

  async function save(ev) {
    ev.preventDefault();
    const head = $('#ghiWord').value.trim().replace(/\s+/g, ' ');
    if (!head) return;
    const dup = (await DB.db.inbox.toArray()).find((x) => norm(x.head) === norm(head));
    if (dup) { U.toast('Từ này đã có trong hộp'); return; }
    const rec = { id: crypto.randomUUID(), head, context: $('#ghiCtx').value.trim(), note: $('#ghiNote').value.trim(), ts: Date.now() };
    await DB.db.inbox.put(rec);
    DB.mark('inbox', rec.id);
    $('#ghiForm').reset(); lastQ = ''; $('#ghiPrev').innerHTML = '';
    U.toast(inKho(head) ? 'Đã lưu. Từ này đã có trong kho.' : 'Đã lưu vào hộp từ mới');
    $('#ghiWord').focus();
    G.render();
  }

  G.init = () => {
    $('#ghiForm').addEventListener('submit', save);
    $('#ghiWord').addEventListener('input', () => { clearTimeout(tPrev); tPrev = setTimeout(preview, 600); });
    $('#view-ghi').addEventListener('click', async (ev) => {
      const o = ev.target.closest('[data-open]');
      if (o) { const id = o.dataset.open; for (const t of ['word', 'phrase', 'specialized']) { const e = Kho.data[t].find((x) => x.id === id); if (e) return Kho.openEntry(e); } }
      const s = ev.target.closest('[data-say]');
      if (s) return Speech.say(s.dataset.say);
      const d = ev.target.closest('[data-del]');
      if (d && confirm('Xoá từ này khỏi hộp?')) { await DB.db.inbox.delete(d.dataset.del); DB.mark('inbox', d.dataset.del, true); G.render(); }
    });
  };

  window.Ghi = G;
})();
