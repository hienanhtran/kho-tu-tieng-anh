/* Kho: danh sách từ / cụm từ / câu mẫu / chuyên ngành, nhóm, tìm kiếm, lọc và xem chi tiết. */
(function () {
  const { $, esc, fold } = U;
  const PAGE = 30;                       // số thẻ hiện ban đầu trong mỗi nhóm
  const CEFR_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'Chưa rõ'];
  const POS_NAME = {
    n: 'Danh từ', v: 'Động từ', adj: 'Tính từ', a: 'Tính từ', adv: 'Trạng từ', prep: 'Giới từ',
    conj: 'Liên từ', pron: 'Đại từ', interj: 'Thán từ', 'phr v': 'Cụm động từ', idiom: 'Thành ngữ',
    phrase: 'Cụm từ', 'phr': 'Cụm từ',
  };
  const KIND_LABEL = { word: 'từ', phrase: 'cụm từ', sentence: 'câu', specialized: 'thuật ngữ' };
  const TAB_NAME = { word: 'Từ vựng', phrase: 'Cụm từ', sentence: 'Câu mẫu', specialized: 'Chuyên ngành' };

  const Kho = {
    state: { kind: 'word', q: '', groupBy: 'letter', filter: '' },
    data: null, byHead: new Map(), shown: {}, closed: new Set(),
  };

  /* ───────── nạp dữ liệu vào bộ nhớ ───────── */
  const senseText = (e) => (e.senses || []).map((s) => (s.vi || '') + ' ' + (s.en || '')).join(' ');
  const hasMeaning = (e) => (e.senses || []).some((s) => s.vi || s.en);

  Kho.load = async () => {
    const db = DB.db;
    const [entries, sentences, glossary] = await Promise.all([
      db.entries.toArray(), db.sentences.toArray(), db.glossary.toArray()]);
    Kho.byHead = new Map();
    for (const e of entries) {
      e._s = fold([e.head, (e.raw || []).join(' '), senseText(e)].join(' '));
      e._h = fold(e.head);
      if (!Kho.byHead.has(e._h)) Kho.byHead.set(e._h, e);
    }
    for (const s of sentences) {
      s._s = fold(s.text + ' ' + (s.vi || '') + ' ' + (s.topic || ''));
      s._h = fold(s.text);
    }
    // từ điển chuyên ngành tải về: hiện chung tab Chuyên ngành, đánh dấu "chỉ tra cứu"
    const ref = glossary.map((t) => ({
      id: t.id, kind: 'glossary', head: t.term, ref: true,
      senses: [{ id: t.id + '-1', vi: t.vi || '', en: t.note || '' }],
      domain: t.field, sources: [t.source], _h: fold(t.term),
      _s: fold(t.term + ' ' + (t.vi || '') + ' ' + (t.note || '')),
    }));
    Kho.data = {
      word: entries.filter((e) => e.kind === 'word'),
      phrase: entries.filter((e) => e.kind === 'phrase'),
      specialized: entries.filter((e) => e.kind === 'specialized').concat(ref),
      sentence: sentences,
    };
    // Tab Từ vựng là kho chính: mọi từ đơn, gồm cả thuật ngữ chuyên ngành một chữ (có nhãn "chuyên ngành").
    // Tab Chuyên ngành là tập con để lọc riêng.
    const specByHead = new Map();
    for (const e of Kho.data.specialized) if (!e.ref) specByHead.set(e._h || fold(e.head), e);
    const wordHeads = new Set();
    for (const e of Kho.data.word) {
      const sp = specByHead.get(e._h || fold(e.head));
      e._spec = sp ? (sp.domain || sp.category || 'chuyên ngành') : null;
      wordHeads.add(e._h || fold(e.head));
    }
    Kho.wordAll = Kho.data.word.concat(Kho.data.specialized.filter((e) => !e.ref && !/\s/.test(String(e.head).trim()) && !wordHeads.has(e._h || fold(e.head))))
      .sort((a, b) => (a._h || '').localeCompare(b._h || ''));
    Kho.shown = {};
    // IPA đã tải trước đây: dán vào các mục còn thiếu (không cần mạng)
    if (window.Pron) { await Pron.loadCache(); await Pron.applyCached(entries); }
    if (Kho.fillDomains) Kho.fillDomains();
  };

  /* ───────── nhóm & lọc ───────── */
  function groupKey(it, by, kind) {
    if (kind === 'sentence') {
      if (by === 'letter') return (it.text[0] || '#').toUpperCase().replace(/[^A-Z]/, '#');
      if (by === 'source') return shortSource(it.source);
      if (by === 'category') return it.topic || 'Không có chủ đề';
      return (it.type || 'Khác').replace(/\s*\(.*\)\s*$/, '');      // gộp "Đề Writing Task 2 (16/7/2016)"
    }
    switch (by) {
      case 'letter': return (it.head.replace(/^\(.*?\)\s*/, '')[0] || '#').toUpperCase().replace(/[^A-Z]/, '#');
      case 'cefr': return it.cefr || 'Chưa rõ';
      case 'type':
        if (kind === 'phrase') return cap((it.phrase && it.phrase.type) || 'phrase');
        if (kind === 'specialized') return it.domain || 'Khác';
        return POS_NAME[(it.pos || [])[0]] || (it.pos && it.pos[0]) || 'Chưa rõ từ loại';
      case 'category':
        if (kind === 'specialized') return (it.domain || 'Khác') + (it.category ? ' › ' + it.category : '');
        return it.category || 'Chưa có chủ đề';
      case 'source': return shortSource((it.sources || [])[0]);
      case 'status':
        if (it.ref) return 'Chỉ tra cứu (từ điển tải về)';
        if (!hasMeaning(it)) return 'Cần bổ sung nghĩa';
        if (!it.ipa) return 'Thiếu IPA (app sẽ tự lấy)';
        return 'Đầy đủ';
    }
    return 'Khác';
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const shortSource = (s) => (s || 'Không rõ').split(/[›/]/)[0].replace(/\.(xlsx?|docx?|txt)\s*$/i, '').trim() ||
    'Không rõ';

  function sortGroups(groups, by) {
    const keys = Object.keys(groups);
    if (by === 'letter') return keys.sort((a, b) => (a === '#') - (b === '#') || a.localeCompare(b));
    if (by === 'cefr') return keys.sort((a, b) => CEFR_ORDER.indexOf(a) - CEFR_ORDER.indexOf(b));
    return keys.sort((a, b) => groups[b].length - groups[a].length || a.localeCompare(b, 'vi'));
  }

  const listOf = (k) => (k === 'word' && Kho.wordAll ? Kho.wordAll : Kho.data[k] || []);
  function filtered() {
    const { kind, q, filter } = Kho.state;
    let list = listOf(kind);
    if (kind !== 'sentence' && filter) {
      list = list.filter((e) => filter === 'complete' ? hasMeaning(e)
        : filter === 'missing' ? !hasMeaning(e)
          : filter === 'multi' ? (e.senses || []).length > 1
            : filter === 'study' ? !e.ref
              : filter === 'ref' ? e.ref
                : filter.startsWith('dom:') ? e.domain === filter.slice(4) : true);
    }
    const fq = fold(q.trim());
    if (!fq) return list;
    const hits = list.filter((e) => e._s.includes(fq));
    // từ khớp đầu mục xếp trước
    const rank = (e) => (e._h === fq ? 0 : e._h.startsWith(fq) ? 1 : e._h.includes(fq) ? 2 : 3);
    return hits.sort((a, b) => rank(a) - rank(b) || a._h.length - b._h.length);
  }

  /* ───────── vẽ danh sách ───────── */
  function cardHtml(e, kind) {
    if (kind === 'sentence') {
      return `<div class="wcard" data-id="${esc(e.id)}">
        <button class="wcard__spk" data-say="${esc(e.text)}" title="Nghe">🔊</button>
        <div class="wcard__head" style="font-size:14px;font-weight:600">${esc(e.text)}</div>
        ${e.vi ? `<div class="wcard__vi">${esc(e.vi)}</div>` : ''}
        <div class="wcard__tags"><span class="tag tag--pos">${esc((e.type || '').replace(/\s*\(.*\)$/, ''))}</span></div></div>`;
    }
    const s = (e.senses || [])[0] || {};
    const vi = s.vi || s.en || '';
    const tags = [];
    (e.pos || []).slice(0, 2).forEach((p) => tags.push(`<span class="tag tag--pos">${esc(p)}</span>`));
    if (e.cefr) tags.push(`<span class="tag ${e.cefr_est ? 'tag--est' : 'tag--cefr'}" title="${e.cefr_est ? 'Ước tính theo tần suất' : 'Mức CEFR'}">${esc(e.cefr)}</span>`);
    if ((e.senses || []).length > 1) tags.push(`<span class="tag">${e.senses.length} nghĩa</span>`);
    if (e.ref) tags.push('<span class="tag tag--pos">tra cứu</span>');
    if (kind === 'word' && (e.kind === 'specialized' || e._spec)) tags.push(`<span class="tag tag--spec" title="${esc(e.domain || e._spec || '')}">chuyên ngành</span>`);
    if (!vi) tags.push('<span class="tag tag--warn">thiếu nghĩa</span>');
    return `<div class="wcard" data-id="${esc(e.id)}">
      <button class="wcard__spk" data-word="${esc(e.head)}" title="Nghe">🔊</button>
      <div class="wcard__head">${esc(e.head)}</div>
      ${e.ipa ? `<div class="wcard__ipa">${esc(e.ipa)}</div>` : ''}
      <div class="wcard__vi${vi ? '' : ' is-missing'}">${esc(vi || 'Chưa có nghĩa')}</div>
      <div class="wcard__tags">${tags.join('')}</div></div>`;
  }

  Kho.render = () => {
    if (!Kho.data) return;
    const { kind, groupBy, q } = Kho.state;
    const list = filtered();
    const total = listOf(kind).length;
    $('#khoMeta').textContent = q || Kho.state.filter
      ? `${U.fmt(list.length)} / ${U.fmt(total)} ${KIND_LABEL[kind]}`
      : `${U.fmt(total)} ${KIND_LABEL[kind]}`;
    const root = $('#khoList');
    if (!list.length) {
      // gợi ý tab khác có kết quả, ví dụ tìm "churn" ở Từ vựng thì báo có ở Chuyên ngành
      const fq = fold(q.trim());
      const other = fq ? Object.keys(Kho.data).filter((k) => k !== kind)
        .map((k) => [k, listOf(k).filter((e) => e._s.includes(fq)).length]).filter(([, n]) => n) : [];
      root.innerHTML = `<div class="empty">Không tìm thấy ${KIND_LABEL[kind]} nào${q ? ` cho "${esc(q)}"` : ''}.` +
        (other.length ? `<div class="row" style="justify-content:center;margin-top:10px">${other.map(([k, n]) =>
          `<button class="btn" data-goto="${k}">Có ${U.fmt(n)} ${KIND_LABEL[k]} ở tab ${TAB_NAME[k]}</button>`).join('')}</div>` : '') +
        '</div>';
      return;
    }
    // đang tìm kiếm: một nhóm kết quả, xếp theo độ khớp
    const groups = {};
    if (q.trim()) groups['Kết quả tìm kiếm'] = list;
    else for (const e of list) (groups[groupKey(e, groupBy, kind)] ||= []).push(e);
    const keys = q.trim() ? ['Kết quả tìm kiếm'] : sortGroups(groups, groupBy);
    root.innerHTML = keys.map((k) => {
      const items = groups[k];
      const gid = kind + '|' + groupBy + '|' + k;
      const n = Kho.shown[gid] || PAGE;
      const closed = Kho.closed.has(gid);
      return `<section class="group${closed ? ' is-closed' : ''}" data-gid="${esc(gid)}">
        <div class="group__head"><span class="group__name">${esc(k)}</span>
        <span class="group__count">${U.fmt(items.length)}</span><span class="group__caret">▾</span></div>
        <div class="grid">${items.slice(0, n).map((e) => cardHtml(e, kind)).join('')}
        ${items.length > n ? `<button class="btn more" data-more="${esc(gid)}">Xem thêm ${U.fmt(Math.min(PAGE * 4, items.length - n))} / còn ${U.fmt(items.length - n)}</button>` : ''}
        </div></section>`;
    }).join('');
  };

  /* ───────── chi tiết ───────── */
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function highlight(text, head) {
    const h = esc(text);
    const w = head.replace(/^\(.*?\)\s*/, '').split(/\s+/)[0];
    if (!w || w.length < 3) return h;
    const stem = w.length > 5 ? w.slice(0, -1) : w;     // bắt cả dạng chia: absorb → absorbed
    return h.replace(new RegExp('\\b(' + reEsc(esc(stem)) + '[a-z]*)', 'gi'), '<mark>$1</mark>');
  }
  function exHtml(x, head) {
    return `<div class="ex">${x.ctx ? `<span class="ex__ctx">${esc(x.ctx)}</span>` : ''}${highlight(x.en || '', head)}
      <button class="spk" data-say="${esc(x.en || '')}" title="Nghe câu">🔊</button>
      ${x.vi ? `<div class="ex__vi">${esc(x.vi)}</div>` : ''}</div>`;
  }
  function chip(x) {
    const has = Kho.byHead.has(fold(x.w));
    return `<span class="chip"${has ? ` data-open="${esc(x.w)}"` : ''}>${esc(x.w)}${x.pos ? ` <small>${esc(x.pos)}</small>` : ''}${x.vi ? ` <small>· ${esc(x.vi)}</small>` : ''}</span>`;
  }
  const sec = (title, body) => body ? `<div class="sec"><div class="sec__t">${title}</div>${body}</div>` : '';

  Kho.openEntry = (e) => {
    if (e.text !== undefined && e.head === undefined) return openSentence(e);
    if (DB.logLookup) DB.logLookup(e.head, true);
    const tags = [];
    (e.pos || []).forEach((p) => tags.push(`<span class="tag tag--pos">${esc(POS_NAME[p] || p)}</span>`));
    if (e.cefr) tags.push(`<span class="tag ${e.cefr_est ? 'tag--est' : 'tag--cefr'}">${esc(e.cefr)}${e.cefr_est ? ' (ước tính)' : ''}</span>`);
    if (e.domain) tags.push(`<span class="tag">${esc(e.domain)}${e.category ? ' › ' + esc(e.category) : ''}</span>`);
    if (e.phrase && e.phrase.type) tags.push(`<span class="tag">${esc(e.phrase.type)}</span>`);
    if (e.ref) tags.push('<span class="tag tag--pos">Chỉ tra cứu, không ôn</span>');
    const head = `<div class="d__head">${esc(e.head)}</div>
      <div class="d__line"><span class="d__ipa" id="dIpa">${esc(e.ipa || '')}</span>
      <button class="spk" data-word="${esc(e.head)}">🔊 Nghe</button>
      <button class="spk" data-word-slow="${esc(e.head)}">🐢 Chậm</button>${tags.join('')}</div>`;

    const senses = (e.senses || []).map((s, i) => `<div class="sense">
      ${e.senses.length > 1 ? `<div class="sense__no">Nghĩa ${i + 1}</div>` : ''}
      ${s.vi ? `<div class="sense__vi">${esc(s.vi)}</div>` : ''}
      ${s.en ? `<div class="sense__en">${esc(s.en).replace(/\n/g, '<br>')}</div>` : ''}
      ${(s.examples || []).map((x) => exHtml(x, e.head)).join('')}</div>`).join('');
    const colloc = (e.collocations || []).map((c) => `<div class="colloc"><b>${esc(c.pattern)}</b>
      ${c.vi ? ` · ${esc(c.vi)}` : ''}${c.ex ? `<div class="ex">${highlight(c.ex, e.head)}</div>` : ''}</div>`).join('');
    const p = e.phrase || {};
    const phraseInfo = [
      p.when_to_use && ['Khi nào dùng', esc(p.when_to_use)],
      p.separable != null && ['Tách được', p.separable ? 'Có (put it off)' : 'Không'],
      p.formality && ['Sắc thái', esc(p.formality)],
      p.one_word && ['Từ đơn tương đương', esc(p.one_word)],
    ].filter(Boolean);
    const other = [
      (e.raw || []).length && ['Dạng đã gặp', esc(e.raw.join(', '))],
      e.freq > 0 && ['Tần suất', `${e.freq} / 8 (thang Zipf)`],
      e.band && ['IELTS band', esc(e.band)],
      e.context && ['Ngữ cảnh', esc(e.context)],
      e.category && !e.domain && ['Chủ đề', esc(e.category)],
      (e.sources || []).length && ['Nguồn', esc(e.sources.join('; '))],
    ].filter(Boolean);
    const kv = (rows) => rows.length ? `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : '';
    const AI = { head: 'chính tả', pos: 'từ loại', senses: 'nghĩa', examples: 'ví dụ', collocations: 'collocation', family: 'họ từ' };
    const flags = (e.flags || []).filter((f) => !/Thiếu IPA/.test(f))
      .concat((e.ai || []).length ? [`Claude bổ sung: ${[...new Set(e.ai.map((k) => AI[k] || k))].join(', ')}`] : []);

    const body =
      (hasMeaning(e) ? '' : '<p class="note-missing">Mục này chưa có nghĩa. Bạn có thể bổ sung ở bước sửa dữ liệu.</p>') +
      sec('Nghĩa', senses) +
      sec('Ví dụ', (e.examples || []).map((x) => exHtml(x, e.head)).join('')) +
      sec('Collocation · đi kèm', colloc) +
      sec('Cụm từ', kv(phraseInfo)) +
      sec('Họ từ', (e.family || []).length ? `<div class="chips">${e.family.map(chip).join('')}</div>` : '') +
      sec('Đồng nghĩa', (e.synonyms || []).length ? `<div class="chips">${e.synonyms.map(chip).join('')}</div>` : '') +
      sec('Trái nghĩa', (e.antonyms || []).length ? `<div class="chips">${e.antonyms.map(chip).join('')}</div>` : '') +
      sec('Thông tin khác', kv(other)) +
      sec('Ghi chú gốc của bạn', (e.orig || []).length ? `<ul class="orig">${e.orig.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '') +
      sec('Ghi chú dữ liệu', flags.length ? `<div class="hint">${flags.map(esc).join('<br>')}</div>` : '');
    const m = U.modal(head, body);
    if (window.Hoc && !e.ref) Hoc.decorate(e, m);
    if (!e.ipa && !e.ref) fillIpa(e);
  };

  // mục chưa có IPA: tự lấy khi mở, hiện ngay khi có
  async function fillIpa(e) {
    const el = $('#dIpa');
    if (!el || !Pron.askable(e.head)) return;
    el.textContent = 'đang lấy IPA…'; el.classList.add('is-loading');
    let p = null;
    try { p = await Pron.get(e.head); } catch (err) { /* giới hạn lượt hỏi */ }
    const ipa = Pron.ipaFor(p);
    if (ipa) await Pron.apply(e, p);
    const now = $('#dIpa');
    if (now) { now.textContent = ipa || ''; now.classList.remove('is-loading'); now.title = ipa ? 'IPA tự lấy từ Free Dictionary API' : ''; }
    if (ipa) Kho.render();
  }

  function openSentence(s) {
    const head = `<div class="d__head" style="font-size:21px">${esc(s.text)}</div>
      <div class="d__line"><button class="spk" data-say="${esc(s.text)}">🔊 Nghe</button>
      <button class="spk" data-say-slow="${esc(s.text)}">🐢 Chậm</button>
      <span class="tag tag--pos">${esc(s.type || '')}</span></div>`;
    const rows = [s.vi && ['Nghĩa', esc(s.vi)], s.topic && ['Chủ đề', esc(s.topic)], s.source && ['Nguồn', esc(s.source)]]
      .filter(Boolean);
    U.modal(head, `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`);
  }

  Kho.openByHead = (w) => {
    const e = Kho.byHead.get(fold(w));
    if (e) Kho.openEntry(e);
  };
  Kho.findById = (id) => {
    for (const k of Object.keys(Kho.data)) {
      const e = Kho.data[k].find((x) => x.id === id);
      if (e) return e;
    }
  };

  /* ───────── sự kiện ───────── */
  Kho.init = () => {
    const filterSel = $('#filter');
    const syncFilter = () => {
      const k = Kho.state.kind;
      filterSel.disabled = k === 'sentence';
      filterSel.querySelectorAll('[data-spec]').forEach((o) => { o.hidden = k !== 'specialized'; });
    };
    $('#segKind').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-kind]');
      if (!b) return;
      U.$$('#segKind .seg__btn').forEach((x) => x.classList.toggle('is-on', x === b));
      Kho.state.kind = b.dataset.kind;
      if ((Kho.state.filter.startsWith('dom:') || filterSel.querySelector(`option[value="${Kho.state.filter}"][data-spec]`)) && b.dataset.kind !== 'specialized') {
        Kho.state.filter = ''; filterSel.value = '';
      }
      syncFilter();
      Kho.render();
    });
    $('#q').addEventListener('input', U.debounce((ev) => { Kho.state.q = ev.target.value; Kho.render(); }, 160));
    // ghi từ đã gõ tìm (khi dừng gõ 2,5 giây): có trong kho hay chưa
    $('#q').addEventListener('input', U.debounce((ev) => {
      const q = ev.target.value.trim();
      if (q.length >= 3 && /^[a-z][a-z' -]*$/i.test(q) && DB.logLookup) DB.logLookup(q, Kho.byHead.has(U.fold(q)));
    }, 2500));
    $('#groupBy').addEventListener('change', (ev) => { Kho.state.groupBy = ev.target.value; Kho.render(); });
    filterSel.addEventListener('change', (ev) => { Kho.state.filter = ev.target.value; Kho.render(); });
    // lọc theo chuyên ngành (chỉ hiện ở tab Chuyên ngành)
    Kho.domains = () => {
      const c = {};
      for (const e of (Kho.data && Kho.data.specialized) || []) if (e.domain) c[e.domain] = (c[e.domain] || 0) + 1;
      return Object.entries(c).sort((a, b) => b[1] - a[1]);
    };
    Kho.fillDomains = () => {
      filterSel.querySelectorAll('[data-dom]').forEach((o) => o.remove());
      const g = document.createElement('optgroup');
      g.label = 'Chuyên ngành'; g.setAttribute('data-spec', ''); g.setAttribute('data-dom', '');
      g.innerHTML = Kho.domains().map(([d, n]) => `<option value="dom:${U.esc(d)}">${U.esc(d)} (${n})</option>`).join('');
      filterSel.appendChild(g);
      syncFilter();
    };
    syncFilter();

    $('#khoList').addEventListener('click', (ev) => {
      const wd = ev.target.closest('[data-word]');
      if (wd) { Pron.say(wd.dataset.word); return; }
      const say = ev.target.closest('[data-say]');
      if (say) { Speech.say(say.dataset.say); return; }
      const go = ev.target.closest('[data-goto]');
      if (go) { U.$(`#segKind [data-kind="${go.dataset.goto}"]`).click(); return; }
      const more = ev.target.closest('[data-more]');
      if (more) {
        const gid = more.dataset.more;
        Kho.shown[gid] = (Kho.shown[gid] || PAGE) + PAGE * 4;
        Kho.render(); return;
      }
      const gh = ev.target.closest('.group__head');
      if (gh) {
        const g = gh.parentElement, gid = g.dataset.gid;
        g.classList.toggle('is-closed');
        if (g.classList.contains('is-closed')) Kho.closed.add(gid); else Kho.closed.delete(gid);
        return;
      }
      const card = ev.target.closest('.wcard');
      if (card) {
        const e = Kho.findById(card.dataset.id);
        if (e) Kho.openEntry(e);
      }
    });

    // trong hộp thoại: nghe, nghe chậm, mở từ liên quan
    $('#modalRoot').addEventListener('click', (ev) => {
      const w = ev.target.closest('[data-word]');
      if (w) { Pron.say(w.dataset.word); return; }
      const ws = ev.target.closest('[data-word-slow]');
      if (ws) { Pron.say(ws.dataset.wordSlow, true); return; }
      const s = ev.target.closest('[data-say]');
      if (s) { Speech.say(s.dataset.say); return; }
      const sl = ev.target.closest('[data-say-slow]');
      if (sl) { Speech.say(sl.dataset.saySlow, 0.6); return; }
      const o = ev.target.closest('[data-open]');
      if (o) Kho.openByHead(o.dataset.open);
    });
  };

  window.Kho = Kho;
})();
