// groverballard.com
// Everything on the page works without this file. It adds three things:
// the print link, the "arrange by section / year" switch, and the
// "you are here" marker in the contents list.

(() => {
  const bySection = document.getElementById('by-section');
  const byYear = document.getElementById('by-year');
  const record = document.getElementById('record');
  const switcher = document.getElementById('switch');
  const navSections = document.getElementById('nav-sections');
  const navYears = document.getElementById('nav-years');
  if (!bySection || !byYear || !switcher) return;

  document.getElementById('print')?.addEventListener('click', () => window.print());

  // ---- Build the by-year record from the same entries ----

  const groups = new Map();
  bySection.querySelectorAll('.entry').forEach((entry) => {
    const key = entry.dataset.year || 'undated';
    const category = entry.closest('.section')?.dataset.title || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ entry, category });
  });

  const rank = (key) => (key === 'ongoing' ? Infinity : key === 'undated' ? -Infinity : Number(key));
  const label = (key) => (key === 'ongoing' ? 'Ongoing' : key === 'undated' ? 'Undated' : key);
  const keys = [...groups.keys()].sort((a, b) => rank(b) - rank(a));

  keys.forEach((key) => {
    const id = `y-${key}`;
    const section = document.createElement('section');
    section.className = 'section year';
    section.id = id;
    section.setAttribute('aria-labelledby', `${id}-h`);

    const heading = document.createElement('h3');
    heading.id = `${id}-h`;
    heading.textContent = label(key);

    const entries = document.createElement('div');
    entries.className = 'entries';

    groups.get(key).forEach(({ entry, category }) => {
      const clone = entry.cloneNode(true);
      const date = clone.querySelector('.date');
      if (date) {
        const cat = document.createElement('span');
        cat.className = 'cat';
        cat.textContent = category;
        date.prepend(cat, ' ');
      }
      entries.append(clone);
    });

    section.append(heading, entries);
    byYear.append(section);

    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = `#${id}`;
    link.textContent = label(key);
    item.append(link);
    navYears.append(item);
  });

  // Height taken by the sticky header (and, on narrow screens, the sticky contents strip).
  function headerOffset() {
    const h = document.getElementById('site-header')?.offsetHeight || 0;
    const t = document.getElementById('toc');
    const strip = t && getComputedStyle(t).overflowX === 'auto' ? t.offsetHeight : 0;
    return h + strip + 12;
  }

  // ---- The switch ----

  const buttons = [...switcher.querySelectorAll('button')];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let view = 'section';

  const apply = (next) => {
    view = next;
    const year = next === 'year';
    bySection.hidden = year;
    byYear.hidden = !year;
    navSections.hidden = year;
    navYears.hidden = !year;
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === next)));

    // Keep the reader at the top of the record if they were already inside it.
    const top = record.getBoundingClientRect().top + window.scrollY - headerOffset();
    if (window.scrollY > top) window.scrollTo({ top, behavior: 'instant' });
    observe();
  };

  const setView = (next) => {
    if (next === view) return;
    if (document.startViewTransition && !reduceMotion.matches) {
      document.startViewTransition(() => apply(next));
    } else {
      apply(next);
    }
    const url = new URL(window.location.href);
    if (next === 'year') url.searchParams.set('view', 'year');
    else url.searchParams.delete('view');
    url.hash = '';
    history.replaceState(null, '', url);
  };

  buttons.forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

  // ---- "You are here" in the contents list ----

  const toc = document.getElementById('toc');
  let observer;
  const mark = (id) => {
    const nav = view === 'year' ? navYears : navSections;
    nav.querySelectorAll('a').forEach((a) => {
      if (a.getAttribute('href') === `#${id}`) {
        a.setAttribute('aria-current', 'true');
        // On narrow screens the contents list is a horizontal strip: keep the current item in view.
        if (toc && toc.scrollWidth > toc.clientWidth) toc.scrollTo({ left: a.offsetLeft - 20, behavior: 'auto' });
      } else {
        a.removeAttribute('aria-current');
      }
    });
  };

  function observe() {
    observer?.disconnect();
    if (!('IntersectionObserver' in window)) return;
    const root = view === 'year' ? byYear : bySection;
    const sections = [...root.querySelectorAll(':scope > .section')];
    const visible = new Set();
    observer = new IntersectionObserver(
      (items) => {
        items.forEach((item) => (item.isIntersecting ? visible.add(item.target) : visible.delete(item.target)));
        const first = sections.find((s) => visible.has(s));
        mark(first ? first.id : '');
      },
      { rootMargin: `-${headerOffset() + 16}px 0px -55% 0px` }
    );
    sections.forEach((s) => observer.observe(s));
  }

  // At the very bottom of the page the last section never reaches the top
  // of the window, so mark it by hand.
  window.addEventListener(
    'scroll',
    () => {
      if (window.innerHeight + window.scrollY < document.documentElement.scrollHeight - 4) return;
      const root = view === 'year' ? byYear : bySection;
      const last = root.querySelector(':scope > .section:last-child');
      if (last) mark(last.id);
    },
    { passive: true }
  );

  switcher.hidden = false;
  const wantsYear = new URLSearchParams(window.location.search).get('view') === 'year';
  if (wantsYear) apply('year');
  else observe();
})();

// ---- Selected work: a carousel that loops around endlessly ----
// Each press of an arrow slides the row one tile over, then moves the tile
// that left the row to the other end, so there is never a first or a last.

(() => {
  const car = document.getElementById('work-carousel');
  if (!car) return;
  const view = car.querySelector('.car-viewport');
  const track = car.querySelector('.car-track');
  const prev = car.querySelector('.car-prev');
  const next = car.querySelector('.car-next');
  const count = car.querySelector('.car-count');
  const total = track.children.length;
  if (total < 3) return;

  [...track.children].forEach((el, i) => { el.dataset.n = i + 1; });
  car.classList.add('is-live');
  view.scrollLeft = 0;
  [prev, next, count].forEach((el) => { el.hidden = false; });

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let busy = false;

  const gap = () => parseFloat(getComputedStyle(track).columnGap) || 0;
  const step = () => track.children[0].getBoundingClientRect().width + gap();
  const showing = () => Math.max(1, Math.round((view.clientWidth + gap()) / step()));

  function update() {
    const n = showing();
    // Tiles outside the window can't be tabbed to or clicked.
    [...track.children].forEach((el, i) => { el.inert = i >= n; });
    const first = Number(track.children[0].dataset.n);
    const shown = Array.from({ length: Math.min(n, total) }, (_, i) => ((first - 1 + i) % total) + 1);
    const list = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : `${shown[0]}`;
    // Screen readers hear "Showing items 1, 2 and 3 of 5"; sighted readers see the short form.
    count.replaceChildren();
    const lead = document.createElement('span');
    lead.className = 'sr-only';
    lead.textContent = shown.length > 1 ? 'Showing items ' : 'Showing item ';
    count.append(lead, `${list} of ${total}`);
  }

  function after(fn) {
    if (reduce.matches) { fn(); return; }
    let done = false;
    const finish = () => { if (done) return; done = true; track.removeEventListener('transitionend', finish); fn(); };
    track.addEventListener('transitionend', finish);
    setTimeout(finish, 700);
  }

  function go(dir) {
    if (busy) return;
    busy = true;
    const d = step();
    [...track.children].forEach((el) => { el.inert = false; });
    const settle = () => {
      track.classList.remove('moving');
      track.style.transform = '';
      view.scrollLeft = 0;
      busy = false;
      update();
    };
    if (dir > 0) {
      if (!reduce.matches) track.classList.add('moving');
      track.style.transform = `translateX(${-d}px)`;
      after(() => { track.classList.remove('moving'); track.append(track.children[0]); settle(); });
    } else {
      track.classList.remove('moving');
      track.prepend(track.lastElementChild);
      track.style.transform = `translateX(${-d}px)`;
      void track.offsetWidth;
      if (!reduce.matches) track.classList.add('moving');
      track.style.transform = 'translateX(0)';
      after(settle);
    }
  }

  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  car.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  });

  // Swipe.
  let downX = null;
  let swiped = false;
  view.addEventListener('pointerdown', (e) => { downX = e.clientX; swiped = false; });
  view.addEventListener('pointerup', (e) => {
    if (downX === null) return;
    const dx = e.clientX - downX;
    downX = null;
    if (Math.abs(dx) > 45) { swiped = true; go(dx < 0 ? 1 : -1); }
  });
  view.addEventListener('pointercancel', () => { downX = null; });
  // A swipe that started on a tile shouldn't also open it.
  view.addEventListener('click', (e) => { if (swiped) { e.preventDefault(); e.stopPropagation(); swiped = false; } }, true);

  // Belt and braces: if anything scrolls the window sideways, put it back.
  view.addEventListener('scroll', () => { if (view.scrollLeft !== 0) view.scrollLeft = 0; });
  window.addEventListener('resize', update);
  update();
})();
