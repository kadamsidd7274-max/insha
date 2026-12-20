# Handoff: where the Insha project stands

Two websites for Insha, hosted on GitHub Pages from this repo (branch `main`, folder `/`).

## 1. The letter: `/` (live)
https://kadamsidd7274-max.github.io/insha/

- Static site: `index.html`, `style.css`, `app.js`, `img/`, `video/`.
- A closed black leather diary with a looping video in the cover window (`video/front-loop.*`), a red thread you drag or tap to untie, six scrapbook spreads on laptop (`img/spread1-6.jpg`), twelve single pages on phones (`img/page1-12.jpg`), and a back cover with the lilies video (`video/back-loop.*`) and a "read again" tag.
- The record player in the header spins on tap. No songs yet: add files under `audio/` and list them in `PLAYLIST` at the top of `app.js`.
- The page artwork was designed in Figma (file `ofoJfCVT2BbvsvkwBakVjB`, page "01 Portfolio") and exported as images. Wording on the pages is still a draft.

## 2. The scrapbook: `/scrapbook/` (needs a backend)
A shared, editable scrapbook for two people at once. Laptop only.

- Blank binder pages. A left-edge tab opens a drawer with **Paper** (14 styles to write on, including "just writing" straight on the page) and **Stickers** (177 images in `scrapbook/stickers/full/`, listed in `scrapbook/stickers.js`, plus nickname word stickers and washi tapes).
- Drag or click to add. Move, resize and rotate with the corner handle; front/back/copy/delete; write with six free Google Fonts and ink colours; undo; add pages.
- `scrapbook/app.js` talks to a storage/presence API shaped like `window.claude.use('db' | 'room' | 'user')`. With no such API it falls back to `localStorage` (this laptop only).

### What is left: move the scrapbook to Firebase (free Spark plan)
The plan is a small adapter (`scrapbook/backend.js`) that implements the same `db` / `room` / `user` shapes on top of the Firebase Realtime Database, so `app.js` stays as it is:

- **Firebase project:** `insidd7274`. Realtime Database URL: `https://insidd7274-default-rtdb.asia-southeast1.firebasedatabase.app/`.
- **Still needed from the Firebase console:**
  - Register a web app and copy its `firebaseConfig`.
  - Turn on Authentication → Anonymous.
  - Paste the rules below.
- **Secret-word lock:** a lock screen asks for the shared secret word and your name. Data lives at `/books/<sha256(word)>/`, with `items/<id>`, `meta/pages`, `people/<uid>/name` and `presence/<uid_tab>` (removed with `onDisconnect`). If no book exists for a word, ask before starting a new one (a typo would otherwise open an empty book). Remember the word in `localStorage`.
- **Adapter shapes:**
  - `db.collection('items').onSnapshot(next)` → `child_added`/`child_changed`/`child_removed` delivered as `docChanges()`.
  - `doc(id).set` / `delete`.
  - `db.doc('book/meta')` with `onSnapshot` / `set`.
  - `room.presence(patch)` / `onPeers(fn)`.
  - `user.id` / `me` / `can` (always true) / `profiles` (names from `people`).
- Load `app.js` only after unlocking, because it waits at most 12 s for the backend.
- Firebase JS SDK from `https://www.gstatic.com/firebasejs/<pinned 10.x>/` as ES modules.

Rules to paste into Realtime Database → Rules:
```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "books": {
      "$book": {
        ".read": "auth != null && $book.matches(/^[0-9a-f]{64}$/)",
        ".write": "auth != null && $book.matches(/^[0-9a-f]{64}$/)"
      }
    }
  }
}
```

## Ideas for later
- Phone version of the scrapbook.
- Real wording for the letter (update Figma, re-export the spread and page images).
- Songs for the record player.
