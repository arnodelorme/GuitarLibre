# Listening to the guitar

GuitarLibre compares single notes with the tablature. Expected chords are drawn but not judged, and the page says so. All of it happens in the browser. The sound is never recorded, stored or sent.

## The path of the sound

1. **Input.** `src/audio/microphone.ts` asks the browser for raw sound: echo cancellation, noise suppression and automatic gain are off, because they are made for speech and remove guitar notes. If the browser cleans the sound anyway, the page says so. Channels are averaged, so a guitar on input 1 or input 2 of an audio interface is heard.
2. **Capture.** An AudioWorklet (`capture.worklet.js`) cuts the sound into blocks of 512 samples and numbers them on the clock of the audio context. A busy page therefore changes no timing.
3. **Detection.** The blocks go straight to a worker (`detector.worker.ts`), and never through the page. In the first trial the analysis ran in the page and kept a loaded computer fully busy.
4. **Comparison.** The page gets about 30 short reports per second, and `src/practice` compares them with the tablature.

## Units and lengths

| What | Value |
|---|---|
| Samples | 32-bit numbers, 1.0 is the loudest the input can carry |
| Level | dB below that maximum (RMS over about 21 ms) |
| Pitch | MIDI number with decimals, A4 = 440 Hz = 69. One unit is a semitone, or 100 cents |
| Time inside | seconds |
| Settings on the page | milliseconds and cents |
| Sampling rate | the one of the audio context, usually 44.1 or 48 kHz. It is read, never assumed |

| | 44.1 kHz | 48 kHz |
|---|---|---|
| Hop of the attack detection | 256 samples, 5.8 ms | 256 samples, 5.3 ms |
| Window of the attack detection | 1024 samples, 23 ms | 1024 samples, 21 ms |
| Hop of the pitch detection | 512 samples, 11.6 ms | 512 samples, 10.7 ms |
| Pitch window, guitar | 2048 samples, 46 ms | 2048 samples, 43 ms |
| Lowest note with 3 periods in it | 64.6 Hz (C2) | 70.3 Hz (between C♯2 and D2) |
| Pitch window, bass and low tunings | 4096 samples, 93 ms | 4096 samples, 85 ms |
| Lowest note with 3 periods in it | 32.3 Hz (C1) | 35.2 Hz (C♯1) |

The window must hold three periods of the lowest note, taken two semitones under the lowest string or written note. The low E of a guitar (82.4 Hz) gets the short window. The low E of a bass (41.2 Hz) gets the long one. The low B of a five-string bass (30.9 Hz) has 2.6 to 2.9 periods in the long window. The method needs a little more than two, but this note was not tested. At 96 kHz the windows and hops double in samples and keep their length in time.

## Finding a note

**Attacks** come from the rise of the spectrum between frames three hops apart, on a logarithmic scale. Each frequency is compared with the highest of its three neighbors, so that vibrato is not taken for an attack ([Böck and Widmer, 2013](https://www.dafx.de/paper-archive/2013/papers/09.dafx2013_submission_12.pdf)). A rise counts when it is a local peak above a threshold that follows the last 24 frames. Two attacks are at least 50 ms apart.

**Pitch** comes from [Pitchy](https://github.com/ianprime0509/pitchy) 4.1 (MIT license), with the method of McLeod and Wyvill (*A smarter way to find pitch*, ICMC 2005). It is based on the autocorrelation, which gives the right octave when the fundamental is weak. Before it, a Butterworth low-pass filter of order 2 at 3 kHz removes hiss. The filter runs forward only and delays low notes by about 0.1 ms. Pitches above 1500 Hz are ignored.

After an attack, the detector waits until the whole window lies behind it. It then wants three windows in a row that agree within 35 cents, each with a clarity of 0.9 or more. Otherwise the note is reported **without a pitch**. A color therefore comes about 80 ms after a guitar note, and 120 ms after a bass note. This wait does not change the measured time of the note.

A pitch that changes without an attack (hammer-on, slide, bend) is a **soft** note. It can be right, but never wrong.

## Comparing with the tablature

| Color | Meaning |
|---|---|
| Green | Right pitch (50 cents by default), on time (100 ms by default) |
| Orange | Right pitch, early or late. It is looked for up to 300 ms away, or three quarters of the way to the next note |
| Red | A clear and different pitch |
| Gray, dashed | Missed, or not sure |

A doubtful sound is gray, never red. This holds when:

- the pitch was not clear;
- it is 2 to 6 times the written frequency, or that fraction of it, since octaves and fifths above them are the usual mistakes of pitch detection. The price is that a note played in the wrong octave is gray too;
- it is up to 25 cents outside of the tolerance;
- another written note is still sounding;
- the pitch changed without an attack.

The score is the share of right notes among those judged. A note off the beat counts for half. A doubtful note does not count at all. A missed one does. The score is kept with the song when at least four notes were judged. **Wait for each note** has no score, since it has no timing.

## Time and delay

The player says where the music is about every 64 ms, and a busy page gets these reports late. `src/practice/timeline.ts` draws a line through the most advanced reports within 2.5 seconds, since a report can be late but never early.

The sound needs time to leave the speakers and to come back through the input. **Measure** plays eight clicks at uneven intervals and takes the median delay of those it hears again (six at least). It needs speakers, or one side of the headphones held next to the microphone. A guitar on a cable cannot hear the clicks: play a few bars, and the page offers the median lateness of your right notes as a correction. Without a measure, 40 ms are assumed. This is a guess, and it is too small for Bluetooth headphones.

## Measured error rates

Plucked strings are synthesized with the Karplus-Strong algorithm (Computer Music Journal, 1983), tuned as in Jaffe and Smith (same issue). Each run is chromatic, with uneven gaps of 300 to 382 ms. Repeat it with `npm test`, which prints this table.

| Signal | Rate | Notes | Right | Wrong | Octave | Not sure | Missed | Extra | Time error, ms (median / worst) | Worst cents |
|---|---|---|---|---|---|---|---|---|---|---|
| Guitar, E2 to E6 | 44.1 kHz | 49 | 49 | 0 | 0 | 0 | 0 | 0 | 1.4 / 4.7 | 0.2 |
| Bass, E1 to G3 | 44.1 kHz | 28 | 28 | 0 | 0 | 0 | 0 | 0 | 2.3 / 5.4 | 0.0 |
| Noise, 20 dB below | 44.1 kHz | 49 | 49 | 0 | 0 | 0 | 0 | 0 | 1.6 / 5.3 | 0.2 |
| Noise, 10 dB below | 44.1 kHz | 49 | 48 | 0 | 0 | 1 | 0 | 0 | 1.6 / 5.3 | 0.9 |
| Noise as loud | 44.1 kHz | 49 | 0 | 0 | 0 | 13 | 36 | 0 | – | – |
| Quiet input, −46 dB | 44.1 kHz | 49 | 49 | 0 | 0 | 0 | 0 | 0 | 1.4 / 4.7 | 0.2 |
| Out of tune, 15 and 30 cents | 44.1 kHz | 49 | 49 | 0 | 0 | 0 | 0 | 0 | 1.4 / 4.7 | 0.2 |
| No fundamental, E2 to E5 | 44.1 kHz | 37 | 37 | 0 | 0 | 0 | 0 | 0 | 1.4 / 4.7 | 0.2 |
| Repeated notes, 160 to 250 ms | 44.1 kHz | 32 | 32 | 0 | 0 | 0 | 0 | 0 | 2.3 / 6.3 | 0.2 |
| The last strings still ring | 44.1 kHz | 49 | 28 | 0 | 0 | 21 | 0 | 0 | 1.4 / 4.1 | 5.3 |
| Guitar, E2 to E6 | 48 kHz | 49 | 48 | 0 | 0 | 1 | 0 | 0 | 1.3 / 4.0 | 0.2 |
| Bass, E1 to G3 | 48 kHz | 28 | 28 | 0 | 0 | 0 | 0 | 0 | 1.4 / 3.8 | 0.1 |
| Noise, 20 dB below | 48 kHz | 49 | 48 | 0 | 0 | 1 | 0 | 0 | 1.4 / 5.0 | 0.2 |
| Noise, 10 dB below | 48 kHz | 49 | 48 | 0 | 0 | 1 | 0 | 0 | 1.5 / 5.9 | 0.7 |
| Noise as loud | 48 kHz | 49 | 0 | 0 | 0 | 20 | 29 | 0 | – | – |
| Quiet input, −46 dB | 48 kHz | 49 | 48 | 0 | 0 | 1 | 0 | 0 | 1.3 / 4.0 | 0.2 |
| Out of tune, 15 and 30 cents | 48 kHz | 49 | 49 | 0 | 0 | 0 | 0 | 0 | 1.3 / 4.0 | 0.2 |
| No fundamental, E2 to E5 | 48 kHz | 37 | 36 | 1 | 1 | 0 | 0 | 0 | 1.5 / 3.8 | 0.1 |
| Repeated notes, 160 to 250 ms | 48 kHz | 32 | 31 | 0 | 0 | 1 | 0 | 0 | 2.5 / 4.5 | 0.2 |
| The last strings still ring | 48 kHz | 49 | 26 | 0 | 0 | 23 | 0 | 0 | 1.4 / 4.0 | 5.2 |

- *Right*: attack within 50 ms and pitch within 50 cents. *Wrong*: a clear but different pitch. *Extra*: a pitch nobody played.
- The noise is white, and its level is relative to the first 100 ms of a note.
- When the last strings still ring, about half of the notes are only *not sure*. They are gray and do not lower the score.

**What these numbers do not say.** Synthetic strings are cleaner than a real guitar in a real room. No recording of a real guitar was used, so the rates on a real instrument are unknown. The site was also tested end to end, by feeding the sounds of its own player back as the microphone.

## Limits

- Chords are not judged. Notes of an arpeggio often stay gray while other strings ring.
- Notes shorter than about 80 ms on a guitar, or 120 ms on a bass, are gray.
- Natural harmonics, slides and trills are compared by their written pitch only.
- With a video, play along works, but **Wait for each note** needs the tablature sounds.
