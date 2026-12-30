# Architecture

GuitarLibre is one Vite application with no server. The specification proposed several packages. One application with separate folders is simpler for now, and the folders can become packages later, because they depend on each other in one direction only.

| Folder | Role | Knows about |
|---|---|---|
| `src/notation` | Reads files, draws and plays the tablature. The only place that uses alphaTab | nothing else |
| `src/sync` | Time arithmetic, the YouTube player, the link between a video and the tablature, and the automatic line-up. See [video-search.md](video-search.md) | `audio`, `notation`, the timeline of `practice` |
| `src/audio` | Microphone, sound of a tab, attacks, pitches, note names and delay. See [audio.md](audio.md) | nothing else |
| `src/practice` | Compares what is heard with the tablature, waits for notes, counts the score | `audio`, `notation` |
| `src/storage` | Library, settings, backup, and the check of restored data | limits of `notation`, checks of `sync`, the score type of `practice` |
| `src/providers` | The tablature sites a visitor can search (name, home page, search address), and the search of videos on YouTube | checks of `sync` |
| `src/demo` | Original tunes, as alphaTex text | nothing else |
| `src/ui` | React pages and controls | all of the above |

## Reading a file

1. The size is checked before the file is read (25 MB at most).
2. The file is read once in its own worker (`read.worker.ts`), which is stopped after 20 seconds. A damaged file cannot freeze the page.
3. The name of the song in the library is the SHA-256 of the file, so the same file is never stored twice.
4. alphaTab opens it in the page. A song is read in the worker at each opening, since a restored file was never opened here.

Text from a file is shown by React as text, never as HTML. The built page also has a content security policy that allows no script from elsewhere but YouTube's.

## The words of the song

`src/notation/songWords.ts` reads the words from the file, with their times in ticks and with repeats written out. Nothing is fetched. There are two kinds:

- **Lyrics**, by syllable: Guitar Pro 4 and later, MusicXML, Capella and alphaTex. alphaTab 1.10 gives them as verses of a staff (`Staff.lyrics`). The second verse is taken the second time a bar is played.
- **Texts over the notes** (`Beat.text`), the only way in Guitar Pro 3. They are read only on a track named as a voice, or on a track that plays one note at a time under many different texts. Chord names, marks for the player ("let ring", "Capo 2") and names of parts ("Verse 1") are left out, as whole texts only.

The voice with the most words is taken. Syllables are joined into words, and words into lines of about 60 letters at most: at the line breaks of the text, else at rests and capital letters. Control characters are taken out and each text is cut at 200 letters. `linesAt` says which line to show at a tick, so the words follow whatever leads, the synthesizer or a video. A line leaves the screen one bar after its last note.

## Searching a tablature site

GuitarLibre builds an address and opens it in a new tab, and that is all. It never fetches or reads anything from the other site, so the content security policy has no line for it. The visitor downloads the file there and drops it on the library page, where it goes through the same import as any other file. To add a site, add a line to `src/providers/tabSites.ts`: it gets its own button.

GProTab searches songs or artists, never both, which is why the page asks which one.

## Loops

A loop starts with the Loop button, or with a drag of at least 40 pixels that reaches another bar. alphaTab reports a selection as soon as the pointer slides from one note to the next, so `ScorePlayer.onRelease` decides, when the pointer is released, whether it was a drag or a click. The loop is not stored.

## Who keeps the time

- **Without a video**, the synthesizer of alphaTab leads.
- **With a video**, the video leads. alphaTab is in its external media mode, where its synthesizer is off, so both can never sound together. `VideoSession` joins the two.

YouTube reports its position in steps and with a delay after a seek. `VideoClock` fills the steps and ignores the old position after a seek. It is plain arithmetic and tested apart.

The offset is the video time at which bar 1 starts:

    score time = (video time − offset) × tempo

The tempo is the number of seconds of the score that pass in one second of the video. It is 1 until the automatic line-up measures it.

A recording speeds up and slows down, so a video also has points: places of the tablature that were heard at a known time. Between two points the time runs straight, and the tempo only counts after the last one. The points are counted from bar 1, so a correction of the offset moves them all.

`VideoMatcher` (`src/sync/matcher.ts`) finds the offset and the tempo by listening to the video. While it listens, the tablature stands still. Then it goes on listening while the video leads, and adds the points. How it works is in [video-search.md](video-search.md).

When a video fails, for any reason, a message says why and the synthesizer takes over.

## Listening

`Listener` (`src/practice/listener.ts`) joins the microphone, the player and the judge. The analysis runs in a worker, fed by an AudioWorklet. The notes of the track come from `src/notation/expected.ts`, with repeats written out. The colors are small boxes laid over the drawn music, placed from the positions that alphaTab gives for each note, so the music is not drawn again for each color.

## Storage

IndexedDB, database `guitarlibre`, version 1:

- `songs`: one record per song, without its file (`src/storage/types.ts`);
- `files`: the bytes of each file, so that the list stays quick;
- `settings`: one record.

Songs kept before there were scores get an empty list when they are read, and videos kept by an earlier version get the fields they lack (`completeVideo` in `src/storage/validate.ts`), so the version stays 1. A video that already had a start or a tempo counts as lined up.

The results of the video searches (29 days at most) and the visitor's own YouTube key are in `localStorage` (`src/storage/searches.ts`), because they must never go into a backup.

Track, speed and position are saved every three seconds when they changed, and when the page is hidden or closed. When the browser refuses storage, the songs are kept in memory and a banner says so.

A backup is one JSON file with the songs, their files in base64 and the settings. A restore checks every field and the fingerprint of every file first, then writes everything in one transaction. One damaged song stops the restore, and nothing is changed.

## Addresses

The site lives under `/GuitarLibre/`. Pages are in the hash (`#/song/…`), so a reload never asks GitHub Pages for a page that does not exist.

## Tests

- `tests/unit` (Vitest): reading files, time arithmetic, storage, backup, search addresses, and the detection and judging of notes made by `tests/signals` (synthetic strings).
- `tests/e2e` (Playwright, Chromium): the production build under `/GuitarLibre/`. The tests measure the sound that leaves the page, the ticks played per second and the place of the cursor. They run offline: YouTube is replaced at the network edge by `fakeYouTube.ts`, which imitates its coarse clock and its late seeks.
- `line-up.spec.ts` gives the fake videos a synthetic sound, which the page hears back as the sound of its tab. `find-video.spec.ts` replaces the search service.
- `listen.spec.ts` uses the fake microphone of Chromium with a synthetic guitar, one browser that refuses the microphone, and one page that hears its own sound (`loopback.ts`).
- `tests/fixtures/twelve-bar-errand.gp` is an original tune exported with alphaTab (`npm run fixtures`).
