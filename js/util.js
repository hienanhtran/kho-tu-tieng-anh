/* Tiện ích dùng chung: DOM, chuỗi, thông báo, hộp thoại. */
(function () {
  const U = {};

  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  U.esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // bỏ dấu tiếng Việt + viết thường, để tìm "tai khoan" vẫn ra "tài khoản"
  U.fold = (s) => String(s || '').toLowerCase().normalize('NFD')
    .replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[’‘]/g, "'");

  U.debounce = (fn, ms) => {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  };

  U.fmt = (n) => Number(n || 0).toLocaleString('vi-VN');

  U.toast = (msg, kind) => {
    const root = U.$('#toastRoot');
    const el = document.createElement('div');
    el.className = 'toast' + (kind === 'err' ? ' err' : '');
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => el.remove(), kind === 'err' ? 5000 : 2600);
  };

  U.status = (el, msg, kind) => {
    if (typeof el === 'string') el = U.$(el);
    el.textContent = msg || '';
    el.className = 'status' + (kind ? ' ' + kind : '');
  };

  // Hộp thoại: html cho phần đầu và phần thân; trả về phần tử modal để gắn sự kiện
  U.modal = (headHtml, bodyHtml) => {
    U.closeModal();
    const root = U.$('#modalRoot');
    root.innerHTML =
      '<div class="mask"><div class="modal" role="dialog" aria-modal="true">' +
      '<div class="modal__head"><div style="flex:1;min-width:0">' + headHtml + '</div>' +
      '<button class="btn btn--icon" data-close aria-label="Đóng">✕</button></div>' +
      '<div class="modal__body">' + bodyHtml + '</div></div></div>';
    const mask = U.$('.mask', root);
    mask.addEventListener('click', (e) => {
      if (e.target === mask || e.target.closest('[data-close]')) U.closeModal();
    });
    document.body.style.overflow = 'hidden';
    return U.$('.modal', root);
  };
  U.closeModal = () => {
    const root = U.$('#modalRoot');
    if (root) root.innerHTML = '';
    document.body.style.overflow = '';
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') U.closeModal(); });

  U.download = (name, text, type) => {
    const blob = new Blob([text], { type: type || 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  // nạp một file script (dùng cho seed.js, chạy được cả khi mở bằng file://)
  U.loadScript = (src) => new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => ok();
    s.onerror = () => fail(new Error('Không tải được ' + src));
    document.head.appendChild(s);
  });

  U.today = () => new Date().toISOString().slice(0, 10);

  window.U = U;
})();
