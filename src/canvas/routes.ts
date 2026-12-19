import { LABEL_FONT_SIZE } from '../model/constants';
import { endpointPoint, nearbyObstacles, polylineMidpoint, rectOf, routeOrthogonal } from '../model/geometry';
import type { Component, Connection, Point, Rect } from '../model/types';
import { measureText } from '../lib/text';

export interface Routed {
  conn: Connection;
  points: Point[];
  mid: Point;
  /** The label's white backing, in world coordinates, when the arrow has a label. */
  labelRect: Rect | null;
}

export function labelBox(mid: Point, label: string): Rect {
  const w = measureText(label, LABEL_FONT_SIZE) + 8;
  const h = LABEL_FONT_SIZE + 6;
  return { x: mid.x - w / 2, y: mid.y - h / 2, w, h };
}

/**
 * Arrows are drawn from where their endpoints sit on the components right now, steering
 * around the other components on the page.
 */
export function routeConnection(byId: Map<string, Component>, k: Connection): Routed | null {
  const a = byId.get(k.from.componentId);
  const b = byId.get(k.to.componentId);
  if (!a || !b) return null;
  const p1 = endpointPoint(a, k.from.side, k.from.fraction);
  const p2 = endpointPoint(b, k.to.side, k.to.fraction);
  const others: Rect[] = [];
  for (const c of byId.values()) if (c !== a && c !== b) others.push(c);
  const points = routeOrthogonal(p1, k.from.side, rectOf(a), p2, k.to.side, rectOf(b), others);
  const mid = polylineMidpoint(points);
  return { conn: k, points, mid, labelRect: k.label ? labelBox(mid, k.label) : null };
}

/**
 * Routing every arrow on every pointer move is what made dragging slow on big pages.
 * An arrow's route depends only on its two components, its endpoints, its label and the
 * components near it, so it is recomputed only when one of those changed. Unchanged
 * arrows also keep the same object, which lets React skip redrawing them.
 */
export class RouteCache {
  private entries = new Map<string, { key: string; routed: Routed }>();

  routeAll(byId: Map<string, Component>, connections: Connection[]): Routed[] {
    const next = new Map<string, { key: string; routed: Routed }>();
    const all = [...byId.values()];
    const out: Routed[] = [];
    for (const k of connections) {
      const a = byId.get(k.from.componentId);
      const b = byId.get(k.to.componentId);
      if (!a || !b) continue;
      const others = nearbyObstacles(
        all.filter((c) => c !== a && c !== b),
        a,
        b,
      );
      const key = routeKey(k, a, b, others);
      const hit = this.entries.get(k.id);
      const routed = hit && hit.key === key && hit.routed.conn === k ? hit.routed : routeWith(k, a, b, others);
      next.set(k.id, { key, routed });
      out.push(routed);
    }
    this.entries = next;
    return out;
  }
}

function rectKey(r: Rect) {
  return `${r.x},${r.y},${r.w},${r.h}`;
}

function routeKey(k: Connection, a: Component, b: Component, others: Rect[]): string {
  let key = `${a.type}${rectKey(a)}|${b.type}${rectKey(b)}|${k.from.side}${k.from.fraction}|${k.to.side}${k.to.fraction}|${k.label ?? ''}`;
  for (const o of others) key += `|${rectKey(o)}`;
  return key;
}

function routeWith(k: Connection, a: Component, b: Component, others: Rect[]): Routed {
  const p1 = endpointPoint(a, k.from.side, k.from.fraction);
  const p2 = endpointPoint(b, k.to.side, k.to.fraction);
  const points = routeOrthogonal(p1, k.from.side, rectOf(a), p2, k.to.side, rectOf(b), others);
  const mid = polylineMidpoint(points);
  return { conn: k, points, mid, labelRect: k.label ? labelBox(mid, k.label) : null };
}

export function pathD(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
}

export function arrowHead(points: Point[], size = 9): string {
  const tip = points[points.length - 1];
  const prev = points[points.length - 2] ?? tip;
  const len = Math.hypot(tip.x - prev.x, tip.y - prev.y) || 1;
  const ux = (tip.x - prev.x) / len;
  const uy = (tip.y - prev.y) / len;
  const bx = tip.x - ux * size;
  const by = tip.y - uy * size;
  const half = size * 0.45;
  return `${tip.x},${tip.y} ${bx - uy * half},${by + ux * half} ${bx + uy * half},${by - ux * half}`;
}

/** The box around everything drawn on a page: components, arrows and labels. */
export function diagramBounds(components: Component[], connections: Connection[]): Rect | null {
  if (components.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const c of components) {
    add(c.x, c.y);
    add(c.x + c.w, c.y + c.h);
  }
  const byId = new Map(components.map((c) => [c.id, c]));
  for (const k of connections) {
    const r = routeConnection(byId, k);
    if (!r) continue;
    for (const p of r.points) add(p.x, p.y);
    if (r.labelRect) {
      add(r.labelRect.x, r.labelRect.y);
      add(r.labelRect.x + r.labelRect.w, r.labelRect.y + r.labelRect.h);
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
