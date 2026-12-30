# GuitarLibre

Guitar practice in the browser: TypeScript, React, Vite and alphaTab, with no server. Read `docs/architecture.md` before changing how something works.

```bash
npm ci
npm run dev          # http://localhost:5173/GuitarLibre/
npm run lint && npm run typecheck && npm test
npm run build && npx playwright install chromium && npm run test:e2e   # tests the build, so build first
npm run fixtures     # writes the Guitar Pro test file again
```

- `docs/audio.md` holds the lengths, units and error rates of the note detection. `npm test` prints the rates: update the table when they change. A doubtful note is gray, never red.
- `docs/video-search.md` holds the method, the lengths and the error rates of the line-up with a video. `npm test` prints the rates: update the table when they change. A match is never claimed without being measured.
- Only `src/notation` uses alphaTab. Only `src/sync/youtube.ts` plays YouTube, and only `src/providers/videoSearch.ts` searches it.
- Never write a YouTube key in the repository, a test, a log or a picture. The site gets it from `VITE_YOUTUBE_KEY` when it is built.
- Tablature sites are lines of `src/providers/tabSites.ts`. They are links only: never fetch, read or download anything from them.
- Files and backups are untrusted: check them in `src/notation/parse.ts` and `src/storage/validate.ts`, and never put their text in the page as HTML.
- A new field of `Song` or `Settings` needs its line in `src/storage/validate.ts`, a value for what is already stored, and a test of the backup.
- Never commit music that is not original. No tracking, no secret key, nothing loaded from another site except YouTube when a video is used.
- The alphaTab logo in the drawn music must stay visible.
- What is shown to the user is plain, simple English.
