import { createContext, use } from 'react';
import type { SongStore } from '../storage/memory';
import type { Settings } from '../storage/types';

export interface AppTools {
  store: SongStore;
  settings: Settings;
  shade: 'light' | 'dark';
  changeSettings(part: Partial<Settings>): void;
  notify(message: string, kind?: 'info' | 'error'): void;
}

export const AppContext = createContext<AppTools | null>(null);

export function useApp(): AppTools {
  const tools = use(AppContext);
  if (!tools) throw new Error('used outside of the application');
  return tools;
}
