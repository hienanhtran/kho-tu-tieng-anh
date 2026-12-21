/* Kho Phát âm: bảng 44 âm IPA (giọng Anh-Anh) và cặp âm tối thiểu, nghe bằng giọng đọc của máy.
   Mục "Nghe và chọn": máy đọc một từ trong cặp, bạn chọn từ vừa nghe. */
(function () {
  const { $, esc } = U;
  const P = {};

  // [ký hiệu, ví dụ (từ IPA), mẹo cho người Việt]
  const VOWELS = [
    ['iː', [['see', 'siː'], ['green', 'ɡriːn'], ['leave', 'liːv']], 'Như "i" kéo dài, môi bành ra như cười.'],
    ['ɪ', [['sit', 'sɪt'], ['live', 'lɪv'], ['busy', 'ˈbɪzi']], '"i" ngắn và lỏng, hơi ngả về "ê". Đừng kéo dài như iː.'],
    ['e', [['bed', 'bed'], ['said', 'sed'], ['friend', 'frend']], 'Gần "e" tiếng Việt nhưng miệng mở ít hơn.'],
    ['æ', [['cat', 'kæt'], ['bad', 'bæd'], ['plan', 'plæn']], 'Mở miệng rộng giữa "a" và "e". Hay bị đọc thành "e".'],
    ['ɑː', [['car', 'kɑː'], ['father', 'ˈfɑːðə'], ['heart', 'hɑːt']], '"a" dài, sâu trong họng.'],
    ['ɒ', [['hot', 'hɒt'], ['stop', 'stɒp'], ['want', 'wɒnt']], '"o" ngắn, tròn môi (giọng Anh).'],
    ['ɔː', [['saw', 'sɔː'], ['four', 'fɔː'], ['caught', 'kɔːt']], '"o" dài, tròn môi hơn ɒ.'],
    ['ʊ', [['book', 'bʊk'], ['put', 'pʊt'], ['could', 'kʊd']], '"u" ngắn, môi hơi tròn, không căng.'],
    ['uː', [['food', 'fuːd'], ['blue', 'bluː'], ['two', 'tuː']], '"u" dài, chu môi.'],
    ['ʌ', [['cup', 'kʌp'], ['love', 'lʌv'], ['money', 'ˈmʌni']], 'Gần "â/ơ" ngắn của tiếng Việt.'],
    ['ɜː', [['bird', 'bɜːd'], ['work', 'wɜːk'], ['learn', 'lɜːn']], '"ơ" dài, không tròn môi, không đọc âm r.'],
    ['ə', [['about', 'əˈbaʊt'], ['teacher', 'ˈtiːtʃə'], ['banana', 'bəˈnɑːnə']], 'Âm "ơ" rất nhẹ ở âm tiết không nhấn. Âm hay gặp nhất tiếng Anh.'],
    ['eɪ', [['day', 'deɪ'], ['make', 'meɪk'], ['eight', 'eɪt']], 'Trượt từ "e" sang "i": "ây".'],
    ['aɪ', [['my', 'maɪ'], ['time', 'taɪm'], ['buy', 'baɪ']], 'Như "ai".'],
    ['ɔɪ', [['boy', 'bɔɪ'], ['choice', 'tʃɔɪs'], ['coin', 'kɔɪn']], 'Như "oi".'],
    ['əʊ', [['go', 'ɡəʊ'], ['home', 'həʊm'], ['know', 'nəʊ']], 'Trượt từ "ơ" sang "u": "âu". Đừng đọc thành "ô".'],
    ['aʊ', [['now', 'naʊ'], ['house', 'haʊs'], ['out', 'aʊt']], 'Như "ao".'],
    ['ɪə', [['near', 'nɪə'], ['here', 'hɪə'], ['idea', 'aɪˈdɪə']], 'Như "ia".'],
    ['eə', [['hair', 'heə'], ['care', 'keə'], ['where', 'weə']], 'Trượt từ "e" sang "ơ".'],
    ['ʊə', [['tour', 'tʊə'], ['pure', 'pjʊə'], ['sure', 'ʃʊə']], 'Như "ua"; nhiều người Anh nay đọc thành ɔː.'],
  ];
  const CONS = [
    ['p', [['pen', 'pen'], ['happy', 'ˈhæpi'], ['stop', 'stɒp']], 'Bật hơi mạnh ở đầu từ. Ở cuối từ phải ngậm môi rõ.'],
    ['b', [['bad', 'bæd'], ['job', 'dʒɒb'], ['rubber', 'ˈrʌbə']], 'Rung dây thanh. Cuối từ không được đọc thành p.'],
    ['t', [['tea', 'tiː'], ['water', 'ˈwɔːtə'], ['cat', 'kæt']], 'Bật hơi như "th" tiếng Việt ở đầu từ; cuối từ phải có âm t.'],
    ['d', [['day', 'deɪ'], ['ladder', 'ˈlædə'], ['bed', 'bed']], 'Lưỡi chạm lợi trên (không phải "đ"). Cuối từ phải có âm d.'],
    ['k', [['key', 'kiː'], ['school', 'skuːl'], ['back', 'bæk']], 'Bật hơi ở đầu từ; cuối từ đọc rõ.'],
    ['ɡ', [['go', 'ɡəʊ'], ['bigger', 'ˈbɪɡə'], ['bag', 'bæɡ']], 'Rung dây thanh. bag ≠ back.'],
    ['f', [['fish', 'fɪʃ'], ['coffee', 'ˈkɒfi'], ['laugh', 'lɑːf']], 'Răng trên chạm môi dưới.'],
    ['v', [['very', 'ˈveri'], ['love', 'lʌv'], ['five', 'faɪv']], 'Như f nhưng rung. Cuối từ đừng bỏ âm.'],
    ['θ', [['think', 'θɪŋk'], ['three', 'θriː'], ['month', 'mʌnθ']], 'Đặt đầu lưỡi giữa hai hàm răng rồi thổi hơi. Không phải "th" hay "s".'],
    ['ð', [['this', 'ðɪs'], ['mother', 'ˈmʌðə'], ['with', 'wɪð']], 'Như θ nhưng rung dây thanh. Không phải "d".'],
    ['s', [['sun', 'sʌn'], ['city', 'ˈsɪti'], ['bus', 'bʌs']], 'Âm gió rõ, nhất là ở cuối từ (cats, likes).'],
    ['z', [['zoo', 'zuː'], ['easy', 'ˈiːzi'], ['rise', 'raɪz']], 'Rung dây thanh. Đuôi -s sau âm hữu thanh đọc là z (dogs).'],
    ['ʃ', [['she', 'ʃiː'], ['nation', 'ˈneɪʃn'], ['wash', 'wɒʃ']], 'Chu môi, "s" nặng như "s" miền Bắc phân biệt.'],
    ['ʒ', [['vision', 'ˈvɪʒn'], ['usually', 'ˈjuːʒuəli'], ['garage', 'ˈɡærɑːʒ']], 'Như ʃ nhưng rung dây thanh.'],
    ['h', [['hat', 'hæt'], ['behind', 'bɪˈhaɪnd'], ['who', 'huː']], 'Hơi thở nhẹ, không khàn như "h" tiếng Việt.'],
    ['tʃ', [['chair', 'tʃeə'], ['teacher', 'ˈtiːtʃə'], ['watch', 'wɒtʃ']], 'Như "ch" nhưng chu môi, bật mạnh.'],
    ['dʒ', [['job', 'dʒɒb'], ['age', 'eɪdʒ'], ['bridge', 'brɪdʒ']], 'Như tʃ nhưng rung dây thanh. Không phải "gi" tiếng Việt.'],
    ['m', [['man', 'mæn'], ['summer', 'ˈsʌmə'], ['time', 'taɪm']], 'Ngậm môi.'],
    ['n', [['no', 'nəʊ'], ['dinner', 'ˈdɪnə'], ['ten', 'ten']], 'Lưỡi chạm lợi trên.'],
    ['ŋ', [['sing', 'sɪŋ'], ['finger', 'ˈfɪŋɡə'], ['long', 'lɒŋ']], 'Như "ng". Không thêm âm k/g sau (sing, không "sinh-g").'],
    ['l', [['leg', 'leɡ'], ['hello', 'həˈləʊ'], ['feel', 'fiːl']], 'Đầu lưỡi chạm lợi. Cuối từ (feel, school) lưỡi vẫn phải nâng lên.'],
    ['r', [['red', 'red'], ['sorry', 'ˈsɒri'], ['try', 'traɪ']], 'Cong lưỡi, không rung như "r" tiếng Việt. Giọng Anh không đọc r ở cuối từ.'],
    ['w', [['we', 'wiː'], ['away', 'əˈweɪ'], ['quick', 'kwɪk']], 'Chu môi tròn như "qu". Khác v.'],
    ['j', [['yes', 'jes'], ['yellow', 'ˈjeləʊ'], ['use', 'juːz']], 'Như "d" miền Nam trong "da".'],
  ];
  // [nhóm, mẹo, các cặp]
  const PAIRS = [
    ['iː / ɪ', 'Âm dài – âm ngắn', [['sheep', 'ship'], ['leave', 'live'], ['seat', 'sit'], ['feel', 'fill'], ['heat', 'hit'], ['beat', 'bit']]],
    ['æ / e', 'Mở miệng rộng – hẹp', [['bad', 'bed'], ['man', 'men'], ['sad', 'said'], ['pan', 'pen'], ['bag', 'beg']]],
    ['ʌ / ɑː', 'Ngắn – dài', [['cut', 'cart'], ['hut', 'heart'], ['much', 'march'], ['cup', 'carp']]],
    ['ɒ / ɔː', 'Ngắn – dài', [['pot', 'port'], ['cot', 'caught'], ['shot', 'short'], ['spot', 'sport']]],
    ['ʊ / uː', 'Ngắn – dài', [['full', 'fool'], ['pull', 'pool'], ['look', 'Luke']]],
    ['ɜː / ɔː', 'Không tròn môi – tròn môi', [['work', 'walk'], ['bird', 'board'], ['firm', 'form']]],
    ['θ / s', 'Lưỡi giữa răng – sau răng', [['think', 'sink'], ['thick', 'sick'], ['mouth', 'mouse'], ['thumb', 'some'], ['worth', 'worse']]],
    ['θ / t', 'Thổi hơi – bật', [['three', 'tree'], ['thin', 'tin'], ['thank', 'tank'], ['both', 'boat']]],
    ['ð / d', 'Lưỡi giữa răng – sau răng', [['they', 'day'], ['then', 'den'], ['those', 'doze'], ['breathe', 'breed']]],
    ['ʃ / s', 'Chu môi – không chu', [['ship', 'sip'], ['she', 'sea'], ['shoe', 'Sue'], ['shave', 'save']]],
    ['tʃ / ʃ', 'Bật – xát', [['chip', 'ship'], ['watch', 'wash'], ['cheap', 'sheep'], ['chair', 'share']]],
    ['v / w', 'Răng chạm môi – chu môi', [['vest', 'west'], ['vine', 'wine'], ['very', 'wary'], ['vet', 'wet']]],
    ['l / n', 'Hai âm hay lẫn', [['light', 'night'], ['low', 'no'], ['lot', 'not'], ['line', 'nine']]],
    ['l / r', 'Chạm lợi – cong lưỡi', [['light', 'right'], ['collect', 'correct'], ['lead', 'read'], ['glass', 'grass']]],
    ['s / z (cuối)', 'Âm cuối vô thanh – hữu thanh', [['rice', 'rise'], ['bus', 'buzz'], ['place', 'plays'], ['price', 'prize']]],
    ['k / ɡ (cuối)', 'Âm cuối', [['back', 'bag'], ['pick', 'pig'], ['lock', 'log'], ['duck', 'dug']]],
    ['p / b (cuối)', 'Âm cuối', [['cap', 'cab'], ['rope', 'robe'], ['tap', 'tab']]],
    ['t / d (cuối)', 'Âm cuối', [['bet', 'bed'], ['white', 'wide'], ['feet', 'feed'], ['write', 'ride']]],
    ['có / không âm cuối', 'Người Việt hay nuốt âm cuối', [['cart', 'car'], ['bike', 'by'], ['night', 'nigh'], ['seat', 'sea'], ['time', 'tie']]],
  ];

  // mẹo khẩu hình và cặp âm tối thiểu cho một âm (dùng khi chấm phát âm báo âm sai)
  const TIP = new Map([...VOWELS, ...CONS].map(([sym, , t]) => [sym, t]));
  TIP.set('ə', TIP.get('ə')); TIP.set('ɚ', TIP.get('ə'));
  P.tip = (p) => TIP.get(p) || '';
  P.examples = (p) => ([...VOWELS, ...CONS].find(([sym]) => sym === p) || [, []])[1].map((x) => x[0]);
  P.pairsFor = (p) => PAIRS.filter(([g]) => g.split(' (')[0].split(' / ').includes(p)).flatMap(([, , l]) => l);
  const say = (w, slow) => (window.Pron && !w.includes(',') ? Pron.say(w, slow) : Speech.say(w, slow ? 0.6 : undefined));

  function soundCard([sym, ex, tip]) {
    return `<div class="pa__card">
      <button class="pa__sym" data-say="${esc(ex.map((x) => x[0]).join(', '))}" title="Nghe ví dụ">/${esc(sym)}/</button>
      <div class="pa__ex">${ex.map(([w, ipa]) => `<button class="pa__w" data-say="${esc(w)}"><b>${esc(w)}</b> <span>/${esc(ipa)}/</span></button>`).join('')}</div>
      <div class="pa__tip">${esc(tip)}</div></div>`;
  }

  P.render = () => {
    const box = $('#paBox');
    if (box.dataset.done) return;
    box.dataset.done = '1';
    box.innerHTML = `
      <div class="panel" id="paWeak"></div>
      <div class="panel"><h3 class="panel__title">Nguyên âm <small class="hint">12 đơn, 8 đôi</small></h3>
        <p class="hint">Bấm ký hiệu để nghe cả ba ví dụ, bấm từng từ để nghe riêng. Từng từ dùng bản ghi âm từ điển khi có, nếu không thì giọng máy. Đổi giọng Anh/Mỹ trong Cài đặt.</p>
        <div class="pa__grid">${VOWELS.map(soundCard).join('')}</div></div>
      <div class="panel"><h3 class="panel__title">Phụ âm <small class="hint">24 âm</small></h3>
        <div class="pa__grid">${CONS.map(soundCard).join('')}</div></div>
      <div class="panel"><h3 class="panel__title">Cặp âm tối thiểu</h3>
        <p class="hint">Hai từ chỉ khác nhau một âm. Bấm để nghe từng từ, hoặc làm bài "Nghe và chọn" ở dưới.</p>
        ${PAIRS.map(([g, tip, list]) => `<div class="pa__pair"><div class="pa__pg"><b>/${esc(g.split(' (')[0]).replace(' / ', '/ – /')}/</b>${g.includes('(') ? ' ' + esc(g.slice(g.indexOf('('))) : ''} <span class="hint">${esc(tip)}</span></div>
          <div class="pa__pl">${list.map(([a, b]) => `<span class="pa__pp"><button class="chip" data-say="${esc(a)}">${esc(a)}</button><button class="chip" data-say="${esc(b)}">${esc(b)}</button></span>`).join('')}</div></div>`).join('')}
      </div>
      <div class="panel" id="paQuiz"></div>`;
    quiz();
    P.weak();
  };

  /* Âm bạn hay sai (từ kết quả chấm Azure): mẹo khẩu hình, cặp âm tối thiểu, từ luyện, và khung thu âm để luyện ngay */
  P.weak = async () => {
    const el = $('#paWeak');
    if (!el || !window.Cham) return;
    const list = await Cham.weak(8);
    const due = await Cham.due();
    if (!list.length) {
      el.innerHTML = `<h3 class="panel__title">Âm bạn hay sai</h3><p class="hint">${Cham.ready()
        ? 'Chưa đủ dữ liệu. Mỗi lần bạn bấm 🎙 trong Ôn tập, Azure chấm từng âm; âm nào điểm thấp lặp lại sẽ hiện ở đây kèm mẹo và cặp âm để luyện.'
        : 'Nhập khoá Azure ở Cài đặt → Chấm phát âm để app chấm từng âm và tìm ra các âm bạn hay sai.'}</p>
        ${due.length ? `<p>Có <b>${due.length}</b> từ đến hạn luyện phát âm: vào Ôn tập → chọn "Luyện phát âm".</p>` : ''}`;
      return;
    }
    el.innerHTML = `<h3 class="panel__title">Âm bạn hay sai <small class="hint">điểm trung bình gần đây, thấp nhất trước</small></h3>
      ${due.length ? `<p>Có <b>${due.length}</b> từ đến hạn luyện phát âm: vào Ôn tập → chọn "Luyện phát âm".</p>` : ''}
      ${list.map((o) => {
        const as = Object.entries(o.as || {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([x]) => '/' + esc(x) + '/').join(', ');
        const inPairs = new Set(P.pairsFor(o.p).slice(0, 5).flat());
        const words = [...new Set([...(o.ex || []), ...P.examples(o.p)])].filter((w) => !inPairs.has(w)).slice(0, 6);
        return `<div class="pa__weak"><div class="pa__wh"><b class="pa__sym pa__sym--sm">/${esc(o.p)}/</b>
            <span class="pa__avg ch__sc--${o.avg >= 60 ? 'mid' : 'bad'}">${o.avg}</span>
            <span class="hint">${o.n} lần đọc · sai ${o.bad}${as ? ` · hay thành ${as}` : ''}</span></div>
          <div class="pa__tip">${esc(P.tip(o.p) || '')}</div>
          <div class="pa__pl">${P.pairsFor(o.p).slice(0, 5).map(([a, b]) => `<span class="pa__pp"><button class="chip" data-prac="${esc(a)}">${esc(a)}</button><button class="chip" data-prac="${esc(b)}">${esc(b)}</button></span>`).join('')}
            ${words.map((w) => `<button class="chip" data-prac="${esc(w)}">${esc(w)}</button>`).join('')}</div></div>`;
      }).join('')}
      <div id="paPrac"></div><p class="hint">Bấm một từ để thu âm và chấm ngay.</p>`;
  };

  /* Nghe và chọn */
  let Q = null;
  function quiz() {
    const all = PAIRS.flatMap(([g, , list]) => list.map((p) => ({ g, p })));
    if (!Q) Q = { n: 0, ok: 0 };
    const it = all[Math.floor(Math.random() * all.length)];
    const pick = Math.random() < 0.5 ? 0 : 1;
    Q.cur = { it, pick };
    $('#paQuiz').innerHTML = `<h3 class="panel__title">Nghe và chọn <small class="hint">${Q.n ? `đúng ${Q.ok}/${Q.n}` : ''}</small></h3>
      <div class="pa__q"><button class="btn qc__play" data-qplay>🔊 Nghe</button><button class="btn" data-qslow>🐢 Chậm</button></div>
      <div class="pa__q">${it.p.map((w, i) => `<button class="btn pa__opt" data-qans="${i}">${esc(w)}</button>`).join('')}</div>
      <div class="pa__fb" id="paFb"><span class="hint">Cặp /${esc(it.g)}/</span></div>`;
    setTimeout(() => say(it.p[pick]), 250);
  }

  P.init = () => {
    $('#view-phatam').addEventListener('click', (ev) => {
      const pr = ev.target.closest('[data-prac]');
      if (pr) { Cham.mount($('#paPrac'), pr.dataset.prac, { onDone: () => {} }); $('#paPrac').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
      if (ev.target.closest('#paPrac')) return;
      const s = ev.target.closest('[data-say]');
      if (s && ev.target.closest('#paBox')) return say(s.dataset.say);
      if (!Q || !Q.cur) return;
      const { it, pick } = Q.cur;
      if (ev.target.closest('[data-qplay]')) return say(it.p[pick]);
      if (ev.target.closest('[data-qslow]')) return say(it.p[pick], true);
      const a = ev.target.closest('[data-qans]');
      if (a && !Q.cur.done) {
        Q.cur.done = true; Q.n++;
        const ok = +a.dataset.qans === pick;
        if (ok) Q.ok++;
        document.querySelectorAll('.pa__opt').forEach((b, i) => b.classList.add(i === pick ? 'is-right' : 'is-dim'));
        $('#paFb').innerHTML = `${ok ? '✓ Đúng' : `✗ Máy đọc <b>${esc(it.p[pick])}</b>`} · <button class="btn btn--sm" data-qnext>Câu tiếp</button>
          <button class="chip" data-say="${esc(it.p[0])}">${esc(it.p[0])}</button><button class="chip" data-say="${esc(it.p[1])}">${esc(it.p[1])}</button>`;
        return;
      }
      if (ev.target.closest('[data-qnext]')) return quiz();
      if (s) return say(s.dataset.say);
    });
  };

  window.PhatAm = P;
})();
