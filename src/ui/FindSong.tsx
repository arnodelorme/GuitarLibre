import { useState } from 'react';
import { searchAddress, TAB_SITES, type SearchBy, type TabSite } from '../providers/tabSites';
import { useApp } from './context';
import { Dialog } from './Dialog';
import { Icon } from './icons';

export interface FindSongProps {
  /** True while a file is read. */
  importing: boolean;
  onFiles(files: File[]): void;
}

/** The search on a tablature site, which opens in its own tab, and the box that takes the file back. */
export function FindSong({ importing, onFiles }: FindSongProps) {
  const { settings, changeSettings } = useApp();
  const [words, setWords] = useState('');
  const [by, setBy] = useState<SearchBy>('song');
  /** The steps on screen. The address is null when they are only read again. */
  const [steps, setSteps] = useState<{ site: TabSite; address: string | null; opening: number } | null>(null);
  const [waiting, setWaiting] = useState<TabSite | null>(null);

  /** Each opening has its own number, so that new steps never reuse a dialog that is closing. */
  const showSteps = (site: TabSite, address: string | null) => setSteps((now) => ({ site, address, opening: (now?.opening ?? 0) + 1 }));

  /** Called inside the click itself, or the browser blocks the new tab. */
  const open = (site: TabSite, address: string) => {
    window.open(address, '_blank', 'noopener,noreferrer');
    setWaiting(site);
  };

  const search = (site: TabSite) => {
    const address = searchAddress(site, words, by);
    if (!address) return;
    if (settings.searchStepsSeen) open(site, address);
    else showSteps(site, address);
  };

  return (
    <section className="find" aria-labelledby="find">
      <div className="section-head">
        <h2 id="find">Find a song</h2>
        <button className="link" onClick={() => showSteps(TAB_SITES[0], null)}>
          How does this work?
        </button>
      </div>
      <form
        className="find-form"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          search(TAB_SITES[Number(button?.value ?? 0)]);
        }}
      >
        <input type="search" placeholder="Song or artist" aria-label="Song or artist" value={words} onChange={(event) => setWords(event.target.value)} />
        <select aria-label="Search by" value={by} onChange={(event) => setBy(event.target.value as SearchBy)}>
          <option value="song">Song</option>
          <option value="artist">Artist</option>
        </select>
        {TAB_SITES.map((site, index) => (
          <button key={site.name} className="button primary" value={index}>
            <Icon name="search" /> Search {site.name}
          </button>
        ))}
      </form>
      <p className="hint">
        The search opens{' '}
        {TAB_SITES.map((site, index) => (
          <span key={site.name}>
            {index > 0 && ' or '}
            <a href={site.home} target="_blank" rel="noopener noreferrer">
              {site.name}
            </a>
          </span>
        ))}{' '}
        in a new tab. The music belongs to its authors, and GuitarLibre does not host or provide the files.
      </p>

      <label className={`drop-box ${waiting ? 'waiting' : ''}`} data-testid="drop-box">
        <Icon name="file" />
        <strong>{importing ? 'Reading the file…' : waiting ? `Waiting for your file from ${waiting.name}` : 'Drop a Guitar Pro file here, or press to choose one'}</strong>
        <span>{waiting ? 'Once it is downloaded, drop it here, or press to choose it.' : 'It opens at once and stays on your device.'}</span>
        <input
          type="file"
          multiple
          className="hidden-input"
          aria-label="Choose a Guitar Pro file"
          disabled={importing}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = '';
            onFiles(files);
          }}
        />
      </label>

      {steps && (
        <Dialog
          key={steps.opening}
          title="How to get a song"
          // The browser sends this event a little late. By then a new search may show other steps, which must stay.
          onClose={() => setSteps((now) => (now === steps ? null : now))}
          action={
            steps.address === null
              ? undefined
              : {
                  label: `Open ${steps.site.name}`,
                  run: () => {
                    open(steps.site, steps.address!);
                    changeSettings({ searchStepsSeen: true });
                  },
                }
          }
        >
          <ol className="steps">
            <li>{steps.site.name}, a tablature site, opens in a new tab with the results of your search.</li>
            <li>Choose your song there and download its Guitar Pro file.</li>
            <li>Come back to this tab and drop the file in the large box. On a phone, press the box and choose the file.</li>
          </ol>
          <p className="hint">Nothing found there? Try fewer words: only the name of the song, without the artist or apostrophes.</p>
        </Dialog>
      )}
    </section>
  );
}
