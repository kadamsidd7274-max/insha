// Firebase Realtime Database adapter: gives app.js the window.claude.use('db' | 'room' | 'user') shapes it expects.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getDatabase, ref, child, get, set, remove, onValue, onChildAdded, onChildChanged, onChildRemoved, onDisconnect } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

// A web config is public by design; the database rules and the secret word guard the data.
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
const WORD_KEY = 'scrapbook-word', NAME_KEY = 'scrapbook-name';

const $ = s => document.querySelector(s);
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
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

async function unlock(word, name, askIfNew) {
  const { user: u } = await signInAnonymously(auth);
  const base = `books/${await sha256(word)}`;
  if (!(await get(ref(rtdb, `${base}/people`))).exists()) {
    if (!askIfNew || !confirm('There is no scrapbook for that secret word yet. Start a new one?')) return false;
    await set(ref(rtdb, `${base}/meta`), { pages: 2 });
  }
  await set(ref(rtdb, `${base}/people/${u.uid}`), { name });
  const api = makeBackend(base, u.uid, name);
  window.claude = { use: async n => api[n] || null };
  localStorage.setItem(WORD_KEY, word);
  localStorage.setItem(NAME_KEY, name);
  $('#lock').hidden = true;
  const s = document.createElement('script'); s.src = 'app.js'; document.body.appendChild(s);
  return true;
}

const form = $('#lock-form'), msg = $('#lock-msg'), btn = form.querySelector('button');
$('#lock-name').value = localStorage.getItem(NAME_KEY) || '';
form.addEventListener('submit', async e => {
  e.preventDefault();
  const word = $('#lock-word').value.trim().toLowerCase(), name = $('#lock-name').value.trim().slice(0, 30);
  if (!word || !name) return;
  msg.textContent = 'opening…'; btn.disabled = true;
  try { msg.textContent = (await unlock(word, name, true)) ? '' : 'Check the word and try again.'; }
  catch (x) { console.error(x); msg.textContent = 'Could not connect. Check your internet and try again.'; }
  btn.disabled = false;
});

// back on the same laptop: open straight away
const savedWord = localStorage.getItem(WORD_KEY), savedName = localStorage.getItem(NAME_KEY);
if (savedWord && savedName) {
  msg.textContent = 'opening…';
  unlock(savedWord, savedName, false).then(ok => { msg.textContent = ''; if (!ok) localStorage.removeItem(WORD_KEY); }, x => { console.error(x); msg.textContent = ''; });
}
