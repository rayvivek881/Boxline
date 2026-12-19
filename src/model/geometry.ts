import { ROUTE_STUB, TABLE_TITLE_H } from './constants';
import type { Component, ComponentType, Endpoint, Point, Rect, Side } from './types';

const SQRT2_4 = Math.SQRT2 / 4;

/**
 * The span of fractions a side covers on the outline. A box side runs corner to corner.
 * On a diamond or ellipse, the "top side" is the part of the outline closer to the top
 * than to the left or right, which is the middle stretch of the bounding side.
 */
export function sideRange(type: ComponentType): [number, number] {
  switch (type) {
    case 'diamond':
      return [0.25, 0.75];
    case 'ellipse':
      return [0.5 - SQRT2_4, 0.5 + SQRT2_4];
    default:
      return [0, 1];
  }
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

export function sideNormal(side: Side): Point {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}

export function oppositeSide(side: Side): Side {
  return ({ top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const)[side];
}

export function rectOf(c: Rect): Rect {
  return { x: c.x, y: c.y, w: c.w, h: c.h };
}

/** The point on the component's outline for a side and fraction, from its current box. */
export function endpointPoint(c: Component, side: Side, fraction: number): Point {
  const [lo, hi] = sideRange(c.type);
  const f = clamp(fraction, lo, hi);
  const cx = c.x + c.w / 2;
  const cy = c.y + c.h / 2;
  const rx = c.w / 2;
  const ry = c.h / 2;
  const horizontal = side === 'top' || side === 'bottom';
  // The coordinate that runs along the bounding side.
  const along = horizontal ? c.x + f * c.w : c.y + f * c.h;

  if (c.type === 'box' || c.type === 'table') {
    switch (side) {
      case 'top':
        return { x: along, y: c.y };
      case 'bottom':
        return { x: along, y: c.y + c.h };
      case 'left':
        return { x: c.x, y: along };
      case 'right':
        return { x: c.x + c.w, y: along };
    }
  }

  // Distance from the outline to the bounding side, measured along the side's normal.
  let inset: number;
  if (c.type === 'diamond') {
    const t = horizontal ? Math.abs(along - cx) / rx : Math.abs(along - cy) / ry;
    inset = (horizontal ? ry : rx) * t;
  } else {
    const u = horizontal ? (along - cx) / rx : (along - cy) / ry;
    const r = horizontal ? ry : rx;
    inset = r * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
  }

  switch (side) {
    case 'top':
      return { x: along, y: c.y + inset };
    case 'bottom':
      return { x: along, y: c.y + c.h - inset };
    case 'left':
      return { x: c.x + inset, y: along };
    case 'right':
      return { x: c.x + c.w - inset, y: along };
  }
}

export function endpointPosition(components: Map<string, Component>, e: Endpoint): Point | null {
  const c = components.get(e.componentId);
  return c ? endpointPoint(c, e.side, e.fraction) : null;
}

/** Which side of the component a point belongs to, and where along it. */
export function classifySide(c: Component, p: Point): { side: Side; fraction: number } {
  const dx = (p.x - (c.x + c.w / 2)) / (c.w / 2 || 1);
  const dy = (p.y - (c.y + c.h / 2)) / (c.h / 2 || 1);
  const [lo, hi] = sideRange(c.type);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { side: dx >= 0 ? 'right' : 'left', fraction: clamp((p.y - c.y) / (c.h || 1), lo, hi) };
  }
  return { side: dy >= 0 ? 'bottom' : 'top', fraction: clamp((p.x - c.x) / (c.w || 1), lo, hi) };
}

export function isInside(c: Component, p: Point): boolean {
  const dx = (p.x - (c.x + c.w / 2)) / (c.w / 2 || 1);
  const dy = (p.y - (c.y + c.h / 2)) / (c.h / 2 || 1);
  switch (c.type) {
    case 'ellipse':
      return dx * dx + dy * dy <= 1;
    case 'diamond':
      return Math.abs(dx) + Math.abs(dy) <= 1;
    default:
      return Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
  }
}

export type ComponentHit =
  | { kind: 'side'; side: Side; fraction: number }
  | { kind: 'body' };

/** band is in world units: how close to the outline still counts as on the side. */
export function hitComponent(c: Component, p: Point, band: number): ComponentHit | null {
  if (p.x < c.x - band || p.x > c.x + c.w + band || p.y < c.y - band || p.y > c.y + c.h + band) {
    return null;
  }
  const s = classifySide(c, p);
  const op = endpointPoint(c, s.side, s.fraction);
  if (Math.hypot(p.x - op.x, p.y - op.y) <= band) return { kind: 'side', ...s };
  if (isInside(c, p)) return { kind: 'body' };
  return null;
}

/** Sampled outline of one side, for the hover highlight. */
export function sidePolyline(c: Component, side: Side): Point[] {
  const [lo, hi] = sideRange(c.type);
  const steps = c.type === 'box' || c.type === 'table' ? 1 : c.type === 'diamond' ? 2 : 16;
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) pts.push(endpointPoint(c, side, lo + ((hi - lo) * i) / steps));
  return pts;
}

/* ---------- Orthogonal routing ---------- */

function segHitsRect(a: Point, b: Point, r: Rect): boolean {
  const eps = 0.5;
  const x0 = r.x + eps;
  const x1 = r.x + r.w - eps;
  const y0 = r.y + eps;
  const y1 = r.y + r.h - eps;
  if (a.y === b.y) {
    if (a.y <= y0 || a.y >= y1) return false;
    return Math.max(a.x, b.x) > x0 && Math.min(a.x, b.x) < x1;
  }
  if (a.x === b.x) {
    if (a.x <= x0 || a.x >= x1) return false;
    return Math.max(a.y, b.y) > y0 && Math.min(a.y, b.y) < y1;
  }
  return false;
}

function dir(a: Point, b: Point): Point {
  return { x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) };
}

/** Drop repeated points and points in the middle of a straight run. */
export function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
    out.push(p);
  }
  let i = 1;
  while (i < out.length - 1) {
    const a = out[i - 1];
    const b = out[i];
    const c = out[i + 1];
    const collinear =
      (Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - c.x) < 0.01) ||
      (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - c.y) < 0.01);
    if (collinear) out.splice(i, 1);
    else i++;
  }
  return out;
}

/** Cost of cutting through a component the arrow does not belong to. */
const OBSTACLE_PENALTY = 800;
/** Only components this close to the two ends are considered as obstacles. */
export const OBSTACLE_REACH = 120;
const MAX_OBSTACLES = 24;

/**
 * Route an arrow in right-angle segments. It leaves the source along the side's normal,
 * arrives at the target along the target side's normal, and among a set of candidate
 * paths picks the shortest one with few bends that does not cut through either component,
 * and, where it can, through no other component (`others`) either.
 */
export function routeOrthogonal(
  p1: Point,
  s1: Side,
  r1: Rect,
  p2: Point,
  s2: Side,
  r2: Rect,
  others: Rect[] = [],
): Point[] {
  const n1 = sideNormal(s1);
  const n2 = sideNormal(s2);
  const a = { x: p1.x + n1.x * ROUTE_STUB, y: p1.y + n1.y * ROUTE_STUB };
  const b = { x: p2.x + n2.x * ROUTE_STUB, y: p2.y + n2.y * ROUTE_STUB };

  const top = Math.min(r1.y, r2.y) - ROUTE_STUB;
  const bottom = Math.max(r1.y + r1.h, r2.y + r2.h) + ROUTE_STUB;
  const left = Math.min(r1.x, r2.x) - ROUTE_STUB;
  const right = Math.max(r1.x + r1.w, r2.x + r2.w) + ROUTE_STUB;

  const obstacles = nearbyObstacles(others, r1, r2);

  // A Set, because components laid out in rows and columns share most of their edges.
  const ys = new Set<number | null>([(a.y + b.y) / 2, top, bottom, a.y, b.y, gapMid(r1.y, r1.h, r2.y, r2.h)]);
  const xs = new Set<number | null>([(a.x + b.x) / 2, left, right, a.x, b.x, gapMid(r1.x, r1.w, r2.x, r2.w)]);
  // Channels that run just outside each obstacle, so a path can go around it.
  for (const o of obstacles) {
    ys.add(o.y - ROUTE_STUB).add(o.y + o.h + ROUTE_STUB);
    xs.add(o.x - ROUTE_STUB).add(o.x + o.w + ROUTE_STUB);
  }

  const candidates: Point[][] = [
    [a, { x: b.x, y: a.y }, b],
    [a, { x: a.x, y: b.y }, b],
  ];
  for (const Y of ys) {
    if (Y !== null) candidates.push([a, { x: a.x, y: Y }, { x: b.x, y: Y }, b]);
  }
  for (const X of xs) {
    if (X !== null) candidates.push([a, { x: X, y: a.y }, { x: X, y: b.y }, b]);
  }

  let best: Point[] = [p1, a, b, p2];
  let bestCost = Infinity;
  for (const mid of candidates) {
    const path = simplify([p1, ...mid, p2]);
    const cost = pathCost(path, n1, n2, r1, r2, obstacles);
    if (cost < bestCost) {
      bestCost = cost;
      best = path;
    }
  }
  return best;
}

/** The middle of the empty gap between two spans, if they do not overlap. */
function gapMid(a0: number, aLen: number, b0: number, bLen: number): number | null {
  if (a0 + aLen <= b0) return (a0 + aLen + b0) / 2;
  if (b0 + bLen <= a0) return (b0 + bLen + a0) / 2;
  return null;
}

/** Other components near enough to the arrow's ends to be in its way. */
export function nearbyObstacles(others: Rect[], r1: Rect, r2: Rect): Rect[] {
  if (others.length === 0) return others;
  const x0 = Math.min(r1.x, r2.x) - OBSTACLE_REACH;
  const y0 = Math.min(r1.y, r2.y) - OBSTACLE_REACH;
  const x1 = Math.max(r1.x + r1.w, r2.x + r2.w) + OBSTACLE_REACH;
  const y1 = Math.max(r1.y + r1.h, r2.y + r2.h) + OBSTACLE_REACH;
  return others
    .filter((o) => o.x < x1 && o.x + o.w > x0 && o.y < y1 && o.y + o.h > y0)
    .slice(0, MAX_OBSTACLES);
}

function pathCost(path: Point[], n1: Point, n2: Point, r1: Rect, r2: Rect, obstacles: Rect[]): number {
  let cost = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const p = path[i];
    const q = path[i + 1];
    cost += Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
    // Any diagonal step means the candidate collapsed oddly; rule it out.
    if (p.x !== q.x && p.y !== q.y && Math.abs(p.x - q.x) > 0.01 && Math.abs(p.y - q.y) > 0.01) {
      cost += 1e6;
    }
    // The first and last segments sit on the outline; only the middle must stay clear.
    if (i > 0 && segHitsRect(p, q, r1)) cost += 2000;
    if (i < path.length - 2 && segHitsRect(p, q, r2)) cost += 2000;
    for (const o of obstacles) if (segHitsRect(p, q, o)) cost += OBSTACLE_PENALTY;
  }
  cost += (path.length - 2) * 12;

  // Leaving: the first segment must go out along the normal, not back into the shape.
  const first = dir(path[0], path[1]);
  if (first.x !== n1.x || first.y !== n1.y) cost += 1500;
  // Arriving: the last segment must come in against the target normal.
  const last = dir(path[path.length - 2], path[path.length - 1]);
  if (last.x !== -n2.x || last.y !== -n2.y) cost += 1500;
  return cost;
}

export function polylineLength(points: Point[]): number {
  let len = 0;
  for (let i = 0; i < points.length - 1; i++) {
    len += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
  }
  return len;
}

/** The point halfway along a polyline, measured by length. */
export function polylineMidpoint(points: Point[]): Point {
  const half = polylineLength(points) / 2;
  let walked = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (walked + seg >= half && seg > 0) {
      const t = (half - walked) / seg;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    walked += seg;
  }
  return points[0] ?? { x: 0, y: 0 };
}

export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distToPolyline(p: Point, points: Point[]): number {
  let d = Infinity;
  for (let i = 0; i < points.length - 1; i++) d = Math.min(d, distToSegment(p, points[i], points[i + 1]));
  return d;
}

/**
 * For an arrow ending on empty canvas: the side the new component should be entered from,
 * judged by which way the arrow travelled.
 */
export function entrySideFor(from: Point, to: Point): Side {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'left' : 'right';
  return dy >= 0 ? 'top' : 'bottom';
}

/** Place a w×h component so that the middle of `side` sits on point p. */
export function placeBySide(p: Point, side: Side, w: number, h: number): Rect {
  switch (side) {
    case 'left':
      return { x: p.x, y: p.y - h / 2, w, h };
    case 'right':
      return { x: p.x - w, y: p.y - h / 2, w, h };
    case 'top':
      return { x: p.x - w / 2, y: p.y, w, h };
    case 'bottom':
      return { x: p.x - w / 2, y: p.y - h, w, h };
  }
}

/* ---------- Tables ---------- */

export interface TableLayout {
  rows: number;
  cols: number;
  titleH: number;
  rowH: number;
  colW: number;
}

export function tableLayout(c: Component): TableLayout {
  const cells = c.cells ?? [['']];
  const rows = Math.max(1, cells.length);
  const cols = Math.max(1, cells[0]?.length ?? 1);
  return {
    rows,
    cols,
    titleH: TABLE_TITLE_H,
    rowH: (c.h - TABLE_TITLE_H) / rows,
    colW: c.w / cols,
  };
}

export function cellRect(c: Component, row: number, col: number): Rect {
  const l = tableLayout(c);
  return { x: c.x + col * l.colW, y: c.y + l.titleH + row * l.rowH, w: l.colW, h: l.rowH };
}

export function titleRect(c: Component): Rect {
  return { x: c.x, y: c.y, w: c.w, h: TABLE_TITLE_H };
}

export type TablePart = { kind: 'title' } | { kind: 'cell'; row: number; col: number };

export function tablePartAt(c: Component, p: Point): TablePart | null {
  if (p.x < c.x || p.x > c.x + c.w || p.y < c.y || p.y > c.y + c.h) return null;
  const l = tableLayout(c);
  if (p.y < c.y + l.titleH) return { kind: 'title' };
  const row = clamp(Math.floor((p.y - c.y - l.titleH) / l.rowH), 0, l.rows - 1);
  const col = clamp(Math.floor((p.x - c.x) / l.colW), 0, l.cols - 1);
  return { kind: 'cell', row, col };
}

/* ---------- Resizing ---------- */

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/**
 * The new box when a corner handle is dragged by (dx, dy). The opposite corner stays put.
 * With `square`, width and height are kept equal: Shift on an ellipse gives a circle.
 */
export function resizeRect(
  orig: Rect,
  corner: Corner,
  dx: number,
  dy: number,
  min: { w: number; h: number },
  square: boolean,
): Rect {
  const west = corner === 'nw' || corner === 'sw';
  const north = corner === 'nw' || corner === 'ne';
  let w = west ? orig.w - dx : orig.w + dx;
  let h = north ? orig.h - dy : orig.h + dy;
  if (square) {
    const s = Math.max(w, h);
    w = s;
    h = s;
  }
  w = Math.max(min.w, w);
  h = Math.max(min.h, h);
  return {
    x: west ? orig.x + orig.w - w : orig.x,
    y: north ? orig.y + orig.h - h : orig.y,
    w,
    h,
  };
}
