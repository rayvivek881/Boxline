import { describe, expect, it } from 'vitest';
import {
  classifySide,
  endpointPoint,
  entrySideFor,
  hitComponent,
  placeBySide,
  polylineMidpoint,
  resizeRect,
  routeOrthogonal,
  tablePartAt,
} from './geometry';
import type { Component, Point, Rect } from './types';

const box = (over: Partial<Component> = {}): Component => ({
  id: 'a',
  type: 'box',
  x: 100,
  y: 100,
  w: 200,
  h: 100,
  text: '',
  ...over,
});

function isOrthogonal(points: Point[]) {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (Math.abs(a.x - b.x) > 1e-6 && Math.abs(a.y - b.y) > 1e-6) return false;
  }
  return true;
}

function crossesInterior(points: Point[], r: Rect) {
  // Sample each segment, ignoring the first and last (they start and end on the outline).
  for (let i = 1; i < points.length - 2; i++) {
    const a = points[i];
    const b = points[i + 1];
    for (let t = 0; t <= 1; t += 0.05) {
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      if (x > r.x + 1 && x < r.x + r.w - 1 && y > r.y + 1 && y < r.y + r.h - 1) return true;
    }
  }
  return false;
}

describe('endpointPoint', () => {
  it('puts box endpoints on the sides by fraction', () => {
    const c = box();
    expect(endpointPoint(c, 'top', 0.5)).toEqual({ x: 200, y: 100 });
    expect(endpointPoint(c, 'right', 0.25)).toEqual({ x: 300, y: 125 });
    expect(endpointPoint(c, 'bottom', 0)).toEqual({ x: 100, y: 200 });
    expect(endpointPoint(c, 'left', 1)).toEqual({ x: 100, y: 200 });
  });

  it('follows the component when it moves or resizes: the arrow stays welded', () => {
    const c = box();
    const moved = { ...c, x: 500, y: -40, w: 80 };
    expect(endpointPoint(moved, 'right', 0.25)).toEqual({ x: 580, y: -15 });
  });

  it('puts diamond and ellipse endpoints on the outline', () => {
    const d = box({ type: 'diamond' });
    expect(endpointPoint(d, 'top', 0.5)).toEqual({ x: 200, y: 100 });
    expect(endpointPoint(d, 'right', 0.5)).toEqual({ x: 300, y: 150 });
    const e = box({ type: 'ellipse' });
    const p = endpointPoint(e, 'top', 0.3);
    const nx = (p.x - 200) / 100;
    const ny = (p.y - 150) / 50;
    expect(nx * nx + ny * ny).toBeCloseTo(1, 6);
  });
});

describe('side detection', () => {
  it('classifies a point by the nearest side', () => {
    const c = box();
    expect(classifySide(c, { x: 150, y: 101 }).side).toBe('top');
    expect(classifySide(c, { x: 299, y: 150 }).side).toBe('right');
    expect(classifySide(c, { x: 200, y: 199 }).side).toBe('bottom');
    expect(classifySide(c, { x: 101, y: 160 }).side).toBe('left');
    expect(classifySide(c, { x: 150, y: 101 }).fraction).toBeCloseTo(0.25);
  });

  it('tells the side band from the body', () => {
    const c = box();
    expect(hitComponent(c, { x: 200, y: 96 }, 8)).toMatchObject({ kind: 'side', side: 'top' });
    expect(hitComponent(c, { x: 200, y: 150 }, 8)).toEqual({ kind: 'body' });
    expect(hitComponent(c, { x: 200, y: 80 }, 8)).toBeNull();
  });

  it('does not count the empty corner of a diamond as the diamond', () => {
    const d = box({ type: 'diamond' });
    expect(hitComponent(d, { x: 105, y: 105 }, 8)).toBeNull();
  });
});

describe('routeOrthogonal', () => {
  const a: Rect = { x: 0, y: 0, w: 100, h: 60 };

  it('draws a straight line between facing sides in line', () => {
    const b: Rect = { x: 300, y: 0, w: 100, h: 60 };
    const pts = routeOrthogonal({ x: 100, y: 30 }, 'right', a, { x: 300, y: 30 }, 'left', b);
    expect(pts).toEqual([
      { x: 100, y: 30 },
      { x: 300, y: 30 },
    ]);
  });

  it('only uses right angles and never cuts through either component', () => {
    const cases: [Point, 'top' | 'right' | 'bottom' | 'left', Rect, Point, 'top' | 'right' | 'bottom' | 'left'][] = [
      [{ x: 100, y: 30 }, 'right', { x: -300, y: 200, w: 100, h: 60 }, { x: -200, y: 230 }, 'right'],
      [{ x: 50, y: 0 }, 'top', { x: 50, y: 300, w: 100, h: 60 }, { x: 100, y: 360 }, 'bottom'],
      [{ x: 100, y: 30 }, 'right', { x: 300, y: 200, w: 100, h: 60 }, { x: 350, y: 200 }, 'top'],
      [{ x: 0, y: 30 }, 'left', { x: 300, y: 0, w: 100, h: 60 }, { x: 400, y: 30 }, 'right'],
      [{ x: 50, y: 60 }, 'bottom', { x: 200, y: 0, w: 100, h: 60 }, { x: 250, y: 60 }, 'bottom'],
    ];
    for (const [p1, s1, r2, p2, s2] of cases) {
      const pts = routeOrthogonal(p1, s1, a, p2, s2, r2);
      expect(isOrthogonal(pts)).toBe(true);
      expect(pts[0]).toEqual(p1);
      expect(pts[pts.length - 1]).toEqual(p2);
      expect(crossesInterior(pts, a)).toBe(false);
      expect(crossesInterior(pts, r2)).toBe(false);
    }
  });

  it('leaves along the side normal and arrives against the target normal', () => {
    const b: Rect = { x: 300, y: 200, w: 100, h: 60 };
    const pts = routeOrthogonal({ x: 50, y: 60 }, 'bottom', a, { x: 300, y: 230 }, 'left', b);
    expect(pts[1].x).toBe(50);
    expect(pts[1].y).toBeGreaterThan(60);
    const last = pts[pts.length - 2];
    expect(last.y).toBe(230);
    expect(last.x).toBeLessThan(300);
  });
});

describe('helpers', () => {
  it('finds the middle of a polyline by length', () => {
    expect(
      polylineMidpoint([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ]),
    ).toEqual({ x: 100, y: 0 });
  });

  it('places a new component so the arrow enters the near side', () => {
    expect(entrySideFor({ x: 0, y: 0 }, { x: 200, y: 20 })).toBe('left');
    expect(entrySideFor({ x: 0, y: 0 }, { x: 10, y: -200 })).toBe('bottom');
    expect(placeBySide({ x: 200, y: 20 }, 'left', 140, 60)).toEqual({ x: 200, y: -10, w: 140, h: 60 });
  });

  it('resizes from a corner and keeps the opposite corner fixed', () => {
    const r = resizeRect({ x: 0, y: 0, w: 100, h: 50 }, 'nw', 20, 10, { w: 40, h: 30 }, false);
    expect(r).toEqual({ x: 20, y: 10, w: 80, h: 40 });
    const sq = resizeRect({ x: 0, y: 0, w: 100, h: 50 }, 'se', 0, 0, { w: 40, h: 30 }, true);
    expect(sq.w).toBe(sq.h);
    const min = resizeRect({ x: 0, y: 0, w: 100, h: 50 }, 'se', -500, -500, { w: 40, h: 30 }, false);
    expect(min).toEqual({ x: 0, y: 0, w: 40, h: 30 });
  });

  it('keeps a Shift-resized shape square even at the minimum size', () => {
    const r = resizeRect(box(), 'nw', 250, 150, { w: 40, h: 30 }, true);
    expect(r).toEqual({ x: 260, y: 160, w: 40, h: 40 });
  });

  it('finds the table cell under a point', () => {
    const t = box({ type: 'table', x: 0, y: 0, w: 200, h: 30 + 3 * 28, cells: [['', ''], ['', ''], ['', '']] });
    expect(tablePartAt(t, { x: 10, y: 10 })).toEqual({ kind: 'title' });
    expect(tablePartAt(t, { x: 150, y: 30 + 28 + 5 })).toEqual({ kind: 'cell', row: 1, col: 1 });
  });
});

describe('routing around other components', () => {
  it('goes around a component standing between the two ends', () => {
    const a: Rect = { x: 0, y: 0, w: 100, h: 60 };
    const b: Rect = { x: 500, y: 0, w: 100, h: 60 };
    const between: Rect = { x: 250, y: -20, w: 100, h: 100 };
    const pts = routeOrthogonal({ x: 100, y: 30 }, 'right', a, { x: 500, y: 30 }, 'left', b, [between]);
    expect(isOrthogonal(pts)).toBe(true);
    expect(crossesInterior([{ x: 0, y: 0 }, ...pts, { x: 0, y: 0 }], between)).toBe(false);
  });

  it('still draws a straight line when nothing is in the way', () => {
    const a: Rect = { x: 0, y: 0, w: 100, h: 60 };
    const b: Rect = { x: 500, y: 0, w: 100, h: 60 };
    const aside: Rect = { x: 250, y: 300, w: 100, h: 100 };
    const pts = routeOrthogonal({ x: 100, y: 30 }, 'right', a, { x: 500, y: 30 }, 'left', b, [aside]);
    expect(pts).toHaveLength(2);
  });
});
