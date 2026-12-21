/* Bước 5: màn Ôn tập. Lật thẻ hoặc gõ đáp án, rồi tự chấm Lại / Khó / Tốt / Dễ.
   Phím tắt: Space hoặc Enter để lật / kiểm tra, 1–4 để chấm, Ctrl+Z để hoàn tác. */
(function () {
  const { $, esc } = U;
  const H = { card: null, phase: 'idle', t0: 0, verdict: null, skip: new Set() };
  const GRADES = [
    { g: 1, label: 'Lại', cls: 'again' }, { g: 2, label: 'Khó', cls: 'hard' },
    { g: 3, label: 'Tốt', cls: 'good' }, { g: 4, label: 'Dễ', cls: 'easy' },
  ];
  const POS = { n: 'danh từ', v: 'động từ', adj: 'tính từ', a: 'tính từ', adv: 'trạng từ', prep: 'giới từ',
    conj: 'liên từ', pron: 'đại từ', 'phr v': 'cụm động từ', idiom: 'thành ngữ', phrase: 'cụm từ' };

  let byId = null;
  const entry = (id) => {
    if (!byId) { byId = new Map(); for (const k of ['word', 'phrase', 'specialized']) for (const e of Kho.data[k]) byId.set(e.id, e); }
    return byId.get(id);
  };
  H.reset = () => { byId = null; };

  const say = (w, slow) => (window.Pron ? Pron.say(w, slow) : Speech.say(w));
  const posTags = (e) => (e.pos || []).map((p) => `<span class="tag tag--pos">${esc(POS[p] || p)}</span>`).join('');
  // tô đậm từ trong câu ví dụ
  const mark = (sentence, head) => {
    const f = SRS.findForm(sentence, head);
    if (!f) return esc(sentence);
    return esc(sentence.slice(0, f.start)) + '<mark>' + esc(f.text) + '</mark>' + esc(sentence.slice(f.end));
  };
  const hintOf = (w) => w.split(' ').map((x) => x[0] + x.slice(1).replace(/[a-z]/gi, '_')).join('  ');

  /* ───────── vẽ ───────── */
  async function bar() {
    const c = await SRS.counts();
    $('#hcNew').textContent = c.fresh; $('#hcLearn').textContent = c.learn; $('#hcRev').textContent = c.review;
    $('#hcDone').textContent = `Hôm nay đã ôn ${c.doneToday} lượt`;
    $('#hcUndo').disabled = !SRS.canUndo();
  }

  /* chọn phạm vi học và cách học */
  async function focusUi() {
    const f = await DB.getMeta('hocFocus', { src: '', type: '' });
    SRS.focus = { src: f.src || '', type: f.type || '' };
    const doms = Kho.domains ? Kho.domains() : [];
    const ti = await SRS.loadToday();
    const tn = ti.claude + ti.weak + ti.look;
    const pd = window.Cham ? (await Cham.due()).length : 0;
    $('#hocSrc').innerHTML = `<option value="">Tất cả (theo Cài đặt)</option>
      <option value="today">Bộ hôm nay (${tn} từ: hay sai, vừa tra, Claude chọn)</option><option value="word">Từ vựng</option>
      <option value="phrase">Cụm từ</option><option value="specialized">Chuyên ngành (tất cả)</option>
      ${doms.map(([d]) => `<option value="dom:${esc(d)}">Chuyên ngành: ${esc(d)}</option>`).join('')}
      <option value="gram">Ngữ pháp (câu đã đưa vào lịch)</option>
      <option value="pron">Luyện phát âm (${pd} từ đến hạn${window.Cham && !Cham.ready() ? ', cần khoá Azure' : ''})</option>`;
    $('#hocType').innerHTML = `<option value="">Trộn các kiểu (theo lịch)</option>` +
      SRS.TYPES.map((t) => `<option value="${t}">${esc(SRS.TYPE_NAME[t])}</option>`).join('');
    $('#hocSrc').value = SRS.focus.src; $('#hocType').value = SRS.focus.type;
    if ($('#hocSrc').value !== SRS.focus.src) { SRS.focus.src = ''; $('#hocSrc').value = ''; }
  }
  async function setFocus() {
    SRS.focus = { src: $('#hocSrc').value, type: $('#hocType').value };
    if (SRS.focus.src === 'today') await SRS.loadToday();
    await DB.setMeta('hocFocus', SRS.focus);
    H.skip = new Set(); H.card = null; H.phase = 'idle';
    try { await SRS.fillNew(); } catch (e) { /* bỏ qua */ }
    await H.next();
  }

  H.render = async () => {
    if (!window.Kho || !Kho.data) { $('#hocCard').innerHTML = '<p class="empty">Đang mở kho…</p>'; return; }
    try {
      const cfg = (await DB.getMeta('settings', {})).srs;
      await SRS.setConfig(cfg);
      if (!H.focusReady) { await focusUi(); H.focusReady = true; }
      await SRS.fillNew();
    } catch (e) {
      $('#hocCard').innerHTML = `<p class="empty">Lỗi: ${esc(e.message)}</p>`; return;
    }
    if (H.phase === 'idle' || !H.card) await H.next();
    else await bar();
    stats();
  };

  H.next = async () => {
    if (SRS.focus.src === 'pron') return pronNext();
    const c = await SRS.next(H.skip);
    H.card = c; H.verdict = null; H.given = '';
    if (!c && SRS.cfg.newPerDay < 0 && !H.refilled) {
      // không giới hạn từ mới: hết thẻ thì tự nạp đợt tiếp theo
      H.refilled = true;
      let n = 0; try { n = await SRS.fillNew(true); } catch (e) { /* bỏ qua */ }
      if (n) { H.refilled = false; return H.next(); }
    }
    H.refilled = false;
    if (!c) { H.phase = 'idle'; await done(); await bar(); return; }
    if (c.type === 'gram') {
      const [, tid, i] = c.id.split(':');
      await Gram.load();
      const t = Gram.byId(tid), p = t && (t.practice || [])[+i];
      if (!p) { H.skip.add(c.id); return H.next(); }
      H.gram = { t, p }; H.e = null; H.s = null; H.phase = 'front'; H.t0 = Date.now();
      gramFront(); await bar(); return;
    }
    const e = entry(c.entryId);
    const s = e && (e.senses || []).find((x) => x.id === c.senseId);
    if (!e || !s || (c.type === 'colloc' && !SRS.collocFor(e)) || (c.type === 'family' && !SRS.familyFor(e))) { H.skip.add(c.id); return H.next(); }   // từ đã bị xoá / đổi nội dung
    H.e = e; H.s = s; H.phase = 'front'; H.t0 = Date.now();
    front();
    await bar();
  };

  /* Luyện phát âm: các từ chấm chưa đạt, đến hạn đọc lại (giãn 1–3–7–14–30 ngày); hết thì gợi ý từ chứa âm bạn yếu */
  H.pskip = new Set();
  async function pronNext() {
    H.card = null; H.phase = 'pron';
    const list = (await Cham.due()).filter((o) => !H.pskip.has(o.t.toLowerCase()));
    const o = list[0];
    if (!o) {
      const weak = await Cham.weak(4);
      const sug = [...new Set(weak.flatMap((w) => [...(w.ex || []), ...PhatAm.examples(w.p)]))].slice(0, 10);
      $('#hocCard').innerHTML = `<div class="qc__type">Luyện phát âm</div><h3 style="text-align:center">Không còn từ đến hạn luyện phát âm</h3>
        <p class="hint" style="text-align:center">Từ nào bạn đọc dưới 80 điểm (trong Ôn tập hay tab Phát âm) sẽ quay lại đây theo lịch giãn dần.</p>
        ${sug.length ? `<p class="hint" style="text-align:center">Luyện thêm các từ chứa âm bạn hay sai (${weak.map((w) => '/' + esc(w.p) + '/').join(' ')}):</p>
          <div class="row" style="justify-content:center;flex-wrap:wrap">${sug.map((w) => `<button class="chip" data-ptry="${esc(w)}">${esc(w)}</button>`).join('')}</div>` : ''}
        <div id="hocCham"></div>`;
      act('');
      return;
    }
    const e = o.id ? entry(o.id) : null;
    $('#hocCard').innerHTML = `<div class="qc__type">Luyện phát âm · còn ${list.length} · lần trước ${o.score} điểm (tốt nhất ${o.best})</div>
      ${e && e.senses && e.senses[0] && e.senses[0].vi ? `<div class="qc__en" style="text-align:center">${esc(e.senses[0].vi)}</div>` : ''}<div id="hocCham"></div>`;
    Cham.mount($('#hocCham'), o.t, { ipa: e && e.head.toLowerCase() === o.t.toLowerCase() ? e.ipa : '', entryId: o.id });
    act('<button class="btn btn--primary" data-pnext>Từ tiếp ›</button>');
  }

  /* thẻ Luyện nhanh ngữ pháp */
  const gnorm = (x) => String(x || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[.!?]+$/, '').replace(/\s+/g, ' ').trim();
  function gramFront() {
    const { t, p } = H.gram;
    const q = esc(p.q).replace('___', '<span class="qc__blank">____</span>');
    const tag = `<div class="qc__type">Ngữ pháp · ${esc(t.title)}${H.card.state === 0 ? ' · <b>mới</b>' : ''}</div>`;
    const ctl = p.type === 'mcq'
      ? `<div class="gopts">${p.options.map((o, j) => `<button class="gopt" data-gopt="${j}">${esc(o)}</button>`).join('')}</div>`
      : `<form class="qc__form" id="qcForm"><input id="qcIn" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Gõ đáp án">
         <button class="btn btn--primary">Kiểm tra</button></form>`;
    $('#hocCard').innerHTML = `${tag}<div class="qc__ex qc__ex--big">${q}</div>${ctl}`;
    act('<button class="btn" data-giveup>Không biết</button>');
    const inp = $('#qcIn'); if (inp) setTimeout(() => inp.focus(), 30);
  }
  async function gramBack(given) {
    const { t, p } = H.gram;
    H.phase = 'back';
    const ans = p.type === 'mcq' ? p.options[p.a] : p.a[0];
    const ok = given != null && (p.type === 'mcq' ? +given === p.a : p.a.some((a) => gnorm(a) === gnorm(given)));
    H.verdict = ok ? 'ok' : 'bad';
    const shown = p.type === 'mcq' && given != null ? p.options[+given] : given;
    $('#hocCard').innerHTML = `<div class="qc__type">Ngữ pháp · ${esc(t.title)}</div>
      <div class="qc__res qc__res--${H.verdict}">${ok ? '✓ Đúng' : '✗ Chưa đúng'}${shown ? ` · bạn ${p.type === 'mcq' ? 'chọn' : 'gõ'}: <b>${esc(shown)}</b>` : ''}${ok ? '' : ` · đáp án: <b>${esc(ans)}</b>`}</div>
      <div class="qc__ex qc__ex--big">${esc(p.q).replace('___', `<b>${esc(ans)}</b>`)}</div>
      ${p.why ? `<div class="sense"><div class="sense__en">${esc(p.why)}</div></div>` : ''}
      <button class="linkbtn" data-gtopic="${t.id}">Xem lại chủ điểm ${esc(t.title)} ›</button>`;
    const iv = await SRS.preview(H.card);
    H.sugg = ok ? 3 : 1;
    act(`<div class="grades">${GRADES.map((x) => `<button class="grade grade--${x.cls}${x.g === H.sugg ? ' is-sugg' : ''}" data-grade="${x.g}">
      <b>${x.label}</b><small>${SRS.fmtIvl(iv[x.g])}</small><kbd>${x.g}</kbd></button>`).join('')}</div>`);
  }

  function front() {
    const { card, e, s } = H;
    const tag = `<div class="qc__type">${SRS.TYPE_NAME[card.type]}${card.state === 0 ? ' · <b>mới</b>' : ''}</div>`;
    let html = '';
    if (card.type === 'en_vi') {
      const x = (s.examples || []).find((y) => y && y.en);
      html = `${tag}<div class="qc__head">${esc(e.head)}</div>
        <div class="qc__line"><span class="d__ipa">${esc(e.ipa || '')}</span>${posTags(e)}
        <button class="spk" data-say="${esc(e.head)}">🔊</button></div>
        ${x ? `<div class="qc__ex">${mark(x.en, e.head)}</div>` : ''}`;
      act('<button class="btn btn--primary btn--wide" data-flip>Hiện nghĩa <kbd>Space</kbd></button>');
      if (SRS.cfg.autoAudio) say(e.head);
    } else {
      const ans = SRS.answers(e.head)[0];
      let q = '';
      if (card.type === 'vi_en') {
        q = `<div class="qc__vi">${esc(s.vi)}</div>${s.en ? `<div class="qc__en">${esc(s.en)}</div>` : ''}
          <div class="qc__line">${posTags(e)}<span class="qc__hint">${esc(hintOf(ans))}</span></div>`;
      } else if (card.type === 'listen') {
        q = `<div class="qc__listen"><button class="btn qc__play" data-say="${esc(e.head)}">🔊 Nghe</button>
          <button class="btn" data-say-slow="${esc(e.head)}">🐢 Chậm</button></div>
          <div class="qc__line" style="justify-content:center"><span class="qc__hint">${ans.split(' ').length > 1 ? ans.split(' ').length + ' từ' : ans.length + ' chữ cái'}</span></div>`;
        say(e.head);
      } else if (card.type === 'colloc') {
        const z = SRS.collocFor(e);
        H.colloc = z;
        const toks = z.pattern.split(/\s+/);
        q = `<div class="qc__ex qc__ex--big">${toks.map((t, i) => i === z.i ? `<span class="qc__blank">${z.answer.length <= 4 ? '____' : esc(hintOf(z.answer))}</span>` : esc(t)).join(' ')}</div>
          <div class="qc__en">${esc(z.vi || s.vi || '')}</div><div class="qc__line"><span class="hint">Điền giới từ / từ đi kèm còn thiếu</span></div>`;
      } else if (card.type === 'family') {
        const z = SRS.familyFor(e);
        H.family = z;
        q = `<div class="qc__vi">${esc(z.posVi)} của <b>${esc(e.head)}</b>?</div>
          ${z.vi ? `<div class="qc__en">${esc(z.vi)}</div>` : ''}<div class="qc__line"><span class="qc__hint">${esc(hintOf(z.w))}</span></div>`;
      } else {
        const z = SRS.clozeFor(e, s);
        H.cloze = z;
        q = `<div class="qc__ex qc__ex--big">${esc(z.ex.en.slice(0, z.start))}<span class="qc__blank">${esc(hintOf(z.text))}</span>${esc(z.ex.en.slice(z.end))}</div>
          <div class="qc__en">${esc(s.vi || s.en)}</div>`;
      }
      html = `${tag}${q}<form class="qc__form" id="qcForm"><input id="qcIn" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Gõ từ tiếng Anh">
        <button class="btn btn--primary">Kiểm tra</button></form>`;
      act('<button class="btn" data-giveup>Không nhớ</button>');
    }
    $('#hocCard').innerHTML = html;
    const inp = $('#qcIn');
    if (inp) setTimeout(() => inp.focus(), 30);
  }

  async function back() {
    const { card, e, s } = H;
    H.phase = 'back';
    let res = '';
    if (card.type !== 'en_vi') {
      const right = card.type === 'cloze' ? H.cloze.text : card.type === 'colloc' ? H.colloc.answer : card.type === 'family' ? H.family.w : e.head;
      const v = H.verdict;
      res = `<div class="qc__res qc__res--${v}">${v === 'ok' ? '✓ Đúng' : v === 'close' ? '≈ Gần đúng' : '✗ Chưa đúng'}
        ${H.given ? ` · bạn gõ: <b>${esc(H.given)}</b>` : ''}${v !== 'ok' ? ` · đáp án: <b>${esc(right)}</b>` : ''}</div>`;
    }
    const exs = (s.examples || []).filter((x) => x && x.en).slice(0, 2).map((x) =>
      `<div class="ex">${mark(x.en, e.head)} <button class="spk" data-say="${esc(x.en)}">🔊</button>${x.vi ? `<div class="ex__vi">${esc(x.vi)}</div>` : ''}</div>`).join('');
    const others = (e.senses || []).length > 1 ? `<div class="hint">Từ này có ${e.senses.length} nghĩa, mỗi nghĩa là một thẻ riêng.</div>` : '';
    $('#hocCard').innerHTML = `<div class="qc__type">${SRS.TYPE_NAME[card.type]}</div>${res}
      <div class="qc__head qc__head--sm">${esc(e.head)}</div>
      <div class="qc__line"><span class="d__ipa">${esc(e.ipa || '')}</span>${posTags(e)}
        <button class="spk" data-say="${esc(e.head)}">🔊</button><button class="spk" data-say-slow="${esc(e.head)}">🐢</button></div>
      <div class="sense">${s.vi ? `<div class="sense__vi">${esc(s.vi)}</div>` : ''}${s.en ? `<div class="sense__en">${esc(s.en)}</div>` : ''}${exs}</div>
      ${card.type === 'colloc' ? `<div class="sense"><div class="sense__vi">${esc(H.colloc.pattern)}</div>${H.colloc.vi ? `<div class="sense__en">${esc(H.colloc.vi)}</div>` : ''}${H.colloc.ex ? `<div class="ex">${esc(H.colloc.ex)}</div>` : ''}</div>` : ''}
      ${card.type === 'family' ? `<div class="sense"><div class="sense__vi">${esc(H.family.w)} <span class="tag">${esc(H.family.pos)}</span></div>${H.family.vi ? `<div class="sense__en">${esc(H.family.vi)}</div>` : ''}</div>` : ''}
      ${others}<button class="linkbtn" data-open="${e.id}">Xem đầy đủ trong kho ›</button>
      <div class="hoc__pron"><span class="hint">Luyện phát âm:</span><button class="btn btn--sm" data-pron="w">🎙 Đọc từ</button>${exs ? '<button class="btn btn--sm" data-pron="s">🎙 Đọc câu ví dụ</button>' : ''}</div>
      <div id="hocCham"></div>`;
    if (SRS.cfg.autoAudio && (card.type === 'vi_en' || card.type === 'cloze')) say(e.head);
    const iv = await SRS.preview(card);
    const sugg = card.type === 'en_vi' ? 3 : H.verdict === 'ok' ? 3 : H.verdict === 'close' ? 2 : 1;
    H.sugg = sugg;
    act(`<div class="grades">${GRADES.map((x) => `<button class="grade grade--${x.cls}${x.g === sugg ? ' is-sugg' : ''}" data-grade="${x.g}">
      <b>${x.label}</b><small>${SRS.fmtIvl(iv[x.g])}</small><kbd>${x.g}</kbd></button>`).join('')}</div>`);
  }

  function act(html) { $('#hocAct').innerHTML = html; }

  async function grade(g) {
    if (H.phase !== 'back' || !H.card) return;
    H.phase = 'busy';
    try { await SRS.answer(H.card, g, Date.now() - H.t0); } catch (e) { U.toast(e.message, 'err'); }
    await H.next();
    stats();
  }

  function submit() {
    const inp = $('#qcIn');
    if (!inp || H.phase !== 'front') return;
    if (!inp.value.trim()) { inp.focus(); return; }
    if (H.card.type === 'gram') { gramBack(inp.value.trim()); return; }
    H.given = inp.value.trim();
    const t = H.card.type;
    const answers = t === 'cloze' ? [SRS.norm(H.cloze.text)] : t === 'colloc' ? [H.colloc.answer] : t === 'family' ? SRS.answers(H.family.w) : SRS.answers(H.e.head);
    H.verdict = SRS.check(H.given, answers, H.card.type === 'cloze' ? H.e.head : null);
    back();
  }

  async function done() {
    const st = await SRS.stats();
    const tomorrow = st.forecast[1];
    $('#hocCard').innerHTML = `<div class="qc__done">🎉</div><h3 style="text-align:center">Hôm nay xong rồi</h3>
      <p class="hint" style="text-align:center">Ngày mai có khoảng ${tomorrow} thẻ đến hạn. Muốn học thêm thì nạp thêm từ mới.</p>`;
    act('<button class="btn" data-more>Học thêm 5 từ mới</button>');
  }

  async function stats() {
    const st = await SRS.stats();
    const max = Math.max(1, ...st.forecast);
    const lbl = ['Hôm nay', 'Mai', '+2', '+3', '+4', '+5', '+6'];
    $('#hocStats').innerHTML = `<h3 class="panel__title">Tiến độ</h3>
      <div class="counts">
        <div class="count"><b>${U.fmt(st.entries)}</b><span>từ đang học</span></div>
        <div class="count"><b>${U.fmt(st.senses)}</b><span>nghĩa</span></div>
        <div class="count"><b>${U.fmt(st.mature)}</b><span>thẻ đã vững (≥ 21 ngày)</span></div>
        <div class="count"><b>${st.streak}</b><span>ngày học liên tiếp</span></div>
      </div>
      <div class="sec__t" style="margin-top:14px">Thẻ đến hạn 7 ngày tới</div>
      <div class="fc">${st.forecast.map((n, i) => `<div class="fc__col" title="${n} thẻ"><span class="fc__n">${n || ''}</span>
        <i style="height:${Math.round((n / max) * 70) + 2}px"></i><span class="fc__l">${lbl[i]}</span></div>`).join('')}</div>
      <p class="hint">${SRS.cfg.newPerDay < 0 ? 'Từ mới không giới hạn (học hết đợt này app tự nạp đợt sau)' : `Mỗi ngày ${SRS.cfg.newPerDay} nghĩa mới`}, tối đa ${SRS.cfg.maxReviews} lượt ôn, mục tiêu nhớ ${Math.round(SRS.cfg.retention * 100)}%. Đổi trong Cài đặt.</p>`;
  }

  /* ───────── từ Kho: học / bỏ một từ ───────── */
  H.decorate = async (e, modal) => {
    if (!modal || e.ref) return;
    const body = modal.querySelector('.modal__body');
    const box = document.createElement('div');
    box.className = 'sec';
    body.prepend(box);
    const paint = async () => {
      const cards = await SRS.cardsOf(e.id);
      if (!cards.length) {
        box.innerHTML = `<div class="learnbox"><span>Chưa có trong lịch ôn.</span><button class="btn btn--sm btn--primary" data-learn>＋ Học từ này</button></div>`;
      } else {
        const next = Math.min(...cards.map((c) => c.due));
        const when = next <= Date.now() ? 'đến hạn ngay' : 'ôn lại sau ' + SRS.fmtIvl(next - Date.now());
        box.innerHTML = `<div class="learnbox is-on"><span>✓ Đang ôn ${cards.length} thẻ · ${when}</span>
          <button class="btn btn--sm" data-unlearn>Bỏ khỏi lịch ôn</button></div>`;
      }
    };
    box.addEventListener('click', async (ev) => {
      if (ev.target.closest('[data-learn]')) {
        await SRS.setConfig((await DB.getMeta('settings', {})).srs);
        const n = await SRS.introduce(e);
        U.toast(n ? `Đã thêm ${n} nghĩa vào lịch ôn` : 'Từ này chưa có nghĩa để ôn');
        paint();
      }
      if (ev.target.closest('[data-unlearn]')) {
        if (!confirm(`Bỏ "${e.head}" khỏi lịch ôn? Lịch sử ôn vẫn được giữ.`)) return;
        await SRS.forget(e.id); paint();
      }
    });
    paint();
  };

  /* ───────── sự kiện ───────── */
  H.init = () => {
    const view = $('#view-hoc');
    view.addEventListener('click', async (ev) => {
      const t = ev.target;
      if (t.closest('[data-flip]')) return back();
      if (t.closest('[data-giveup]')) { H.given = ''; H.verdict = 'bad'; return H.card && H.card.type === 'gram' ? gramBack(null) : back(); }
      const go = t.closest('[data-gopt]');
      if (go && H.phase === 'front' && H.card.type === 'gram') return gramBack(go.dataset.gopt);
      const gt = t.closest('[data-gtopic]');
      if (gt) { location.hash = 'nguphap'; setTimeout(() => Gram.open(gt.dataset.gtopic), 300); return; }
      const g = t.closest('[data-grade]');
      if (g) return grade(+g.dataset.grade);
      const sp = t.closest('[data-say]');
      if (sp) return say(sp.dataset.say);
      const sl = t.closest('[data-say-slow]');
      if (sl) return say(sl.dataset.saySlow, true);
      const pr = t.closest('[data-pron]');
      if (pr && H.e) {
        const x = (H.s.examples || []).find((y) => y && y.en);
        const text = pr.dataset.pron === 's' && x ? x.en : SRS.answers(H.e.head)[0] ? H.e.head.replace(/\(.*?\)/g, '').replace(/\b(sb|sth)\b/g, '').replace(/\s+/g, ' ').trim() : H.e.head;
        Cham.mount($('#hocCham'), text, { ipa: pr.dataset.pron === 'w' ? H.e.ipa : '', entryId: H.e.id });
        return;
      }
      if (t.closest('[data-pnext]')) { const r = $('#hocCham .ch__ref'); if (r) H.pskip.add(r.firstChild.textContent.trim().toLowerCase()); return pronNext(); }
      const pt = t.closest('[data-ptry]');
      if (pt) { Cham.mount($('#hocCham'), pt.dataset.ptry, {}); return; }
      if (t.closest('#hocCham')) return;
      const op = t.closest('[data-open]');
      if (op) { const e = entry(op.dataset.open); if (e) Kho.openEntry(e); return; }
      if (t.closest('[data-more]')) {
        let n = 0;
        const learned = new Set((await DB.db.cards.toArray()).map((c) => c.entryId));
        for (const e of SRS.pool()) { if (n >= 5) break; if (!learned.has(e.id)) n += await SRS.introduce(e); }
        U.toast(`Đã thêm ${n} nghĩa mới`);
        return H.next();
      }
      if (t.closest('#hcUndo')) {
        const c = await SRS.undo();
        if (c && c.type === 'gram') { await DB.db.cards.update(c.id, { due: Date.now() - 1 }); H.skip.delete(c.id); return H.next(); }
        if (c) { H.card = c; H.e = entry(c.entryId); H.s = H.e.senses.find((x) => x.id === c.senseId); H.phase = 'front'; H.t0 = Date.now(); front(); bar(); stats(); }
      }
    });
    view.addEventListener('submit', (ev) => { ev.preventDefault(); submit(); });
    $('#hocSrc').addEventListener('change', setFocus);
    $('#hocType').addEventListener('change', setFocus);
    document.addEventListener('keydown', (ev) => {
      if (location.hash !== '#hoc' || document.querySelector('.mask')) return;
      const typing = ev.target.tagName === 'INPUT';
      if (H.phase === 'front' && H.card && H.card.type === 'en_vi' && (ev.key === ' ' || ev.key === 'Enter')) { ev.preventDefault(); back(); return; }
      if (H.phase === 'back' && !typing) {
        if (/^[1-4]$/.test(ev.key)) { ev.preventDefault(); grade(+ev.key); return; }
        if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); grade(H.sugg || 3); return; }
      }
      if (H.phase === 'back' && typing && ev.key === 'Enter') { ev.preventDefault(); grade(H.sugg || 3); }
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'z' && !typing) { ev.preventDefault(); $('#hcUndo').click(); }
    });
  };

  window.Hoc = H;
})();
