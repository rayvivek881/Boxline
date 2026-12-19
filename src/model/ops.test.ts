import { describe, expect, it } from 'vitest';
import {
  addColumn,
  addConnection,
  addComponent,
  addRow,
  deleteComponent,
  emptyPage,
  makeComponent,
  setCell,
  switchLosesContent,
  switchType,
} from './ops';

describe('page operations', () => {
  it('deleting a component deletes every connection attached to it', () => {
    const a = makeComponent('box', 0, 0);
    const b = makeComponent('box', 300, 0);
    const c = makeComponent('box', 0, 300);
    let p = [a, b, c].reduce(addComponent, emptyPage('t'));
    p = addConnection(p, { id: 'ab', from: { componentId: a.id, side: 'right', fraction: 0.5 }, to: { componentId: b.id, side: 'left', fraction: 0.5 } });
    p = addConnection(p, { id: 'ca', from: { componentId: c.id, side: 'top', fraction: 0.5 }, to: { componentId: a.id, side: 'bottom', fraction: 0.5 } });
    p = addConnection(p, { id: 'bc', from: { componentId: b.id, side: 'bottom', fraction: 0.5 }, to: { componentId: c.id, side: 'right', fraction: 0.5 } });
    const after = deleteComponent(p, a.id);
    expect(after.components.map((x) => x.id)).toEqual([b.id, c.id]);
    expect(after.connections.map((x) => x.id)).toEqual(['bc']);
    // The original page is untouched: undo snapshots rely on it.
    expect(p.connections).toHaveLength(3);
  });

  it('switching type keeps position, size and text', () => {
    const a = { ...makeComponent('box', 10, 20), text: 'API gateway' };
    const d = switchType(a, 'diamond');
    expect(d).toMatchObject({ id: a.id, type: 'diamond', x: 10, y: 20, w: a.w, h: a.h, text: 'API gateway' });
  });

  it('a shape becomes a table with its text as the title, and nothing is lost', () => {
    const a = { ...makeComponent('box', 0, 0), text: 'users' };
    expect(switchLosesContent(a, 'table')).toBe(false);
    const t = switchType(a, 'table');
    expect(t.text).toBe('users');
    expect(t.cells?.length).toBeGreaterThan(0);
  });

  it('switching a filled table to a shape asks first; an empty one does not', () => {
    const t = makeComponent('table', 0, 0);
    expect(switchLosesContent(t, 'box')).toBe(false);
    const filled = setCell(t, 0, 0, 'id');
    expect(switchLosesContent(filled, 'box')).toBe(true);
    expect(switchType(filled, 'box').cells).toBeUndefined();
  });

  it('adds rows and columns and grows the table to fit', () => {
    const t = makeComponent('table', 0, 0);
    const r = addRow(t);
    expect(r.cells).toHaveLength(4);
    expect(r.h).toBeGreaterThan(t.h);
    const c = addColumn(t);
    expect(c.cells?.[0]).toHaveLength(3);
    expect(c.w).toBeGreaterThan(t.w);
  });
});
