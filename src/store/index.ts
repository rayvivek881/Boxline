import { useStore } from 'zustand';
import { STORAGE_INDEX_KEY } from '../model/constants';
import { memoryStorage, type StorageLike } from './persistence';
import { createAppStore, type AppState } from './store';

function browserStorage(): StorageLike {
  try {
    // A full store can still be read. A write probe would hide all saved pages.
    const storage = window.localStorage;
    storage.getItem(STORAGE_INDEX_KEY);
    return storage;
  } catch (error) {
    // The store keeps unsaved drafts in memory and warns the user on failed writes.
    const storage = memoryStorage();
    storage.setItem = () => { throw error; };
    return storage;
  }
}

export const appStore = createAppStore(browserStorage());

export function useApp<T>(selector: (s: AppState) => T): T {
  return useStore(appStore, selector);
}

// Try to flush pending changes when the tab is hidden or closed.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => appStore.getState().flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') appStore.getState().flush();
  });
}

export type { AppState, Selection } from './store';
