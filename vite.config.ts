import { alphaTab } from '@coderline/alphatab-vite';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Content security policy of the built site. GitHub Pages cannot send headers, so it is a meta
 * tag. Only YouTube is allowed: its player once a video is used, its search and the small pictures
 * of the results once a video is searched.
 */
const POLICY = [
  "default-src 'self'",
  "script-src 'self' https://www.youtube.com",
  'frame-src https://www.youtube.com https://www.youtube-nocookie.com',
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://i.ytimg.com",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self' https://www.googleapis.com",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY },
        injectTo: 'head-prepend',
      },
    ],
  };
}

/**
 * Puts the key of the YouTube search in the page, if VITE_YOUTUBE_KEY is set (in the environment or in
 * a .env.local file). Never write a key in this repository: see docs/video-search.md.
 */
function youTubeKey(mode: string): Plugin {
  const key = loadEnv(mode, process.cwd(), 'VITE_').VITE_YOUTUBE_KEY ?? '';
  return {
    name: 'youtube-key',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'youtube-key', content: key }, injectTo: 'head' }],
  };
}

export default defineConfig(({ mode }) => ({
  base: '/GuitarLibre/',
  plugins: [react(), alphaTab(), contentSecurityPolicy(), youTubeKey(mode)],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  // Seconds of sound are analyzed, which takes a while on a busy computer.
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
}));
