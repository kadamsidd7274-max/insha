(() => {
  'use strict';

  // Songs for the record player. Add files to /audio and list them here, e.g.
  // { title: 'Our song', src: 'audio/our-song.mp3' }
  const PLAYLIST = [];

  // Geometry measured from the Figma export frames (frame units).
  const GEO = {
    desktop: {
      front: { W: 960, H: 986, video: { x: 140, y: 114, w: 680, h: 510, a: 1, b: 0, c: 0, d: 1 },
        wrap: { x: 80, y: 648, w: 800, h: 24 }, knot: { x: 590, y: 618, w: 140, h: 190 }, hint: { x: 698, y: 790, size: 18 } },
      back: { W: 960, H: 986, video: { x: 245.22, y: 472.2, w: 496.8, h: 372.6, a: .99939, b: -.0349, c: .0349, d: .99939 },
        hotspots: [{ x: 826, y: 412, w: 128, h: 60, a: .4695, b: .8829, c: -.8829, d: .4695 }, { x: 784, y: 280, w: 120, h: 150, a: 1, b: 0, c: 0, d: 1 }] },
      book: { aspect: 2760 / 1449, frameH: 966, coverH: 986 },
    },
    phone: {
      front: { W: 413, H: 712, video: { x: 56, y: 74, w: 292.4, h: 219.3, a: 1, b: 0, c: 0, d: 1 },
        wrap: { x: 37, y: 330, w: 339, h: 14 }, knot: { x: 226, y: 313, w: 84, h: 114 }, hint: { x: 280, y: 428, size: 13 } },
      back: { W: 413, H: 712, video: { x: 76.85, y: 298.39, w: 223.56, h: 167.67, a: .99939, b: -.0349, c: .0349, d: .99939 },
        hotspots: [{ x: 336, y: 360, w: 108.8, h: 51, a: .4695, b: .8829, c: -.8829, d: .4695 }, { x: 319, y: 226, w: 72, h: 90, a: 1, b: 0, c: 0, d: 1 }] },
      page: { aspect: 353 / 652 },
    },
  };
  const SPREADS = 6, PAGES = 12;
  const $ = s => document.querySelector(s);
  const body = document.body, stage = $('#stage');
  const views = { front: $('#view-front'), book: $('#view-book'), back: $('#view-back') };
  const frontCover = $('#front-cover'), backCover = $('#back-cover');
  const threadLayer = $('#thread-layer'), knot = $('#knot'), hint = $('#untie-hint');
  const flipper = $('#flipper'), flipFront = $('#flip-front'), flipBack = $('#flip-back');
  const baseL = $('#base-left'), baseR = $('#base-right');
  const pageImg = $('#page-img'), pageFlip = $('#page-flip'), pageNo = $('#page-no');
  const prevBtn = $('#prev'), nextBtn = $('#next');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phoneMQ = matchMedia('(max-width: 759px)');

  let mode = phoneMQ.matches ? 'phone' : 'desktop';
  let view = 'front', spread = 0, page = 0, busy = false, untied = false;

  const spreadSrc = i => `img/spread${i + 1}.jpg`;
  const pageSrc = i => `img/page${i + 1}.jpg`;
  const pct = (v, t) => (v / t * 100) + '%';
  const wait = ms => new Promise(r => setTimeout(r, reduced ? 10 : ms));

  // ---------- layout ----------
  function placeRect(el, r, W, H) {
    el.style.left = pct(r.x, W); el.style.top = pct(r.y, H);
    el.style.width = pct(r.w, W); el.style.height = pct(r.h, H);
    if (r.a !== undefined) el.style.transform = `matrix(${r.a},${r.b},${r.c},${r.d},0,0)`;
  }
  function applyMode() {
    body.classList.toggle('mode-phone', mode === 'phone');
    body.classList.toggle('mode-desktop', mode === 'desktop');
    document.querySelectorAll('[data-src-desktop]').forEach(img => { img.src = img.dataset[mode === 'phone' ? 'srcPhone' : 'srcDesktop']; });
    const g = GEO[mode];
    placeRect(frontCover.querySelector('video'), g.front.video, g.front.W, g.front.H);
    placeRect(backCover.querySelector('video'), g.back.video, g.back.W, g.back.H);
    placeRect(knot, { ...g.front.knot, a: undefined }, g.front.W, g.front.H);
    hint.style.left = pct(g.front.hint.x, g.front.W); hint.style.top = pct(g.front.hint.y, g.front.H);
    placeRect($('#read-again'), g.back.hotspots[0], g.back.W, g.back.H);
    placeRect($('#read-again-knot'), g.back.hotspots[1], g.back.W, g.back.H);
    drawThread();
    resize();
    renderBook();
  }
  function resize() {
    const aw = stage.clientWidth - 24, ah = stage.clientHeight - 16;
    let cw, ch;
    if (mode === 'desktop') {
      const A = GEO.desktop.book.aspect;
      const bw = Math.min(aw, ah * A), bh = bw / A;
      body.style.setProperty('--book-w', bw + 'px'); body.style.setProperty('--book-h', bh + 'px');
      ch = bh * GEO.desktop.book.coverH / GEO.desktop.book.frameH; cw = ch * 960 / 986;
      if (ch > ah) { ch = ah; cw = ch * 960 / 986; }
      hint.style.fontSize = (18 * cw / 960) + 'px';
    } else {
      const A = GEO.phone.page.aspect;
      const pw = Math.min(aw * 0.94, ah * A * 0.97), ph = pw / A;
      body.style.setProperty('--book-w', pw + 'px'); body.style.setProperty('--book-h', ph + 'px');
      cw = pw * 413 / 353; ch = ph * 712 / 652;
      if (cw > aw) { cw = aw; ch = cw * 712 / 413; }
      hint.style.fontSize = Math.max(11, 13 * cw / 413) + 'px';
    }
    body.style.setProperty('--cover-w', cw + 'px'); body.style.setProperty('--cover-h', ch + 'px');
  }

  // ---------- thread & knot ----------
  const STRANDS = `
    <path d="M2 9 C 240 5, 520 15, 958 8" stroke="#5E1626" stroke-width="6" stroke-linecap="round" opacity="0.55" fill="none"/>
    <path d="M2 8 C 240 4, 520 14, 958 7" stroke="#A8324A" stroke-width="4.5" stroke-linecap="round" fill="none"/>
    <path d="M2 17 C 260 13, 540 21, 958 15" stroke="#5E1626" stroke-width="6" stroke-linecap="round" opacity="0.55" fill="none"/>
    <path d="M2 16 C 260 12, 540 20, 958 14" stroke="#A8324A" stroke-width="4.5" stroke-linecap="round" fill="none"/>
    <path d="M2 7 C 240 3, 520 13, 958 6" stroke="#E07A8E" stroke-width="1.2" stroke-linecap="round" opacity="0.7" fill="none"/>`;
  const KNOT = `
    <g stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M70 42 C 30 -2, -2 30, 70 42" stroke="#5E1626" stroke-width="8" opacity="0.5"/>
      <path d="M70 42 C 110 -2, 142 30, 70 42" stroke="#5E1626" stroke-width="8" opacity="0.5"/>
      <path d="M70 42 C 30 -2, -2 30, 70 42" stroke="#A8324A" stroke-width="5"/>
      <path d="M70 42 C 110 -2, 142 30, 70 42" stroke="#A8324A" stroke-width="5"/>
      <path d="M70 42 C 58 85, 44 120, 34 176" stroke="#5E1626" stroke-width="7" opacity="0.5"/>
      <path d="M70 42 C 80 90, 100 125, 98 184" stroke="#5E1626" stroke-width="7" opacity="0.5"/>
      <path d="M70 42 C 58 85, 44 120, 34 176" stroke="#A8324A" stroke-width="4.5"/>
      <path d="M70 42 C 80 90, 100 125, 98 184" stroke="#A8324A" stroke-width="4.5"/>
      <path d="M44 22 C 52 14, 62 22, 66 34 M96 22 C 88 14, 78 22, 74 34" stroke="#E07A8E" stroke-width="1.4" opacity="0.8"/>
    </g>
    <ellipse cx="70" cy="42" rx="12" ry="10" fill="#8C2238" stroke="#5E1626" stroke-width="2"/>`;
  function drawThread() {
    const g = GEO[mode].front, w = g.wrap, k = g.knot;
    threadLayer.setAttribute('viewBox', `0 0 ${g.W} ${g.H}`);
    threadLayer.setAttribute('preserveAspectRatio', 'none');
    threadLayer.innerHTML = `
      <g class="thread-half l" style="transform-box: fill-box; transform-origin: right center">
        <svg x="${w.x}" y="${w.y}" width="${w.w / 2}" height="${w.h}" viewBox="0 0 480 24" preserveAspectRatio="none" overflow="visible">${STRANDS}</svg>
      </g>
      <g class="thread-half r" style="transform-box: fill-box; transform-origin: left center">
        <svg x="${w.x + w.w / 2}" y="${w.y}" width="${w.w / 2}" height="${w.h}" viewBox="480 0 480 24" preserveAspectRatio="none" overflow="visible">${STRANDS}</svg>
      </g>
      <g class="knot-g" id="knot-g"><svg x="${k.x}" y="${k.y}" width="${k.w}" height="${k.h}" viewBox="0 0 140 190" overflow="visible">${KNOT}</svg></g>`;
    threadLayer.classList.toggle('untied', untied);
  }
  function setKnotOffset(dxPx) {
    const g = GEO[mode].front, f = g.W / frontCover.clientWidth;
    const kg = $('#knot-g'); if (kg) kg.setAttribute('transform', `translate(${dxPx * f} ${Math.abs(dxPx) * f * 0.12})`);
    const halves = threadLayer.querySelectorAll('.thread-half');
    const t = Math.min(1, Math.abs(dxPx) / (frontCover.clientWidth * 0.2));
    halves.forEach((h, i) => { h.style.transform = `translateY(${(i ? -1 : 1) * t * 4}px)`; });
  }
  let drag = null;
  knot.addEventListener('pointerdown', e => {
    if (untied || busy) return;
    drag = { x: e.clientX, moved: 0 }; knot.setPointerCapture(e.pointerId);
  });
  knot.addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag.x; drag.moved = Math.max(drag.moved, Math.abs(dx));
    setKnotOffset(dx);
    if (Math.abs(dx) > frontCover.clientWidth * 0.2) { drag = null; untie(); }
  });
  const endDrag = () => { if (!drag) return; const wasClick = drag.moved < 8; drag = null; if (wasClick) untie(); else setKnotOffset(0); };
  knot.addEventListener('pointerup', endDrag);
  knot.addEventListener('pointercancel', () => { drag = null; setKnotOffset(0); });
  knot.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); untie(); } });
  knot.addEventListener('click', e => { if (e.detail === 0) untie(); }); // keyboard-triggered click

  async function untie() {
    if (untied || busy) return;
    busy = true; untied = true;
    startMusic();
    hint.classList.add('gone');
    threadLayer.querySelectorAll('.thread-half').forEach(h => { h.style.transform = ''; });
    $('#knot-g')?.removeAttribute('transform');
    threadLayer.classList.add('untied');
    await wait(650);
    frontCover.classList.add('is-opening');
    await wait(700);
    spread = 0; page = 0; renderBook();
    show('book');
    await wait(500);
    busy = false;
    nextBtn.focus({ preventScroll: true });
  }
  function retie() {
    untied = false; frontCover.classList.remove('is-opening'); hint.classList.remove('gone');
    threadLayer.classList.remove('untied'); setKnotOffset(0);
  }

  // ---------- views ----------
  function show(name) {
    view = name;
    Object.entries(views).forEach(([k, el]) => { el.classList.toggle('is-active', k === name); el.toggleAttribute('inert', k !== name); });
    document.querySelectorAll('.cover-video').forEach(v => {
      const on = (v.dataset.key === 'front' && name === 'front') || (v.dataset.key === 'back' && name === 'back');
      if (on) { const p = v.play(); if (p) p.catch(() => {}); } else v.pause();
    });
  }

  // ---------- book ----------
  function renderBook() {
    if (mode === 'desktop') {
      const s = `url("${spreadSrc(spread)}")`; baseL.style.backgroundImage = s; baseR.style.backgroundImage = s;
      pageNo.textContent = '';
      $('#book').setAttribute('aria-label', `Spread ${spread + 1} of ${SPREADS}`);
    } else {
      pageImg.src = pageSrc(page); pageImg.alt = `Page ${page + 1} of ${PAGES}`;
      pageNo.textContent = String(page + 1);
    }
    preloadAround();
  }
  function preloadAround() {
    const list = mode === 'desktop' ? [spread + 1, spread - 1].filter(i => i >= 0 && i < SPREADS).map(spreadSrc) : [page + 1, page + 2, page - 1].filter(i => i >= 0 && i < PAGES).map(pageSrc);
    list.forEach(src => { const i = new Image(); i.src = src; });
  }
  const afterTransition = (el, ms) => new Promise(res => { let done = false; const fin = () => { if (!done) { done = true; res(); } }; el.addEventListener('transitionend', fin, { once: true }); setTimeout(fin, reduced ? 20 : ms + 120); });

  async function next() {
    if (busy || view !== 'book') return;
    const last = mode === 'desktop' ? spread >= SPREADS - 1 : page >= PAGES - 1;
    if (last) return closeToBack();
    busy = true;
    if (mode === 'desktop') {
      flipper.className = 'flipper fwd'; flipper.hidden = false;
      flipFront.style.backgroundImage = `url("${spreadSrc(spread)}")`;
      flipBack.style.backgroundImage = `url("${spreadSrc(spread + 1)}")`;
      baseR.style.backgroundImage = `url("${spreadSrc(spread + 1)}")`;
      void flipper.offsetWidth; flipper.classList.add('go');
      await afterTransition(flipper, 900);
      spread++; renderBook(); flipper.hidden = true; flipper.className = 'flipper';
    } else {
      pageFlip.style.backgroundImage = `url("${pageSrc(page)}")`; pageFlip.className = 'page-flip'; pageFlip.hidden = false;
      page++; renderBook();
      void pageFlip.offsetWidth; pageFlip.classList.add('out');
      await afterTransition(pageFlip, 750);
      pageFlip.hidden = true;
    }
    busy = false;
  }
  async function prev() {
    if (busy || view !== 'book') return;
    const first = mode === 'desktop' ? spread === 0 : page === 0;
    if (first) return backToFront();
    busy = true;
    if (mode === 'desktop') {
      flipper.className = 'flipper bwd'; flipper.hidden = false;
      flipFront.style.backgroundImage = `url("${spreadSrc(spread)}")`;
      flipBack.style.backgroundImage = `url("${spreadSrc(spread - 1)}")`;
      baseL.style.backgroundImage = `url("${spreadSrc(spread - 1)}")`;
      void flipper.offsetWidth; flipper.classList.add('go');
      await afterTransition(flipper, 900);
      spread--; renderBook(); flipper.hidden = true; flipper.className = 'flipper';
    } else {
      pageFlip.style.transition = 'none'; pageFlip.style.backgroundImage = `url("${pageSrc(page - 1)}")`;
      pageFlip.className = 'page-flip out'; pageFlip.hidden = false; void pageFlip.offsetWidth;
      pageFlip.style.transition = ''; pageFlip.classList.remove('out');
      await afterTransition(pageFlip, 750);
      page--; renderBook(); pageFlip.hidden = true;
    }
    busy = false;
  }
  async function closeToBack() {
    busy = true;
    backCover.classList.remove('is-arriving'); void backCover.offsetWidth; backCover.classList.add('is-arriving');
    show('back');
    await wait(900); busy = false;
    $('#read-again').focus({ preventScroll: true });
  }
  async function backToFront() {
    busy = true;
    retie();
    frontCover.classList.remove('is-arriving'); void frontCover.offsetWidth; frontCover.classList.add('is-arriving');
    show('front');
    await wait(900); frontCover.classList.remove('is-arriving'); busy = false;
  }
  function readAgain() { spread = 0; page = 0; renderBook(); backToFront(); }

  nextBtn.addEventListener('click', next);
  prevBtn.addEventListener('click', prev);
  $('#read-again').addEventListener('click', readAgain);
  $('#read-again-knot').addEventListener('click', readAgain);
  document.addEventListener('keydown', e => {
    if (view !== 'book') return;
    if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') prev();
  });
  // swipe on the book
  let sw = null;
  $('#book').addEventListener('pointerdown', e => { if (e.target.closest('.nav')) return; sw = { x: e.clientX, y: e.clientY }; });
  $('#book').addEventListener('pointerup', e => {
    if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y; sw = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) (dx < 0 ? next : prev)();
  });
  $('#book').style.touchAction = 'pan-y';

  // ---------- record player ----------
  const player = $('#player'), audio = $('#audio');
  let track = 0, playing = false;
  const toast = document.createElement('div'); toast.className = 'player-toast'; document.body.appendChild(toast);
  function say(msg) { toast.textContent = msg; toast.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => toast.classList.remove('show'), 2200); }
  function setPlaying(on) {
    playing = on; player.classList.toggle('is-playing', on);
    player.setAttribute('aria-pressed', String(on)); player.setAttribute('aria-label', on ? 'Pause music' : 'Play music');
  }
  function loadTrack(i) { track = (i + PLAYLIST.length) % PLAYLIST.length; audio.src = PLAYLIST[track].src; }
  function startMusic() {
    if (!PLAYLIST.length || playing) return;
    if (!audio.src) loadTrack(0);
    audio.play().then(() => { setPlaying(true); say('♪ ' + PLAYLIST[track].title); }).catch(() => {});
  }
  player.addEventListener('click', () => {
    if (!PLAYLIST.length) { setPlaying(!playing); if (playing) say('songs coming soon ♪'); return; }
    if (playing) { audio.pause(); setPlaying(false); } else { if (!audio.src) loadTrack(0); audio.play().then(() => setPlaying(true)).catch(() => {}); }
  });
  audio.addEventListener('ended', () => { loadTrack(track + 1); audio.play().catch(() => {}); });

  // ---------- init ----------
  phoneMQ.addEventListener('change', () => { mode = phoneMQ.matches ? 'phone' : 'desktop'; applyMode(); });
  addEventListener('resize', resize);
  applyMode();
  show('front');
})();
