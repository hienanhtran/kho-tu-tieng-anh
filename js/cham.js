/* Chấm phát âm bằng Azure Pronunciation Assessment + luyện shadowing.
   - Khoá Azure chỉ lưu trong trình duyệt của máy này (localStorage), không đồng bộ, không nằm trong mã nguồn.
   - Một lần thu âm dùng cho cả hai việc: gửi Azure chấm từng âm vị, và giữ lại để nghe xen kẽ / so dạng sóng với giọng mẫu.
   - Giọng mẫu: giọng đọc thần kinh của Azure (có dạng sóng); chưa có khoá thì dùng giọng máy của trình duyệt.
   - Âm nào hay sai được ghi vào meta 'phonStats'; từ chấm dưới 80 vào hàng ôn phát âm 'phonWords' (giãn 1–3–7–14–30 ngày). */
(function () {
  const { $, esc } = U;
  const C = {};
  const SDK_URL = 'https://cdn.jsdelivr.net/npm/microsoft-cognitiveservices-speech-sdk@1.53.0/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js';
  const KEY = 'kho-azure';
  const PASS = 80;                 // điểm đạt cho một từ
  const DAY = 864e5;
  const STEPS = [1, 3, 7, 14, 30]; // khoảng ôn (ngày) cho hàng luyện phát âm

  /* ───────── cấu hình ───────── */
  C.cfg = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  C.setCfg = (key, region, loc) => localStorage.setItem(KEY, JSON.stringify({ key: key.trim(), region: region.trim().toLowerCase(), loc: loc || C.cfg().loc || 'en-US' }));
  C.ready = () => { const c = C.cfg(); return !!(c.key && c.region); };
  // Chuẩn chấm: Azure chỉ trả tên âm vị, "nghe như âm nào" và ngữ điệu đầy đủ với en-US, nên mặc định chấm theo giọng Mỹ.
  // Giọng mẫu đi theo chuẩn chấm để bạn bắt chước đúng giọng đang được chấm.
  const locale = () => C.cfg().loc || 'en-US';
  C.locale = locale;
  const VOICE = { 'en-GB': 'en-GB-SoniaNeural', 'en-US': 'en-US-JennyNeural' };
  async function sdk() {
    if (!window.SpeechSDK) await U.loadScript(SDK_URL);
    return window.SpeechSDK;
  }
  function speechConfig(S) {
    const c = C.cfg();
    const sc = S.SpeechConfig.fromSubscription(c.key, c.region);
    sc.speechRecognitionLanguage = locale();
    sc.speechSynthesisVoiceName = VOICE[locale()] || VOICE['en-GB'];
    sc.speechSynthesisOutputFormat = S.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3;
    return sc;
  }

  /* ───────── âm thanh ───────── */
  let actx = null;
  const ctx = () => (actx || (actx = new (window.AudioContext || window.webkitAudioContext)()));
  const modelCache = new Map();
  // giọng mẫu → AudioBuffer (Azure TTS). Không có khoá: null (dùng giọng máy, không có dạng sóng)
  C.model = async (text, slow) => {
    if (!C.ready()) return null;
    const k = locale() + '|' + (slow ? 's' : 'n') + '|' + text;
    if (modelCache.has(k)) return modelCache.get(k);
    const S = await sdk();
    const synth = new S.SpeechSynthesizer(speechConfig(S), null);
    const v = VOICE[locale()] || VOICE['en-GB'];
    const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale()}"><voice name="${v}"><prosody rate="${slow ? '-35%' : '-5%'}">${esc(text)}</prosody></voice></speak>`;
    const data = await new Promise((ok, no) => synth.speakSsmlAsync(ssml, (r) => { synth.close(); r.audioData && r.audioData.byteLength ? ok(r.audioData) : no(new Error(r.errorDetails || 'Không tạo được giọng mẫu')); }, (e) => { synth.close(); no(new Error(e)); }));
    const buf = await ctx().decodeAudioData(data.slice(0));
    buf._url = URL.createObjectURL(new Blob([data], { type: 'audio/mpeg' }));
    modelCache.set(k, buf);
    return buf;
  };
  /* Phát bằng thẻ <audio> dùng chung (không dùng Web Audio để phát): trên iPhone, Web Audio bị tắt tiếng khi gạt nút im lặng
     và bị chặn nếu không bắt đầu ngay trong cú chạm. Thẻ <audio> được "mở khoá" ở lần chạm đầu tiên rồi dùng lại mãi. */
  const el = new Audio(); el.preload = 'auto'; el.setAttribute('playsinline', '');
  C.el = el;
  const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
  let unlocked = false;
  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    try { if (!el.src || el.paused) { el.src = SILENT; const p = el.play(); if (p && p.catch) p.catch(() => { unlocked = false; }); } } catch (e) { unlocked = false; }
    try { const c = ctx(); if (c.state === 'suspended') c.resume(); } catch (e) { /* không có Web Audio */ }
  };
  ['touchend', 'pointerdown', 'click', 'keydown'].forEach((t) => document.addEventListener(t, unlock, { capture: true, passive: true }));
  let done0 = null;
  C.stop = () => { try { el.pause(); } catch (e) { /* bỏ qua */ } if (done0) { const d = done0; done0 = null; d(); } };
  // AudioBuffer → file WAV (để phát lại giọng bạn bằng thẻ <audio>)
  function wavUrl(buf) {
    const d = buf.getChannelData(0), sr = buf.sampleRate, n = d.length;
    const ab = new ArrayBuffer(44 + n * 2), v = new DataView(ab);
    const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, d[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }));
  }
  C.play = (buf, rate) => new Promise((done) => {
    C.stop();
    if (!buf) return done();
    const url = buf._url || (buf._url = wavUrl(buf));
    done0 = done;
    const fin = () => { if (done0 === done) { done0 = null; done(); } };
    el.onended = fin; el.onerror = fin;
    el.src = url; el.playbackRate = rate || 1;
    const p = el.play();
    if (p && p.catch) p.catch(() => {
      // trình duyệt chặn thẻ <audio>: thử Web Audio
      try {
        const c = ctx(); if (c.state === 'suspended') c.resume();
        const s = c.createBufferSource(); s.buffer = buf; s.connect(c.destination); s.onended = fin; s.start();
      } catch (e) { fin(); }
    });
  });

  // thu âm: giữ bản gốc (để nghe lại) và bản 16 kHz PCM 16-bit (để gửi Azure)
  C.record = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    const c = ctx(); if (c.state === 'suspended') await c.resume();
    const src = c.createMediaStreamSource(stream);
    const node = c.createScriptProcessor(4096, 1, 1);
    const chunks = [];
    node.onaudioprocess = (ev) => chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
    src.connect(node); node.connect(c.destination);
    const t0 = Date.now();
    return {
      stop() {
        node.disconnect(); src.disconnect(); stream.getTracks().forEach((t) => t.stop());
        const n = chunks.reduce((a, b) => a + b.length, 0);
        const all = new Float32Array(n); let o = 0; for (const ch of chunks) { all.set(ch, o); o += ch.length; }
        const trimmed = trim(all, c.sampleRate);
        const buf = c.createBuffer(1, Math.max(1, trimmed.length), c.sampleRate); buf.copyToChannel(trimmed, 0);
        return { buf, pcm: to16k(trimmed, c.sampleRate), ms: Date.now() - t0 };
      },
    };
  };
  // bỏ khoảng lặng đầu / cuối (để dạng sóng hai bên thẳng hàng)
  function trim(x, sr) {
    const win = Math.floor(sr * 0.02), th = 0.015;
    const loud = (i) => { let m = 0; for (let j = i; j < Math.min(x.length, i + win); j++) m = Math.max(m, Math.abs(x[j])); return m > th; };
    let a = 0; while (a < x.length && !loud(a)) a += win;
    let b = x.length; while (b > a && !loud(Math.max(0, b - win))) b -= win;
    const pad = Math.floor(sr * 0.12);
    return x.slice(Math.max(0, a - pad), Math.min(x.length, b + pad));
  }
  function to16k(x, sr) {
    const r = sr / 16000, n = Math.floor(x.length / r), out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * r), b = Math.min(x.length, Math.floor((i + 1) * r));
      let s = 0; for (let j = a; j < b; j++) s += x[j];
      const v = Math.max(-1, Math.min(1, s / Math.max(1, b - a)));
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return out;
  }

  /* ───────── chấm điểm ───────── */
  C.assess = async (text, pcm) => {
    const S = await sdk();
    const sc = speechConfig(S);
    const fmt = S.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1);
    const push = S.AudioInputStream.createPushStream(fmt);
    push.write(pcm.buffer.slice(0)); push.close();
    const rec = new S.SpeechRecognizer(sc, S.AudioConfig.fromStreamInput(push));
    const pa = new S.PronunciationAssessmentConfig(text, S.PronunciationAssessmentGradingSystem.HundredMark, S.PronunciationAssessmentGranularity.Phoneme, true);
    pa.phonemeAlphabet = 'IPA';
    pa.nbestPhonemeCount = 5;
    if (locale() === 'en-US' && 'enableProsodyAssessment' in pa) pa.enableProsodyAssessment = true;
    pa.applyTo(rec);
    const r = await new Promise((ok, no) => rec.recognizeOnceAsync((x) => { rec.close(); ok(x); }, (e) => { rec.close(); no(new Error(e)); }));
    if (r.reason === S.ResultReason.Canceled) {
      const d = S.CancellationDetails.fromResult(r);
      throw new Error(/401|auth/i.test(d.errorDetails) ? 'Khoá Azure hoặc vùng (region) không đúng' : d.errorDetails || 'Azure huỷ yêu cầu');
    }
    if (r.reason === S.ResultReason.NoMatch) throw new Error('Azure không nghe rõ. Thử nói to, gần micro hơn.');
    return C.parse(JSON.parse(r.properties.getProperty(S.PropertyId.SpeechServiceResponse_JsonResult)), text);
  };

  // SAPI → IPA (phòng khi máy chủ trả ký hiệu SAPI), và gộp ký hiệu Mỹ về bảng âm trong tab Phát âm
  const SAPI = { aa: 'ɑ', ae: 'æ', ah: 'ʌ', ao: 'ɔ', aw: 'aʊ', ax: 'ə', ay: 'aɪ', b: 'b', ch: 'tʃ', d: 'd', dh: 'ð', eh: 'ɛ', er: 'ɝ', ey: 'eɪ', f: 'f', g: 'ɡ', h: 'h', ih: 'ɪ', iy: 'i', jh: 'dʒ', k: 'k', l: 'l', m: 'm', n: 'n', ng: 'ŋ', ow: 'oʊ', oy: 'ɔɪ', p: 'p', r: 'ɹ', s: 's', sh: 'ʃ', t: 't', th: 'θ', uh: 'ʊ', uw: 'u', v: 'v', w: 'w', y: 'j', z: 'z', zh: 'ʒ' };
  const ALIAS = { i: 'iː', u: 'uː', ɛ: 'e', ɑ: 'ɑː', ɔ: 'ɔː', ɝ: 'ɜː', ɚ: 'ə', oʊ: 'əʊ', ɹ: 'r', g: 'ɡ', 'ɜːr': 'ɜː', 'ɑr': 'ɑː' };
  C.ph = (p) => { p = String(p || '').trim(); const q = SAPI[p.toLowerCase()] || p; return ALIAS[q] || q; };

  C.parse = (j, text) => {
    const nb = (j.NBest || [])[0] || {};
    const A = nb.PronunciationAssessment || {};
    const words = (nb.Words || []).map((w) => {
      const P = w.PronunciationAssessment || {};
      const fb = P.Feedback && P.Feedback.Prosody;
      const prosodyErr = [].concat(fb && fb.Break && fb.Break.ErrorTypes || [], fb && fb.Intonation && fb.Intonation.ErrorTypes || []).filter((x) => x && x !== 'None');
      return {
        w: w.Word, acc: P.AccuracyScore, err: P.ErrorType || 'None', prosody: prosodyErr,
        ph: (w.Phonemes || []).map((p) => {
          const pp = p.PronunciationAssessment || {};
          const heard = (pp.NBestPhonemes || []).map((x) => ({ p: C.ph(x.Phoneme), s: x.Score }));
          const want = C.ph(p.Phoneme);
          // "nghe như": chỉ khi Azure thấy một âm khác giống hơn âm cần đọc
          return { p: want, acc: pp.AccuracyScore, heard: heard[0] && heard[0].p !== want ? heard[0].p : '' };
        }),
      };
    });
    return {
      text, said: j.DisplayText || nb.Display || '',
      pron: A.PronScore, acc: A.AccuracyScore, flu: A.FluencyScore, comp: A.CompletenessScore, pros: A.ProsodyScore,
      words,
    };
  };

  /* ───────── thống kê âm yếu + hàng ôn phát âm ───────── */
  C.stats = async () => (await DB.getMeta('phonStats', { ph: {} }));
  C.queue = async () => (await DB.getMeta('phonWords', {}));
  async function record(res, entryId) {
    const st = await C.stats(); st.ph = st.ph || {};
    const now = Date.now();
    for (const w of res.words) {
      if (w.err === 'Omission' || w.err === 'Insertion') continue;
      for (const p of w.ph) {
        if (p.acc == null || !p.p) continue;
        const o = st.ph[p.p] || (st.ph[p.p] = { n: 0, sum: 0, bad: 0, as: {}, ex: [] });
        // trung bình trượt: lần gần đây nặng hơn, để thấy được tiến bộ
        o.n++; o.sum = o.n === 1 ? p.acc : o.sum * 0.85 + p.acc * 0.15; o.last = now;
        if (p.acc < 60) {
          o.bad++;
          if (p.heard) o.as[p.heard] = (o.as[p.heard] || 0) + 1;
          const lw = w.w.toLowerCase();
          o.ex = [lw].concat((o.ex || []).filter((x) => x !== lw)).slice(0, 6);
        }
      }
    }
    await DB.setMeta('phonStats', st);
    // hàng ôn phát âm: theo từng từ đọc (hoặc câu, theo mục)
    const q = await C.queue();
    const key = res.text.toLowerCase();
    const o = q[key] || { t: res.text, step: -1, best: 0, n: 0 };
    o.n++; o.last = now; o.score = Math.round(res.pron || 0); o.best = Math.max(o.best || 0, o.score); if (entryId) o.id = entryId;
    if (o.score >= PASS) {
      if (!q[key]) return;                                    // đọc đạt ngay lần đầu: không cần đưa vào hàng luyện
      o.step = Math.min(STEPS.length - 1, o.step + 1);
      if (o.step >= STEPS.length - 1 && o.score >= 90) { delete q[key]; await DB.setMeta('phonWords', q); return; }   // đã vững
    } else o.step = 0;
    o.due = now + STEPS[Math.max(0, o.step)] * DAY; q[key] = o;
    await DB.setMeta('phonWords', q);
  }
  C.due = async () => { const q = await C.queue(), now = Date.now(); return Object.values(q).filter((o) => o.due <= now).sort((a, b) => a.score - b.score); };
  C.weak = async (n) => {
    const st = await C.stats();
    return Object.entries(st.ph || {}).filter(([, o]) => o.n >= 3).map(([p, o]) => Object.assign({ p, avg: Math.round(o.sum) }, o))
      .filter((o) => o.avg < 80).sort((a, b) => a.avg - b.avg).slice(0, n || 8);
  };

  /* ───────── vẽ dạng sóng ───────── */
  function wave(canvas, buf, color) {
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth || 300, h = canvas.clientHeight || 56;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const g = canvas.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(120,130,150,.25)'; g.fillRect(0, h / 2, w, 1);
    if (!buf) return;
    const d = buf.getChannelData(0), step = Math.max(1, Math.floor(d.length / w));
    let peak = 0.01; for (let i = 0; i < d.length; i += 64) peak = Math.max(peak, Math.abs(d[i]));
    g.fillStyle = color;
    for (let x = 0; x < w; x++) {
      let m = 0; for (let j = x * step; j < (x + 1) * step && j < d.length; j += 4) m = Math.max(m, Math.abs(d[j]));
      const y = (m / peak) * (h / 2 - 2); g.fillRect(x, h / 2 - y, 1, Math.max(1, y * 2));
    }
  }

  /* ───────── giao diện: khung luyện cho một từ / câu ───────── */
  const ERR = { Omission: 'bỏ sót', Insertion: 'thừa', Mispronunciation: 'sai âm', UnexpectedBreak: 'ngắt sai chỗ', MissingBreak: 'thiếu chỗ ngắt', Monotone: 'giọng đều đều' };
  const col = (s) => (s == null ? 'na' : s >= 80 ? 'ok' : s >= 60 ? 'mid' : 'bad');
  const tip = (p) => (window.PhatAm && PhatAm.tip ? PhatAm.tip(p) : '');

  // el: phần tử chứa; text: câu/từ cần đọc; opt: { ipa, entryId, onDone(res) }
  C.mount = (el, text, opt) => {
    opt = opt || {};
    const st = { text, mine: null, model: null, res: null, rec: null, busy: false };
    el.innerHTML = `<div class="ch">
      <div class="ch__ref">${esc(text)}${opt.ipa ? ` <span class="d__ipa">${esc(opt.ipa)}</span>` : ''}</div>
      <div class="ch__btns">
        <button class="btn" data-ch="model">🔊 Mẫu</button><button class="btn" data-ch="slow">🐢 Chậm</button>
        <button class="btn btn--primary ch__rec" data-ch="rec">🎙 Thu âm</button>
        <button class="btn" data-ch="mine" disabled>▶ Giọng mình</button>
        <button class="btn" data-ch="alt" disabled>⇄ Xen kẽ</button>
      </div>
      <div class="ch__waves"><div class="ch__wl">Mẫu</div><canvas class="ch__cv" data-cv="model"></canvas>
        <div class="ch__wl">Bạn</div><canvas class="ch__cv" data-cv="mine"></canvas></div>
      <div class="ch__out">${C.ready() ? '<span class="hint">Bấm 🎙 Thu âm, đọc to rồi bấm ■ Dừng. Azure chấm từng âm; bạn nghe xen kẽ để tự so.</span>'
        : '<span class="hint">Chưa có khoá Azure nên chỉ luyện shadowing (thu âm, nghe xen kẽ), chưa chấm điểm. Nhập khoá ở Cài đặt → Chấm phát âm.</span>'}</div></div>`;
    const $$ = (s) => el.querySelector(s);
    const out = $$('.ch__out');
    const draw = () => { wave($$('[data-cv=model]'), st.model, '#3f74e6'); wave($$('[data-cv=mine]'), st.mine, '#1fbfa9'); };
    const getModel = async (slow) => {
      try { const b = await C.model(text, slow); if (!slow) { st.model = b; draw(); } return b; } catch (e) { out.innerHTML = `<span class="err">${esc(e.message)}</span>`; return null; }
    };
    const playModel = async (slow) => { const b = await getModel(slow); if (b) return C.play(b); return new Promise((ok) => { (window.Pron ? Pron.say(text, slow) : Speech.say(text)); setTimeout(ok, 900 + text.length * 70); }); };
    if (C.ready()) getModel(false);
    else draw();
    el.onclick = async (ev) => {
      ev.stopPropagation();          // không để trang Ôn tập / Phát âm xử lý lại cú bấm trong khung này
      const b = ev.target.closest('[data-ch]');
      if (b) {
        const a = b.dataset.ch;
        if (a === 'model') return playModel(false);
        if (a === 'slow') return playModel(true);
        if (a === 'mine') return C.play(st.mine);
        if (a === 'alt') { for (let i = 0; i < 2; i++) { await playModel(false); await new Promise((r) => setTimeout(r, 350)); await C.play(st.mine); await new Promise((r) => setTimeout(r, 500)); } return; }
        if (a === 'rec') return toggle(b);
      }
      const w = ev.target.closest('[data-chw]');
      if (w && st.res) detail(+w.dataset.chw);
      const s = ev.target.closest('[data-say]');
      if (s) (window.Pron ? Pron.say(s.dataset.say) : Speech.say(s.dataset.say));
    };
    async function toggle(btn) {
      if (st.busy) return;
      if (!st.rec) {
        C.stop();
        try { st.rec = await C.record(); } catch (e) { out.innerHTML = '<span class="err">Không mở được micro. Hãy cho phép trình duyệt dùng micro.</span>'; return; }
        btn.textContent = '■ Dừng'; btn.classList.add('is-rec');
        out.innerHTML = '<span class="hint">Đang thu… đọc to, rõ, rồi bấm ■ Dừng.</span>';
        st.auto = setTimeout(() => st.rec && toggle(btn), 20000);
        return;
      }
      clearTimeout(st.auto);
      const r = st.rec.stop(); st.rec = null;
      btn.textContent = '🎙 Thu lại'; btn.classList.remove('is-rec');
      st.mine = r.buf; draw();
      $$('[data-ch=mine]').disabled = false; $$('[data-ch=alt]').disabled = false;
      if (r.pcm.length < 16000 * 0.25) { out.innerHTML = '<span class="err">Bản thu quá ngắn hoặc không có tiếng.</span>'; return; }
      if (!C.ready()) { out.innerHTML = '<span class="hint">Đã thu. Bấm ⇄ Xen kẽ để nghe mẫu và giọng bạn nối tiếp nhau.</span>'; return; }
      st.busy = true; out.innerHTML = '<span class="hint">Đang chấm…</span>';
      try {
        st.res = await C.assess(text, r.pcm);
        show();
        await record(st.res, opt.entryId);
        if (opt.onDone) opt.onDone(st.res);
      } catch (e) { out.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
      st.busy = false;
    }
    function show() {
      const r = st.res;
      const sc = (lbl, v) => (v == null ? '' : `<div class="ch__sc ch__sc--${col(v)}"><b>${Math.round(v)}</b><small>${lbl}</small></div>`);
      const bad = [];
      r.words.forEach((w) => {
        if (w.err !== 'None' && ERR[w.err]) bad.push(`<b>${esc(w.w)}</b>: ${ERR[w.err]}`);
        w.prosody.forEach((x) => ERR[x] && bad.push(`<b>${esc(w.w)}</b>: ${ERR[x]}`));
      });
      out.innerHTML = `<div class="ch__scores">${sc('Phát âm', r.pron)}${sc('Đúng âm', r.acc)}${sc('Trôi chảy', r.flu)}${sc('Đủ từ', r.comp)}${sc('Ngữ điệu', r.pros)}</div>
        <div class="ch__words">${r.words.map((w, i) => `<button class="ch__w ch__w--${w.err === 'Omission' ? 'bad' : col(Math.min(w.acc == null ? 100 : w.acc, ...w.ph.filter((p) => p.acc != null).map((p) => p.acc + 20)))}${w.err === 'Insertion' ? ' is-ins' : ''}" data-chw="${i}">${esc(w.w)}<small>${w.acc == null ? '–' : Math.round(w.acc)}</small></button>`).join('')}</div>
        ${bad.length ? `<div class="ch__errs">${bad.slice(0, 8).join(' · ')}</div>` : ''}
        <div class="ch__detail"></div>
        <div class="hint">${r.pron >= PASS ? '✓ Đạt. ' : 'Chưa đạt (cần ≥ 80). Từ này sẽ quay lại trong mục Luyện phát âm. '}Bấm vào từng từ để xem âm nào sai và cách sửa.${r.said ? ` · Azure nghe: “${esc(r.said)}”` : ''}</div>`;
      const worst = r.words.map((w, i) => [w.acc == null ? 101 : w.acc, i]).sort((a, b) => a[0] - b[0])[0];
      if (worst && worst[0] < PASS) detail(worst[1]);
    }
    function detail(i) {
      const w = st.res.words[i];
      if (!w) return;
      const ph = w.ph.map((p) => `<span class="ch__p ch__p--${col(p.acc)}">${p.p ? '/' + esc(p.p) + '/' : '?'}<small>${p.acc == null ? '–' : Math.round(p.acc)}</small>${p.heard ? `<em>nghe như /${esc(p.heard)}/</em>` : ''}</span>`).join('');
      const tips = [...new Set(w.ph.filter((p) => p.p && p.acc != null && p.acc < 70).map((p) => p.p))].map((p) => {
        const t = tip(p);
        return t ? `<div class="ch__tip"><b>/${esc(p)}/</b> ${esc(t)}${PhatAm.pairsFor ? PhatAm.pairsFor(p).slice(0, 3).map(([a, b2]) => ` <button class="chip" data-say="${esc(a)}">${esc(a)}</button><button class="chip" data-say="${esc(b2)}">${esc(b2)}</button>`).join('') : ''}</div>` : '';
      }).join('');
      el.querySelectorAll('.ch__w').forEach((b, k) => b.classList.toggle('is-on', k === i));
      $$('.ch__detail').innerHTML = `<div class="ch__phs"><b>${esc(w.w)}</b> ${w.err !== 'None' && ERR[w.err] ? `<span class="tag">${ERR[w.err]}</span>` : ''} ${ph || '<span class="hint">Không có chi tiết âm.</span>'}</div>${tips}`;
    }
  };

  window.Cham = C;
})();
