/* Bước 4: Kho Ngữ pháp — danh sách chủ điểm, trang chi tiết, Luyện nhanh chấm ngay.
   Nội dung nằm ở data/grammar.js (build từ data/ngu-phap/*.json bằng tools/build_grammar.py).
   Điểm Luyện nhanh lưu trong IndexedDB (meta 'gprog'). Ghi chép gốc của bạn hiện ở cuối trang. */
(function () {
  const { $, $$, esc, fold } = U;
  const G = { data: null, prog: {}, q: '', level: '' };

  // *từ* → <mark>từ</mark>; còn lại thoát HTML
  const hl = (s) => esc(s).replace(/\*(.+?)\*/g, '<mark>$1</mark>');
  const plain = (s) => String(s || '').replace(/\*/g, '');
  const spk = (s) => `<button class="spk" data-say="${esc(plain(s).replace(/\s*\(.*?\)\s*/g, ' '))}" title="Nghe">🔊</button>`;
  const sec = (title, body, cls) => body ? `<div class="sec ${cls || ''}"><div class="sec__t">${title}</div>${body}</div>` : '';

  G.load = async () => {
    if (G.data) return G.data;
    if (!window.GRAMMAR) await U.loadScript('data/grammar.js?v=' + Date.now());
    G.data = window.GRAMMAR;
    G.prog = await DB.getMeta('gprog', {});
    for (const t of G.data.topics) t._s = fold([t.title, t.en, t.summary, t.group].join(' '));
    return G.data;
  };
  G.byId = (id) => G.data.topics.find((t) => t.id === id);

  /* ───────── danh sách chủ điểm ───────── */
  G.renderList = () => {
    const box = $('#gTopics');
    if (!G.data) return;
    const fq = fold(G.q.trim());
    const list = G.data.topics.filter((t) => (!G.level || t.level === G.level) && (!fq || t._s.includes(fq)));
    const ready = G.data.topics.filter((t) => t.ready).length;
    $('#gMeta').textContent = `${ready} / ${G.data.topics.length} chủ điểm đã biên soạn` +
      (fq || G.level ? ` · đang hiện ${list.length}` : '');
    const groups = {};
    for (const t of list) (groups[t.group] ||= []).push(t);
    box.innerHTML = G.data.groups.filter((g) => groups[g]).map((g) => {
      const ts = groups[g];
      const done = ts.filter((t) => t.ready).length;
      return `<section class="group"><div class="group__head"><span class="group__name">${esc(g)}</span>
        <span class="group__count">${done}/${ts.length}</span><span class="group__caret">▾</span></div>
        <div class="grid">${ts.map(card).join('')}</div></section>`;
    }).join('') || '<p class="empty">Không có chủ điểm nào khớp.</p>';
  };

  function card(t) {
    const p = G.prog[t.id];
    const score = p ? `<span class="tag ${p.best === p.total ? 'tag--cefr' : ''}" title="Điểm Luyện nhanh cao nhất">✓ ${p.best}/${p.total}</span>` : '';
    return `<div class="wcard gcard${t.ready ? '' : ' is-soon'}" data-topic="${t.id}">
      <div class="wcard__head">${esc(t.title)}</div>
      <div class="wcard__ipa">${esc(t.en)}</div>
      ${t.ready ? `<div class="wcard__vi">${esc(t.summary || '')}</div>` : '<div class="wcard__vi is-missing">Sắp có (đợt ' + t.batch + ')</div>'}
      <div class="wcard__tags"><span class="tag tag--pos">${t.level}</span>${score}</div></div>`;
  }

  /* ───────── trang chi tiết ───────── */
  G.open = async (id) => {
    const t = G.byId(id);
    if (!G.notes || !G.notes.length) G.notes = await DB.db.grammar.toArray();
    if (!t) return;
    if (!t.ready) { U.toast(`"${t.title}" sẽ có trong đợt biên soạn ${t.batch}`); return; }
    const head = `<div class="d__head" style="font-size:24px">${esc(t.title)}</div>
      <div class="d__line"><span class="d__ipa" style="font-family:inherit">${esc(t.en)}</span>
      <span class="tag tag--cefr">${t.level}</span><span class="tag tag--pos">${esc(t.group)}</span></div>`;

    const structure = `<table class="gtab"><tbody>${t.structure.map((s) => `<tr><th>${esc(s.label)}</th>
      <td><code class="formula">${esc(s.f)}</code>${s.ex ? `<div class="ex">${hl(s.ex)} ${spk(s.ex)}</div>` : ''}</td></tr>`).join('')}</tbody></table>`;
    const uses = `<ol class="guses">${t.uses.map((u) => `<li><b>${esc(u.u)}</b>
      <div class="ex">${hl(u.ex)} ${spk(u.ex)}${u.vi ? `<div class="ex__vi">${esc(u.vi)}</div>` : ''}</div></li>`).join('')}</ol>`;
    const examples = t.examples.map((x) => `<div class="ex">${hl(x.en)} ${spk(x.en)}<div class="ex__vi">${esc(x.vi || '')}</div></div>`).join('');
    const signals = (t.signals || []).length ? `<div class="chips">${t.signals.map((s) => `<span class="chip" style="cursor:default">${esc(s)}</span>`).join('')}</div>` : '';
    const notUse = (t.not_use || []).length ? `<ul class="gnot">${t.not_use.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '';
    const mistakes = (t.mistakes || []).map((m) => `<div class="gmis"><div><s>${esc(m.wrong)}</s> → <b>${esc(m.right)}</b></div>
      <div class="hint">${esc(m.why)}</div></div>`).join('');
    const c = t.compare;
    const compare = c ? `${c.title ? `<div class="gcmp__t">${esc(c.title)}</div>` : ''}<div class="gscroll"><table class="gtab gtab--cmp">
      <thead><tr>${c.cols.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${c.rows.map((r) => `<tr>${r.map((v, i) => i ? `<td>${esc(v)}</td>` : `<th>${esc(v)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    const related = (t.related || []).map((r) => G.byId(r)).filter(Boolean);
    const notes = userNotes(t);

    const body = `<p class="gsum">${esc(t.summary || '')}</p>` +
      sec('Cấu trúc', structure) +
      sec('Cách dùng', uses) +
      sec('Ví dụ minh hoạ', examples) +
      sec('Dấu hiệu nhận biết', signals) +
      sec('Mẹo nhớ', t.tip ? `<div class="gtip">💡 ${esc(t.tip)}</div>` : '') +
      sec('Khi nào KHÔNG dùng', notUse) +
      sec('Lỗi người Việt hay mắc', mistakes) +
      sec('Phân biệt', compare) +
      sec(`Luyện nhanh · ${t.practice.length} câu`, `<div class="gsrs" id="gSrs"></div><div id="gPractice"></div>`) +
      sec('Liên quan', related.length ? `<div class="chips">${related.map((r) =>
        `<button class="chip" data-topic="${r.id}">${esc(r.title)}${r.ready ? '' : ' <small>(sắp có)</small>'}</button>`).join('')}</div>` : '') +
      notes;
    const m = U.modal(head, body);
    m.classList.add('modal--wide');
    m.addEventListener('click', (ev) => {
      const s = ev.target.closest('[data-say]');
      if (s) { Speech.say(s.dataset.say); return; }
      const o = ev.target.closest('[data-topic]');
      if (o) G.open(o.dataset.topic);
    });
    practice(t, $('#gPractice'));
    srsBox(t);
  };

  // đưa / bỏ các câu Luyện nhanh của chủ điểm vào lịch ôn
  async function srsBox(t) {
    const box = $('#gSrs');
    if (!box || !window.SRS || !(t.practice || []).length) return;
    const n = await DB.db.cards.where('entryId').equals('G:' + t.id).count();
    box.innerHTML = n
      ? `<span class="hint">✓ ${n} câu đang trong lịch ôn.</span> <button class="linkbtn" data-gsrs-off>Bỏ khỏi lịch ôn</button>`
      : `<button class="btn btn--sm" data-gsrs-on>＋ Đưa ${t.practice.length} câu vào lịch ôn</button> <span class="hint">mỗi ngày 3 câu mới, ôn lại theo lịch FSRS</span>`;
    box.onclick = async (ev) => {
      if (ev.target.closest('[data-gsrs-on]')) { const k = await SRS.addGrammar(t); U.toast(`Đã đưa ${k} câu vào lịch ôn`); }
      else if (ev.target.closest('[data-gsrs-off]')) { await SRS.removeGrammar(t.id); U.toast('Đã bỏ khỏi lịch ôn'); }
      else return;
      srsBox(t);
    };
  }

  // ghi chép gốc của bạn có tên khớp với chủ điểm (ví dụ "Câu gián tiếp")
  function userNotes(t) {
    const keys = (t.notes || []).map(fold);
    if (!keys.length || !G.notes) return '';
    const hit = G.notes.filter((n) => keys.some((k) => fold(n.title).includes(k)));
    return sec('Ghi chép gốc của bạn', hit.map((n) => `<div class="gnote-in"><b>${esc(n.title)}</b><div class="pre">${esc(n.content)}</div></div>`).join(''));
  }

  /* ───────── Luyện nhanh ───────── */
  const norm = (s) => String(s || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[.!?]+$/, '').replace(/\s+/g, ' ').trim();

  function practice(t, box) {
    const items = t.practice;
    const state = items.map(() => null);   // null | true | false
    box.innerHTML = items.map((p, i) => {
      const q = esc(p.q).replace('___', '<span class="gblank">____</span>');
      const ctl = p.type === 'mcq'
        ? `<div class="gopts">${p.options.map((o, j) => `<button class="gopt" data-i="${i}" data-j="${j}">${esc(o)}</button>`).join('')}</div>`
        : `<form class="gfill" data-i="${i}"><input autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Gõ đáp án">
           <button class="btn btn--sm">Kiểm tra</button></form>`;
      return `<div class="gq" id="gq${i}"><div class="gq__q"><span class="gq__n">${i + 1}</span>${q}</div>${ctl}<div class="gq__fb"></div></div>`;
    }).join('') + `<div class="gscore" id="gScore"></div>`;

    const finish = async () => {
      const right = state.filter((x) => x === true).length;
      const el = $('#gScore');
      if (state.some((x) => x === null)) { el.textContent = `Đúng ${right} / ${items.length} (đã làm ${state.filter((x) => x !== null).length})`; return; }
      el.innerHTML = `Kết quả: <b>${right} / ${items.length}</b> ${right === items.length ? '🎉' : ''}
        <button class="btn btn--sm" id="gRetry">Làm lại</button>`;
      $('#gRetry').onclick = () => practice(t, box);
      const old = G.prog[t.id];
      G.prog[t.id] = { best: Math.max(right, old ? old.best : 0), total: items.length, last: right, ts: Date.now() };
      await DB.setMeta('gprog', G.prog);
      G.renderList();
    };
    const mark = (i, ok, given) => {
      state[i] = ok;
      const p = items[i], q = $('#gq' + i);
      q.classList.add(ok ? 'is-ok' : 'is-bad');
      const ans = p.type === 'mcq' ? p.options[p.a] : p.a[0];
      q.querySelector('.gq__fb').innerHTML = (ok ? '✓ Đúng. ' : `✗ Đáp án: <b>${esc(ans)}</b>. `) + esc(p.why || '');
      q.querySelector('.gblank') && (q.querySelector('.gblank').textContent = ans);
      finish();
    };
    box.onclick = (ev) => {
      const b = ev.target.closest('.gopt');
      if (!b) return;
      const i = +b.dataset.i;
      if (state[i] !== null) return;
      const ok = +b.dataset.j === items[i].a;
      $$('.gopt', $('#gq' + i)).forEach((x) => {
        x.disabled = true;
        if (+x.dataset.j === items[i].a) x.classList.add('is-right');
      });
      if (!ok) b.classList.add('is-wrong');
      mark(i, ok);
    };
    box.onsubmit = (ev) => {
      ev.preventDefault();
      const f = ev.target.closest('.gfill');
      const i = +f.dataset.i;
      if (state[i] !== null) return;
      const inp = f.querySelector('input');
      if (!inp.value.trim()) { inp.focus(); return; }
      const ok = items[i].a.some((a) => norm(a) === norm(inp.value));
      inp.disabled = true; f.querySelector('button').disabled = true;
      mark(i, ok);
    };
  }

  /* ───────── gắn sự kiện ───────── */
  G.init = () => {
    $('#gQ').addEventListener('input', U.debounce((ev) => { G.q = ev.target.value; G.renderList(); }, 150));
    $('#gLevel').addEventListener('change', (ev) => { G.level = ev.target.value; G.renderList(); });
    $('#gTopics').addEventListener('click', (ev) => {
      const gh = ev.target.closest('.group__head');
      if (gh) { gh.parentElement.classList.toggle('is-closed'); return; }
      const c = ev.target.closest('[data-topic]');
      if (c) G.open(c.dataset.topic);
    });
  };

  window.Gram = G;
})();
