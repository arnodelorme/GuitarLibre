import type { Song } from '../storage/types';

interface Props {
  song: Song;
  save(part: Partial<Omit<Song, 'id'>>): void;
}

const FIELDS = [
  { key: 'title', label: 'Title', hint: '' },
  { key: 'artist', label: 'Artist', hint: '' },
  { key: 'source', label: 'Where the file comes from', hint: 'A web address or a few words' },
  { key: 'license', label: 'Rights on the music', hint: 'For example public domain, or bought from…' },
] as const;

export function DetailsPanel({ song, save }: Props) {
  return (
    <>
      <h2>About this song</h2>
      <div className="stack">
        {FIELDS.map(({ key, label, hint }) => (
          <label key={key} className="stack">
            {label}
            <input
              type="text"
              maxLength={key === 'title' || key === 'artist' ? 300 : 2000}
              placeholder={hint}
              defaultValue={song[key]}
              onBlur={(event) => {
                const value = event.target.value.trim();
                if (key === 'title' && value === '') event.target.value = song.title;
                else if (value !== song[key]) save({ [key]: value });
              }}
            />
          </label>
        ))}
        <p className="hint">File: {song.fileName}</p>
      </div>
    </>
  );
}
