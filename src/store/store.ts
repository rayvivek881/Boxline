import { createStore, type StoreApi } from 'zustand/vanilla';
import { SAVE_DEBOUNCE_MS, UNDO_DEPTH } from '../model/constants';
import { emptyPage, newId } from '../model/ops';
import type { ComponentType, Page, PageMeta } from '../model/types';
import {
  describeSaveError,
  loadIndex,
  loadPage,
  removePage,
  saveIndex,
  savePage,
  type StorageLike,
} from './persistence';

export type Selection = { kind: 'component'; id: string } | { kind: 'connection'; id: string };

export interface AppState {
  index: PageMeta[];
  activeId: string;
  page: Page;
  selection: Selection | null;
  tool: ComponentType;
  /** How many undo steps the active page has. */
  undoCount: number;
  saveError: string | null;

  /** A finished change: one undo step. */
  commit(next: Page): void;
  /** Start a drag: changes until endGesture are shown live and become one undo step. */
  beginGesture(): void;
  live(next: Page): void;
  endGesture(): void;
  cancelGesture(): void;
  undo(): void;

  select(sel: Selection | null): void;
  setTool(tool: ComponentType): void;

  newPage(): void;
  switchPage(id: string): void;
  renamePage(id: string, name: string): void;
  deletePage(id: string): void;
  /** Write pending changes now, including failed saves from other pages. */
  flush(): void;
}

export type AppStore = StoreApi<AppState>;

function uniqueName(index: PageMeta[]): string {
  const names = new Set(index.map((m) => m.name));
  if (!names.has('Untitled')) return 'Untitled';
  let n = 2;
  while (names.has(`Untitled ${n}`)) n++;
  return `Untitled ${n}`;
}

function toFront(index: PageMeta[], id: string): PageMeta[] {
  if (index[0]?.id === id) return index;
  const meta = index.find((m) => m.id === id);
  return meta ? [meta, ...index.filter((m) => m.id !== id)] : index;
}

export function createAppStore(storage: StorageLike): AppStore {
  /** Undo stacks live in memory only, one per page, and are never persisted. */
  const stacks = new Map<string, Page[]>();
  let gestureBase: Page | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  // Keep the latest version of each changed page until its write succeeds.
  const pending = new Map<string, Page>();
  let indexDirty = false;

  let index = loadIndex(storage);
  let activeId: string;
  let page: Page;
  if (index.length === 0) {
    activeId = newId();
    page = emptyPage('Untitled');
    index = [{ id: activeId, name: page.name }];
    pending.set(activeId, page);
    indexDirty = true;
  } else {
    activeId = index[0].id;
    const saved = loadPage(storage, activeId);
    page = saved ? { ...saved, name: index[0].name } : emptyPage(index[0].name);
  }

  const store = createStore<AppState>()((set, get) => {
    const stackFor = (id: string) => {
      let s = stacks.get(id);
      if (!s) stacks.set(id, (s = []));
      return s;
    };

    const push = (snapshot: Page) => {
      const s = stackFor(get().activeId);
      s.push(snapshot);
      while (s.length > UNDO_DEPTH) s.shift();
      return s.length;
    };

    /** Keep the selection only if what it points at still exists. */
    const validSelection = (p: Page, sel: Selection | null): Selection | null => {
      if (!sel) return null;
      const list = sel.kind === 'component' ? p.components : p.connections;
      return list.some((x) => x.id === sel.id) ? sel : null;
    };

    const writeNow = () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      let saveError: string | null = null;
      for (const [id, draft] of pending) {
        try {
          savePage(storage, id, draft);
          pending.delete(id);
        } catch (e) {
          saveError = describeSaveError(e);
        }
      }
      if (indexDirty) {
        try {
          saveIndex(storage, get().index);
          indexDirty = false;
        } catch (e) {
          saveError = describeSaveError(e);
        }
      }
      if (get().saveError !== saveError) set({ saveError });
    };

    const loadInto = (id: string) => {
      const meta = get().index.find((m) => m.id === id);
      const p = pending.get(id) ?? loadPage(storage, id) ?? emptyPage(meta?.name ?? 'Untitled');
      gestureBase = null;
      set({
        activeId: id,
        page: meta ? { ...p, name: meta.name } : p,
        selection: null,
        undoCount: stacks.get(id)?.length ?? 0,
      });
    };

    return {
      index,
      activeId,
      page,
      selection: null,
      tool: 'box',
      undoCount: 0,
      saveError: null,

      commit(next) {
        const s = get();
        if (next === s.page) return;
        const undoCount = push(s.page);
        set({
          page: next,
          undoCount,
          index: toFront(s.index, s.activeId),
          selection: validSelection(next, s.selection),
        });
      },

      beginGesture() {
        gestureBase = get().page;
      },

      live(next) {
        set({ page: next });
      },

      endGesture() {
        const s = get();
        const base = gestureBase;
        gestureBase = null;
        if (!base || base === s.page) return;
        const undoCount = push(base);
        set({ undoCount, index: toFront(s.index, s.activeId) });
      },

      cancelGesture() {
        if (gestureBase) set({ page: gestureBase });
        gestureBase = null;
      },

      undo() {
        const s = get();
        const stack = stackFor(s.activeId);
        const prev = stack.pop();
        if (!prev) return;
        // The name is not part of the drawing's history: renaming is kept through an undo.
        const restored = { ...prev, name: s.page.name };
        set({
          page: restored,
          undoCount: stack.length,
          selection: validSelection(restored, s.selection),
        });
      },

      select(selection) {
        set({ selection });
      },

      setTool(tool) {
        set({ tool });
      },

      newPage() {
        const id = newId();
        const p = emptyPage(uniqueName(get().index));
        pending.set(id, p);
        set({ index: [{ id, name: p.name }, ...get().index] });
        loadInto(id);
        writeNow();
      },

      switchPage(id) {
        if (id === get().activeId) return;
        writeNow();
        loadInto(id);
      },

      renamePage(id, name) {
        const clean = name.trim() || 'Untitled';
        const s = get();
        set({ index: s.index.map((m) => (m.id === id ? { ...m, name: clean } : m)) });
        if (id === s.activeId) {
          set({ page: { ...get().page, name: clean } });
        } else {
          const p = pending.get(id) ?? loadPage(storage, id);
          if (p) pending.set(id, { ...p, name: clean });
        }
        writeNow();
      },

      deletePage(id) {
        const s = get();
        try {
          removePage(storage, id);
        } catch {
          set({ saveError: 'The browser could not delete this page.' });
          return;
        }
        stacks.delete(id);
        pending.delete(id);
        const rest = s.index.filter((m) => m.id !== id);
        if (id !== s.activeId) {
          set({ index: rest });
          writeNow();
          return;
        }
        gestureBase = null;
        if (rest.length === 0) {
          const nid = newId();
          const p = emptyPage('Untitled');
          pending.set(nid, p);
          set({ index: [{ id: nid, name: p.name }], activeId: nid, page: p, selection: null, undoCount: 0 });
        } else {
          set({ index: rest });
          loadInto(rest[0].id);
        }
        writeNow();
      },

      flush() {
        writeNow();
      },
    };
  });

  // Switching pages loads a snapshot. Only edits should schedule a write.
  store.subscribe((s, prev) => {
    const edited = s.activeId === prev.activeId && s.page !== prev.page;
    if (!edited && s.index === prev.index) return;
    if (edited) pending.set(s.activeId, s.page);
    if (s.index !== prev.index) indexDirty = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => store.getState().flush(), SAVE_DEBOUNCE_MS);
  });

  if (indexDirty) store.getState().flush();
  return store;
}
