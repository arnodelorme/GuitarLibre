# Specification

This is the full wish list for GuitarLibre, written in December 2026 and edited only for its layout. It is reached step by step. The [issues](https://github.com/arnodelorme/GuitarLibre/issues) say what each step holds, and they win over this text where the two differ. The first version is [issue #1](https://github.com/arnodelorme/GuitarLibre/issues/1), and [architecture.md](architecture.md) describes what exists.

## Objective

Build a modern, completely free, open-source, browser-based guitar-learning application combining the best features of Songsterr and Yousician.

The application should allow users to discover songs, import guitar tablatures, play along with synchronized YouTube videos, practice at adjustable speeds, and receive real-time feedback on their guitar playing using their microphone or audio interface.

The entire application must run client-side and be deployable on GitHub Pages, without requiring a backend, database server, subscription, or user account.

## 1. Technology stack

Use existing open-source libraries whenever possible. Avoid reinventing functionality already available in mature libraries.

- **TypeScript:** Primary programming language.
- **React and Vite:** Frontend framework and build system.
- **GitHub Pages:** Static website hosting.
- **Browser extension:** Authorized cross-origin search and file retrieval.
- **alphaTab:** Guitar Pro parsing, tablature rendering, and synthesized playback.
  <https://github.com/CoderLine/alphaTab>
- **YouTube IFrame API:** Embedded and synchronized video playback.
- **IndexedDB:** Persistent local song library, settings, and practice history.
- **Web Audio API and AudioWorklet:** Real-time audio processing.
- **Pitchy or another suitable open-source pitch detection library:** Guitar note recognition.
  <https://github.com/ianprime0509/pitchy>

Keep dependencies minimal and ensure compatibility with the project's open-source license.

## 2. Song search and discovery

Create a unified search interface where users can enter a song title, artist, or both.

For each song, allow users to:

- Find compatible Guitar Pro tablatures from authorized external providers.
- Find corresponding YouTube music videos, live performances, backing tracks, and guitar tutorials.
- Select among multiple tablature arrangements.
- Preview available instruments and guitar parts.
- Import the selected tablature into their personal library.

Investigate GProTab as a potential initial provider:

<https://gprotab.net/>

Verify its terms of use, licensing, download mechanism, search capabilities, and CORS restrictions before implementing automated retrieval.

Implement a modular provider interface so additional authorized tablature sources can easily be integrated in the future.

For YouTube discovery, investigate official API options. Do not require a shared secret API key or a paid backend. Support user-provided API keys if necessary, and always offer manual YouTube URL entry as a fallback.

## 3. Browser extension

Develop a lightweight, open-source companion browser extension, initially targeting Chrome and Chromium-based browsers using Manifest V3.

The extension should:

- Perform authorized cross-origin requests from the user's browser.
- Search supported external tablature providers.
- Retrieve user-selected Guitar Pro files directly into browser memory.
- Transfer binary file contents to the web application.
- Require explicit user permission for supported external domains.
- Communicate securely with the web application through a restricted messaging interface.
- Validate request URLs, message origins, file types, and file sizes.

Do not implement unrestricted cross-origin proxy functionality, bypass authentication, circumvent access controls, or perform bulk downloads.

The website must remain fully functional without the extension through manual file import.

Provide clear extension installation instructions and investigate Firefox compatibility as a secondary objective.

## 4. Tablature rendering and playback

Use alphaTab as the core music notation and playback engine.

Support:

- Guitar Pro file formats supported by alphaTab.
- Drag-and-drop file import.
- Standard music notation and guitar tablature.
- Multiple instrument tracks.
- Track selection, muting, and soloing.
- Chord diagrams where available.
- Automatic scrolling.
- Real-time playback cursor.
- Adjustable playback speed.
- Selection and looping of individual measures.
- Metronome and countdown before playback.
- Synthesized backing tracks.
- Independent track volume controls.
- Full-screen practice mode.

Allow users to isolate rhythm guitar, lead guitar, bass, or other instrument parts.

## 5. YouTube synchronization

Integrate the official YouTube IFrame Player API.

The user should be able to associate one or more YouTube videos with each tablature.

Implement:

- Embedded video player alongside the tablature.
- Synchronized play, pause, and seeking.
- Adjustable playback speed within the limits supported by YouTube.
- Automatic tablature scrolling based on video position.
- Manual synchronization offset.
- Synchronization markers linking individual measures to video timestamps.
- Piecewise timing interpolation to accommodate differences between recordings and tablatures.
- Saving synchronization settings locally.
- Import and export of synchronization metadata where appropriate.

Develop an intuitive synchronization editor that lets users select a measure and associate it with the current video timestamp.

Use the YouTube player as the master clock when practicing with a video, and the alphaTab playback engine as the master clock when practicing with synthesized audio.

Avoid simultaneous playback of both audio sources unless explicitly requested.

Do not download, extract, or redistribute YouTube audio or video.

## 6. Real-time guitar recognition

Implement real-time analysis of guitar input using the Web Audio API.

Support:

- Acoustic guitar through the computer microphone.
- Electric guitar through a USB audio interface.
- Selection of audio input devices.
- Low-latency processing using AudioWorklet where appropriate.
- Pitch detection and note onset detection.
- Guitar tuning and latency calibration.
- Comparison between detected notes and expected tablature notes.
- Adjustable timing and pitch tolerances.
- Confidence-based detection.

Initially prioritize reliable single-note recognition before implementing polyphonic chord recognition.

Provide visual feedback:

- Green: correct note.
- Red: confidently detected incorrect note.
- Orange: early or late note.
- Gray: missed or undetected note.

Do not penalize users when the detection confidence is insufficient.

Investigate polyphonic pitch detection for chord recognition in a subsequent development phase.

All audio processing must happen locally. Microphone recordings must never be uploaded.

## 7. Practice and learning modes

Implement several complementary practice modes.

**Free practice**

Display tablature and allow the user to play at their own pace.

**Play along**

Synchronize the tablature with synthesized audio or a YouTube video.

**Wait for note**

Advance through the tablature only when the expected note is detected.

**Loop practice**

Repeat selected measures or musical sections, with optional progressive speed increases.

**Performance mode**

Evaluate the user's playing and provide feedback on pitch accuracy, timing, missed notes, and overall performance.

**Beginner mode**

Focus on slower playback, chord diagrams, simplified display, and individual musical sections.

## 8. Personal song library

Use IndexedDB to maintain a persistent local song library.

Store:

- Song title and artist.
- Imported Guitar Pro binary files.
- Original source URL and provenance.
- Available licensing information.
- Associated YouTube video IDs.
- Synchronization markers.
- Preferred instrument track.
- Preferred playback speed.
- Practice history.
- Performance scores.
- Favorite songs.
- Last practiced position.
- User preferences.

Provide search, sorting, favorites, deletion, and library management.

Implement local backup and restore functionality for settings and user-authorized content.

Clearly explain browser storage limitations and the possibility of data loss if browser data is cleared.

No cloud storage or account should be required.

## 9. User interface

Create a polished, intuitive, responsive interface inspired by modern music-learning applications, without copying their proprietary branding or visual design.

The primary interface should contain:

- A prominent song search bar.
- A personal song library.
- A large interactive tablature display.
- An embedded YouTube player.
- Playback controls.
- Track and instrument selection.
- Speed control.
- Measure looping controls.
- Microphone activation and input-level indicator.
- Real-time performance feedback.
- Full-screen practice mode.

Provide light and dark themes.

Prioritize desktop and tablet layouts, but make the core website usable on mobile browsers without the extension.

The interface should feel like a finished consumer application rather than a technical demonstration.

## 10. Architecture

Organize the repository into independent, modular components:

- apps/web/ — Main web application.
- apps/extension/ — Companion browser extension.
- packages/providers/ — External tablature provider interfaces.
- packages/notation/ — alphaTab integration.
- packages/synchronization/ — YouTube and tablature synchronization.
- packages/audio/ — Audio processing and pitch detection.
- packages/practice/ — Performance evaluation and practice modes.
- packages/storage/ — IndexedDB storage.
- tests/ — Automated tests.
- docs/ — Technical documentation.

Adjust this structure if a simpler architecture is more appropriate.

Keep the notation engine, audio processing, synchronization engine, and user interface sufficiently independent to allow future improvements without major rewrites.

## 11. Copyright, privacy, and security

The project distributes software, not a centralized collection of copyrighted musical compositions.

Requirements:

- Never store copyrighted tablatures on project infrastructure.
- Never commit copyrighted songs or third-party musical files to the GitHub repository without appropriate permission.
- Retrieve external content only through authorized mechanisms.
- Preserve source attribution and licensing information.
- Keep imported files, microphone processing, and practice history local.
- Use the official YouTube embedding API.
- Do not include advertisements, tracking, or analytics by default.
- Do not embed secret API keys in the static application.
- Use narrowly scoped browser extension permissions.
- Treat all external files and metadata as untrusted input.

Document the distinction between the software's open-source license and the copyright status of imported musical content.

## 12. Development roadmap

Implement the project incrementally, ensuring that every phase produces a functional application.

### Phase 1 — Functional MVP

- Static React application.
- GitHub Pages deployment configuration.
- Local Guitar Pro file import.
- alphaTab rendering and playback.
- Track selection.
- Speed control and measure looping.
- IndexedDB song library.
- YouTube embedding.
- Manual synchronization offset.

### Phase 2 — Song discovery

- Modular external provider architecture.
- Browser extension.
- Authorized external search and file retrieval.
- YouTube discovery.
- Automated song metadata extraction.
- Synchronization marker editor.

### Phase 3 — Interactive guitar learning

- Microphone and audio interface input.
- Real-time single-note detection.
- Note and timing comparison.
- Visual feedback.
- Wait-for-note mode.
- Performance scoring.

### Phase 4 — Advanced features

- Polyphonic chord recognition.
- Adaptive difficulty.
- Progressive speed training.
- Practice statistics.
- Progressive Web App support.
- Firefox extension support.
- Accessibility improvements.
- Import and export of synchronization metadata.

## 13. Testing and deployment

Create a GitHub Actions workflow that automatically:

- Installs dependencies.
- Runs linting and TypeScript checks.
- Runs unit and integration tests.
- Builds the website.
- Deploys the website to GitHub Pages after successful checks on the main branch.
- Builds a distributable browser extension.

Use automated browser testing with Playwright where practical.

Test particularly carefully:

- Tablature file parsing.
- Playback and synchronization accuracy.
- Persistence across browser sessions.
- Pitch detection using synthetic guitar signals.
- Invalid or corrupted file handling.
- Browser extension message security.
- Missing extension behavior.
- Microphone permission denial.
- Unavailable YouTube videos.
- External provider failures.

Ensure GitHub Pages compatibility, including repository-relative asset paths and client-side routing.

## 14. Deliverables

Produce:

1. A complete working source code repository.
2. A deployable GitHub Pages website.
3. A companion browser extension.
4. A comprehensive README with screenshots.
5. Local development and installation instructions.
6. Technical architecture documentation.
7. An appropriate open-source license.
8. Automated tests and CI/CD workflows.
9. Original or openly licensed demonstration songs.
10. A development roadmap and known limitations.

## 15. Instructions for the coding agent

Before implementing, inspect the existing open-source ecosystem, particularly alphaTab, TuxGuitar, GuitarPicker, PickHero, Pitchy, and other browser-based guitar-learning projects.

Identify reusable components and verify their licenses, maintenance status, and technical capabilities.

Make reasonable technical decisions autonomously. Document important decisions and assumptions rather than repeatedly asking for clarification.

Do not merely produce a development plan, interface mockup, or collection of code snippets. Implement the actual application, run it locally, test its functionality, and fix discovered issues.

Prioritize a small, genuinely functional MVP over a large collection of incomplete features. Once the MVP is working, continue incrementally through the roadmap.

The ultimate goal is a completely free, open-source guitar-learning platform with the usability of Songsterr and the interactive learning capabilities of Yousician, while requiring virtually no operating infrastructure.
