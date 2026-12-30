# GuitarLibre

Free and open source guitar practice in your browser. Open a tablature, hear it, slow it down, loop the hard bars and play along with a YouTube video.

**Use it now: https://arnodelorme.github.io/GuitarLibre/**

There is no account, no advertisement and no tracking. Your files stay on your device.

![A tune in GuitarLibre, with the notes, the tablature, the tracks and the playback controls](docs/images/song-light.png)

| Dark theme | Library | Phone |
|---|---|---|
| ![The same tune in the dark theme](docs/images/song-dark.png) | ![The library with the tunes to try](docs/images/library-light.png) | ![A tune on a phone](docs/images/song-phone.png) |

## What it does

- **Opens** Guitar Pro files (.gp3, .gp4, .gp5, .gpx, .gp), and also MusicXML, Capella and alphaTex.
- **Finds**: type a song, and the tablature site [GProTab](https://gprotab.net/en) opens on the results in a new tab.
- **Shows** notes, tablature or both, with chord diagrams, and follows the music with a cursor.
- **Shows the words of the song** in time with the music, when the file has them.
- **Plays** every instrument. Each track can be shown, muted, played alone or made louder.
- **Helps you practice**: speed from 25% to 150%, loop on the bars you choose, metronome, count-in, full screen.
- **Listens to your guitar**, through a microphone or an audio interface: a tuner, a color on each single note (right, wrong, early, late or missed), a score, and a mode that waits for each note.
- **Finds a video of the song on YouTube** and plays along with it. The video leads and the tablature follows.
- **Lines up the video by itself**: it listens, finds where bar 1 starts and how fast the recording is, and says so when the notes do not match.
- **Remembers** your songs, with their videos, track, speed and last position. Search, favorites, backup and restore.
- **Works** on a computer, a tablet or a phone, in a light or a dark theme.

Three original tunes are included to try it.

## Find a song

1. On the library page, type the name of a song, or choose **Artist** and type a name. Press **Search GProTab**. The site opens in a new tab.
2. Choose your song there and download its Guitar Pro file.
3. Come back to GuitarLibre and drop the file in the large box. On a phone, press the box and choose the file.

If nothing is found, try fewer words: only the name of the song, without the artist. GuitarLibre only opens the other site. It does not download, host or provide the files, and the music belongs to its authors.

## Open a file

Drop a file in the large box of the library page, or press the box to choose one. **Import a file** does the same from any page, and you can drop a file anywhere. To loop bars, drag over two or more of them in the music, or type the first and last bar at the bottom and press **Loop**. A click only moves the cursor.

## Read the words

When a file holds the words of the song, the line being sung is shown above the playback buttons with the next line under it, whichever track is on screen, with or without a video. The speech bubble button hides them. The words come from your file only: lyrics written in Guitar Pro 4 or later, MusicXML, Capella or alphaTex, or texts written over the notes of a voice track. **Details** says whether a file has words. Try it with *Two String Walk*.

## Play along with a video

1. Open **Video** and press **Find a video**. The first result is taken, and you can choose another. You can also paste the address of a video.
2. Press **Line up with the tablature**. The page plays the video and compares its notes with the tablature, which takes about half a minute of music. Until then, the page says that the video is not lined up.
   - In Chrome or Edge on a computer, the browser asks to share this tab: choose this tab and keep its sound on.
   - In other browsers and on a phone, the microphone listens: turn the speakers on and take off your headphones.
3. Press Play. In Chrome or Edge on a computer, the page keeps listening and corrects the cursor when the recording speeds up or slows down. What it finds is kept for the next time.
4. If the notes do not match, the page says so and offers the next video. Small differences are accepted, and another song on the same chords can be taken for the right one.

You can always set the start by hand: press **Bar 1 starts now** on the first beat of the tablature, and correct by tenths of a second. How it works and how often it is wrong: [docs/video-search.md](docs/video-search.md).

## Play with your guitar

Open **Listen**, press **Start listening** and allow the microphone. **Wear headphones**, or the microphone hears the music of the page too. Press **Measure** once, so that the delay of your computer is not taken for lateness. Then press Play, or **Wait for each note** to go at your own pace.

Green is right, red is wrong, orange is early or late, gray is missed or not sure. Only single notes are checked. Chords are shown, but not judged in this version. How it works and how often it is wrong: [docs/audio.md](docs/audio.md).

| Key | Action | Key | Action |
|---|---|---|---|
| Space | Play or pause | − and + | Slower or faster |
| L | Loop | M | Metronome |
| ← and → | Previous or next bar | C | Count-in |
| Home | Back to the start | F | Full screen |

## Your songs and your privacy

Your songs are kept by your browser, on your device only. **Clearing the browser's data deletes them**, and some browsers do it by themselves when a site is not visited for a while. Save a backup from the library page from time to time. The backup holds your files too, and moves your songs to another device.

Nothing you import is sent anywhere. The sound of the microphone is analyzed on your device, and is never recorded or sent. The sound of a video is only turned into the strength of each note name, on your device, and is never recorded or sent. YouTube is contacted only when you search or choose a video for a song, or open a song that uses one. The words you search are sent to it. Its [terms](https://www.youtube.com/t/terms) and the [Google Privacy Policy](https://policies.google.com/privacy) then apply. GProTab gets the words you search when you open it, and its own privacy rules apply.

## Host a copy

The build is a folder of plain files (`npm run build`, then `dist`). To search videos inside the page, make your own key for the YouTube Data API v3 at Google, limit it to the address of your site and to that API, and give it to the build in `VITE_YOUTUBE_KEY`. **Never commit a key.** Without one, the search opens YouTube in a new tab, and a visitor may enter a key of their own.

## Software license and music copyright

These are two different things.

- The **software** is free under the [MIT license](LICENSE). The three tunes in `src/demo` were written for this project and are under the same license.
- The **music you import** belongs to its authors. A tablature of a song is usually protected by copyright, even when it is easy to find. GuitarLibre does not provide any, and having the software gives no right on the music. Use files you wrote, bought or may use.

Please never send copyrighted music in an issue or a pull request.

GuitarLibre is built on [alphaTab](https://alphatab.net) (MPL 2.0), the Bravura font (SIL OFL 1.1), the GeneralUser GS sounds, Pitchy (MIT), fft.js (MIT), React (MIT) and idb (ISC). See [third-party.txt](public/third-party.txt).

## Known limits

- The page keeps the tablature in time with a video by listening while it plays, in Chrome and Edge on a computer. With the microphone, only the start and one tempo are found, so a long song can drift.
- With a video, the metronome, the count-in and the mixing of tracks are off, since the sound comes from the video. The speeds are the ones YouTube offers.
- The note detection was measured on synthetic strings, not yet on recordings of real guitars. Chords are not judged, and notes over strings that still ring often stay gray.
- Mute, solo and track volumes are not kept after you leave the song.
- The tests run in Chromium only. Firefox and Safari have not been tested yet.
- iPhones do not offer the full screen button.
- Files above 25 MB are refused.

## Roadmap

1. First version: player, library and YouTube ([#1](https://github.com/arnodelorme/GuitarLibre/issues/1))
2. Listen to the guitar and show right and wrong notes ([#2](https://github.com/arnodelorme/GuitarLibre/issues/2))
3. Find songs and videos, and synchronize them bar by bar ([#3](https://github.com/arnodelorme/GuitarLibre/issues/3))
4. Companion browser extension ([#4](https://github.com/arnodelorme/GuitarLibre/issues/4))
5. Advanced practice ([#5](https://github.com/arnodelorme/GuitarLibre/issues/5))

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/arnodelorme/GuitarLibre.git
cd GuitarLibre
npm ci
npm run dev
```

Then open http://localhost:5173/GuitarLibre/. To check a change:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The site is built and published by GitHub Actions after each change on `main`. To host your own copy under another name, change `base` in `vite.config.ts`.

More: [architecture](docs/architecture.md), [other projects and what is reused](docs/ecosystem.md), [full specification](docs/specification.md).
