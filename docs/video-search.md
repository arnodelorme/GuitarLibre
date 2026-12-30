# Finding a video and lining it up

A song gets a YouTube video from its title and artist. The page then listens to the video, finds where bar 1 starts and how fast the recording is, and says so when the notes do not match. This page says what was checked first, how it works, and how often it is wrong. The official pages were read on December 29, 2026.

## Searching

| Way | Cost and limit | From a static page |
|---|---|---|
| [YouTube Data API](https://developers.google.com/youtube/v3/docs/search/list), `search.list` | One search per call, [100 per day](https://developers.google.com/youtube/v3/determine_quota_cost) for all visitors together, counted apart from the other calls. It starts again at midnight, Pacific time | Yes, with a key |
| The same API, `videos.list`, for the lengths | 1 unit of 10,000 per day | Yes, with a key |
| The search of the embedded player (`listType=search`) | [Ended on November 15, 2020](https://developers.google.com/youtube/player_parameters) | No |
| Reading YouTube's results page, or its internal search | [Forbidden](https://developers.google.com/youtube/terms/developer-policies): no scraping, no undocumented API | No, the browser refuses it too |
| Relays run by other people | They get results outside the official service, and may stop at any time | Not used |
| Opening YouTube's results in a new tab | None | Yes, without a key |

**The key.** A page has no secrets: a key it uses can be read by anybody. Google's answer is to [limit the key](https://docs.cloud.google.com/docs/authentication/api-keys) to the address of the site and to one API. A copied key then does not work from another website, although a program can pretend to be the site and use up the searches of the day. YouTube's policies (III.D.1) also forbid putting a key in an open source project. So the key is never in this repository. The build reads it from `VITE_YOUTUBE_KEY`, a secret of GitHub Actions, and writes it in one place, the `youtube-key` line of `index.html`. The checks run on a build without it. The policies ask for one key per project, so a copy of the site needs its own.

**What the page does.** It searches when the visitor presses the button, never at the opening of a song, and keeps the results of each song in the browser for 29 days (the policies allow 30). When the allowance is used up, or the key refused, it says so and offers the other ways: a key of the visitor, kept in that browser only and never in a backup, or YouTube in a new tab. The texts of the results are shown as text, never as HTML. The security policy of the page allows two more hosts: `www.googleapis.com` for the search and `i.ytimg.com` for the small pictures.

## Hearing the video

A page cannot read the sound inside the frame of YouTube. Two ways remain, and the page uses both.

| | Sound of the tab (`getDisplayMedia`) | Microphone |
|---|---|---|
| Works in | Chrome, Edge and other Chromium browsers on a computer. [Not in Firefox, Safari or on phones](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia) | Every browser |
| Quality | Exact | With the noise and the echo of the room |
| The visitor | Allows it each time, chooses this tab and keeps its sound on. The browser does not let a page remember it | Allows it once, turns the speakers on and takes off the headphones |

The sound of the tab comes first where it exists, because the room does not matter then. The browser insists on sharing a picture too: the page stops it at once and never looks at it. No official page says whether the sound of a frame from another site is part of the tab. It was measured in Chromium 156: it is, it goes on without the picture, and it comes 24 to 26 ms late. The page corrects for 26 ms. For the microphone it uses the delay measured in the Listen panel, or 40 ms.

**YouTube's rules.** The policies forbid storing copies of videos (III.E.1) and separating, isolating or modifying their sound (III.I.7). Listening and comparing is not mentioned. The video plays as usual, in view and with its sound. The page keeps no sound: each moment becomes 36 numbers, which are dropped after the verdict. This is our reading of the rules, not an answer from YouTube.

## Lining up

| What | Value |
|---|---|
| Sampling rate | the one of the browser, usually 44.1 or 48 kHz |
| Window | 8192 samples, Hann: 186 ms at 44.1 kHz, 171 ms at 48 kHz |
| Hop | 2048 samples: 46 ms at 44.1 kHz, 43 ms at 48 kHz |
| Frequencies used | 70 to 2100 Hz |
| Grid of the first search | 0.2 s, and 0.6% of tempo |
| Places tried | bar 1 from 5 s before the start of the video to the last second heard |
| Tempos tried | from 9.6% slower to 9.6% faster |
| Longest time listened to | 90 s of the video, with a look every 4 s |

1. **What is heard.** In each window, the peaks of the spectrum are found, with their true frequency between two lines (`src/audio/chroma.ts`). The square root of each peak is added to its place in the octave, which has 36 parts. The whole recording may be up to half a semitone out of tune: the best of three positions is chosen, and the parts become the 12 note names.
2. **What is expected.** All the tracks but the drums, with repeats written out, give the same 12 numbers every 20 ms. Each note dies away like a string and carries a little of its third and fifth harmonics.
3. **Comparing.** For each place and tempo, the two are compared with a correlation in which the average of each note name was taken out first. Only the changes of notes count, not the key. This matters, because two tunes in the same key always look a little alike. The strength of a place is `atanh(correlation) × √(seconds compared)`: a longer stretch says more. The best place is then searched again on the frames themselves, to 0.01 s and 0.02% of tempo.
4. **Confidence.** The same search is made with the tablature moved to the 11 other keys. They cannot be right, so they show how strong a fit is by chance. The confidence is the strength in the written key divided by the best strength in a wrong key.

| Said | When |
|---|---|
| Lined up | Confidence of 1.8 or more, correlation of 0.25 or more, 26 s of the tablature heard (or nine tenths of a shorter one), two looks in a row that agree within 0.3 s and 0.5% of tempo, and a tempo that is not at the end of the range |
| Does not match | At the end, a confidence under 1.35. Or 1.8 or more in another key, which is then told |
| Not sure | Anything else at the end. The best guess is offered |
| No sound | Nearly everything heard is under −65 dB |

A match sets the start and the tempo. The visitor can still correct the start by hand. A steady difference of tempo is told in plain words, and the cursor follows it.

The start alone is known after 14 s, but the tempo may then be wrong by 2.5%. After 26 s it was wrong by 0.32% at most in the cases below, which is 0.6 s after three minutes. The median was 0.10% or less, which is under 0.2 s.

## Measured error rates

Measured by the unit tests (`tests/unit/find-*.test.ts` and `refuse-*.test.ts`) on the three demonstration tunes. The sound is made by the project: the start is known and goes from 0 to 60 s, the tempo from 0.95 to 1.05, with noise, other instruments or a missing instrument.

| Tune | Error on the start, median | Worst | Error on the tempo, median | Worst |
| --- | --- | --- | --- | --- |
| Two String Walk | 0.044 s | 0.077 s | 0.10% | 0.32% |
| Rain on the Skylight | 0.020 s | 0.033 s | 0.06% | 0.12% |
| Twelve Bar Errand | 0.011 s | 0.031 s | 0.10% | 0.32% |

| Question | Cases | Result |
| --- | --- | --- |
| Right tune, said not to match (false mismatch) | 44 | 0 (43 matched, 1 "not sure") |
| Other tune, said to match (false match) | 60 | 0 (60 refused) |
| Right tune in another key | 6 | 6 refused, with the right number of semitones |

No error in 60 cases still allows a true rate of up to about 5%, and up to about 7% for 44 cases (95% confidence, rule of three). The cases also share three tunes, so they are not fully independent. Synthetic sound is easier than a band with a singer.

A few real recordings were tried by hand and are not in the repository: piano recordings of Joplin's Maple Leaf Rag against a tablature of it. Three recordings near the tempo of the tablature matched in 28 to 32 s of listening. Against a tablature 26% slower or faster, no false match was made, but the answer was "not sure" or "does not match". A band and a string version of the same piece, in another arrangement, were told not to match. Two other pieces were never matched.

## Limits

- Another song on the same chords can be taken for a match. In a small test with synthetic songs and videos of 48 s, 7 of 12 other songs with the same key and chords and a tempo 3% apart were said to match, 3 "not sure" and 2 were refused. With the same key and tempo but other chords, 1 of 12 matched. The other tunes in the table above were not made on the chords of the tablature, so their rate says nothing about this case. A better comparison is planned ([#16](https://github.com/arnodelorme/GuitarLibre/issues/16)). Listen to the first bars before you trust a match.
- The tempo is one number for the whole song. A recording without a click speeds up and slows down, and drifts away from the tablature. Correct the start by hand near the bars you practice.
- A recording in another key does not match, by design: its notes are not those of the tablature.
- A song made of the same bars again and again fits at several places. The one with the longest stretch in common is taken, which is the earliest.
- A video whose music starts more than about a minute after its beginning is not found.
- An advertisement before the video is waited for. One in the middle was not tested.
