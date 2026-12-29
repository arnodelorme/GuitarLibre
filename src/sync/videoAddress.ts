const ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com']);

export function isVideoId(text: unknown): text is string {
  return typeof text === 'string' && ID.test(text);
}

/** The id of the video in a YouTube address, or null when it is not one. */
export function videoIdFromAddress(text: string): string | null {
  const trimmed = text.trim();
  if (isVideoId(trimmed)) return trimmed;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (host === 'youtu.be') id = parts[0];
  else if (HOSTS.has(host)) {
    id = parts[0] === 'watch' ? url.searchParams.get('v') : /^(embed|shorts|live|v)$/.test(parts[0] ?? '') ? parts[1] : null;
  }
  return isVideoId(id) ? id : null;
}
