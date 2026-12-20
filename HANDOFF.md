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

### Backend: Firebase (done)
- `scrapbook/backend.js` implements the `db` / `room` / `user` shapes on the Firebase Realtime Database (project `insidd7274`), so `app.js` is unchanged. It loads `app.js` only after sign-in.
- **Sign-in:** Google only (Anonymous is disabled). Data lives at `/scrapbook/` (`items`, `meta/pages`, `people/<uid>/name`, `presence/<uid_tab>`).
- **Who can get in:** the Realtime Database rules allow only listed, verified Google emails. To add someone, add `|| auth.token.email == '<their gmail>'` to both `.read` and `.write` in Realtime Database → Rules. Emails are kept out of this public repo on purpose.
- Authorised domains include `kadamsidd7274-max.github.io`.

## Ideas for later
- Phone version of the scrapbook.
- Real wording for the letter (update Figma, re-export the spread and page images).
- Songs for the record player.
