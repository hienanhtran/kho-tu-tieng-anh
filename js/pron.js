/* Bước 3: IPA + audio người thật tự lấy từ Free Dictionary API (dictionaryapi.dev).
   Kết quả lưu vào bảng `pron` trong IndexedDB, nên mỗi từ chỉ hỏi mạng một lần.
   Không có audio người thật thì vẫn đọc bằng giọng máy (Speech.say). */
(function () {
  const API = 'https://api.dictionaryapi.dev/api/v2/entries/en/';
  const MISS_RETRY_DAYS = 30;            // từ không tìm thấy: 30 ngày sau mới hỏi lại
  const Pron = { cache: new Map(), running: false };
  let audio = null;

  // "(to) give up sth" → "give up"; bỏ phần trong ngoặc, sb/sth, dấu câu cuối
  Pron.key = (head) => String(head || '').toLowerCase()
    .replace(/\(.*?\)/g, ' ').replace(/\b(sb|sth|someone|something|one's|your)\b/g, ' ')
    .replace(/[’]/g, "'").replace(/[.!?,;:"“”]/g, ' ').replace(/\s+/g, ' ').trim();

  // chỉ hỏi API cho từ đơn và cụm ngắn (API hầu như không có câu dài)
  Pron.askable = (head) => {
    const k = Pron.key(head);
    return !!k && k.split(' ').length <= 3 && !/[\/=+\d]/.test(k);
  };

  const accentTag = (url) => (url.match(/-(uk|us|au|ca)\.mp3$/i) || [])[1];

  function parse(data) {
    const r = { ok: true, ipa: '', ipaUK: '', ipaUS: '', audioUK: '', audioUS: '', audio: '' };
    for (const d of data) {
      if (!r.ipa && d.phonetic) r.ipa = d.phonetic;
      for (const p of d.phonetics || []) {
        if (!r.ipa && p.text) r.ipa = p.text;
        if (!p.audio) continue;
        const a = (accentTag(p.audio) || '').toLowerCase();
        if (a === 'uk' && !r.audioUK) { r.audioUK = p.audio; r.ipaUK = p.text || ''; }
        else if (a === 'us' && !r.audioUS) { r.audioUS = p.audio; r.ipaUS = p.text || ''; }
        else if (!r.audio) r.audio = p.audio;
      }
    }
    if (!r.ipa) r.ipa = r.ipaUK || r.ipaUS;
    r.ok = !!(r.ipa || r.audioUK || r.audioUS || r.audio);   // có mục nhưng không có phát âm: coi như không có
    return r;
  }

  // IPA theo giọng đang chọn (UK/US), không có thì lấy IPA chung
  Pron.ipaFor = (p) => {
    if (!p || !p.ok) return '';
    const uk = Speech.accent === 'en-GB';
    return (uk ? p.ipaUK || p.ipa : p.ipaUS || p.ipa) || p.ipaUK || p.ipaUS || '';
  };
  Pron.audioFor = (p) => {
    if (!p || !p.ok) return '';
    const uk = Speech.accent === 'en-GB';
    return (uk ? p.audioUK || p.audioUS : p.audioUS || p.audioUK) || p.audio || '';
  };

  Pron.loadCache = async () => {
    const all = await DB.db.pron.toArray();
    Pron.cache = new Map(all.map((p) => [p.w, p]));
    return Pron.cache.size;
  };

  // lấy phát âm của một từ: bộ nhớ → IndexedDB → mạng
  Pron.get = async (head, force) => {
    if (!Pron.askable(head)) return null;
    const w = Pron.key(head);
    const old = Pron.cache.get(w);
    const stale = old && !old.ok && Date.now() - old.ts > MISS_RETRY_DAYS * 864e5;
    if (old && !stale && !force) return old;
    if (!navigator.onLine) return old || null;
    let rec;
    try {
      const res = await fetch(API + encodeURIComponent(w));
      if (res.status === 404) rec = { w, ok: false, ts: Date.now() };
      else if (res.status === 429) throw Object.assign(new Error('API đang giới hạn lượt hỏi, thử lại sau ít phút'), { busy: true });
      else if (!res.ok) throw new Error('API lỗi ' + res.status);
      else rec = Object.assign({ w, ts: Date.now() }, parse(await res.json()));
    } catch (e) {
      if (e.busy) throw e;
      return old || null;                 // mất mạng / lỗi tạm: không ghi nhớ là "không có"
    }
    Pron.cache.set(w, rec);
    await DB.db.pron.put(rec);
    return rec;
  };

  // gắn IPA tự lấy vào mục từ chưa có IPA (không đánh dấu "đã sửa")
  Pron.apply = async (e, p) => {
    const ipa = Pron.ipaFor(p);
    if (!ipa || (e.ipa && e.ipa_src !== 'auto')) return false;
    if (e.ipa === ipa) return false;
    e.ipa = ipa; e.ipa_src = 'auto';
    await DB.db.entries.update(e.id, { ipa, ipa_src: 'auto' });
    return true;
  };

  // khi mở kho: dán IPA đã lưu cho các mục còn thiếu (không cần mạng)
  Pron.applyCached = async (entries) => {
    let n = 0;
    for (const e of entries) {
      if (e.ipa && e.ipa_src !== 'auto') continue;
      const p = Pron.cache.get(Pron.key(e.head));
      if (p && p.ok && await Pron.apply(e, p)) n++;
    }
    return n;
  };

  Pron.missing = (entries) => entries.filter((e) => !e.ipa && Pron.askable(e.head) &&
    !(Pron.cache.has(Pron.key(e.head)) && !Pron.cache.get(Pron.key(e.head)).ok));

  // lấy hàng loạt, chậm rãi để không bị API chặn; dừng được giữa chừng
  Pron.bulk = async (entries, onProgress, gapMs) => {
    if (Pron.running) return null;
    Pron.running = true; Pron.stop = false;
    const list = Pron.missing(entries);
    let done = 0, found = 0;
    try {
      for (const e of list) {
        if (Pron.stop) break;
        if (!navigator.onLine) throw new Error('Mất mạng, đã tạm dừng');
        if (document.hidden && gapMs > 1000) { await sleep(3000); continue; }  // chạy nền: chờ khi tab bị ẩn
        let p;
        try { p = await Pron.get(e.head); } catch (err) {
          if (err.busy) { await sleep(60000); continue; }
          throw err;
        }
        if (p && await Pron.apply(e, p)) found++;
        done++;
        if (onProgress) onProgress(done, list.length, found);
        await sleep(gapMs || 300);
      }
    } finally { Pron.running = false; }
    return { done, total: list.length, found };
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // phát âm một từ: audio người thật nếu có, không thì giọng máy
  Pron.say = async (head, slow) => {
    // đã có khoá Azure: mọi chỗ đọc mẫu dùng cùng giọng Azure với phần chấm phát âm, để nghe và chấm cùng một chuẩn
    if (window.Cham && Cham.ready()) {
      try {
        if (audio) audio.pause();
        if (window.speechSynthesis) speechSynthesis.cancel();
        await Cham.play(await Cham.model(String(head).replace(/\(.*?\)/g, ' ').replace(/\b(sb|sth)\b/g, ' ').replace(/\s+/g, ' ').trim(), slow));
        return { name: 'Azure ' + Cham.locale(), lang: Cham.locale() };
      } catch (e) { /* lỗi mạng / hết hạn mức: dùng audio từ điển như cũ */ }
    }
    let p = null;
    try { p = await Pron.get(head); } catch (e) { /* bị giới hạn: dùng giọng máy */ }
    const url = Pron.audioFor(p);
    if (!url) return Speech.say(head, slow ? 0.6 : undefined);
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (audio) audio.pause();
    // dùng thẻ <audio> chung đã được mở khoá (iPhone chặn thẻ mới tạo sau khi chờ mạng)
    if (window.Cham && Cham.el) { Cham.stop(); audio = Cham.el; audio.onended = null; audio.onerror = null; audio.src = url; } else audio = new Audio(url);
    audio.playbackRate = slow ? 0.7 : 1;
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    try { await audio.play(); } catch (e) { Speech.say(head, slow ? 0.6 : undefined); }
    return { name: 'Người thật (Wiktionary)', lang: accentTag(url) || '' };
  };

  window.Pron = Pron;
})();
