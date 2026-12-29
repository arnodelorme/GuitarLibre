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
- **Plays** every instrument. Each track can be shown, muted, played alone or made louder.
- **Helps you practice**: speed from 25% to 150%, loop on the bars you choose, metronome, count-in, full screen.
- **Listens to your guitar**, through a microphone or an audio interface: a tuner, a color on each single note (right, wrong, early, late or missed), a score, and a mode that waits for each note.
- **Plays along with YouTube**: add a video by its address and say when bar 1 starts. The video leads and the tablature follows.
- **Remembers** your songs, with their videos, track, speed and last position. Search, favorites, backup and restore.
- **Works** on a computer, a tablet or a phone, in a light or a dark theme.

Three original tunes are included to try it.

## Find a song

1. On the library page, type the name of a song, or choose **Artist** and type a name. Press **Search GProTab**. The site opens in a new tab.
2. Choose your song there and download its Guitar Pro file.
3. Come back to GuitarLibre and drop the file in the large box. On a phone, press the box and choose the file.

If nothing is found, try fewer words: only the name of the song, without the artist. GuitarLibre only opens the other site. It does not download, host or provide the files, and the music belongs to its authors.

## Open a file

Drop a file in the large box of the library page, or press the box to choose one. **Import a file** does the same from any page, and you can drop a file anywhere. To loop bars, drag over them in the music, or type the first and last bar at the bottom.

To play along with a video, open **Video**, paste its address and press **Add**. Start the video, press **Bar 1 starts now** on the first beat of the tablature, and correct by tenths of a second.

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

Nothing you import is sent anywhere. The sound of the microphone is analyzed on your device, and is never recorded or sent. YouTube is contacted only when you choose a video for a song, or open a song that uses one. Its own privacy rules then apply. The same goes for GProTab, which gets the words you search when you open it.

## Software license and music copyright

These are two different things.

- The **software** is free under the [MIT license](LICENSE). The three tunes in `src/demo` were written for this project and are under the same license.
- The **music you import** belongs to its authors. A tablature of a song is usually protected by copyright, even when it is easy to find. GuitarLibre does not provide any, and having the software gives no right on the music. Use files you wrote, bought or may use.

Please never send copyrighted music in an issue or a pull request.

GuitarLibre is built on [alphaTab](https://alphatab.net) (MPL 2.0), the Bravura font (SIL OFL 1.1), the GeneralUser GS sounds, Pitchy (MIT), fft.js (MIT), React (MIT) and idb (ISC). See [third-party.txt](public/third-party.txt).

## Known limits

- The video and the tablature run at the same tempo. A recording that is faster, slower or uneven drifts away from the tablature. Linking single bars to the video is planned.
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
