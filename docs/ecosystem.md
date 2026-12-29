# Other projects, and what is reused

Survey of December 29, 2026, from each project's own page on GitHub, npm or its website. It took a few minutes per project and is not a full study.

| Project | What it is | License | Last activity | Used here |
|---|---|---|---|---|
| [alphaTab](https://github.com/CoderLine/alphaTab) | Library that reads Guitar Pro, MusicXML, Capella, TablEdit and alphaTex files, draws them and plays them | MPL 2.0 | Release 1.10.0 on December 28, 2026 | **Yes**, for reading, drawing and playing |
| [TuxGuitar](https://github.com/helge17/tuxguitar) | Desktop editor and player in Java | LGPL | Release 2.1.1 on October 23, 2026, commits in December | No. Java does not run in a page. It is a good free editor to prepare files |
| [GuitarPicker](https://github.com/adervec/GuitarPicker) | Practice site with a note highway, a tuner and grading by microphone | MIT | December 26, 2026 | No code. It cannot open Guitar Pro files. Its microphone grading is worth reading for issue #2 |
| [PickHero](https://github.com/Artemarius/PickHero) | Desktop practice program in Python with pitch detection (aubio) | Its README says MIT, but there is no license file | February 17, 2026 | No. Its idea of single notes first, compared with the tablature, is the plan of issue #2 |
| [Pitchy](https://github.com/ianprime0509/pitchy) | Small pitch detection library in JavaScript (McLeod method) | npm says MIT, the repository says 0BSD. Both allow use here | December 9, 2026 | **Yes**, version 4.1 for the pitch of notes. Its FFT ([fft.js](https://github.com/indutny/fft.js), MIT) also serves to find attacks. [pitchfinder](https://www.npmjs.com/package/pitchfinder) is newer on npm, but its GPL license does not fit this project |
| [Tablatures](https://github.com/tablatures/tablatures) | Online tablature player and index, built on alphaTab | MPL 2.0 | October 20, 2026 | No. It relies on indexed tablatures, which this project avoids |
| [tabrender](https://github.com/Grawl/tabrender) | Self-hosted player with recorded instrument sounds | MIT | September 8, 2026 | No. It needs a server |
| [Tabst](https://github.com/LIUBINfighter/Tabst.app) | Editor to write tablature as text, built on alphaTab | MPL 2.0 | November 10, 2026 | No. It is an editor |

## Facts about alphaTab 1.10 that shape the code

They come from its [documentation](https://alphatab.net/docs/) and its type definitions.

- The [Vite plugin](https://alphatab.net/docs/getting-started/installation-vite) builds the drawing worker and the audio worklet, and copies the font and the sounds into the site. Nothing is loaded from another server.
- [External media](https://alphatab.net/docs/guides/audio-video-sync) lets a video lead: the page reports the time of the video, and alphaTab asks the page to play, pause and seek. In this mode the synthesizer is off.
- YouTube starts a video that is sent to a position before its first play. The documentation of alphaTab warns about it, so the first seek waits for the first play.
- Files are unpacked up to a chosen size (`importer.maxDecodingBufferSize`), which protects from files made to fill the memory.
- The text reader accepts some noise as a song without notes. GuitarLibre therefore refuses a file that holds no note.
- The alphaTab logo in the drawn music is its attribution. It must [stay visible](https://alphatab.net/docs/attribution), and GuitarLibre keeps it in both themes.
