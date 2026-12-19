import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_INDEX_KEY, UNDO_DEPTH, storagePageKey } from '../model/constants';
import { addComponent, makeComponent, updateComponent } from '../model/ops';
import { memoryStorage, type StorageLike } from './persistence';
import { createAppStore } from './store';

describe('store', () => {
  let storage: StorageLike;
  beforeEach(() => {
    vi.useFakeTimers();
    storage = memoryStorage();
  });
  afterEach(() => vi.useRealTimers());

  it('starts with one empty page and saves it', () => {
    const s = createAppStore(storage).getState();
    expect(s.index).toHaveLength(1);
    expect(s.page.components).toEqual([]);
    expect(JSON.parse(storage.getItem(STORAGE_INDEX_KEY)!)).toHaveLength(1);
  });

  it('undo goes back one committed change at a time, at most UNDO_DEPTH deep', () => {
    const store = createAppStore(storage);
    for (let i = 0; i < UNDO_DEPTH + 5; i++) {
      const st = store.getState();
      st.commit(addComponent(st.page, makeComponent('box', i * 10, 0)));
    }
    expect(store.getState().page.components).toHaveLength(UNDO_DEPTH + 5);
    expect(store.getState().undoCount).toBe(UNDO_DEPTH);
    for (let i = 0; i < UNDO_DEPTH + 3; i++) store.getState().undo();
    expect(store.getState().page.components).toHaveLength(5);
  });

  it('one drag is one undo step, however many moves it had', () => {
    const store = createAppStore(storage);
    const c = makeComponent('box', 0, 0);
    store.getState().commit(addComponent(store.getState().page, c));
    store.getState().beginGesture();
    for (let x = 1; x <= 50; x++) store.getState().live(updateComponent(store.getState().page, c.id, { x }));
    store.getState().endGesture();
    expect(store.getState().page.components[0].x).toBe(50);
    expect(store.getState().undoCount).toBe(2);
    store.getState().undo();
    expect(store.getState().page.components[0].x).toBe(0);
  });

  it('a press without movement adds no undo step', () => {
    const store = createAppStore(storage);
    store.getState().beginGesture();
    store.getState().endGesture();
    expect(store.getState().undoCount).toBe(0);
  });

  it('writes the active page after the debounce, not on every change', () => {
    const store = createAppStore(storage);
    const id = store.getState().activeId;
    const before = storage.getItem(storagePageKey(id));
    store.getState().commit(addComponent(store.getState().page, makeComponent('box', 0, 0)));
    expect(storage.getItem(storagePageKey(id))).toBe(before);
    vi.advanceTimersByTime(400);
    expect(JSON.parse(storage.getItem(storagePageKey(id))!).components).toHaveLength(1);
  });

  it('keeps pages apart, with separate undo stacks, and reloads them', () => {
    const store = createAppStore(storage);
    const first = store.getState().activeId;
    store.getState().commit(addComponent(store.getState().page, makeComponent('box', 0, 0)));
    store.getState().newPage();
    const second = store.getState().activeId;
    expect(second).not.toBe(first);
    expect(store.getState().page.components).toHaveLength(0);
    expect(store.getState().undoCount).toBe(0);
    // Newest activity first.
    expect(store.getState().index[0].id).toBe(second);
    store.getState().switchPage(first);
    expect(store.getState().page.components).toHaveLength(1);
    expect(store.getState().undoCount).toBe(1);

    const reloaded = createAppStore(storage).getState();
    expect(reloaded.index.map((m) => m.id).sort()).toEqual([first, second].sort());
  });

  it('renames inline and keeps the name through an undo', () => {
    const store = createAppStore(storage);
    const id = store.getState().activeId;
    store.getState().commit(addComponent(store.getState().page, makeComponent('box', 0, 0)));
    store.getState().renamePage(id, 'URL shortener');
    store.getState().undo();
    expect(store.getState().page.name).toBe('URL shortener');
    expect(store.getState().index[0].name).toBe('URL shortener');
  });

  it('deleting the last page leaves a fresh empty one', () => {
    const store = createAppStore(storage);
    const id = store.getState().activeId;
    store.getState().deletePage(id);
    expect(store.getState().index).toHaveLength(1);
    expect(store.getState().activeId).not.toBe(id);
    expect(storage.getItem(storagePageKey(id))).toBeNull();
  });

  it('says so plainly when the browser refuses to save', () => {
    const store = createAppStore(storage);
    const full = new DOMException('full', 'QuotaExceededError');
    storage.setItem = () => {
      throw full;
    };
    store.getState().commit(addComponent(store.getState().page, makeComponent('box', 0, 0)));
    store.getState().flush();
    expect(store.getState().saveError).toMatch(/storage is full/);
  });

  it('keeps unsaved edits across page switches and retries them after space is freed', () => {
    const store = createAppStore(storage);
    const first = store.getState().activeId;
    store.getState().newPage();
    const second = store.getState().activeId;
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === storagePageKey(second)) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    };
    const box = makeComponent('box', 10, 20);
    store.getState().commit(addComponent(store.getState().page, box));
    store.getState().switchPage(first);
    store.getState().flush();
    expect(store.getState().saveError).toMatch(/storage is full/);
    store.getState().switchPage(second);
    expect(store.getState().page.components).toEqual([box]);
    store.getState().switchPage(first);
    storage.setItem = setItem;
    store.getState().deletePage(first);
    expect(store.getState().saveError).toBeNull();
    expect(createAppStore(storage).getState().page.components).toEqual([box]);
  });

  it('does not overwrite newer work when an idle tab flushes on close', () => {
    const idle = createAppStore(storage);
    const writer = createAppStore(storage).getState();
    const box = makeComponent('box', 0, 0);
    writer.commit(addComponent(writer.page, box));
    writer.flush();
    idle.getState().flush();
    expect(createAppStore(storage).getState().page.components).toEqual([box]);
  });

  it('keeps the drawing and undo history when deletion is refused', () => {
    const store = createAppStore(storage);
    const state = store.getState();
    const box = makeComponent('box', 0, 0);
    state.commit(addComponent(state.page, box));
    storage.removeItem = () => { throw new DOMException('blocked', 'SecurityError'); };
    state.deletePage(state.activeId);
    expect(store.getState().saveError).toMatch(/could not delete/);
    expect(store.getState().page.components).toEqual([box]);
    state.undo();
    expect(store.getState().page.components).toEqual([]);
  });

  it('reports an initial save failure and never revives a deleted unsaved page', () => {
    const setItem = storage.setItem;
    storage.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    const store = createAppStore(storage);
    expect(store.getState().saveError).toMatch(/storage is full/);
    const id = store.getState().activeId;
    store.getState().deletePage(id);
    storage.setItem = setItem;
    store.getState().flush();
    expect(storage.getItem(storagePageKey(id))).toBeNull();
    expect(createAppStore(storage).getState().activeId).toBe(store.getState().activeId);
  });
});
