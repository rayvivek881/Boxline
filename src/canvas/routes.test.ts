import { describe, expect, it } from 'vitest';
import { makeComponent } from '../model/ops';
import type { Component, Connection } from '../model/types';
import { RouteCache } from './routes';

describe('RouteCache', () => {
  const a = { ...makeComponent('box', 0, 0), id: 'a' };
  const b = { ...makeComponent('box', 400, 0), id: 'b' };
  const far = { ...makeComponent('box', 3000, 3000), id: 'far' };
  const k: Connection = {
    id: 'k',
    from: { componentId: 'a', side: 'right', fraction: 0.5 },
    to: { componentId: 'b', side: 'left', fraction: 0.5 },
  };
  const map = (cs: Component[]) => new Map(cs.map((c) => [c.id, c]));

  it('reuses a route when only an unrelated, distant component moved', () => {
    const cache = new RouteCache();
    const [first] = cache.routeAll(map([a, b, far]), [k]);
    const [second] = cache.routeAll(map([a, b, { ...far, x: 3100 }]), [k]);
    expect(second).toBe(first);
  });

  it('re-routes when an attached component moved', () => {
    const cache = new RouteCache();
    const [first] = cache.routeAll(map([a, b, far]), [k]);
    const [second] = cache.routeAll(map([a, { ...b, y: 200 }, far]), [k]);
    expect(second).not.toBe(first);
    expect(second.points[second.points.length - 1].y).toBe(230);
  });

  it('re-routes when a component moves into its way', () => {
    const cache = new RouteCache();
    const [first] = cache.routeAll(map([a, b, far]), [k]);
    const [second] = cache.routeAll(map([a, b, { ...far, x: 220, y: -20 }]), [k]);
    expect(second).not.toBe(first);
    expect(second.points.length).toBeGreaterThan(2);
  });
});
