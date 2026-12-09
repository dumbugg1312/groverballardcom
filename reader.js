// groverballard.com — zine reader
// Opens a zine as a book you can flip through. The pages are images stored
// in this site (zines/<name>/01.webp, 02.webp, ...), so nothing depends on
// Google Drive or any other host.
//
// To add a zine: put its page images in zines/<name>/, add an entry
// to ZINES below, and give any link the attribute data-read="<name>".
// Pages are numbered in printed order: 01 is the front cover, the last one is
// the back cover. "blanks" lists pages that are empty paper.

(() => {
  const ZINES = {
    'blister': {
      title: 'Blister',
      dir: 'zines/blister',
      pages: 16,
      blanks: [15],
      ratio: 935 / 1445,
    },
    'good-show-goer': {
      title: 'How to Be a Good Show Goer: Some Do’s and Don’ts',
      dir: 'zines/good-show-goer',
      pages: 8,
      blanks: [],
      ratio: 4 / 5,
    },
    'remembered-a-saint': {
      title: 'Remembered a Saint: Kent Stanton Songs, Photos, and Memories',
      dir: 'zines/remembered-a-saint',
      pages: 28,
      blanks: [2],
      ratio: 935 / 1445,
    },
  };

  // Bump this when page images are replaced, so browsers fetch the new ones.
  const PAGES_VERSION = 2;

  const ZOOM = 1.75;
  const arrow = (d) =>
    `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

  let dialog, bookEl, scrollEl, titleEl, countEl, textEl, zoomBtn, prevBtn, nextBtn;
  let zine = null;
  let mode = '';      // 'spread' (two pages) or 'single' (one page, small screens)
  let leaves = [];    // [{ el, front, back }]
  let pos = 0;        // how many leaves have been turned
  let max = 0;
  let zoomed = false;
  let swiped = false;
  let turnToken = 0;

  // ---------- Dialog ----------

  function build() {
    dialog = document.createElement('dialog');
    dialog.className = 'reader';
    dialog.id = 'reader';
    dialog.setAttribute('aria-labelledby', 'reader-title');
    dialog.innerHTML = `
      <div class="reader-bar">
        <h2 id="reader-title"></h2>
        <p class="reader-count" aria-live="polite"></p>
        <div class="reader-actions">
          <button type="button" data-act="zoom" aria-pressed="false">Zoom in</button>
          <button type="button" data-act="close">Close</button>
        </div>
      </div>
      <div class="reader-stage">
        <button type="button" class="reader-nav reader-prev" data-act="prev" aria-label="Previous page">${arrow('M15 5l-7 7 7 7')}</button>
        <div class="reader-scroll"><div class="book"></div></div>
        <button type="button" class="reader-nav reader-next" data-act="next" aria-label="Next page">${arrow('M9 5l7 7-7 7')}</button>
      </div>
      <div class="sr-only" id="reader-text" role="region" aria-label="Text of the pages shown" tabindex="-1"></div>`;
    document.body.append(dialog);

    bookEl = dialog.querySelector('.book');
    scrollEl = dialog.querySelector('.reader-scroll');
    titleEl = dialog.querySelector('#reader-title');
    countEl = dialog.querySelector('.reader-count');
    textEl = dialog.querySelector('#reader-text');
    zoomBtn = dialog.querySelector('[data-act="zoom"]');
    prevBtn = dialog.querySelector('.reader-prev');
    nextBtn = dialog.querySelector('.reader-next');

    dialog.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'close') dialog.close();
      else if (act === 'prev') go(pos - 1);
      else if (act === 'next') go(pos + 1);
      else if (act === 'zoom') setZoom(!zoomed);
    });

    dialog.addEventListener('keydown', (e) => {
      if (e.target.closest('a, button') && (e.key === ' ' || e.key === 'Enter')) return;
      const k = e.key;
      if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') { e.preventDefault(); go(pos + 1); }
      else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); go(pos - 1); }
      else if (k === 'Home') { e.preventDefault(); go(0); }
      else if (k === 'End') { e.preventDefault(); go(max); }
    });

    // Click the right side to go forward, the left side to go back.
    bookEl.addEventListener('click', (e) => {
      if (swiped) { swiped = false; return; }
      const box = bookEl.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width;
      if (mode === 'spread') {
        if (pos === 0) go(1);
        else go(x < 0.5 ? pos - 1 : pos + 1);
      } else {
        go(x < 0.3 ? pos - 1 : pos + 1);
      }
    });

    // No right-click menu on the pages (discourages saving them; it is not a lock).
    bookEl.addEventListener('contextmenu', (e) => e.preventDefault());

    // Swipe.
    let downX = null;
    bookEl.addEventListener('pointerdown', (e) => { downX = e.clientX; swiped = false; });
    bookEl.addEventListener('pointerup', (e) => {
      if (downX === null) return;
      const dx = e.clientX - downX;
      downX = null;
      if (Math.abs(dx) > 45 && !zoomed) {
        swiped = true;
        go(dx < 0 ? pos + 1 : pos - 1);
      }
    });
    bookEl.addEventListener('pointercancel', () => { downX = null; });

    dialog.addEventListener('close', () => {
      document.documentElement.classList.remove('reader-open');
      if (window.location.hash.startsWith('#read-')) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      zine = null;
      bookEl.replaceChildren();
    });

    new ResizeObserver(() => { if (dialog.open) fit(); }).observe(scrollEl);
  }

  // ---------- Pages ----------

  const pad = (n) => String(n).padStart(2, '0');

  function face(n, side) {
    const el = document.createElement('div');
    el.className = `face ${side}`;
    if (n && !zine.blanks.includes(n)) {
      const img = document.createElement('img');
      img.dataset.src = `${zine.dir}/${pad(n)}.webp?v=${PAGES_VERSION}`;
      img.alt = `Page ${n} of ${zine.pages}`;
      img.dataset.page = n;
      img.draggable = false;
      img.decoding = 'async';
      el.append(img);
    } else {
      el.classList.add('blank');
    }
    return el;
  }

  // The page the reader is looking at (used to keep their place when the
  // layout switches between two pages and one).
  function currentPage() {
    if (!leaves.length) return 1;
    if (mode === 'single') return leaves[pos].front;
    if (pos === 0) return 1;
    return leaves[pos - 1].back || (leaves[pos] && leaves[pos].front) || 1;
  }

  function buildBook(nextMode, keepPage) {
    mode = nextMode;
    bookEl.replaceChildren();
    bookEl.classList.toggle('single', mode === 'single');
    leaves = [];

    if (mode === 'spread') {
      // Pages run in printed order, like the stapled booklet: the cover alone,
      // then facing pages 2-3, 4-5 and so on, ending closed on the back cover.
      const order = [];
      for (let n = 1; n <= zine.pages; n += 1) order.push(n);
      if (order.length % 2) order.push(null);
      for (let i = 0; i < order.length; i += 2) leaves.push({ front: order[i], back: order[i + 1] });
      const last = leaves[leaves.length - 1];
      max = last.back ? leaves.length : leaves.length - 1;
    } else {
      for (let n = 1; n <= zine.pages; n += 1) {
        if (!zine.blanks.includes(n)) leaves.push({ front: n, back: null });
      }
      max = leaves.length - 1;
    }

    leaves.forEach((leaf) => {
      leaf.el = document.createElement('div');
      leaf.el.className = 'leaf';
      leaf.el.append(face(leaf.front, 'front'));
      if (mode === 'spread') leaf.el.append(face(leaf.back, 'back'));
      bookEl.append(leaf.el);
    });

    // The shading at the fold sits above the resting pages and below a turning one.
    if (mode === 'spread') {
      const gutter = document.createElement('div');
      gutter.className = 'gutter';
      gutter.style.zIndex = leaves.length + 3;
      bookEl.append(gutter);
    }

    // Put the reader back where they were.
    pos = 0;
    if (keepPage && keepPage > 1) {
      if (mode === 'single') {
        const i = leaves.findIndex((l) => l.front >= keepPage);
        pos = i < 0 ? max : i;
      } else {
        const i = leaves.findIndex((l) => l.front === keepPage || l.back === keepPage);
        if (i >= 0) pos = leaves[i].back === keepPage ? i + 1 : i;
      }
      pos = Math.min(pos, max);
    }
    render(true);
  }

  function render(instant) {
    if (instant) bookEl.classList.add('no-anim');
    leaves.forEach((leaf, i) => {
      const turned = i < pos;
      leaf.el.classList.toggle('turned', turned);
      leaf.el.style.zIndex = turned ? i + 1 : leaves.length - i;
      // Load pages near the current one.
      if (Math.abs(i - pos) <= 2) {
        leaf.el.querySelectorAll('img[data-src]').forEach((img) => {
          img.src = img.dataset.src;
          img.removeAttribute('data-src');
        });
      }
    });
    bookEl.classList.toggle('closed', mode === 'spread' && pos === 0);
    bookEl.classList.toggle('closed-end', mode === 'spread' && pos === leaves.length);
    if (instant) {
      void bookEl.offsetWidth;
      bookEl.classList.remove('no-anim');
    }

    // Counter.
    let label;
    if (mode === 'single') {
      label = `Page ${leaves[pos].front} of ${zine.pages}`;
    } else if (pos === 0) {
      label = `Cover · ${zine.pages} pages`;
    } else if (pos === leaves.length) {
      label = 'Back cover';
    } else {
      const real = (n) => (n && !zine.blanks.includes(n) ? n : null);
      const left = real(leaves[pos - 1].back);
      const right = pos < leaves.length ? real(leaves[pos].front) : null;
      if (left && right) label = `Pages ${left}–${right} of ${zine.pages}`;
      else label = `Page ${left || right} of ${zine.pages}`;
    }
    countEl.textContent = label;

    showText();

    prevBtn.setAttribute('aria-disabled', String(pos === 0));
    nextBtn.setAttribute('aria-disabled', String(pos === max));
  }

  function go(next) {
    next = Math.max(0, Math.min(max, next));
    if (next === pos) return;
    const moving = leaves[Math.min(pos, next)];
    const forward = next > pos;
    const step = Math.abs(next - pos);
    pos = next;
    render(false);
    if (!moving || step !== 1) return;

    // Keep the turning page on top while it moves.
    const settle = moving.el.style.zIndex;
    moving.el.style.zIndex = leaves.length + 5;

    // Light and shadow for the turn (see reader.css): the turning page dims,
    // and its shadow crosses the page it leaves, then the page it lands on.
    const i = leaves.indexOf(moving);
    const right = leaves[i + 1];   // page underneath on the right
    const left = leaves[i - 1];    // page underneath on the left
    const marks = [[moving, 'turning'], [forward ? right : left, 'cast-early'], [forward ? left : right, 'cast-late']];
    marks.forEach(([leaf, name]) => {
      if (!leaf) return;
      leaf.el.classList.remove('turning', 'cast-early', 'cast-late');
      void leaf.el.offsetWidth;
      leaf.el.classList.add(name);
    });

    // The fold shading steps aside for the turn and eases back once the page lands.
    bookEl.classList.add('turning-page');

    const token = (turnToken += 1);
    setTimeout(() => {
      moving.el.style.zIndex = settle;
      if (token !== turnToken) return;
      bookEl.classList.remove('turning-page');
      leaves.forEach((leaf) => leaf.el.classList.remove('turning', 'cast-early', 'cast-late'));
    }, 800);
  }

  // ---------- Text for screen readers ----------
  // The pages are pictures of text. Each zine has a text.json with the words on
  // every page; the words for whatever is on screen are kept in a visually
  // hidden region so a screen reader can read the zine page by page.

  function visiblePages() {
    if (!leaves.length) return [];
    if (mode === 'single') return [leaves[pos].front];
    const out = [];
    if (pos > 0) out.push(leaves[pos - 1].back);
    if (pos < leaves.length) out.push(leaves[pos].front);
    return out.filter((n) => n && !zine.blanks.includes(n));
  }

  function showText() {
    if (!textEl || !zine) return;
    textEl.replaceChildren();
    const text = zine.text;
    visiblePages().forEach((n) => {
      const h = document.createElement('h3');
      h.textContent = `Page ${n}`;
      textEl.append(h);
      const paras = text && text[n - 1] && text[n - 1].length ? text[n - 1] : [text ? 'This page has no text.' : 'The text of this page is loading.'];
      paras.forEach((t) => {
        const el = document.createElement('p');
        el.textContent = t;
        textEl.append(el);
      });
    });
  }

  function loadText(z) {
    if (z.text || z.textLoading) return;
    z.textLoading = true;
    fetch(`${z.dir}/text.json?v=${PAGES_VERSION}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => { z.text = data.pages; if (zine === z) { showText(); labelImages(); } })
      .catch(() => { z.text = []; if (zine === z) showText(); });
  }

  // Each page picture gets a short label; the full words are in the text region.
  function labelImages() {
    bookEl.querySelectorAll('img').forEach((img) => {
      const n = Number(img.dataset.page);
      if (n) img.alt = `Page ${n} of ${zine.pages}. The text of this page follows the book.`;
    });
  }

  // ---------- Size ----------

  function fit() {
    if (!zine) return;
    const style = getComputedStyle(scrollEl);
    const W = scrollEl.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const H = scrollEl.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const want = W < 620 ? 'single' : 'spread';
    if (want !== mode) buildBook(want, currentPage());

    const across = mode === 'spread' ? 2 : 1;
    let pageH = Math.min(H, W / across / zine.ratio);
    if (zoomed) pageH *= ZOOM;
    const pageW = pageH * zine.ratio;
    bookEl.style.width = `${Math.floor(pageW * across)}px`;
    bookEl.style.height = `${Math.floor(pageH)}px`;
  }

  function setZoom(on) {
    zoomed = on;
    zoomBtn.setAttribute('aria-pressed', String(on));
    zoomBtn.textContent = on ? 'Zoom out' : 'Zoom in';
    dialog.classList.toggle('zoomed', on);
    fit();
    if (on) {
      scrollEl.scrollLeft = (scrollEl.scrollWidth - scrollEl.clientWidth) / 2;
      scrollEl.scrollTop = 0;
    }
  }

  // ---------- Open ----------

  function open(id) {
    if (!ZINES[id]) return false;
    if (!dialog) build();
    zine = ZINES[id];
    // Always start a zine at its cover.
    mode = '';
    leaves = [];
    pos = 0;
    titleEl.textContent = zine.title;
    loadText(zine);
    document.documentElement.classList.add('reader-open');
    if (!dialog.open) dialog.showModal();
    setZoom(false);
    fit();
    history.replaceState(null, '', `#read-${id}`);
    return true;
  }

  // Any link with data-read="<name>" opens the reader.
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-read]');
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (open(link.dataset.read)) e.preventDefault();
  });

  // A link to groverballard.com/#read-blister opens straight into the zine.
  const fromHash = () => {
    const m = window.location.hash.match(/^#read-(.+)$/);
    if (m) open(m[1]);
  };
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
