import { isVideoId } from '../sync/videoAddress';

/** A video of the results. All its texts were written by strangers: show them as text, never as HTML. */
export interface FoundVideo {
  videoId: string;
  title: string;
  channel: string;
  /** Seconds, or null when YouTube did not say. */
  seconds: number | null;
}

export type SearchProblem = 'quota' | 'key' | 'network' | 'other';

/** The search failed, with a message meant for the user. */
export class SearchError extends Error {
  readonly problem: SearchProblem;

  constructor(problem: SearchProblem) {
    super(MESSAGES[problem]);
    this.problem = problem;
  }
}

const MESSAGES: Record<SearchProblem, string> = {
  quota: 'The searches that YouTube allows this site for today are used up. They come back at midnight, Pacific time.',
  key: 'YouTube refused the search key.',
  network: 'YouTube could not be reached. You may be offline, or something in the browser or the network blocks it.',
  other: 'YouTube could not answer this search.',
};

const API = 'https://www.googleapis.com/youtube/v3/';
const PATIENCE_MS = 15_000;
const RESULTS = 8;
const MAX_WORDS = 150;

/**
 * The key of the site, or an empty text. It comes from VITE_YOUTUBE_KEY when the site is built, see
 * vite.config.ts. Everybody can read it in the page: Google must limit it to the address of the
 * site and to the YouTube Data API.
 */
export const siteKey = (): string => document.querySelector<HTMLMetaElement>('meta[name="youtube-key"]')?.content.trim() ?? '';

/** One line of a reasonable length. Half of an emoji cannot be put in an address, so it is left out. */
export const cleanWords = (typed: string): string => [...typed.replace(/\p{Surrogate}/gu, '').replace(/\s+/g, ' ').trim()].slice(0, MAX_WORDS).join('').trim();

/** The results page of YouTube, to open in a new tab. */
export const youTubeResults = (words: string): string => `https://www.youtube.com/results?${new URLSearchParams({ search_query: cleanWords(words) })}`;

export const thumbnailOf = (videoId: string): string => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

async function ask(method: string, parameters: Record<string, string>): Promise<unknown> {
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(`${API}${method}?${new URLSearchParams(parameters)}`, {
      credentials: 'omit',
      // Google checks which site is asking.
      referrerPolicy: 'strict-origin-when-cross-origin',
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    answer = await response.json().catch(() => null);
  } catch {
    throw new SearchError('network');
  }
  if (!response.ok) throw new SearchError(problemOf(response.status, answer));
  return answer;
}

/** Why Google refused, from its answer. */
export function problemOf(status: number, answer: unknown): SearchProblem {
  const text = JSON.stringify(answer ?? '');
  if (status === 429 || (status === 403 && /quota|rateLimit|dailyLimit/i.test(text))) return 'quota';
  if (status === 401 || status === 403 || (status === 400 && /API_KEY|API key/i.test(text))) return 'key';
  return 'other';
}

const field = (value: unknown, name: string): unknown => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined);
const itemsOf = (answer: unknown): unknown[] => {
  const items = field(answer, 'items');
  return Array.isArray(items) ? items : [];
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

/** YouTube writes a few signs of a title as in HTML. The result is plain text. */
function plain(value: unknown): string {
  return typeof value === 'string'
    ? value
        .replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name])
        .replace(/[\p{Cc}\s]+/gu, ' ')
        .trim()
        .slice(0, 200)
    : '';
}

export function readResults(answer: unknown): FoundVideo[] {
  return itemsOf(answer).flatMap((item) => {
    const videoId = field(field(item, 'id'), 'videoId');
    const snippet = field(item, 'snippet');
    return isVideoId(videoId) ? [{ videoId, title: plain(field(snippet, 'title')), channel: plain(field(snippet, 'channelTitle')), seconds: null }] : [];
  });
}

/** “PT1H2M3S” in seconds. A live video has no length. */
export function readLength(text: unknown): number | null {
  const parts = typeof text === 'string' ? /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text) : null;
  if (!parts) return null;
  const [days, hours, minutes, seconds] = parts.slice(1).map((part) => Number(part ?? 0));
  return ((days * 24 + hours) * 60 + minutes) * 60 + seconds || null;
}

/** Searches videos that may be shown on other sites. Costs one search of the daily allowance. Throws a SearchError. */
export async function searchVideos(words: string, key: string): Promise<FoundVideo[]> {
  const found = readResults(
    await ask('search', {
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: String(RESULTS),
      q: cleanWords(words),
      fields: 'items(id/videoId,snippet(title,channelTitle))',
      key,
    }),
  );
  if (found.length === 0) return found;
  // The lengths come from a second question, which is not counted as a search. They are only useful, not needed.
  const lengths = await ask('videos', { part: 'contentDetails', id: found.map((video) => video.videoId).join(','), fields: 'items(id,contentDetails/duration)', key }).catch(() => null);
  const byId = new Map(itemsOf(lengths).map((item) => [field(item, 'id'), readLength(field(field(item, 'contentDetails'), 'duration'))]));
  return found.map((video) => ({ ...video, seconds: byId.get(video.videoId) ?? null }));
}
