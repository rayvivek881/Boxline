import {
  DEFAULT_SIZE,
  MIN_H,
  MIN_W,
  TABLE_MIN_COL_W,
  TABLE_MIN_ROW_H,
  TABLE_ROW_H,
  TABLE_TITLE_H,
} from './constants';
import { tableLayout } from './geometry';
import type { Component, ComponentType, Connection, Page } from './types';

/**
 * Every function here is pure: it returns a new Page and never touches the old one.
 * That is what lets an undo snapshot be a plain reference to the previous Page.
 */

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function emptyPage(name: string): Page {
  return { name, components: [], connections: [] };
}

export function defaultCells(rows = 3, cols = 2): string[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ''));
}

export function makeComponent(type: ComponentType, x: number, y: number): Component {
  const { w, h } = DEFAULT_SIZE[type];
  const c: Component = { id: newId(), type, x, y, w, h, text: '' };
  if (type === 'table') c.cells = defaultCells();
  return c;
}

/** Make a component of default size centred on a point. */
export function makeComponentAt(type: ComponentType, cx: number, cy: number): Component {
  const { w, h } = DEFAULT_SIZE[type];
  return makeComponent(type, cx - w / 2, cy - h / 2);
}

export function findComponent(page: Page, id: string): Component | undefined {
  return page.components.find((c) => c.id === id);
}

export function addComponent(page: Page, c: Component): Page {
  return { ...page, components: [...page.components, c] };
}

export function updateComponent(page: Page, id: string, patch: Partial<Component>): Page {
  return {
    ...page,
    components: page.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
  };
}

/** Swap in a whole new version of a component (a patch could not remove a field). */
export function replaceComponent(page: Page, next: Component): Page {
  return { ...page, components: page.components.map((c) => (c.id === next.id ? next : c)) };
}

/** Deleting a component deletes every connection attached to it. */
export function deleteComponent(page: Page, id: string): Page {
  return {
    ...page,
    components: page.components.filter((c) => c.id !== id),
    connections: page.connections.filter(
      (k) => k.from.componentId !== id && k.to.componentId !== id,
    ),
  };
}

export function bringToFront(page: Page, id: string): Page {
  const c = findComponent(page, id);
  if (!c || page.components[page.components.length - 1]?.id === id) return page;
  return { ...page, components: [...page.components.filter((x) => x.id !== id), c] };
}

export function addConnection(page: Page, k: Connection): Page {
  return { ...page, connections: [...page.connections, k] };
}

export function updateConnection(page: Page, id: string, patch: Partial<Connection>): Page {
  return {
    ...page,
    connections: page.connections.map((k) => (k.id === id ? { ...k, ...patch } : k)),
  };
}

export function deleteConnection(page: Page, id: string): Page {
  return { ...page, connections: page.connections.filter((k) => k.id !== id) };
}

/* ---------- Type switching ---------- */

export function tableHasContent(c: Component): boolean {
  return (c.cells ?? []).some((row) => row.some((cell) => cell.trim() !== ''));
}

/** Whether switching c to `type` would throw content away, so the user must be asked. */
export function switchLosesContent(c: Component, type: ComponentType): boolean {
  return c.type === 'table' && type !== 'table' && tableHasContent(c);
}

/**
 * Change only the outline. Position, size, text and connections all survive. A shape's text
 * becomes a table's title and back again; only a table's cells can be lost, and the caller
 * asks before that happens.
 */
export function switchType(c: Component, type: ComponentType): Component {
  if (c.type === type) return c;
  const next: Component = { ...c, type };
  if (type === 'table') {
    next.cells = c.cells ?? defaultCells();
    const rows = next.cells.length;
    if (next.h < TABLE_TITLE_H + rows * TABLE_MIN_ROW_H) next.h = TABLE_TITLE_H + rows * TABLE_ROW_H;
    const cols = next.cells[0]?.length ?? 1;
    if (next.w < cols * TABLE_MIN_COL_W) next.w = cols * TABLE_MIN_COL_W;
  } else {
    delete next.cells;
  }
  return next;
}

/* ---------- Tables ---------- */

export function setCell(c: Component, row: number, col: number, value: string): Component {
  const cells = (c.cells ?? defaultCells()).map((r) => r.slice());
  if (!cells[row]) return c;
  cells[row][col] = value;
  return { ...c, cells };
}

export function addRow(c: Component): Component {
  const cells = c.cells ?? defaultCells();
  const { rowH, cols } = tableLayout(c);
  return {
    ...c,
    cells: [...cells.map((r) => r.slice()), Array.from({ length: cols }, () => '')],
    h: c.h + rowH,
  };
}

export function addColumn(c: Component): Component {
  const cells = c.cells ?? defaultCells();
  const { colW } = tableLayout(c);
  return { ...c, cells: cells.map((r) => [...r, '']), w: c.w + colW };
}

/** Smallest size a component may be resized to. */
export function minSize(c: Component): { w: number; h: number } {
  if (c.type === 'table') {
    const l = tableLayout(c);
    return { w: l.cols * TABLE_MIN_COL_W, h: TABLE_TITLE_H + l.rows * TABLE_MIN_ROW_H };
  }
  return { w: MIN_W, h: MIN_H };
}
