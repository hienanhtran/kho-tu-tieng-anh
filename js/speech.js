/* Phát âm bằng giọng đọc có sẵn của trình duyệt (Web Speech API).
   Từ đơn ưu tiên audio người thật qua Pron (js/pron.js); câu và từ không có audio dùng giọng máy. */
(function () {
  const Speech = { accent: 'en-GB' };
  let voices = [];

  function loadVoices() {
    voices = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
  }
  if (window.speechSynthesis) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }

  Speech.supported = () => !!window.speechSynthesis;

  Speech.pickVoice = () => {
    const want = Speech.accent.toLowerCase();
    const en = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
    // ưu tiên giọng đúng vùng, giọng "Natural"/"Google" thường dễ nghe hơn
    const score = (v) => (v.lang.toLowerCase().replace('_', '-') === want ? 10 : 0) +
      (/natural|google|online/i.test(v.name) ? 3 : 0) + (v.localService ? 0 : 1);
    return en.sort((a, b) => score(b) - score(a))[0] || null;
  };

  Speech.say = (text, rate) => {
    if (!Speech.supported()) { U.toast('Trình duyệt này không hỗ trợ đọc', 'err'); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/\(.*?\)/g, ''));
    u.lang = Speech.accent;
    const v = Speech.pickVoice();
    if (v) u.voice = v;
    u.rate = rate || 0.92;
    speechSynthesis.speak(u);
    return v;
  };

  window.Speech = Speech;
})();
