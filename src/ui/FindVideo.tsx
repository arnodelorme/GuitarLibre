import { useState, type FormEvent } from 'react';
import { cleanWords, siteKey, thumbnailOf, youTubeResults } from '../providers/videoSearch';
import { ownKey, saveOwnKey } from '../storage/searches';
import type { Song } from '../storage/types';
import { Icon } from './icons';
import type { VideoSearch } from './useVideoSearch';
import { lengthOf } from './words';

interface Props {
  song: Song;
  finder: VideoSearch;
}

/** Finds videos of the song on YouTube, from its title and artist. */
export function FindVideo({ song, finder }: Props) {
  const { words, setWords, saved, searching, error, take } = finder;
  const [own, setOwn] = useState(ownKey);
  const key = own || siteKey();
  const wanted = cleanWords(words);

  const search = (event: FormEvent) => {
    event.preventDefault();
    void finder.search(key);
  };

  const outside = (
    <a className={`button ${key ? '' : 'primary'}`} href={youTubeResults(words)} target="_blank" rel="noopener noreferrer">
      <Icon name="video" /> Search on YouTube
    </a>
  );

  return (
    <section className="stack find-video" aria-label="Find a video">
      <form className="stack" onSubmit={search}>
        <label htmlFor="video-words">Song to find on YouTube</label>
        <input id="video-words" type="text" autoComplete="off" value={words} onChange={(event) => setWords(event.target.value)} />
        {key && (
          <button className={`button ${song.activeVideo ? '' : 'primary'}`} disabled={!wanted || searching}>
            <Icon name="video" /> {searching ? 'Searching…' : 'Find a video'}
          </button>
        )}
      </form>
      {error && (
        <p className="problem" role="alert">
          {error.message} {error.problem === 'key' && own && 'Check your key below. '}You can still search on YouTube itself, then paste the address of a video.
        </p>
      )}
      {(!key || error) && outside}
      {!key && <p className="hint">YouTube opens in a new tab. Copy the address of the video you like, and paste it below.</p>}

      {saved && (
        <div className="stack">
          <p className="hint" role="status">
            {saved.videos.length > 0
              ? `Results from YouTube for “${saved.words}”. The one in use is marked. Press another to change.`
              : `YouTube found nothing for “${saved.words}”. Try fewer words.`}
          </p>
          <ul className="found" data-testid="found">
            {saved.videos.map((video) => (
              <li key={video.videoId}>
                <button type="button" aria-pressed={song.activeVideo === video.videoId} onClick={() => take(video)}>
                  <img src={thumbnailOf(video.videoId)} alt="" width="96" height="54" loading="lazy" referrerPolicy="no-referrer" />
                  <span>
                    <strong>{video.title || 'Without a title'}</strong>
                    <small>
                      {video.channel}
                      {video.seconds !== null && ` · ${lengthOf(video.seconds)}`}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(!siteKey() || own || error) && <OwnKey own={own} change={setOwn} />}
      <p className="hint">
        The search uses YouTube, under its <Link to="https://www.youtube.com/t/terms">Terms of Service</Link> and the{' '}
        <Link to="https://policies.google.com/privacy">Google Privacy Policy</Link>. The words you search are sent to it.
      </p>
    </section>
  );
}

function OwnKey({ own, change }: { own: string; change(key: string): void }) {
  const [draft, setDraft] = useState('');
  const keep = (key: string) => {
    saveOwnKey(key);
    change(key);
    setDraft('');
  };
  return (
    <details>
      <summary>Search with your own key</summary>
      {own ? (
        <div className="row">
          <span className="hint">Your key is kept in this browser only.</span>
          <button type="button" className="button small" onClick={() => keep('')}>
            Forget it
          </button>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (/^[\w-]{10,100}$/.test(draft.trim())) keep(draft.trim());
          }}
        >
          <label htmlFor="own-key">Your YouTube Data API key</label>
          <div className="row">
            <input id="own-key" type="text" autoComplete="off" spellCheck={false} value={draft} onChange={(event) => setDraft(event.target.value)} />
            <button className="button">Keep</button>
          </div>
          <p className="hint">
            A key is free from <Link to="https://developers.google.com/youtube/v3/getting-started">Google</Link>. It stays in this browser, is not in your backups,
            and is sent to Google only.
          </p>
        </form>
      )}
    </details>
  );
}

function Link({ to, children }: { to: string; children: string }) {
  return (
    <a href={to} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
