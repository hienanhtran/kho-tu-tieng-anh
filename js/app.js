/* Khởi động app: điều hướng, nạp dữ liệu lần đầu, màn Học (tạm), Ngữ pháp (ghi chép gốc), Cài đặt. */
(function () {
  const { $, $$, esc } = U;
  const VIEWS = [
    { id: 'kho', label: 'Kho từ' },
    { id: 'hoc', label: 'Ôn tập' },
    { id: 'ghi', label: 'Ghi từ' },
    { id: 'nguphap', label: 'Ngữ pháp' },
    { id: 'phatam', label: 'Phát âm' },
    { id: 'caidat', label: 'Cài đặt' },
  ];
  const DEFAULT_SETTINGS = { accent: 'en-GB', pronAuto: true, srs: {} };
  let settings = Object.assign({}, DEFAULT_SETTINGS);

  /* ───────── điều hướng ───────── */
  function buildNav() {
    $('#navTop').innerHTML = VIEWS.map((v) =>
      `<button class="navbtn" data-view="${v.id}">${v.label}</button>`).join('');
    $('#navBottom').innerHTML = VIEWS.map((v) =>
      `<button class="navbtn" data-view="${v.id}">${v.label}</button>`).join('');
    document.addEventListener('click', (ev) => {
      const b = ev.target.closest('.navbtn[data-view]');
      if (b) location.hash = b.dataset.view;
    });
    window.addEventListener('hashchange', show);
  }
  function show() {
    const id = (location.hash || '#kho').slice(1);
    const v = VIEWS.find((x) => x.id === id) ? id : 'kho';
    $$('.view').forEach((el) => el.classList.toggle('is-on', el.id === 'view-' + v));
    $$('.navbtn[data-view]').forEach((b) => b.classList.toggle('is-on', b.dataset.view === v));
    window.scrollTo(0, 0);
    if (v === 'hoc') renderHoc();
    if (v === 'nguphap') renderGrammar();
    if (v === 'ghi') Ghi.render();
    if (v === 'phatam') { PhatAm.render(); PhatAm.weak(); }
    if (v === 'caidat') renderData();
  }

  /* ───────── Ôn tập (bước 5): js/srs.js + js/hoc.js ───────── */
  function renderHoc() { Hoc.render(); }

  /* ───────── Ngữ pháp: ghi chép gốc, nhóm theo chủ điểm ───────── */
  let gramDone = false;
  async function renderGrammar() {
    if (gramDone) return;
    const notes = await DB.db.grammar.toArray();
    Gram.notes = notes;
    try { await Gram.load(); Gram.renderList(); } catch (e) { $('#gMeta').textContent = 'Lỗi: ' + e.message; }
    const groups = {};
    for (const g of notes) (groups[g.group || 'Khác'] ||= []).push(g);
    $('#gramList').innerHTML = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length).map((k) =>
      `<section class="group"><div class="group__head"><span class="group__name">${esc(k)}</span>
       <span class="group__count">${groups[k].length}</span><span class="group__caret">▾</span></div>
       <div class="grid" style="grid-template-columns:1fr">${groups[k].map((g) =>
        `<div class="wcard gnote" style="cursor:default"><h4>${esc(g.title)}</h4><div class="pre">${esc(g.content)}</div>
         <div class="hint" style="margin-top:6px">${esc(g.source || '')}</div></div>`).join('')}</div></section>`).join('');
    $('#gramList').addEventListener('click', (ev) => {
      const gh = ev.target.closest('.group__head');
      if (gh) gh.parentElement.classList.toggle('is-closed');
    });
    gramDone = true;
  }

  /* ───────── Cài đặt ───────── */
  async function renderData() {
    const c = await DB.counts();
    const at = await DB.getMeta('seededAt');
    const v = await DB.getMeta('seedVersion');
    $('#dataInfo').textContent = `Trong máy có ${U.fmt(c.word)} từ, ${U.fmt(c.phrase)} cụm từ, ${U.fmt(c.specialized)} thuật ngữ học, ` +
      `${U.fmt(c.sentence)} câu mẫu, ${U.fmt(c.grammar)} ghi chép ngữ pháp và ${U.fmt(c.glossary)} thuật ngữ tra cứu. ` +
      (at ? `Nạp bản tổng hợp số ${v} lúc ${new Date(at).toLocaleString('vi-VN')}.` : '');
    pronInfo();
  }
  function pronInfo() {
    if (!Kho.data) return;
    const list = Kho.data.word.concat(Kho.data.phrase);
    const has = list.filter((e) => e.ipa).length, auto = list.filter((e) => e.ipa_src === 'auto').length;
    const withAudio = [...Pron.cache.values()].filter((p) => p.ok && (p.audioUK || p.audioUS || p.audio)).length;
    const left = Pron.missing(list).length;
    $('#pronInfo').textContent = `Có IPA: ${U.fmt(has)} / ${U.fmt(list.length)} từ và cụm từ (tự lấy ${U.fmt(auto)}). ` +
      `Audio người thật đã lưu: ${U.fmt(withAudio)} từ. Còn ${U.fmt(left)} mục có thể thử lấy` +
      (left ? '.' : ' (các mục còn lại là câu/cụm dài, từ điển không có).');
  }

  // lấy IPA hàng loạt: nhanh khi bấm nút, chậm khi chạy nền
  async function runPron(fast) {
    if (Pron.running || !Kho.data) return;
    const list = Kho.data.word.concat(Kho.data.phrase);
    $('#btnPronAll').hidden = true; $('#btnPronStop').hidden = false;
    try {
      const r = await Pron.bulk(list, (d, t, f) => {
        if (fast || location.hash === '#caidat') U.status('#pronStatus', `Đang lấy ${d} / ${t}… (tìm thấy ${f})`);
        if (fast && d % 50 === 0) { pronInfo(); Kho.render(); }
      }, fast ? 300 : 1500);
      if (r) U.status('#pronStatus', Pron.stop ? `Đã dừng: lấy được IPA cho ${r.found} mục` :
        `Xong: thử ${r.done} mục, lấy được IPA cho ${r.found} mục`, 'ok');
    } catch (e) {
      U.status('#pronStatus', e.message, 'err');
    }
    $('#btnPronAll').hidden = false; $('#btnPronStop').hidden = true;
    pronInfo(); Kho.render();
  }
  async function updatePill() {
    const c = await DB.counts();
    $('#dbInfo').textContent = `${U.fmt(c.word + c.phrase + c.specialized)} mục`;
  }

  function bindSrs() {
    const c = Object.assign({}, SRS.DEFAULTS, settings.srs);
    c.kinds = Object.assign({}, SRS.DEFAULTS.kinds, (settings.srs || {}).kinds);
    c.types = Object.assign({}, SRS.DEFAULTS.types, (settings.srs || {}).types);
    $('#cfgNew').value = c.newPerDay < 0 ? '' : c.newPerDay; $('#cfgNewAll').checked = c.newPerDay < 0; $('#cfgNew').disabled = c.newPerDay < 0; $('#cfgMax').value = c.maxReviews;
    $('#cfgRet').value = String(c.retention); $('#cfgOrder').value = c.order;
    $('#cfgAutoAudio').checked = c.autoAudio;
    $$('[data-kind]', $('#view-caidat')).forEach((x) => { x.checked = !!c.kinds[x.dataset.kind]; });
    $$('[data-type]', $('#view-caidat')).forEach((x) => { x.checked = !!c.types[x.dataset.type]; });
    const save = async () => {
      const n = (id, lo, hi, d) => Math.min(hi, Math.max(lo, parseInt($(id).value, 10) || d));
      const kinds = {}, types = {};
      $$('[data-kind]', $('#view-caidat')).forEach((x) => { kinds[x.dataset.kind] = x.checked; });
      $$('[data-type]', $('#view-caidat')).forEach((x) => { types[x.dataset.type] = x.checked; });
      if (!Object.values(types).some(Boolean)) { types.en_vi = true; $('[data-type="en_vi"]').checked = true; }
      settings.srs = { v: 2, newPerDay: $('#cfgNewAll').checked ? -1 : n('#cfgNew', 0, 500, 20), maxReviews: n('#cfgMax', 10, 2000, 200),
        retention: parseFloat($('#cfgRet').value), order: $('#cfgOrder').value, kinds, types,
        autoAudio: $('#cfgAutoAudio').checked };
      await DB.setMeta('settings', settings);
      await SRS.setConfig(settings.srs);
      U.status('#srsStatus', 'Đã lưu cài đặt ôn tập', 'ok');
    };
    $$('input, select', $('#cfgNew').closest('.panel')).forEach((x) => x.addEventListener('change', save));
    $('#cfgNewAll').addEventListener('change', () => { $('#cfgNew').disabled = $('#cfgNewAll').checked; if (!$('#cfgNewAll').checked && !$('#cfgNew').value) $('#cfgNew').value = 20; });
  }

  // khoá bí mật (service_role / sb_secret_) không bao giờ được nằm trong app
  function isSecret(key) {
    if (/^sb_secret_/.test(key)) return true;
    if (!key.startsWith('eyJ')) return false;
    try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch (e) { return false; }
  }
  function bindSync() {
    const paint = async () => {
      const cfg = Sync.configured(), on = !!Sync.user;
      $('#syncSetup').hidden = cfg; $('#syncLogin').hidden = !cfg || on; $('#syncOn').hidden = !on;
      if (!cfg) { const c = Sync.config(); $('#sbUrl').value = c.url; $('#sbKey').value = c.key; }
      const pend = await Sync.pending();
      const last = Sync.last || await DB.getMeta('syncLast');
      if (on) $('#syncWho').innerHTML = `Đang đăng nhập: <b>${esc(Sync.user.email || '')}</b>`;
      const msg = Sync.err ? 'Lỗi: ' + Sync.err
        : Sync.busy ? 'Đang đồng bộ…'
        : on ? (last ? `Đồng bộ lần cuối ${new Date(last).toLocaleString('vi-VN')}. ` : '') + (pend ? `${pend} thay đổi đang chờ gửi.` : 'Không có thay đổi chờ gửi.')
        : pend ? `${pend} thay đổi trên máy này sẽ được gửi khi bạn đăng nhập.` : '';
      U.status('#syncStatus', msg, Sync.err ? 'err' : '');
      $('#dbInfo').textContent = on ? (Sync.err ? 'Lỗi đồng bộ' : Sync.busy ? 'Đang đồng bộ…' : 'Đã bật đồng bộ') : $('#dbInfo').textContent;
    };
    Sync.onChange(paint);
    $('#sbSave').addEventListener('click', async () => {
      const url = $('#sbUrl').value.trim(), key = $('#sbKey').value.trim();
      if (!/^https:\/\/.+\.supabase\.(co|in)\/?$/.test(url)) { U.status('#syncStatus', 'Địa chỉ phải có dạng https://xxxx.supabase.co', 'err'); return; }
      if (isSecret(key)) { U.status('#syncStatus', 'Đây là khoá bí mật (service_role / secret). Hãy dùng khoá anon hoặc publishable.', 'err'); return; }
      Sync.setConfig(url, key); await Sync.init(); paint();
    });
    $('#sbReset').addEventListener('click', () => { Sync.setConfig('', ''); paint(); });
    $('#syncLogin').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      U.status('#syncStatus', 'Đang đăng nhập…');
      try { await Sync.signIn($('#sbEmail').value.trim(), $('#sbPass').value); $('#sbPass').value = ''; }
      catch (e) { U.status('#syncStatus', e.message, 'err'); }
    });
    $('#sbNow').addEventListener('click', () => Sync.sync());
    $('#sbOut').addEventListener('click', async () => { if (confirm('Đăng xuất? Dữ liệu trong máy vẫn giữ nguyên.')) await Sync.signOut(); });
    window.addEventListener('kho-synced', async () => {
      settings = Object.assign({}, DEFAULT_SETTINGS, await DB.getMeta('settings', {}));
      Speech.accent = settings.accent;
    });
    paint();
  }

  function bindSettings() {
    bindSrs();
    bindSync();
    $('#cfgAccent').value = settings.accent;
    $('#cfgAccent').addEventListener('change', async (ev) => {
      settings.accent = Speech.accent = ev.target.value;
      await DB.setMeta('settings', settings);
      U.toast('Đã đổi giọng đọc');
    });
    // khoá Azure (chấm phát âm): chỉ trong localStorage của máy này
    const azc = Cham.cfg();
    $('#azKey').value = azc.key || ''; $('#azRegion').value = azc.region || '';
    $('#azLoc').value = azc.loc || 'en-US';
    $('#azLoc').addEventListener('change', () => { if (Cham.ready()) { const c = Cham.cfg(); Cham.setCfg(c.key, c.region, $('#azLoc').value); } });
    $('#azStatus').textContent = Cham.ready() ? 'Đã có khoá trên máy này.' : 'Chưa có khoá: Ôn tập vẫn thu âm và nghe xen kẽ được, nhưng chưa chấm điểm.';
    $('#azSave').addEventListener('click', async () => {
      if (!$('#azKey').value.trim() || !$('#azRegion').value.trim()) { $('#azStatus').textContent = 'Cần cả khoá và vùng.'; return; }
      Cham.setCfg($('#azKey').value, $('#azRegion').value, $('#azLoc').value);
      $('#azStatus').textContent = 'Đang thử kết nối Azure…';
      try { const b = await Cham.model('pronunciation'); await Cham.play(b); $('#azStatus').textContent = '✓ Kết nối được. Vào Ôn tập, lật thẻ rồi bấm 🎙 Đọc từ để chấm thử.'; }
      catch (e) { $('#azStatus').textContent = '✗ ' + (/401|403|auth|key/i.test(e.message) ? 'Khoá hoặc vùng không đúng.' : e.message); }
    });
    $('#azDel').addEventListener('click', () => { localStorage.removeItem('kho-azure'); $('#azKey').value = ''; $('#azRegion').value = ''; $('#azStatus').textContent = 'Đã xoá khoá khỏi máy này.'; });
    $('#cfgPronAuto').checked = settings.pronAuto;
    $('#cfgPronAuto').addEventListener('change', async (ev) => {
      settings.pronAuto = ev.target.checked;
      await DB.setMeta('settings', settings);
      if (settings.pronAuto) runPron(false); else Pron.stop = true;
    });
    $('#btnPronAll').addEventListener('click', () => {
      Pron.stop = true;                    // dừng lượt chạy nền (nếu có) rồi chạy nhanh
      const go = () => (Pron.running ? setTimeout(go, 200) : runPron(true));
      go();
    });
    $('#btnPronStop').addEventListener('click', () => { Pron.stop = true; settings.pronAuto = false;
      $('#cfgPronAuto').checked = false; DB.setMeta('settings', settings); });
    $('#btnTestVoice').addEventListener('click', async () => {
      const v = await Pron.say('pronunciation');
      U.status('#voiceStatus', v ? `Đang dùng giọng: ${v.name} (${v.lang})`
        : Speech.supported() ? 'Máy chưa có giọng tiếng Anh riêng, đang dùng giọng mặc định' : 'Trình duyệt không hỗ trợ đọc',
      v ? 'ok' : 'err');
    });
    $('#btnReseed').addEventListener('click', async (ev) => {
      ev.target.disabled = true;
      try {
        const r = await DB.seed((m) => U.status('#dataStatus', m));
        await Kho.load(); Kho.render(); Hoc.reset(); await renderData(); await updatePill();
        gramDone = false;
        U.status('#dataStatus', `Đã nạp ${U.fmt(r.entries)} mục` + (r.kept ? `, giữ nguyên ${r.kept} mục bạn đã sửa` : ''), 'ok');
      } catch (e) {
        U.status('#dataStatus', e.message, 'err');
      }
      ev.target.disabled = false;
    });
    $('#btnExport').addEventListener('click', async () => {
      const data = await DB.exportAll();
      U.download(`kho-tu-tieng-anh-sao-luu-${U.today()}.json`, JSON.stringify(data, null, 1));
      U.status('#dataStatus', `Đã xuất ${data.edited.length} mục đã sửa, ${data.cards.length} thẻ, ${data.reviews.length} lượt ôn`, 'ok');
    });
    $('#btnWipe').addEventListener('click', async () => {
      if (!confirm('Xoá toàn bộ dữ liệu của app trên máy này (kể cả lịch sử ôn) rồi nạp lại từ đầu?')) return;
      await DB.wipe();
      location.reload();
    });
  }

  /* ───────── khởi động ───────── */
  async function start() {
    buildNav();
    show();
    try {
      settings = Object.assign({}, DEFAULT_SETTINGS, await DB.getMeta('settings', {}));
      Speech.accent = settings.accent;
      bindSettings();
      Kho.init();
      Gram.init();
      Hoc.init();
      Ghi.init();
      PhatAm.init();
      await SRS.setConfig(settings.srs);
      $('#khoMeta').textContent = 'Đang mở kho…';
      const first = await DB.ensureSeeded((m) => { $('#khoMeta').textContent = m; });
      await Kho.load();
      Kho.render();
      updatePill();
      if (first === 'update') U.toast('Đã cập nhật kho từ lên bản mới');
      else if (first) U.toast('Đã nạp kho từ vào máy');
      show();
      if (settings.pronAuto) setTimeout(() => runPron(false), 4000);
      Sync.init();
    } catch (e) {
      console.error(e);
      $('#khoMeta').textContent = 'Lỗi: ' + e.message;
      U.toast(e.message, 'err');
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
