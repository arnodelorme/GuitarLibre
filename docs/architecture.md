# Architecture

GuitarLibre is one Vite application with no server. The specification proposed several packages. One application with separate folders is simpler for now, and the folders can become packages later, because they depend on each other in one direction only.

| Folder | Role | Knows about |
|---|---|---|
| `src/notation` | Reads files, draws and plays the tablature. The only place that uses alphaTab | nothing else |
| `src/sync` | Time arithmetic, the YouTube player, and the link between a video and the tablature | `notation` |
| `src/storage` | Library, settings, backup, and the check of restored data | limits of `notation`, checks of `sync` |
| `src/providers` | The tablature sites a visitor can search: name, home page, search address | nothing else |
| `src/demo` | Original tunes, as alphaTex text | nothing else |
| `src/ui` | React pages and controls | all of the above |

`src/audio` (microphone) and `src/practice` (evaluation) will come with their issues. They are not created empty.

## Reading a file

1. The size is checked before the file is read (25 MB at most).
2. The file is read once in its own worker (`read.worker.ts`), which is stopped after 20 seconds. A damaged file cannot freeze the page.
3. The name of the song in the library is the SHA-256 of the file, so the same file is never stored twice.
4. alphaTab opens it in the page. A song is read in the worker at each opening, since a restored file was never opened here.

Text from a file is shown by React as text, never as HTML. The built page also has a content security policy that allows no script from elsewhere but YouTube's.

## Searching a tablature site

GuitarLibre builds an address and opens it in a new tab, and that is all. It never fetches or reads anything from the other site, so the content security policy has no line for it. The visitor downloads the file there and drops it on the library page, where it goes through the same import as any other file. To add a site, add a line to `src/providers/tabSites.ts`: it gets its own button.

GProTab searches songs or artists, never both, which is why the page asks which one.

## Who keeps the time

- **Without a video**, the synthesizer of alphaTab leads.
- **With a video**, the video leads. alphaTab is in its external media mode, where its synthesizer is off, so both can never sound together. `VideoSession` joins the two.

YouTube reports its position in steps and with a delay after a seek. `VideoClock` fills the steps and ignores the old position after a seek. It is plain arithmetic and tested apart.

The offset is the video time at which bar 1 starts:

    score time = video time − offset

Both run at the same tempo in this version. Points that link single bars to the video belong to issue #3.

When a video fails, for any reason, a message says why and the synthesizer takes over.

## Storage

IndexedDB, database `guitarlibre`, version 1:

- `songs`: one record per song, without its file (`src/storage/types.ts`);
- `files`: the bytes of each file, so that the list stays quick;
- `settings`: one record.

Track, speed and position are saved every three seconds when they changed, and when the page is hidden or closed. When the browser refuses storage, the songs are kept in memory and a banner says so.

A backup is one JSON file with the songs, their files in base64 and the settings. A restore checks every field and the fingerprint of every file first, then writes everything in one transaction. One damaged song stops the restore, and nothing is changed.

## Addresses

The site lives under `/GuitarLibre/`. Pages are in the hash (`#/song/…`), so a reload never asks GitHub Pages for a page that does not exist.

## Tests

- `tests/unit` (Vitest): reading files, time arithmetic, storage, backup, search addresses.
- `tests/e2e` (Playwright, Chromium): the production build under `/GuitarLibre/`. The tests measure the sound that leaves the page, the ticks played per second and the place of the cursor. They run offline: YouTube is replaced at the network edge by `fakeYouTube.ts`, which imitates its coarse clock and its late seeks.
- `tests/fixtures/twelve-bar-errand.gp` is an original tune exported with alphaTab (`npm run fixtures`).
