const PATHS = {
  play: 'M7 4.5v15l12.5-7.5z',
  pause: 'M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z',
  rewind: 'M5 5h2.5v14H5zM19 5v14L8.5 12z',
  loop: 'M7 7h9V4l5 4.5-5 4.5v-3H8v3.5H5V9a2 2 0 0 1 2-2zm10 10H8v3l-5-4.5L8 11v3h8v-3.5h3V15a2 2 0 0 1-2 2z',
  star: 'M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z',
  trash: 'M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z',
  sun: 'M12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM11 1.5h2v3h-2zM11 19.5h2v3h-2zM1.5 11h3v2h-3zM19.5 11h3v2h-3zM4 5.4L5.4 4l2.1 2.1-1.4 1.4zM16.5 17.9l1.4-1.4L20 18.6 18.6 20zM4 18.6l2.1-2.1 1.4 1.4L5.4 20zM16.5 6.1L18.6 4 20 5.4l-2.1 2.1z',
  moon: 'M20 14.6A8.5 8.5 0 0 1 9.4 4 8.5 8.5 0 1 0 20 14.6z',
  auto: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 2.2v13.6a6.8 6.8 0 0 1 0-13.6z',
  metronome: 'M9 3h6l4.5 18h-15zm1.6 2L7.4 18h9.2l-1-4h-3.2l4.3-7.4-1.3-.7-3.7 6.6h-.2z',
  count: 'M4 6h2v12H4zM9 6h2v12H9zM14 6h2v12h-2zM19 6h1.5v12H19z',
  words: 'M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-8l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm2.5 4v2h11V8zm0 4v2h7v-2z',
  full: 'M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z',
  volume: 'M4 9h4l5-4.5v15L8 15H4zM15.5 8.5a5 5 0 0 1 0 7l1.4 1.4a7 7 0 0 0 0-9.8z',
  tracks: 'M4 5h2v14H4zM3 13h4v3H3zM11 5h2v14h-2zM10 7h4v3h-4zM18 5h2v14h-2zM17 14h4v3h-4z',
  video: 'M4 6h12a1 1 0 0 1 1 1v3l4-2.5v9L17 14v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-1 4h2v2h-2zm0 4h2v6h-2z',
  help: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zm2 3v2h2V9zm4 0v2h2V9zm4 0v2h2V9zM7 13v2h10v-2z',
  close: 'M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4L12 13.4 6.4 19 5 17.6l5.6-5.6L5 6.4z',
  add: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  search: 'M10 3.5a6.5 6.5 0 1 0 3.9 11.7l5.2 5.2 1.4-1.4-5.2-5.2A6.5 6.5 0 0 0 10 3.5zm0 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z',
  file: 'M11 3.5h2v8.6l3.1-3.1 1.4 1.4L12 15.9l-5.5-5.5L7.9 9l3.1 3.1zM4 15h2v3.5h12V15h2v5.5H4z',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11h2a4 4 0 0 0 8 0h2a6 6 0 0 1-5 5.9V19h3v2H8v-2h3v-2.1A6 6 0 0 1 6 11z',
  back: 'M14.5 5L16 6.5 10.5 12l5.5 5.5-1.5 1.5-7-7z',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
