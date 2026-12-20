{
  'use strict';

  // ---------- constants ----------
  const GAP = 217.6;               // canonical gap between the two pages (rings)
  const SW = 1000 + GAP;           // canonical spread width; each page is 500 x 800
  const PAGE_H = 800;
  const INKS = { ink: '#2a1f33', red: '#b3202e', plum: '#4a2338', navy: '#1d2a4a', sage: '#4f6a45', white: '#f4efe6' };
  const FONTS = {
    hand: ['"Nothing You Could Do", cursive', 1], caveat: ['"Caveat", cursive', 1.25], script: ['"Mrs Saint Delafield", cursive', 1.7],
    red: ['"Homemade Apple", cursive', .85], type: ['"Special Elite", monospace', .95], serif: ['"Instrument Serif", serif', 1.25],
  };
  const PAPERS = {
    plain: { name: 'Just writing (on the page)', w: 340, h: 180, font: 'hand', ink: 'ink' },
    lined: { name: 'Lined notebook', w: 300, h: 380, font: 'hand', ink: 'ink' },
    pink: { name: 'Pink lined', w: 300, h: 340, font: 'hand', ink: 'plum' },
    torn: { name: 'Torn page', w: 300, h: 260, font: 'hand', ink: 'ink' },
    sage: { name: 'Sage card', w: 280, h: 300, font: 'caveat', ink: 'ink' },
    navy: { name: 'Navy card', w: 300, h: 320, font: 'hand', ink: 'white' },
    black: { name: 'Black card', w: 300, h: 320, font: 'hand', ink: 'white' },
    typed: { name: 'Typed card', w: 260, h: 200, font: 'type', ink: 'ink' },
    vellum: { name: 'Vellum', w: 280, h: 220, font: 'script', ink: 'ink' },
    envelope: { name: 'Envelope', w: 300, h: 220, font: 'hand', ink: 'ink' },
    kraft: { name: 'Kraft paper', w: 260, h: 300, font: 'caveat', ink: 'ink' },
    receipt: { name: 'Receipt', w: 180, h: 320, font: 'type', ink: 'ink' },
    ticket: { name: 'Ticket', w: 260, h: 120, font: 'type', ink: 'plum' },
    tag: { name: 'Tag', w: 220, h: 100, font: 'type', ink: 'ink' },
  };
  const WORDS = [
    ['Crayona', 'script'], ['Lady Luck Charm', 'script'], ['Jannu', 'script'], ['baby', 'sage'], ['butter butt cheeks', 'butter'],
    ['my love', 'ink'], ['yours, always', 'ink'], ['us,', 'ink'], ['that\u2019s us \u2192', 'red'], ['kept this. obviously.', 'red'],
    ['my favourite', 'red'], ['25K & counting', 'stamp'], ['no. 01 \u2014 us', 'label'], ['chapter one', 'label'], ['always', 'sage'],
  ];
  const TAPES = [['dots-black', 'Black polka'], ['dots-pink', 'Pink polka'], ['pink', 'Pink'], ['sage', 'Sage'], ['cream', 'Cream'], ['black', 'Black'], ['gingham', 'Gingham'], ['stripes', 'Candy stripe']];
  const STICKERS = window.STICKERS || [];
  const STICKER_CATS = ['All', 'Words', 'Tape', ...[...new Set(STICKERS.map(s => s.cat))]];
  const PALETTE = ['#b3202e', '#2e6f8e', '#8a5a9e', '#4f6a45', '#c27a2c', '#4a2338'];

  const $ = s => document.querySelector(s);
  const stage = $('#stage'), binder = $('#binder'), spreadEl = $('#spread'), itemsEl = $('#items'), cursorsEl = $('#cursors');
  const toolbar = $('#toolbar'), syncEl = $('#sync');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- state ----------
  const items = new Map();          // id -> item (plain object)
  const els = new Map();            // id -> element
  const remoteDrag = new Map();     // id -> {peer colour, override}
  let pages = 2, spread = 0, activeSide = 0, selected = null, editing = null, localDrag = null;
  let store = null, room = null, user = null, me = { id: null, color: PALETTE[0] };
  const history = [];

  // ---------- storage: shared db, or this laptop only ----------
  const use = n => (window.claude && typeof window.claude.use === 'function') ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
  const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

  function makeLocalStore() {
    const KEY = 'our-scrapbook-v1';
    let data = { items: {}, pages: 2 };
    try { data = JSON.parse(localStorage.getItem(KEY)) || data; } catch (e) {}
    const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} };
    return {
      shared: false,
      start(onItems, onMeta) { onItems(Object.values(data.items).map(i => ['set', i]), true); onMeta(data.pages || 2); },
      put(it) { data.items[it.id] = it; persist(); return Promise.resolve(); },
      del(id) { delete data.items[id]; persist(); return Promise.resolve(); },
      setPages(n) { data.pages = n; persist(); return Promise.resolve(); },
    };
  }
  function makeDbStore(db) {
    const col = db.collection('items'), meta = db.doc('book/meta');
    const chains = new Map();
    const chain = (id, fn) => { const p = (chains.get(id) || Promise.resolve()).then(fn, fn); chains.set(id, p.catch(() => {})); return p; };
    const fail = e => { const c = e && e.code; if (c === 'invalid_argument' && typeof becomeGuest === 'function' && canWrite) { becomeGuest(); return; } syncEl.textContent = c === 'quota_exceeded' ? 'scrapbook is full — remove a few things' : c === 'invalid_argument' ? 'you can look, but not edit' : 'not saved — retrying'; };
    return {
      shared: true,
      start(onItems, onMeta) {
        const timer = setTimeout(() => { syncEl.textContent = 'still connecting…'; }, 10000);
        col.onSnapshot(snap => {
          if (!snap.metadata.fromCache) { clearTimeout(timer); syncEl.textContent = 'saved ✓ live'; }
          onItems(snap.docChanges().map(ch => ch.type === 'removed' ? ['del', ch.doc.id] : ['set', { ...ch.doc.data(), id: ch.doc.id }]));
        }, e => { clearTimeout(timer); syncEl.textContent = 'offline — changes may not save'; });
        meta.onSnapshot(s => onMeta(s.exists ? (s.data().pages || 2) : 2), () => {});
      },
      put(it) { const { id, ...body } = it; syncEl.textContent = 'saving…'; return chain(id, () => col.doc(id).set(body)).then(() => { syncEl.textContent = 'saved ✓ live'; }, e => { fail(e); if (!canWrite) store.put(it); }); },
      del(id) { return chain(id, () => col.doc(id).delete()).catch(e => { fail(e); if (!canWrite) store.del(id); }); },
      setPages(n) { return meta.set({ pages: n }).catch(e => { fail(e); if (!canWrite) store.setPages(n); }); },
    };
  }

  function applyChanges(changes) {
    for (const [op, v] of changes) {
      if (op === 'del') { items.delete(v); const el = els.get(v); if (el) { el.remove(); els.delete(v); } if (selected === v) select(null); continue; }
      if (localDrag && localDrag.id === v.id) continue;       // don't yank what I'm holding
      if (editing === v.id) { items.set(v.id, { ...v, text: items.get(v.id)?.text ?? v.text }); continue; }
      items.set(v.id, v);
    }
    render();
  }

  // ---------- geometry ----------
  let scale = 1;
  function layout() {
    const sw = stage.clientWidth - 48, sh = stage.clientHeight - 52; // room above the binder for the hint
    const bw = Math.min(sw, sh * 2400 / 1235);
    binder.style.setProperty('--bw', bw + 'px');
    spreadEl.style.setProperty('--sw', SW);
    scale = spreadEl.clientWidth / SW;
    render();
  }
  const toCanon = (cx, cy) => { const r = spreadEl.getBoundingClientRect(); return { X: (cx - r.left) / scale, Y: (cy - r.top) / scale }; };
  const sideOfX = X => (X > 500 + GAP / 2 ? 1 : 0);
  const pageX = (it) => it.x + ((it.page - spread * 2) === 1 ? 500 + GAP : 0);

  // ---------- rendering ----------
  let tornCache = {};
  function tornPath(id) {
    if (tornCache[id]) return tornCache[id];
    let s = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    const p = [];
    for (let x = 0; x <= 100; x += 5) p.push(`${x}% ${(r() * 2.2).toFixed(2)}%`);
    for (let y = 5; y <= 95; y += 6) p.push(`${(100 - r() * 1.6).toFixed(2)}% ${y}%`);
    for (let x = 100; x >= 0; x -= 5) p.push(`${x}% ${(100 - r() * 2.2).toFixed(2)}%`);
    for (let y = 95; y >= 5; y -= 6) p.push(`${(r() * 1.6).toFixed(2)}% ${y}%`);
    return (tornCache[id] = `polygon(${p.join(',')})`);
  }
  function build(it) {
    const el = document.createElement('div');
    el.className = 'item'; el.dataset.id = it.id;
    if (it.kind === 'sticker') {
      const st = STICKERS.find(s => s.id === it.ref);
      el.classList.add(st && st.cut ? 'cut' : 'photo');
      const img = document.createElement('img'); img.src = `stickers/full/${it.ref}.webp`; img.alt = ''; img.draggable = false; el.appendChild(img);
    } else if (it.kind === 'paper') {
      el.classList.add('paper', 'p-' + it.ref);
      const t = document.createElement('div'); t.className = 'txt'; t.dataset.ph = 'write something…'; el.appendChild(t);
      if (it.ref === 'torn') el.style.setProperty('--torn', tornPath(it.id));
    } else if (it.kind === 'word') {
      el.classList.add('word', 'w-' + it.ref);
    } else if (it.kind === 'tape') {
      el.classList.add('tape', 't-' + it.ref);
    }
    const h = document.createElement('div'); h.className = 'handle'; h.title = 'Drag to make bigger or smaller'; el.appendChild(h);
    const rh = document.createElement('div'); rh.className = 'handle rot'; rh.title = 'Drag to rotate'; el.appendChild(rh);
    el.addEventListener('pointerdown', onItemDown);
    el.addEventListener('dblclick', () => { if (it.kind === 'paper' || it.kind === 'word') startEdit(el.dataset.id); });
    return el;
  }
  function paint(el, it) {
    const X = pageX(it);
    el.style.left = X * scale + 'px';
    el.style.top = it.y * scale + 'px';
    el.style.zIndex = it.z || 1;
    el.style.transform = `translate(-50%, -50%) rotate(${it.rot || 0}deg)`;
    if (it.kind === 'word') {
      el.style.fontSize = (it.fs || 54) * scale + 'px';
      if (editing !== it.id) { const tn = el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild : null; if (tn) tn.data = it.text; else el.insertBefore(document.createTextNode(it.text), el.firstChild); }
    } else {
      el.style.width = it.w * scale + 'px';
      el.style.height = it.h * scale + 'px';
    }
    if (it.kind === 'paper') {
      const [fam, k] = FONTS[it.font] || FONTS.hand; const fs = (it.fs || 18) * k * scale; const lh = (it.fs || 18) * 1.75 * scale;
      const t = el.querySelector('.txt');
      t.style.fontFamily = fam; t.style.fontSize = fs + 'px'; t.style.lineHeight = lh + 'px'; t.style.color = INKS[it.ink] || INKS.ink;
      el.style.setProperty('--lh', lh + 'px'); el.style.setProperty('--lh0', (it.h * scale * .08 + 1) + 'px');
      if (editing !== it.id && t.textContent !== (it.text || '')) t.textContent = it.text || '';
    }
    el.classList.toggle('sel', selected === it.id);
  }
  function render() {
    const lo = spread * 2, hi = lo + 1;
    let count = 0;
    for (const [id, it0] of items) {
      const rd = remoteDrag.get(id);
      const it = rd ? { ...it0, ...rd.o } : it0;
      const vis = it.page === lo || it.page === hi;
      let el = els.get(id);
      if (!vis) { if (el) { el.remove(); els.delete(id); } continue; }
      count++;
      if (!el) { el = build(it); els.set(id, el); itemsEl.appendChild(el); }
      paint(el, it);
      el.classList.toggle('remote', !!rd); if (rd) el.style.setProperty('--peer', rd.c);
    }
    $('#empty-hint').classList.toggle('gone', count > 0);
    $('#label-left').textContent = lo + 1; $('#label-right').textContent = hi + 1;
    $('#pager-label').textContent = `pages ${lo + 1}–${hi + 1} of ${pages}`;
    $('#prev').disabled = spread === 0; $('#next').disabled = hi + 1 >= pages;
    placeToolbar();
  }

  // ---------- mutations ----------
  const maxZ = () => Math.max(0, ...[...items.values()].map(i => i.z || 0));
  function commit(next, before) {
    if (next) { next.t = Date.now(); if (me.id) next.by = me.id; items.set(next.id, next); store && store.put(next); }
    else if (before) { items.delete(before.id); const el = els.get(before.id); if (el) { el.remove(); els.delete(before.id); } store && store.del(before.id); }
    history.push({ before: before ? { ...before } : null, after: next ? { ...next } : null, id: (next || before).id });
    if (history.length > 60) history.shift();
    render();
  }
  function undo() {
    const h = history.pop(); if (!h) return;
    if (h.before) { items.set(h.id, { ...h.before }); store && store.put({ ...h.before }); }
    else { items.delete(h.id); const el = els.get(h.id); if (el) { el.remove(); els.delete(h.id); } store && store.del(h.id); if (selected === h.id) select(null); }
    render();
  }
  function resized(o, f) {
    if (o.kind === 'word') return { ...o, fs: clamp((o.fs || 54) * f, 10, 260) };
    return { ...o, w: clamp(o.w * f, 24, 900), h: clamp(o.h * f, 12, 1200) };
  }
  // rough canonical box of an item, for finding an empty spot
  const boxOf = o => o.kind === 'word' ? { w: (o.fs || 54) * .5 * (o.text || '').length + 20, h: (o.fs || 54) * 1.3 } : { w: o.w || 100, h: o.h || 100 };
  function freeSpot(page, size) {
    let best = null;
    for (let y = 130; y <= PAGE_H - 130; y += 90) for (let x = 110; x <= 390; x += 70) {
      let hit = 0;
      for (const o of items.values()) {
        if (o.page !== page) continue; const b = boxOf(o);
        hit += Math.max(0, Math.min(x + size.w / 2, o.x + b.w / 2) - Math.max(x - size.w / 2, o.x - b.w / 2)) * Math.max(0, Math.min(y + size.h / 2, o.y + b.h / 2) - Math.max(y - size.h / 2, o.y - b.h / 2));
      }
      const score = hit * 1000 + Math.hypot(x - 250, y - 400); // least overlap, then nearest the middle
      if (!best || score < best.score) best = { x, y, score };
    }
    return best;
  }
  function addItem(base, at) {
    const side = at ? sideOfX(at.X) : activeSide;
    const spot = at ? null : freeSpot(spread * 2 + side, boxOf(base));
    const X = at ? at.X : (side ? 500 + GAP : 0) + spot.x;
    const Y = at ? at.Y : spot.y;
    const it = { id: uid(), page: spread * 2 + side, x: clamp(side ? X - 500 - GAP : X, -60, 560), y: clamp(Y, -40, PAGE_H + 40), rot: Math.round(Math.random() * 10 - 5), z: maxZ() + 1, ...base };
    commit(it, null); select(it.id);
    if (it.kind === 'paper') setTimeout(() => startEdit(it.id), 50);
  }
  const addSticker = (s, at) => { const w = s.cut ? 150 : Math.min(210, 250 * s.ar); addItem({ kind: 'sticker', ref: s.id, w: Math.round(w), h: Math.round(w / s.ar) }, at); };
  const addPaper = (k, at) => { const p = PAPERS[k]; addItem({ kind: 'paper', ref: k, w: p.w, h: p.h, font: p.font, ink: p.ink, fs: 18, text: '' }, at); };
  const addWord = (text, style, at) => addItem({ kind: 'word', ref: style, text, fs: style === 'label' || style === 'stamp' ? 22 : 54 }, at);
  const addTape = (k, at) => addItem({ kind: 'tape', ref: k, w: 170, h: 38, rot: -18 }, at);

  // ---------- selection & toolbar ----------
  function select(id) {
    if (editing && editing !== id) stopEdit();
    selected = id;
    for (const [i, el] of els) el.classList.toggle('sel', i === id);
    placeToolbar();
  }
  function placeToolbar() {
    const it = selected && items.get(selected), el = selected && els.get(selected);
    if (!it || !el) { toolbar.hidden = true; return; }
    toolbar.hidden = false;
    toolbar.classList.toggle('no-text', !(it.kind === 'paper' || it.kind === 'word'));
    toolbar.querySelector('[data-act="font"]').hidden = it.kind !== 'paper';
    toolbar.querySelectorAll('[data-act="smaller"],[data-act="bigger"]').forEach(b => b.hidden = it.kind !== 'paper');
    toolbar.querySelector('.inks').hidden = it.kind !== 'paper';
    if (it.kind === 'paper') {
      toolbar.querySelector('[data-act="font"]').value = it.font || 'hand';
      toolbar.querySelectorAll('.inks button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ink === (it.ink || 'ink'))));
    }
    const r = el.getBoundingClientRect(), tw = toolbar.offsetWidth, th = toolbar.offsetHeight;
    let top = r.top - th - 54; if (top < 70) top = r.bottom + 24; // clear of the rotate knob
    toolbar.style.top = clamp(top, 8, innerHeight - th - 8) + 'px';
    toolbar.style.left = clamp(r.left + r.width / 2 - tw / 2, 8, innerWidth - tw - 8) + 'px';
  }
  const inks = toolbar.querySelector('.inks');
  inks.innerHTML = Object.entries(INKS).map(([k, c]) => `<button type="button" data-ink="${k}" style="background:${c}" aria-label="${k} ink"></button>`).join('');
  toolbar.addEventListener('pointerdown', e => e.stopPropagation());
  toolbar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !selected) return;
    const it = items.get(selected); if (!it) return;
    const act = b.dataset.act;
    if (b.dataset.ink) return commit({ ...it, ink: b.dataset.ink }, it);
    if (act === 'front') commit({ ...it, z: maxZ() + 1 }, it);
    else if (act === 'back') { const minZ = Math.min(...[...items.values()].map(i => i.z || 0)); commit({ ...it, z: minZ - 1 }, it); }
    else if (act === 'dup') { const n = { ...it, id: uid(), x: it.x + 24, y: it.y + 24, z: maxZ() + 1 }; commit(n, null); select(n.id); }
    else if (act === 'write') startEdit(it.id);
    else if (act === 'grow' || act === 'shrink') commit(resized(it, act === 'grow' ? 1.15 : 1 / 1.15), it);
    else if (act === 'smaller') commit({ ...it, fs: clamp((it.fs || 18) - 2, 10, 48) }, it);
    else if (act === 'bigger') commit({ ...it, fs: clamp((it.fs || 18) + 2, 10, 48) }, it);
    else if (act === 'delete') { commit(null, it); select(null); }
  });
  toolbar.querySelector('[data-act="font"]').addEventListener('change', e => { const it = items.get(selected); if (it) commit({ ...it, font: e.target.value }, it); });

  // ---------- writing ----------
  function startEdit(id) {
    const it = items.get(id), el = els.get(id); if (!it || !el) return;
    select(id); editing = id;
    if (it.kind === 'word') {
      el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
      el.classList.add('editing'); el.focus(); placeCaret(el);
      el.addEventListener('blur', stopEdit, { once: true });
      return;
    }
    const t = el.querySelector('.txt');
    el.classList.add('editing');
    t.contentEditable = 'plaintext-only'; if (t.contentEditable !== 'plaintext-only') t.contentEditable = 'true';
    t.focus(); placeCaret(t);
    t.addEventListener('blur', stopEdit, { once: true });
  }
  function placeCaret(n) { const r = document.createRange(); r.selectNodeContents(n); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  function stopEdit() {
    const id = editing; if (!id) return; editing = null;
    const it = items.get(id), el = els.get(id); if (!it || !el) return;
    el.classList.remove('editing');
    let text;
    if (it.kind === 'word') { el.contentEditable = 'false'; text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').trim() || it.text; }
    else { const t = el.querySelector('.txt'); t.contentEditable = 'false'; text = t.innerText.replace(/\n$/, ''); }
    if (text !== it.text) commit({ ...it, text }, it); else render();
  }

  // ---------- dragging items ----------
  function onItemDown(e) {
    const el = e.currentTarget, id = el.dataset.id, it = items.get(id); if (!it) return;
    if (editing === id && !e.target.classList.contains('handle')) return; // typing
    e.preventDefault(); e.stopPropagation();
    if (editing) stopEdit();
    select(id);
    const start = toCanon(e.clientX, e.clientY);
    const isHandle = e.target.classList.contains('handle');
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    localDrag = { id, mode: isHandle ? (e.target.classList.contains('rot') ? 'rotate' : 'scale') : 'move', start, orig: { ...it }, X0: pageX(it), d0: Math.hypot(e.clientX - cx, e.clientY - cy) || 1, a0: Math.atan2(e.clientY - cy, e.clientX - cx), cx, cy, moved: false };
    el.setPointerCapture(e.pointerId);
    el.addEventListener('pointermove', onItemMove);
    el.addEventListener('pointerup', onItemUp, { once: true });
    el.addEventListener('pointercancel', onItemUp, { once: true });
  }
  function onItemMove(e) {
    const d = localDrag; if (!d) return;
    const o = d.orig, cur = { ...o };
    if (d.mode === 'move') {
      const p = toCanon(e.clientX, e.clientY);
      const X = d.X0 + (p.X - d.start.X), Y = o.y + (p.Y - d.start.Y);
      const side = sideOfX(X);
      cur.page = spread * 2 + side; cur.x = side ? X - 500 - GAP : X; cur.y = Y;
      if (Math.abs(p.X - d.start.X) + Math.abs(p.Y - d.start.Y) > 2) d.moved = true;
    } else {
      const f = clamp(Math.hypot(e.clientX - d.cx, e.clientY - d.cy) / d.d0, .15, 6);
      const a = Math.atan2(e.clientY - d.cy, e.clientX - d.cx);
      if (d.mode === 'rotate') cur.rot = Math.round((o.rot || 0) + (a - d.a0) * 180 / Math.PI);
      else if (o.kind === 'word') cur.fs = clamp((o.fs || 54) * f, 10, 260);
      else { cur.w = clamp(o.w * f, 24, 900); cur.h = clamp(o.h * f, 12, 1200); if (o.kind === 'paper') cur.fs = clamp((o.fs || 18) * f, 8, 60); }
      d.moved = true;
    }
    d.cur = cur; items.set(d.id, cur);
    const el = els.get(d.id); if (el) paint(el, cur); placeToolbar();
    room && room.presence({ drag: { id: d.id, page: cur.page, x: cur.x, y: cur.y, w: cur.w ?? null, h: cur.h ?? null, fs: cur.fs ?? null, rot: cur.rot ?? 0 } }).catch(() => {});
  }
  function onItemUp(e) {
    const el = e.currentTarget, d = localDrag; el.removeEventListener('pointermove', onItemMove);
    localDrag = null;
    room && room.presence({ drag: null }).catch(() => {});
    if (!d) return;
    if (d.moved && d.cur) { const c = { ...d.cur, x: Math.round(d.cur.x), y: Math.round(d.cur.y), w: d.cur.w && Math.round(d.cur.w), h: d.cur.h && Math.round(d.cur.h) }; commit(c, d.orig); }
    else { items.set(d.id, d.orig); render(); }
    activeSide = (items.get(d.id)?.page ?? spread * 2) - spread * 2;
  }
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.item')) return;
    const p = toCanon(e.clientX, e.clientY); if (p.X >= 0 && p.X <= SW) activeSide = sideOfX(p.X);
    if (editing) stopEdit(); select(null);
  });

  // ---------- drawer ----------
  const drawer = $('#drawer'), tab = $('#drawer-tab'), grid = $('#grid'), chips = $('#chips');
  let drawerTab = 'stickers', cat = 'All';
  function openDrawer(open) { drawer.hidden = !open; tab.setAttribute('aria-expanded', String(open)); if (open) renderDrawer(); }
  tab.addEventListener('click', () => openDrawer(true));
  $('#drawer-close').addEventListener('click', () => openDrawer(false));
  $('#tab-paper').addEventListener('click', () => { drawerTab = 'paper'; renderDrawer(); });
  $('#tab-stickers').addEventListener('click', () => { drawerTab = 'stickers'; renderDrawer(); });
  chips.innerHTML = STICKER_CATS.map(c => `<button type="button" data-cat="${c}">${c}</button>`).join('');
  chips.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { cat = b.dataset.cat; renderDrawer(); grid.scrollTop = 0; } });
  function renderDrawer() {
    $('#tab-paper').setAttribute('aria-selected', String(drawerTab === 'paper'));
    $('#tab-stickers').setAttribute('aria-selected', String(drawerTab === 'stickers'));
    chips.hidden = drawerTab !== 'stickers';
    chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === cat)));
    $('#custom-word').hidden = !(drawerTab === 'stickers' && cat === 'Words');
    grid.className = 'grid' + (drawerTab === 'paper' ? ' papers' : '');
    let html = '';
    if (drawerTab === 'paper') {
      html = Object.entries(PAPERS).map(([k, p]) => {
        const ar = p.w / p.h, h = Math.min(86, 120 / ar), w = h * ar;
        return `<button class="thumb paper-thumb" type="button" data-add="paper" data-key="${k}"><div class="mini item paper p-${k}" style="position:relative;width:${w}px;height:${h}px;--lh:11px;--lh0:8px;--torn:${tornPath('thumb' + k)}"></div><span class="cap">${p.name}</span></button>`;
      }).join('');
    } else if (cat === 'Words') {
      html = WORDS.map(([t, s], i) => `<button class="thumb" type="button" data-add="word" data-i="${i}"><span class="mini word w-${s}" style="font-size:${s === 'label' || s === 'stamp' ? 10 : s === 'red' ? (t.length > 10 ? 9 : 13) : t.length > 12 ? 13 : t.length > 7 ? 18 : 26}px"></span></button>`).join('');
    } else if (cat === 'Tape') {
      html = TAPES.map(([k, n]) => `<button class="thumb" type="button" data-add="tape" data-key="${k}" aria-label="${n} tape"><div class="mini tape t-${k}" style="width:90px;height:22px;transform:rotate(-14deg)"></div></button>`).join('');
    } else {
      html = STICKERS.filter(s => cat === 'All' || s.cat === cat).map(s => `<button class="thumb" type="button" data-add="sticker" data-key="${s.id}" aria-label="${s.id.replace(/^[a-z]+-/, '').replace(/-/g, ' ')}"><img loading="lazy" src="stickers/full/${s.id}.webp" alt=""></button>`).join('');
    }
    grid.innerHTML = html;
    if (drawerTab === 'stickers' && cat === 'Words') grid.querySelectorAll('[data-i] .mini').forEach((s, i) => { s.textContent = WORDS[i][0]; });
  }
  function addFromThumb(b, at) {
    const k = b.dataset.key, kind = b.dataset.add;
    if (kind === 'paper') addPaper(k, at);
    else if (kind === 'tape') addTape(k, at);
    else if (kind === 'word') { const [t, s] = WORDS[+b.dataset.i]; addWord(t, s, at); }
    else { const s = STICKERS.find(x => x.id === k); if (s) addSticker(s, at); }
  }
  // click to add, or drag onto the page
  let dd = null;
  grid.addEventListener('pointerdown', e => {
    const b = e.target.closest('.thumb'); if (!b) return;
    dd = { b, x: e.clientX, y: e.clientY, ghost: null }; b.setPointerCapture(e.pointerId);
  });
  grid.addEventListener('pointermove', e => {
    if (!dd) return;
    if (!dd.ghost && Math.hypot(e.clientX - dd.x, e.clientY - dd.y) > 8) {
      const g = document.createElement('div'); g.className = 'ghost-drag';
      const img = dd.b.querySelector('img, .mini'); if (img) g.appendChild(img.cloneNode(true)); document.body.appendChild(g); dd.ghost = g;
    }
    if (dd.ghost) { dd.ghost.style.left = e.clientX + 'px'; dd.ghost.style.top = e.clientY + 'px'; }
  });
  grid.addEventListener('pointerup', e => {
    if (!dd) return; const d = dd; dd = null;
    if (d.ghost) {
      d.ghost.remove();
      const r = spreadEl.getBoundingClientRect();
      if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom && !drawer.contains(document.elementFromPoint(e.clientX, e.clientY))) addFromThumb(d.b, toCanon(e.clientX, e.clientY));
    } else addFromThumb(d.b, null);
  });
  grid.addEventListener('pointercancel', () => { if (dd && dd.ghost) dd.ghost.remove(); dd = null; });
  $('#word-add').addEventListener('click', () => { const v = $('#word-input').value.trim(); if (v) { addWord(v, 'script', null); $('#word-input').value = ''; } });
  $('#word-input').addEventListener('keydown', e => { if (e.key === 'Enter') $('#word-add').click(); });

  // ---------- pages ----------
  function go(n) { spread = clamp(n, 0, Math.max(0, pages / 2 - 1)); select(null); render(); room && room.presence({ spread }).catch(() => {}); renderPeers(lastPeers); }
  $('#prev').addEventListener('click', () => go(spread - 1));
  $('#next').addEventListener('click', () => go(spread + 1));
  $('#add-pages').addEventListener('click', () => { pages += 2; store && store.setPages(pages); go(pages / 2 - 1); });
  $('#undo').addEventListener('click', undo);
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !editing) { e.preventDefault(); undo(); return; }
    if (editing) { if (e.key === 'Escape') { e.preventDefault(); document.activeElement.blur(); } return; }
    if (e.target.closest && e.target.closest('input, select')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { const it = items.get(selected); if (it) { commit(null, it); select(null); } }
    else if (e.key === 'Escape') { select(null); openDrawer(false); }
    else if (e.key === 'ArrowRight' && !selected) go(spread + 1);
    else if (e.key === 'ArrowLeft' && !selected) go(spread - 1);
  });

  // ---------- together: presence & cursors ----------
  const safeColor = c => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|hsla?\([\d.,\s%deg]+\))$/i.test(c.trim())) ? c.trim() : null;
  const peerColor = p => safeColor(p.presence && p.presence.who && p.presence.who.c) || PALETTE[[...(p.by || p.peer)].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  async function renderPeers(peers) {
    const ids = [...new Set(peers.map(p => p.by).filter(Boolean))];
    let profiles = {}; if (user && ids.length) { try { profiles = await user.profiles(ids) || {}; } catch (e) {} }
    const seen = new Set(), list = [];
    for (const p of peers) {
      if (p.kind !== 'viewer') continue;
      const key = p.by || p.peer; if (seen.has(key)) continue; seen.add(key);
      const name = (p.by && profiles[p.by] && profiles[p.by].name) || (p.isMe ? 'you' : 'Someone');
      list.push({ name: p.isMe ? `${name} (you)` : name, c: peerColor(p), me: p.isMe });
    }
    const ul = $('#people'); ul.textContent = '';
    for (const x of list) { const li = document.createElement('li'); const d = document.createElement('span'); d.className = 'dot'; d.style.background = x.c; d.textContent = (x.name[0] || '?').toUpperCase(); li.append(d, document.createTextNode(x.name)); ul.appendChild(li); }
    // cursors & remote drags
    cursorsEl.textContent = ''; remoteDrag.clear();
    for (const p of peers) {
      if (p.sameTab || p.kind !== 'viewer') continue;
      const pr = p.presence || {}; const c = peerColor(p);
      const nm = (p.by && profiles[p.by] && profiles[p.by].name) || 'Someone';
      if (pr.spread === spread && pr.cursor && typeof pr.cursor.X === 'number') {
        const cur = document.createElement('div'); cur.className = 'cursor';
        cur.style.left = pr.cursor.X * scale + 'px'; cur.style.top = pr.cursor.Y * scale + 'px';
        cur.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18"><path d="M2 2 L16 8 L9 10 L7 16 Z" fill="${c}" stroke="#fff" stroke-width="1.5"/></svg>`;
        const lab = document.createElement('span'); lab.style.background = c; lab.textContent = nm.split(' ')[0]; cur.appendChild(lab); cursorsEl.appendChild(cur);
      }
      const dg = pr.drag;
      if (dg && typeof dg.id === 'string' && items.has(dg.id) && !(localDrag && localDrag.id === dg.id)) {
        const o = { page: +dg.page, x: +dg.x, y: +dg.y, rot: +dg.rot || 0 };
        if (dg.w != null) o.w = +dg.w; if (dg.h != null) o.h = +dg.h; if (dg.fs != null) o.fs = +dg.fs;
        if ([o.page, o.x, o.y].every(Number.isFinite)) remoteDrag.set(dg.id, { o, c });
      }
    }
    render();
  }

  // ---------- relay: a viewer's edits are saved by an editor's open page ----------
  // Viewers can't write to the shared store, so their changes travel in presence
  // (one op at a time) to whoever can write; that page saves them and acknowledges.
  let canWrite = true, myPeer = null, writerHere = false;
  const QKEY = 'our-scrapbook-outbox-v1';
  let outbox = []; try { outbox = JSON.parse(localStorage.getItem(QKEY)) || []; } catch (e) {}
  let seq = outbox.reduce((m, o) => Math.max(m, o.n), 0);
  const saveOutbox = () => { try { localStorage.setItem(QKEY, JSON.stringify(outbox)); } catch (e) {} };
  const KINDS = ['sticker', 'paper', 'word', 'tape'];
  function cleanItem(it) {
    if (!it || typeof it.id !== 'string' || !/^[A-Za-z0-9_-]{4,40}$/.test(it.id) || !KINDS.includes(it.kind)) return null;
    const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : undefined;
    const out = { id: it.id, kind: it.kind, ref: String(it.ref || '').slice(0, 60), page: Math.max(0, Math.round(num(it.page) ?? 0)), x: num(it.x) ?? 250, y: num(it.y) ?? 400, rot: num(it.rot) ?? 0, z: num(it.z) ?? 1, t: Date.now() };
    for (const k of ['w', 'h', 'fs']) if (num(it[k]) !== undefined) out[k] = clamp(it[k], 1, 1500);
    if (typeof it.text === 'string') out.text = it.text.slice(0, 1500);
    if (typeof it.font === 'string' && FONTS[it.font]) out.font = it.font;
    if (typeof it.ink === 'string' && INKS[it.ink]) out.ink = it.ink;
    if (typeof it.by === 'string') out.by = it.by.slice(0, 80);
    return out;
  }
  function encodeOp(o) { const e = { ...o }; if (e.it && typeof e.it.text === 'string') e.it = { ...e.it, text: encodeURIComponent(e.it.text) }; return e; }
  function decodeOp(o) { if (!o || typeof o !== 'object') return null; const e = { ...o }; if (e.it && typeof e.it.text === 'string') { try { e.it = { ...e.it, text: decodeURIComponent(e.it.text) }; } catch (x) { return null; } } return e; }
  function enqueue(op) { op.n = ++seq; outbox.push(op); saveOutbox(); pump(); }
  let lastSent = -1;
  function pump() {
    if (!room) return;
    const head = outbox.length ? outbox[0].n : 0;
    if (head !== lastSent) { lastSent = head; room.presence({ op: outbox.length ? encodeOp(outbox[0]) : null }).catch(() => {}); }
    syncEl.textContent = !outbox.length ? 'saved ✓ live' : writerHere ? 'saving…' : `${outbox.length} change${outbox.length > 1 ? 's' : ''} waiting — saves when you're both here`;
  }
  function becomeGuest() {
    canWrite = false;
    store.put = it => { enqueue({ t: 'put', it: { ...it } }); return Promise.resolve(); };
    store.del = id => { enqueue({ t: 'del', id }); return Promise.resolve(); };
    store.setPages = n => { enqueue({ t: 'pages', pages: n }); return Promise.resolve(); };
    // show my own queued changes over what the store says
    for (const o of outbox) { if (o.t === 'put') items.set(o.it.id, o.it); else if (o.t === 'del') items.delete(o.id); else if (o.t === 'pages') pages = Math.max(pages, o.pages); }
    render(); pump();
  }
  const applied = {};
  function relay(peers) {
    myPeer = (peers.find(p => p.sameTab) || {}).peer || myPeer;
    writerHere = peers.some(p => !p.sameTab && p.presence && p.presence.writer === true);
    if (!canWrite) {
      // drop what an editor has acknowledged, then send the next one
      const acked = Math.max(0, ...peers.filter(p => !p.sameTab && p.presence && p.presence.acks).map(p => +p.presence.acks[myPeer] || 0));
      const before = outbox.length; outbox = outbox.filter(o => o.n > acked);
      if (outbox.length !== before) saveOutbox();
      pump();
      return;
    }
    let changed = false;
    for (const p of peers) {
      if (p.sameTab || p.isMe || !p.presence || !p.presence.op) continue;
      const o = decodeOp(p.presence.op); if (!o || !Number.isFinite(+o.n)) continue;
      if (+o.n <= (applied[p.peer] || 0)) continue;
      if (o.t === 'put') { const it = cleanItem(o.it); if (it) { items.set(it.id, it); store.put(it); } }
      else if (o.t === 'del' && typeof o.id === 'string') { items.delete(o.id); const el = els.get(o.id); if (el) { el.remove(); els.delete(o.id); } store.del(o.id); }
      else if (o.t === 'pages' && Number.isFinite(+o.pages)) { pages = clamp(Math.max(pages, Math.round(+o.pages)), 2, 400); store.setPages(pages); }
      applied[p.peer] = +o.n; changed = true;
    }
    if (changed) {
      const here = new Set(peers.map(p => p.peer)); for (const k of Object.keys(applied)) if (!here.has(k)) delete applied[k];
      room.presence({ acks: { ...applied } }).catch(() => {}); render();
    }
  }
  let lastPeers = [];
  stage.addEventListener('pointermove', e => {
    if (!room) return; const p = toCanon(e.clientX, e.clientY);
    room.presence({ cursor: { X: Math.round(p.X), Y: Math.round(p.Y) }, spread }).catch(() => {});
  });
  stage.addEventListener('pointerleave', () => { room && room.presence({ cursor: null }).catch(() => {}); });

  // ---------- boot ----------
  addEventListener('resize', layout);
  layout();
  renderDrawer();
  (async () => {
    const db = await withTimeout(use('db'), 12000);
    store = db ? makeDbStore(db) : makeLocalStore();
    if (!db) syncEl.textContent = 'saved on this laptop only';
    store.start(ch => applyChanges(ch), n => { pages = Math.max(2, n); render(); });
    [user, room] = await Promise.all([withTimeout(use('user'), 8000), withTimeout(use('room'), 8000)]);
    if (user) { try { me.id = await user.id(); const m = await user.me(); if (m && m.color) me.color = m.color; } catch (e) {} }
    if (db && user) { try { if ((await user.can('data.write')) === false) becomeGuest(); } catch (e) {} }
    if (room) {
      room.presence({ spread, who: { c: me.color, t: Date.now() }, writer: canWrite && !!db }).catch(() => {});
      room.onPeers(ch => { lastPeers = ch.peers; relay(ch.peers); renderPeers(ch.peers); }, () => {});
      if (!canWrite) pump();
    } else {
      $('#people').textContent = '';
    }
  })();
}
