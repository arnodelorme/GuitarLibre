import { useEffect, useRef, useState } from 'react';
import { cleanWords, SearchError, searchVideos, type FoundVideo } from '../providers/videoSearch';
import { savedSearch, saveSearch, type SavedSearch } from '../storage/searches';
import type { Song, VideoLink } from '../storage/types';
import type { VideoMatcher } from '../sync/matcher';

/** Changes some fields of the song. A function is given the song as it is now, not as it was drawn. */
export type SaveSong = (change: Partial<Omit<Song, 'id'>> | ((song: Song) => Partial<Omit<Song, 'id'>>)) => void;

export interface VideoSearch {
  words: string;
  setWords(words: string): void;
  saved: SavedSearch | null;
  searching: boolean;
  error: SearchError | null;
  search(key: string): Promise<void>;
  /** Puts a result in the page, in place of the `rejected` one if there is one. */
  take(video: FoundVideo, rejected?: string | null): void;
}

/**
 * The search of videos for the open song. It is kept by the page of the song, because the panel is
 * made anew each time the video changes, and an answer may take many seconds.
 */
export function useVideoSearch(song: Song, save: SaveSong, matcher: VideoMatcher | null): VideoSearch {
  const [saved, setSaved] = useState(() => savedSearch(song.id));
  const [words, setWords] = useState(() => saved?.words ?? cleanWords(`${song.artist} ${song.title}`));
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<SearchError | null>(null);
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const looked = saved?.videos ?? [];
  const take = ({ videoId }: FoundVideo, rejected: string | null = null) => save((now) => withResult(now.videos, videoId, looked, rejected));

  const search = async (key: string) => {
    const wanted = cleanWords(words);
    if (!wanted || searching) return;
    setError(null);
    // The same words are not asked twice: the searches of a day are counted.
    if (saved?.words === wanted && saved.videos.length > 0) return take(saved.videos[0]);
    setSearching(true);
    try {
      const found = { words: wanted, at: Date.now(), videos: await searchVideos(wanted, key) };
      saveSearch(song.id, found);
      // The visitor went to another page: the results wait there for the next opening.
      if (!open.current) return;
      setSaved(found);
      const first = found.videos[0];
      const busy = matcher !== null && matcher.state.get().phase !== 'idle';
      if (!first || busy) return;
      // A visitor who chose, removed or corrected a video meanwhile keeps that choice.
      save((now) => (now.videos === song.videos && now.activeVideo === song.activeVideo ? withResult(now.videos, first.videoId, looked) : {}));
    } catch (problem) {
      if (!(problem instanceof SearchError)) throw problem;
      setError(problem);
    } finally {
      setSearching(false);
    }
  };

  return { words, setWords, saved, searching, error, search, take };
}

/** A result that was only looked at makes room for the next one. One that was lined up stays. */
function withResult(videos: VideoLink[], videoId: string, looked: FoundVideo[], rejected: string | null = null) {
  const untouched = ({ videoId: id, linedUp }: VideoLink) => looked.some((video) => video.videoId === id) && !linedUp;
  return withVideo(
    videos.filter((video) => video.videoId === videoId || (video.videoId !== rejected && !untouched(video))),
    videoId,
  );
}

export function withVideo(videos: VideoLink[], videoId: string): Pick<Song, 'videos' | 'activeVideo'> {
  const known = videos.some((video) => video.videoId === videoId);
  return { videos: known ? videos : [...videos, { videoId, offset: 0, tempo: 1, points: [], linedUp: false }], activeVideo: videoId };
}
