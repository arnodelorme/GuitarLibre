import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Library } from './storage/library';
import { MemoryStore, type SongStore } from './storage/memory';
import { App } from './ui/App';
import './ui/styles.css';

async function start() {
  let store: SongStore;
  let kept = true;
  try {
    store = await Library.open();
    await store.songs();
  } catch (error) {
    console.error(error);
    store = new MemoryStore();
    kept = false;
  }
  const settings = await store.settings();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App store={store} kept={kept} initialSettings={settings} />
    </StrictMode>,
  );
}

void start();
