import { useStore } from 'zustand';
import { memoryStorage, type StorageLike } from './persistence';
import { createAppStore, type AppState } from './store';

function browserStorage(): StorageLike {
  try {
    const probe = '__boxline_probe__';
    window.localStorage.setItem(probe, probe);
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return memoryStorage();
  }
}

export const appStore = createAppStore(browserStorage());

export function useApp<T>(selector: (s: AppState) => T): T {
  return useStore(appStore, selector);
}

// Nothing is lost to a refresh or a closed tab: write the pending change on the way out.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => appStore.getState().flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') appStore.getState().flush();
  });
}

export type { AppState, Selection } from './store';
