// Firebase Realtime Database adapter: gives app.js the window.claude.use('db' | 'room' | 'user') shapes it expects.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getDatabase, ref, child, get, set, remove, onValue, onChildAdded, onChildChanged, onChildRemoved, onDisconnect, push, query, limitToLast } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

// A web config is public by design. The database rules let only two Google accounts read or write.
const firebaseConfig = {
  apiKey: 'AIzaSyCipUdBR5kRHQjpTScmi1x3uxljw91pBIE',
  authDomain: 'insidd7274.firebaseapp.com',
  databaseURL: 'https://insidd7274-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'insidd7274',
  appId: '1:763780092914:web:95fadde18088d55494116b',
};

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const rtdb = getDatabase(fb);
const COLORS = ['#b3202e', '#2e6f8e', '#8a5a9e', '#4f6a45', '#c27a2c', '#4a2338'];
const BASE = 'scrapbook';

const $ = s => document.querySelector(s);
const clean = v => JSON.parse(JSON.stringify(v)); // RTDB rejects undefined values
const docOf = s => ({ id: s.key, exists: s.exists(), data: () => s.val() || {} });

function makeBackend(base, uid, name) {
  // ---- db ----
  const db = {
    collection(col) {
      const r = ref(rtdb, `${base}/${col}`);
      return {
        onSnapshot(next, err) {
          let q = [];
          const flush = changes => next({ metadata: { fromCache: false }, docChanges: () => changes });
          // batch the per-child events of one server message into one snapshot
          const push = type => s => { if (!q.length) queueMicrotask(() => { const c = q; q = []; flush(c); }); q.push({ type, doc: docOf(s) }); };
          onChildAdded(r, push('added'), err);
          onChildChanged(r, push('modified'), err);
          onChildRemoved(r, push('removed'), err);
          onValue(r, () => flush([]), err, { onlyOnce: true }); // tells app.js it is live even when the book is empty
        },
        doc: id => ({ set: v => set(child(r, id), clean(v)), delete: () => remove(child(r, id)) }),
      };
    },
    doc() { // app.js only uses 'book/meta'
      const r = ref(rtdb, `${base}/meta`);
      return { onSnapshot: (next, err) => onValue(r, s => next(docOf(s)), err), set: v => set(r, clean(v)) };
    },
  };

  // ---- room (presence, removed when the tab goes away) ----
  const peerId = `${uid}_${Math.random().toString(36).slice(2, 8)}`;
  const presRef = ref(rtdb, `${base}/presence/${peerId}`);
  let mine = {}, timer = null;
  const write = () => set(presRef, { by: uid, p: JSON.stringify(mine) }).catch(() => {});
  onValue(ref(rtdb, '.info/connected'), s => { if (s.val()) { onDisconnect(presRef).remove(); write(); } });
  const room = {
    presence(patch) {
      Object.assign(mine, patch);
      if (!timer) timer = setTimeout(() => { timer = null; write(); }, 40); // shortcut: at most ~25 writes/s per tab, fine for two people
      return Promise.resolve();
    },
    onPeers(fn, err) {
      onValue(ref(rtdb, `${base}/presence`), s => {
        const peers = Object.entries(s.val() || {}).map(([k, v]) => {
          let presence = {}; try { presence = JSON.parse(v.p) || {}; } catch (e) {}
          return { peer: k, by: v.by, kind: 'viewer', isMe: v.by === uid, sameTab: k === peerId, presence };
        });
        fn({ peers });
      }, err);
    },
  };

  // ---- user ----
  let people = {};
  onValue(ref(rtdb, `${base}/people`), s => { people = s.val() || {}; });
  const color = COLORS[[...uid].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const user = {
    id: async () => uid,
    me: async () => ({ id: uid, name, color }),
    can: async () => true,
    profiles: async ids => Object.fromEntries(ids.map(i => [i, { name: (people[i] && people[i].name) || 'Someone' }])),
  };
  return { db, room, user };
}

function startChat(uid, name) {
  const panel = $('#chat'), toggle = $('#chat-toggle'), badge = $('#chat-badge'), list = $('#chat-list'), input = $('#chat-input');
  const chatRef = ref(rtdb, `${BASE}/chat`);
  let unread = 0, loaded = false;
  const show = open => {
    panel.hidden = !open; toggle.setAttribute('aria-expanded', String(open));
    if (open) { unread = 0; badge.hidden = true; list.scrollTop = list.scrollHeight; input.focus(); }
  };
  toggle.hidden = false;
  toggle.addEventListener('click', () => show(panel.hidden));
  $('#chat-close').addEventListener('click', () => show(false));
  panel.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') show(false); }); // keep scrapbook shortcuts (undo, delete) out of the chat
  $('#chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const text = input.value.trim().slice(0, 500); if (!text) return;
    input.value = '';
    push(chatRef, { by: uid, name, text, t: Date.now() }).catch(() => { input.value = text; });
  });
  onChildAdded(query(chatRef, limitToLast(200)), s => {
    const m = s.val() || {}, mine = m.by === uid;
    const li = document.createElement('li'); li.className = mine ? 'me' : 'them';
    const meta = document.createElement('span'); meta.className = 'meta';
    meta.textContent = `${mine ? 'you' : (m.name || 'Someone')} · ${new Date(m.t || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    const body = document.createElement('span'); body.className = 'text'; body.textContent = String(m.text || ''); // textContent: never runs HTML from a message
    li.append(meta, body); list.appendChild(li);
    list.scrollTop = list.scrollHeight;
    if (loaded && panel.hidden && !mine) { unread++; badge.textContent = unread; badge.hidden = false; }
  });
  onValue(chatRef, () => { loaded = true; }, () => {}, { onlyOnce: true });
}

let opened = false;
async function open(u) {
  const name = ((u.displayName || u.email || 'Someone').split(' ')[0]).slice(0, 30);
  try {
    await set(ref(rtdb, `${BASE}/people/${u.uid}`), { name }); // fails unless the rules allow this account
  } catch (x) {
    if (/permission/i.test(x && (x.code || x.message))) { msg.textContent = `${u.email} isn't allowed into this scrapbook.`; await signOut(auth); }
    else { console.error(x); msg.textContent = 'Could not connect. Check your internet and try again.'; }
    return;
  }
  if (opened) return; opened = true;
  if (!(await get(ref(rtdb, `${BASE}/meta`))).exists()) await set(ref(rtdb, `${BASE}/meta`), { pages: 2 });
  const api = makeBackend(BASE, u.uid, name);
  startChat(u.uid, name);
  window.claude = { use: async n => api[n] || null };
  $('#lock').hidden = true;
  // bump ?v= here and in index.html on each release so browsers fetch fresh files
  const s = document.createElement('script'); s.src = 'app.js?v=4'; document.body.appendChild(s);
}

const msg = $('#lock-msg'), btn = $('#lock-google');
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });
btn.addEventListener('click', async () => {
  msg.textContent = ''; btn.disabled = true;
  try { await signInWithPopup(auth, provider); }
  catch (x) { if (x.code !== 'auth/popup-closed-by-user' && x.code !== 'auth/cancelled-popup-request') { console.error(x); msg.textContent = 'Sign-in did not work. Please try again.'; } }
  btn.disabled = false;
});
// also opens straight away when this laptop is already signed in
onAuthStateChanged(auth, u => {
  if (u && u.isAnonymous) { signOut(auth); return; } // left over from the old secret-word login
  if (u && !opened) { msg.textContent = 'opening…'; open(u).then(() => { if (opened) msg.textContent = ''; }); } });
