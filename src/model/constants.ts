import type { ComponentType } from './types';

/** How many steps Ctrl+Z can go back, per page. A constant on purpose: see the PRD's Undo section. */
export const UNDO_DEPTH = 10;

/** Debounce for writing the active page to localStorage. */
export const SAVE_DEBOUNCE_MS = 300;

export const STORAGE_INDEX_KEY = 'boxline:pages';
export const storagePageKey = (id: string) => `boxline:page:${id}`;

export const DEFAULT_SIZE: Record<ComponentType, { w: number; h: number }> = {
  box: { w: 140, h: 60 },
  diamond: { w: 150, h: 90 },
  ellipse: { w: 140, h: 70 },
  table: { w: 220, h: 30 + 3 * 28 },
};

export const MIN_W = 40;
export const MIN_H = 30;

export const TABLE_TITLE_H = 30;
export const TABLE_ROW_H = 28;
export const TABLE_MIN_ROW_H = 22;
export const TABLE_MIN_COL_W = 40;

export const FONT_FAMILY =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
export const FONT_SIZE = 14;
export const LINE_HEIGHT = 18;
export const LABEL_FONT_SIZE = 12;

export const STROKE = 1.5;
export const TABLE_INNER_STROKE = 1;

/** Screen pixels around an outline that count as "on the side". */
export const SIDE_BAND_PX = 8;
/** Straight run an arrow makes out of, and into, a side before it turns. */
export const ROUTE_STUB = 18;
