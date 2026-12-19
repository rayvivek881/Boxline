import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  DEFAULT_SIZE,
  FONT_SIZE,
  LABEL_FONT_SIZE,
  LINE_HEIGHT,
  SIDE_BAND_PX,
  TABLE_TITLE_H,
} from '../model/constants';
import {
  cellRect,
  classifySide,
  distToPolyline,
  endpointPoint,
  entrySideFor,
  hitComponent,
  placeBySide,
  rectOf,
  resizeRect,
  routeOrthogonal,
  sidePolyline,
  tableLayout,
  tablePartAt,
  titleRect,
  type ComponentHit,
  type Corner,
} from '../model/geometry';
import {
  addColumn,
  addComponent,
  addConnection,
  addRow,
  bringToFront,
  deleteComponent,
  deleteConnection,
  findComponent,
  makeComponent,
  makeComponentAt,
  minSize,
  newId,
  replaceComponent,
  setCell,
  switchLosesContent,
  switchType,
  updateComponent,
  updateConnection,
} from '../model/ops';
import { COMPONENT_TYPES, type Component, type ComponentType, type Endpoint, type Point, type Rect } from '../model/types';
import { appStore, useApp } from '../store';
import { fittedHeight, measureText, textWrapWidth } from '../lib/text';
import { ComponentView, type HiddenText } from './ComponentView';
import { ConnectionView } from './ConnectionView';
import { arrowHead, diagramBounds, labelBox, pathD, RouteCache, type Routed } from './routes';
import { exportDiagramPng, exportFileName } from '../lib/exportImage';
import { drawingColors, type Theme } from '../lib/theme';
import { TextEditor, type EditTarget } from './TextEditor';
import { TYPE_LABEL, TypeGlyph, TypePicker } from './TypePicker';
import { ContextMenu, type MenuTarget } from './ContextMenu';

interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, zoom: 1 };
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Screen pixels a press must travel before it counts as a drag. */
const DRAG_SLOP = 4;
/** Screen pixels around a table in which it stays hovered, so its plus buttons can be reached. */
const TABLE_HOVER_PX = 30;
const PLUS_OFFSET_PX = 16;
const PLUS_RADIUS_PX = 8;

// Affordances (selection, hover, previews) take the theme's accent colour through these
// classes, defined in styles.css. They are never part of the drawing or the export.
const ACCENT = 'aff-stroke';
const ACCENT_SOFT = 'aff-stroke-soft';

type Target = { componentId: string; side: Endpoint['side']; fraction: number };

type Drag =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { kind: 'move'; id: string; start: Point; ox: number; oy: number; sx: number; sy: number; moved: boolean }
  | { kind: 'resize'; id: string; corner: Corner; start: Point; orig: Rect }
  | {
      kind: 'connect';
      from: Endpoint;
      start: Point;
      current: Point;
      target: Target | null;
      sx: number;
      sy: number;
      moved: boolean;
    }
  | { kind: 'reconnect'; connId: string; end: 'from' | 'to'; current: Point; target: Target | null };

interface Hover {
  id: string;
  side?: Endpoint['side'];
  fraction?: number;
  /** Over the inside of the component, where a press moves it. */
  body?: boolean;
  /** For tables: whether the pointer is at the right or bottom edge, where the plus shows. */
  right?: boolean;
  bottom?: boolean;
}

interface Picker {
  sx: number;
  sy: number;
  at: Point;
  from: Endpoint;
  start: Point;
}

function sameHover(a: Hover | null, b: Hover | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.side === b.side &&
    a.body === b.body &&
    a.right === b.right &&
    a.bottom === b.bottom &&
    (a.side === undefined || Math.abs((a.fraction ?? 0) - (b.fraction ?? 0)) < 1e-3)
  );
}

function isTypingTarget(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

interface Props {
  sidebarOpen: boolean;
  onOpenSidebar(): void;
  theme: Theme;
  onToggleTheme(): void;
}

export function Canvas({ sidebarOpen, onOpenSidebar, theme, onToggleTheme }: Props) {
  const page = useApp((s) => s.page);
  const activeId = useApp((s) => s.activeId);
  const selection = useApp((s) => s.selection);
  const tool = useApp((s) => s.tool);
  const undoCount = useApp((s) => s.undoCount);

  const svgRef = useRef<SVGSVGElement>(null);
  const drawingRef = useRef<SVGGElement>(null);
  const [exporting, setExporting] = useState(false);

  const [viewport, setViewportState] = useState<Viewport>(DEFAULT_VIEWPORT);
  const vpRef = useRef(viewport);
  const setViewport = useCallback((v: Viewport) => {
    vpRef.current = v;
    setViewportState(v);
  }, []);

  /**
   * Zoom about a screen point. Animated for mouse-wheel notches and the reset button, so
   * the view glides instead of jumping; trackpad pinches are already continuous and are
   * applied directly.
   */
  const zoomAnim = useRef<{ target: number; sx: number; sy: number; raf: number } | null>(null);
  const applyZoom = useCallback(
    (zoom: number, sx: number, sy: number) => {
      const v = vpRef.current;
      const wx = (sx - v.x) / v.zoom;
      const wy = (sy - v.y) / v.zoom;
      setViewport({ zoom, x: sx - wx * zoom, y: sy - wy * zoom });
    },
    [setViewport],
  );
  const stopZoomAnim = useCallback(() => {
    if (zoomAnim.current) cancelAnimationFrame(zoomAnim.current.raf);
    zoomAnim.current = null;
  }, []);
  const zoomTo = useCallback(
    (target: number, sx: number, sy: number, animate: boolean) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, target));
      if (!animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        stopZoomAnim();
        applyZoom(zoom, sx, sy);
        return;
      }
      const step = () => {
        const a = zoomAnim.current;
        if (!a) return;
        const cur = vpRef.current.zoom;
        // Ease out: close a third of the remaining distance each frame.
        let next = cur + (a.target - cur) * 0.32;
        if (Math.abs(a.target - next) < a.target * 0.002) next = a.target;
        applyZoom(next, a.sx, a.sy);
        if (next === a.target) zoomAnim.current = null;
        else a.raf = requestAnimationFrame(step);
      };
      if (zoomAnim.current) {
        Object.assign(zoomAnim.current, { target: zoom, sx, sy });
      } else {
        zoomAnim.current = { target: zoom, sx, sy, raf: requestAnimationFrame(step) };
      }
    },
    [applyZoom, stopZoomAnim],
  );
  useEffect(() => stopZoomAnim, [stopZoomAnim]);

  const [drag, setDragState] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const setDrag = useCallback((d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  }, []);

  const [hover, setHoverState] = useState<Hover | null>(null);
  const hoverRef = useRef<Hover | null>(null);
  const setHover = useCallback((h: Hover | null) => {
    if (sameHover(hoverRef.current, h)) return;
    hoverRef.current = h;
    setHoverState(h);
  }, []);

  const [editing, setEditing] = useState<EditTarget | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;

  const [picker, setPickerState] = useState<Picker | null>(null);
  const pickerRef = useRef(picker);
  const setPicker = useCallback((p: Picker | null) => {
    pickerRef.current = p;
    setPickerState(p);
  }, []);

  /** The right-click menu: what it is for, and where it opened (canvas pixels). */
  const [menu, setMenuState] = useState<{ kind: 'component' | 'connection'; id: string; sx: number; sy: number } | null>(null);
  const menuRef = useRef(menu);
  const setMenu = useCallback((m: typeof menu) => {
    menuRef.current = m;
    setMenuState(m);
  }, []);

  // A press anywhere outside the menu (canvas, toolbar, sidebar) closes it.
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.ctx-menu')) setMenu(null);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [menu, setMenu]);

  const [spaceDown, setSpaceDown] = useState(false);
  const spaceRef = useRef(false);

  /* ---------- Per-page viewport, and a clean slate on page switch ---------- */

  const viewports = useRef(new Map<string, Viewport>());
  useEffect(() => {
    stopZoomAnim();
    setViewport(viewports.current.get(activeId) ?? DEFAULT_VIEWPORT);
    setEditing(null);
    setPicker(null);
    setMenu(null);
    setDrag(null);
    setHover(null);
    return () => {
      viewports.current.set(activeId, vpRef.current);
    };
  }, [activeId, setViewport, setPicker, setMenu, setDrag, setHover, stopZoomAnim]);

  /* ---------- Derived geometry ---------- */

  const byId = useMemo(() => new Map(page.components.map((c) => [c.id, c])), [page.components]);
  const routeCache = useRef(new RouteCache());
  const routed = useMemo(() => routeCache.current.routeAll(byId, page.connections), [page.connections, byId]);
  const routedRef = useRef(routed);
  routedRef.current = routed;

  // An editor whose component disappeared (deleted, undone) closes.
  useEffect(() => {
    if (!editing) return;
    const exists =
      editing.kind === 'label'
        ? page.connections.some((k) => k.id === editing.id)
        : page.components.some((c) => c.id === editing.id);
    if (!exists) setEditing(null);
  }, [editing, page]);

  /* ---------- Coordinates and hit-testing ---------- */

  const local = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  };
  const toWorld = (sx: number, sy: number): Point => {
    const v = vpRef.current;
    return { x: (sx - v.x) / v.zoom, y: (sy - v.y) / v.zoom };
  };

  /** Topmost component under p: on a side, or in its body. */
  const hitTest = (p: Point, exclude?: string): { c: Component; hit: ComponentHit } | null => {
    const comps = appStore.getState().page.components;
    const band = SIDE_BAND_PX / vpRef.current.zoom;
    for (let i = comps.length - 1; i >= 0; i--) {
      const c = comps[i];
      if (c.id === exclude) continue;
      const hit = hitComponent(c, p, band);
      if (hit) return { c, hit };
    }
    return null;
  };

  /** Releasing anywhere over a component attaches to the nearest side: no pixel-hunting. */
  const dropTarget = (p: Point, exclude: string): Target | null => {
    const comps = appStore.getState().page.components;
    const band = SIDE_BAND_PX / vpRef.current.zoom;
    for (let i = comps.length - 1; i >= 0; i--) {
      const c = comps[i];
      if (c.id === exclude) continue;
      if (p.x >= c.x - band && p.x <= c.x + c.w + band && p.y >= c.y - band && p.y <= c.y + c.h + band) {
        return { componentId: c.id, ...classifySide(c, p) };
      }
    }
    return null;
  };

  const hitConnection = (p: Point): Routed | null => {
    const tol = 6 / vpRef.current.zoom;
    const list = routedRef.current;
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      const lr = r.labelRect;
      if (lr && p.x >= lr.x && p.x <= lr.x + lr.w && p.y >= lr.y && p.y <= lr.y + lr.h) return r;
      if (distToPolyline(p, r.points) <= tol) return r;
    }
    return null;
  };

  /* ---------- Editing ---------- */

  const blurEditor = () => {
    const el = document.activeElement as HTMLElement | null;
    if (isTypingTarget(el) && svgRef.current?.parentElement?.contains(el)) el!.blur();
  };

  const startEditing = (c: Component, at?: Point) => {
    appStore.getState().select({ kind: 'component', id: c.id });
    if (c.type !== 'table') return setEditing({ kind: 'text', id: c.id });
    const part = at ? tablePartAt(c, at) : null;
    if (part?.kind === 'cell') setEditing({ kind: 'cell', id: c.id, row: part.row, col: part.col });
    else setEditing({ kind: 'title', id: c.id });
  };

  const commitEdit = (target: EditTarget, value: string) => {
    const st = appStore.getState();
    const p = st.page;
    setEditing(null);
    if (target.kind === 'label') {
      const k = p.connections.find((x) => x.id === target.id);
      const label = value.trim() ? value.trim() : undefined;
      if (k && (k.label ?? undefined) !== label) st.commit(updateConnection(p, k.id, { label }));
      return;
    }
    const c = findComponent(p, target.id);
    if (!c) return;
    if (target.kind === 'text') {
      if (value !== c.text) {
        // Grow about the centre, so arrows attached mid-side stay straight.
        const h = fittedHeight(c, value);
        st.commit(replaceComponent(p, { ...c, text: value, h, y: c.y - (h - c.h) / 2 }));
      }
    } else if (target.kind === 'title') {
      if (value !== c.text) st.commit(replaceComponent(p, { ...c, text: value }));
    } else {
      if ((c.cells?.[target.row]?.[target.col] ?? '') !== value) {
        st.commit(replaceComponent(p, setCell(c, target.row, target.col, value)));
      }
    }
  };

  /** Tab walks title → cells, and past the last cell makes a new row. One undo step each. */
  const tabEdit = (target: EditTarget, value: string, back: boolean) => {
    const st = appStore.getState();
    const c = findComponent(st.page, target.id);
    if (!c || c.type !== 'table' || (target.kind !== 'title' && target.kind !== 'cell')) {
      commitEdit(target, value);
      return;
    }
    let next: Component = c;
    let dest: EditTarget | null;
    if (target.kind === 'title') {
      next = value !== c.text ? { ...c, text: value } : c;
      dest = back ? null : { kind: 'cell', id: c.id, row: 0, col: 0 };
    } else {
      if ((c.cells?.[target.row]?.[target.col] ?? '') !== value) next = setCell(c, target.row, target.col, value);
      const { rows, cols } = tableLayout(next);
      const idx = target.row * cols + target.col + (back ? -1 : 1);
      if (idx < 0) dest = { kind: 'title', id: c.id };
      else if (idx >= rows * cols) {
        next = addRow(next);
        dest = { kind: 'cell', id: c.id, row: rows, col: 0 };
      } else dest = { kind: 'cell', id: c.id, row: Math.floor(idx / cols), col: idx % cols };
    }
    if (next !== c) st.commit(replaceComponent(st.page, next));
    setEditing(dest);
  };

  /* ---------- Creating ---------- */

  const createAt = (type: ComponentType, p: Point) => {
    const st = appStore.getState();
    const c = makeComponentAt(type, p.x, p.y);
    st.commit(addComponent(st.page, c));
    startEditing(c);
  };

  const pick = (type: ComponentType, initial?: string) => {
    const pk = pickerRef.current;
    if (!pk) return;
    setPicker(null);
    const st = appStore.getState();
    if (!findComponent(st.page, pk.from.componentId)) return;
    const { w, h } = DEFAULT_SIZE[type];
    const side = entrySideFor(pk.start, pk.at);
    const r = placeBySide(pk.at, side, w, h);
    const c = makeComponent(type, r.x, r.y);
    const conn = { id: newId(), from: pk.from, to: { componentId: c.id, side, fraction: 0.5 } };
    st.commit(addConnection(addComponent(st.page, c), conn));
    st.select({ kind: 'component', id: c.id });
    setEditing(type === 'table' ? { kind: 'title', id: c.id } : { kind: 'text', id: c.id, initial });
  };

  const chooseType = (type: ComponentType) => {
    const st = appStore.getState();
    st.setTool(type);
    const sel = st.selection;
    if (sel?.kind === 'component') changeType(sel.id, type);
  };

  /** Switch one component's outline; asks first only if a table would lose its cells. */
  const changeType = (id: string, type: ComponentType) => {
    const st = appStore.getState();
    const c = findComponent(st.page, id);
    if (!c || c.type === type) return;
    if (
      switchLosesContent(c, type) &&
      !window.confirm(`Switching this table to a ${TYPE_LABEL[type].toLowerCase()} drops its cells. Continue?`)
    ) {
      return;
    }
    st.commit(replaceComponent(st.page, switchType(c, type)));
  };

  const deleteSelection = () => {
    const st = appStore.getState();
    const sel = st.selection;
    if (!sel) return;
    st.commit(sel.kind === 'component' ? deleteComponent(st.page, sel.id) : deleteConnection(st.page, sel.id));
    st.select(null);
  };

  /* ---------- Pointer ---------- */

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button === 2) return;
    // On a Mac, Ctrl+click is a right-click: leave it to the context menu, do not start a drag.
    if (e.button === 0 && e.ctrlKey && IS_MAC) return;
    blurEditor(); // commits an open editor before anything reads the page
    if (pickerRef.current) setPicker(null);
    if (menuRef.current) setMenu(null);
    e.preventDefault();
    const st = appStore.getState();
    const { sx, sy } = local(e);
    const p = toWorld(sx, sy);
    svgRef.current!.setPointerCapture(e.pointerId);

    const pan = () => {
      stopZoomAnim();
      setDrag({ kind: 'pan', sx, sy, vx: vpRef.current.x, vy: vpRef.current.y });
    };
    if (e.button === 1 || spaceRef.current) return pan();

    const el = e.target as Element;
    const handle = el.closest<SVGElement>('[data-handle]');
    if (handle) {
      const c = findComponent(st.page, handle.dataset.id!);
      if (c) {
        st.beginGesture();
        setDrag({ kind: 'resize', id: c.id, corner: handle.dataset.handle as Corner, start: p, orig: rectOf(c) });
      }
      return;
    }
    const plus = el.closest<SVGElement>('[data-plus]');
    if (plus) {
      const c = findComponent(st.page, plus.dataset.id!);
      if (c) st.commit(replaceComponent(st.page, plus.dataset.plus === 'row' ? addRow(c) : addColumn(c)));
      return;
    }
    const ep = el.closest<SVGElement>('[data-endpoint]');
    if (ep) {
      setDrag({ kind: 'reconnect', connId: ep.dataset.id!, end: ep.dataset.endpoint as 'from' | 'to', current: p, target: null });
      return;
    }

    const hit = hitTest(p);
    if (hit?.hit.kind === 'side') {
      const from = { componentId: hit.c.id, side: hit.hit.side, fraction: hit.hit.fraction };
      setHover(null);
      setDrag({
        kind: 'connect',
        from,
        start: endpointPoint(hit.c, from.side, from.fraction),
        current: p,
        target: null,
        sx,
        sy,
        moved: false,
      });
      return;
    }
    const conn = hitConnection(p);
    if (conn) {
      st.select({ kind: 'connection', id: conn.conn.id });
      return;
    }
    if (hit) {
      st.select({ kind: 'component', id: hit.c.id });
      st.beginGesture();
      setDrag({ kind: 'move', id: hit.c.id, start: p, ox: hit.c.x, oy: hit.c.y, sx, sy, moved: false });
      return;
    }
    st.select(null);
    pan();
  };

  const updateHover = (p: Point) => {
    const hit = hitTest(p);
    const zoom = vpRef.current.zoom;
    const band = SIDE_BAND_PX / zoom;
    let c = hit?.c;
    let h: Hover | null = null;
    if (hit) {
      h =
        hit.hit.kind === 'side'
          ? { id: hit.c.id, side: hit.hit.side, fraction: hit.hit.fraction }
          : { id: hit.c.id, body: true };
    } else {
      // Keep a table hovered just outside its edges, so the plus buttons can be reached.
      const near = TABLE_HOVER_PX / zoom;
      const comps = appStore.getState().page.components;
      c = [...comps]
        .reverse()
        .find((t) => t.type === 'table' && p.x >= t.x - near && p.x <= t.x + t.w + near && p.y >= t.y - near && p.y <= t.y + t.h + near);
      if (c) h = { id: c.id };
    }
    if (h && c?.type === 'table') {
      h.right = p.x >= c.x + c.w - band && p.y >= c.y && p.y <= c.y + c.h;
      h.bottom = p.y >= c.y + c.h - band && p.x >= c.x && p.x <= c.x + c.w;
    }
    setHover(h);
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const { sx, sy } = local(e);
    const p = toWorld(sx, sy);
    const d = dragRef.current;
    if (!d) {
      if (!pickerRef.current) updateHover(p);
      return;
    }
    const st = appStore.getState();
    switch (d.kind) {
      case 'pan':
        setViewport({ ...vpRef.current, x: d.vx + (sx - d.sx), y: d.vy + (sy - d.sy) });
        break;
      case 'move': {
        if (!d.moved && Math.hypot(sx - d.sx, sy - d.sy) < DRAG_SLOP) return;
        let pg = st.page;
        if (!d.moved) {
          d.moved = true;
          setHover(null);
          pg = bringToFront(pg, d.id);
        }
        st.live(updateComponent(pg, d.id, { x: d.ox + (p.x - d.start.x), y: d.oy + (p.y - d.start.y) }));
        break;
      }
      case 'resize': {
        const c = findComponent(st.page, d.id);
        if (!c) return;
        const r = resizeRect(
          d.orig,
          d.corner,
          p.x - d.start.x,
          p.y - d.start.y,
          minSize(c),
          e.shiftKey && c.type !== 'table',
        );
        st.live(updateComponent(st.page, d.id, r));
        break;
      }
      case 'connect': {
        const moved = d.moved || Math.hypot(sx - d.sx, sy - d.sy) >= DRAG_SLOP;
        setDrag({ ...d, moved, current: p, target: moved ? dropTarget(p, d.from.componentId) : null });
        break;
      }
      case 'reconnect': {
        const k = st.page.connections.find((x) => x.id === d.connId);
        if (!k) return;
        const other = d.end === 'from' ? k.to.componentId : k.from.componentId;
        setDrag({ ...d, current: p, target: dropTarget(p, other) });
        break;
      }
    }
  };

  const finishDrag = (cancelled: boolean) => {
    const d = dragRef.current;
    setDrag(null);
    if (!d) return;
    const st = appStore.getState();
    switch (d.kind) {
      case 'move':
        if (d.moved && !cancelled) st.endGesture();
        else st.cancelGesture();
        break;
      case 'resize':
        if (cancelled) st.cancelGesture();
        else st.endGesture();
        break;
      case 'connect': {
        if (cancelled) break;
        if (!d.moved) {
          st.select({ kind: 'component', id: d.from.componentId });
          break;
        }
        if (d.target) {
          const conn = { id: newId(), from: d.from, to: d.target };
          st.commit(addConnection(st.page, conn));
          st.select({ kind: 'connection', id: conn.id });
        } else {
          const v = vpRef.current;
          const bounds = svgRef.current!.getBoundingClientRect();
          setPicker({
            // Keep the picker on screen when the arrow was dropped near an edge.
            sx: Math.max(0, Math.min(d.current.x * v.zoom + v.x, bounds.width - 200)),
            sy: Math.max(0, Math.min(d.current.y * v.zoom + v.y, bounds.height - 50)),
            at: d.current,
            from: d.from,
            start: d.start,
          });
        }
        break;
      }
      case 'reconnect':
        if (!cancelled && d.target) st.commit(updateConnection(st.page, d.connId, { [d.end]: d.target }));
        break;
    }
  };

  const onDoubleClick = (e: ReactMouseEvent<SVGSVGElement>) => {
    const { sx, sy } = local(e);
    const p = toWorld(sx, sy);
    const hit = hitTest(p);
    if (hit) return startEditing(hit.c, p);
    const conn = hitConnection(p) ?? hitConnectionWide(p);
    if (conn) {
      appStore.getState().select({ kind: 'connection', id: conn.conn.id });
      return setEditing({ kind: 'label', id: conn.conn.id });
    }
    createAt(appStore.getState().tool, p);
  };

  /** Right-click (or Ctrl+click on a Mac): select what is under the pointer and offer its actions. */
  const onContextMenu = (e: ReactMouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (dragRef.current) return;
    blurEditor();
    setPicker(null);
    const { sx, sy } = local(e);
    const p = toWorld(sx, sy);
    const st = appStore.getState();
    const hit = hitTest(p);
    if (hit) {
      st.select({ kind: 'component', id: hit.c.id });
      setMenu({ kind: 'component', id: hit.c.id, sx, sy });
      return;
    }
    const conn = hitConnection(p) ?? hitConnectionWide(p);
    if (conn) {
      st.select({ kind: 'connection', id: conn.conn.id });
      setMenu({ kind: 'connection', id: conn.conn.id, sx, sy });
      return;
    }
    setMenu(null);
  };

  const menuEdit = () => {
    const m = menuRef.current;
    setMenu(null);
    if (!m) return;
    if (m.kind === 'connection') return setEditing({ kind: 'label', id: m.id });
    const c = findComponent(appStore.getState().page, m.id);
    if (c) startEditing(c);
  };

  const menuDelete = () => {
    const m = menuRef.current;
    setMenu(null);
    if (!m) return;
    const st = appStore.getState();
    // Deleting a component takes every arrow into or out of it along (deleteComponent).
    st.commit(m.kind === 'component' ? deleteComponent(st.page, m.id) : deleteConnection(st.page, m.id));
    st.select(null);
  };

  const menuReverse = () => {
    const m = menuRef.current;
    setMenu(null);
    if (!m || m.kind !== 'connection') return;
    const st = appStore.getState();
    const k = st.page.connections.find((x) => x.id === m.id);
    if (k) st.commit(updateConnection(st.page, k.id, { from: k.to, to: k.from }));
  };

  const menuChangeType = (type: ComponentType) => {
    const m = menuRef.current;
    setMenu(null);
    if (m?.kind === 'component') changeType(m.id, type);
  };

  const hitConnectionWide = (p: Point): Routed | null => {
    const tol = 10 / vpRef.current.zoom;
    return routedRef.current.find((r) => distToPolyline(p, r.points) <= tol) ?? null;
  };

  /* ---------- Wheel: scroll pans, Ctrl/⌘+scroll (and pinch) zooms ---------- */

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (menuRef.current) setMenu(null);
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
      const v = vpRef.current;
      if (e.ctrlKey || e.metaKey) {
        const r = svg.getBoundingClientRect();
        const delta = e.deltaY * unit;
        // A mouse wheel moves in big notches (about 100); a pinch in small, continuous steps.
        const notch = Math.abs(delta) >= 50;
        const base = notch && zoomAnim.current ? zoomAnim.current.target : v.zoom;
        zoomTo(base * Math.exp(-delta * 0.0015), e.clientX - r.left, e.clientY - r.top, notch);
      } else {
        stopZoomAnim();
        setViewport({ ...v, x: v.x - e.deltaX * unit, y: v.y - e.deltaY * unit });
      }
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [setViewport, zoomTo, stopZoomAnim, setMenu]);

  /* ---------- Keyboard ---------- */

  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target) || editingRef.current) return;
    const st = appStore.getState();
    const mod = e.metaKey || e.ctrlKey;

    if (menuRef.current) {
      if (mod || e.altKey) return;
      const m = menuRef.current;
      const n = Number(e.key);
      if (e.key === 'Escape') setMenu(null);
      else if (e.key === 'Delete' || e.key === 'Backspace') menuDelete();
      else if (e.key === 'Enter') menuEdit();
      else if (m.kind === 'component' && n >= 1 && n <= 4) menuChangeType(COMPONENT_TYPES[n - 1]);
      else return;
      e.preventDefault();
      return;
    }

    if (pickerRef.current) {
      if (mod || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 4) {
        e.preventDefault();
        pick(COMPONENT_TYPES[n - 1]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setPicker(null);
      } else if (e.key.length === 1 && e.key !== ' ') {
        // Typing straight away makes a box with that text.
        e.preventDefault();
        pick('box', e.key);
      }
      return;
    }

    if (e.key === ' ') {
      e.preventDefault();
      if (!spaceRef.current) {
        spaceRef.current = true;
        setSpaceDown(true);
      }
      return;
    }
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (dragRef.current) return;
      st.undo();
      return;
    }
    if (mod || e.altKey) return;
    const n = Number(e.key);
    if (n >= 1 && n <= 4) {
      e.preventDefault();
      chooseType(COMPONENT_TYPES[n - 1]);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelection();
    } else if (e.key === 'Escape') {
      st.select(null);
    } else if (e.key === 'Enter') {
      const sel = st.selection;
      if (sel?.kind === 'component') {
        const c = findComponent(st.page, sel.id);
        if (c) {
          e.preventDefault();
          startEditing(c);
        }
      } else if (sel?.kind === 'connection') {
        e.preventDefault();
        setEditing({ kind: 'label', id: sel.id });
      }
    }
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => keyHandler.current(e);
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        spaceRef.current = false;
        setSpaceDown(false);
      }
    };
    const blur = () => {
      spaceRef.current = false;
      setSpaceDown(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  /* ---------- Zoom reset and export ---------- */

  /** Back to 100%, keeping whatever is in the middle of the screen in the middle. */
  const resetZoom = () => {
    const r = svgRef.current!.getBoundingClientRect();
    zoomTo(1, r.width / 2, r.height / 2, true);
  };

  /** The whole diagram, not just what is on screen, as a sharp PNG. */
  const exportPng = async () => {
    blurEditor(); // an open editor hides the text it covers; commit it first
    setExporting(true);
    try {
      // Let React draw the committed text before the drawing is copied.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const { page: p } = appStore.getState();
      const bounds = diagramBounds(p.components, p.connections);
      if (!bounds || !drawingRef.current) return;
      await exportDiagramPng(drawingRef.current, bounds, exportFileName(p.name), drawingColors());
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  /* ---------- Render ---------- */

  const z = viewport.zoom;
  const toScreen = (r: Rect) => ({
    left: r.x * z + viewport.x,
    top: r.y * z + viewport.y,
    width: r.w * z,
    height: r.h * z,
  });

  const hiddenFor = (c: Component): HiddenText => {
    if (!editing || editing.id !== c.id) return null;
    if (editing.kind === 'text') return 'text';
    if (editing.kind === 'title') return 'title';
    if (editing.kind === 'cell') return { row: editing.row, col: editing.col };
    return null;
  };

  // The menu describes the current state of its target, and closes if the target is gone.
  let menuTarget: MenuTarget | null = null;
  if (menu?.kind === 'component') {
    const c = byId.get(menu.id);
    if (c) {
      const arrows = page.connections.filter((k) => k.from.componentId === c.id || k.to.componentId === c.id).length;
      menuTarget = { kind: 'component', id: c.id, type: c.type, arrows };
    }
  } else if (menu?.kind === 'connection') {
    const k = page.connections.find((x) => x.id === menu.id);
    if (k) menuTarget = { kind: 'connection', id: k.id, hasLabel: !!k.label };
  }

  const selectedComponent = selection?.kind === 'component' ? byId.get(selection.id) : undefined;
  const selectedRoute = selection?.kind === 'connection' ? routed.find((r) => r.conn.id === selection.id) : undefined;
  const hovered = hover && !drag && !picker && !menu ? byId.get(hover.id) : undefined;

  let cursor = 'default';
  if (spaceDown || drag?.kind === 'pan') cursor = drag?.kind === 'pan' ? 'grabbing' : 'grab';
  else if (drag?.kind === 'connect' || drag?.kind === 'reconnect') cursor = 'crosshair';
  else if (drag?.kind === 'move') cursor = 'move';
  else if (hovered && hover?.side) cursor = 'crosshair';
  else if (hovered && hover?.body) cursor = 'move';

  return (
    <div className="canvas-wrap">
      <svg
        ref={svgRef}
        className="canvas"
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => finishDrag(false)}
        onPointerCancel={() => finishDrag(true)}
        onPointerLeave={() => !dragRef.current && setHover(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
      >
        <g transform={`translate(${viewport.x} ${viewport.y}) scale(${z})`}>
          {/* The drawing alone, kept apart from the affordances below so it can be exported. */}
          <g ref={drawingRef}>
            {page.components.map((c) => (
              <ComponentView key={c.id} c={c} hidden={hiddenFor(c)} />
            ))}
            {routed.map((r) => (
              <ConnectionView
                key={r.conn.id}
                r={r}
                hideLabel={editing?.kind === 'label' && editing.id === r.conn.id}
              />
            ))}
          </g>

          {hovered && <SideHighlights c={hovered} hover={hover!} zoom={z} />}
          {hovered?.type === 'table' && <TablePlus c={hovered} hover={hover!} zoom={z} />}

          {selectedComponent && !editing && <SelectionFrame c={selectedComponent} zoom={z} />}
          {selectedRoute && <ConnectionSelection r={selectedRoute} zoom={z} />}

          {drag?.kind === 'connect' && drag.moved && (
            <ConnectPreview
              from={drag.from}
              start={drag.start}
              current={drag.current}
              target={drag.target}
              byId={byId}
              zoom={z}
            />
          )}
          {drag?.kind === 'reconnect' && (
            <ReconnectPreview drag={drag} routed={routed} byId={byId} zoom={z} />
          )}
        </g>
      </svg>

      {page.components.length === 0 && !editing && (
        <div className="empty-hint">
          Double-click to add a {TYPE_LABEL[tool].toLowerCase()} · 1–4 picks the shape · drag from an edge to connect
        </div>
      )}

      {editing && renderEditor(editing)}

      {picker && <TypePicker left={picker.sx + 6} top={picker.sy + 6} onPick={(t) => pick(t)} />}

      {menuTarget && menu && (
        <ContextMenu
          key={`${menu.kind}:${menu.id}:${menu.sx}:${menu.sy}`}
          target={menuTarget}
          left={menu.sx}
          top={menu.sy}
          boundsW={svgRef.current?.clientWidth ?? 0}
          boundsH={svgRef.current?.clientHeight ?? 0}
          onEdit={menuEdit}
          onChangeType={menuChangeType}
          onReverse={menuReverse}
          onDelete={menuDelete}
        />
      )}

      <div className="toolbar" onPointerDown={(e) => e.stopPropagation()}>
        {!sidebarOpen && (
          <button type="button" className="tb-btn" onClick={onOpenSidebar} title="Show pages">
            <SidebarIcon />
          </button>
        )}
        {COMPONENT_TYPES.map((t, i) => (
          <button
            key={t}
            type="button"
            className={`tb-btn${tool === t ? ' active' : ''}`}
            onClick={() => chooseType(t)}
            title={`${TYPE_LABEL[t]} (${i + 1})`}
            aria-pressed={tool === t}
          >
            <TypeGlyph type={t} />
            <span className="key">{i + 1}</span>
          </button>
        ))}
        <span className="tb-sep" />
        <button
          type="button"
          className="tb-btn"
          onClick={() => appStore.getState().undo()}
          disabled={undoCount === 0}
          title="Undo (Ctrl+Z)"
        >
          Undo
        </button>
        <button
          type="button"
          className="tb-btn"
          onClick={resetZoom}
          title="Reset zoom"
        >
          {Math.round(z * 100)}%
        </button>
        <span className="tb-sep" />
        <button
          type="button"
          className="tb-btn"
          onClick={exportPng}
          disabled={page.components.length === 0 || exporting}
          title="Download the whole diagram as a high-resolution PNG"
        >
          <DownloadIcon />
          {exporting ? 'Exporting…' : 'Export PNG'}
        </button>
        <button
          type="button"
          className="tb-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </div>
  );

  /* ---------- Editor overlay for whatever is being edited ---------- */

  // A plain function, not a component: a component defined in here would be a new type on
  // every render, and React would remount the editor and lose what was typed.
  function renderEditor(t: EditTarget) {
    const key = editKey(t);
    const onCommit = (v: string) => commitEdit(t, v);
    const onCancel = () => setEditing(null);

    if (t.kind === 'label') {
      const r = routed.find((x) => x.conn.id === t.id);
      if (!r) return null;
      const label = r.conn.label ?? '';
      const w = Math.max(90, measureText(label, LABEL_FONT_SIZE) + 24);
      const box = labelBox(r.mid, label);
      const s = toScreen({ x: r.mid.x - w / 2, y: box.y, w, h: box.h });
      return (
        <TextEditor
          key={key}
          {...s}
          value={label}
          multiline={false}
          align="center"
          fontSize={LABEL_FONT_SIZE * z}
          lineHeight={box.h * z}
          backing
          onCommit={onCommit}
          onCancel={onCancel}
        />
      );
    }

    const c = byId.get(t.id);
    if (!c) return null;
    if (t.kind === 'text') {
      return (
        <TextEditor
          key={key}
          {...toScreen(rectOf(c))}
          value={t.initial ?? c.text}
          multiline
          align="center"
          fontSize={FONT_SIZE * z}
          lineHeight={LINE_HEIGHT * z}
          innerWidth={Math.max(20, textWrapWidth(c)) * z}
          onCommit={onCommit}
          onCancel={onCancel}
        />
      );
    }
    const rect = t.kind === 'title' ? titleRect(c) : cellRect(c, t.row, t.col);
    const value = t.kind === 'title' ? (t.initial ?? c.text) : (c.cells?.[t.row]?.[t.col] ?? '');
    return (
      <TextEditor
        key={key}
        {...toScreen({ x: rect.x + 1, y: rect.y + 1, w: rect.w - 2, h: rect.h - 2 })}
        value={value}
        multiline={false}
        align={t.kind === 'title' ? 'center' : 'left'}
        bold={t.kind === 'title' || t.row === 0}
        fontSize={FONT_SIZE * z}
        lineHeight={(rect.h - 2) * z}
        padding={(6 - 1) * z}
        backing
        onCommit={onCommit}
        onCancel={onCancel}
        onTab={(v, back) => tabEdit(t, v, back)}
      />
    );
  }
}

function editKey(t: EditTarget) {
  return t.kind === 'cell' ? `${t.kind}:${t.id}:${t.row}:${t.col}` : `${t.kind}:${t.id}`;
}

/* ---------- Affordances: grey, never part of the drawing ---------- */

const SIDES: Endpoint['side'][] = ['top', 'right', 'bottom', 'left'];

function polyPoints(pts: Point[]) {
  return pts.map((p) => `${p.x},${p.y}`).join(' ');
}

function SideHighlights({ c, hover, zoom }: { c: Component; hover: Hover; zoom: number }) {
  return (
    <g className="aff-in" style={{ pointerEvents: 'none' }}>
      {SIDES.map((side) => (
        <polyline
          key={side}
          points={polyPoints(sidePolyline(c, side))}
          fill="none"
          className={side === hover.side ? ACCENT : ACCENT_SOFT}
          strokeOpacity={side === hover.side ? 0.85 : 0.45}
          strokeWidth={5 / zoom}
          strokeLinecap="round"
        />
      ))}
      {hover.side && hover.fraction !== undefined && (
        <circle
          {...centre(endpointPoint(c, hover.side, hover.fraction))}
          r={4 / zoom}
          fill="#fff"
          className={ACCENT}
          strokeWidth={1.5 / zoom}
        />
      )}
    </g>
  );
}

function centre(p: Point) {
  return { cx: p.x, cy: p.y };
}

function TablePlus({ c, hover, zoom }: { c: Component; hover: Hover; zoom: number }) {
  const off = PLUS_OFFSET_PX / zoom;
  const r = PLUS_RADIUS_PX / zoom;
  const items: { kind: 'row' | 'col'; at: Point }[] = [];
  if (hover.right) items.push({ kind: 'col', at: { x: c.x + c.w + off, y: c.y + TABLE_TITLE_H + (c.h - TABLE_TITLE_H) / 2 } });
  if (hover.bottom) items.push({ kind: 'row', at: { x: c.x + c.w / 2, y: c.y + c.h + off } });
  return (
    <g className="aff-in">
      {items.map(({ kind, at }) => (
        <g key={kind} data-plus={kind} data-id={c.id} style={{ cursor: 'pointer' }}>
          <title>{kind === 'col' ? 'Add column' : 'Add row'}</title>
          <circle cx={at.x} cy={at.y} r={r} fill="#fff" className={ACCENT} strokeWidth={1.5 / zoom} />
          <path
            d={`M${at.x - r * 0.5},${at.y} H${at.x + r * 0.5} M${at.x},${at.y - r * 0.5} V${at.y + r * 0.5}`}
            className={ACCENT}
            strokeWidth={1.5 / zoom}
          />
        </g>
      ))}
    </g>
  );
}

function SelectionFrame({ c, zoom }: { c: Component; zoom: number }) {
  const pad = 4 / zoom;
  const size = 8 / zoom;
  const corners: { corner: Corner; x: number; y: number }[] = [
    { corner: 'nw', x: c.x, y: c.y },
    { corner: 'ne', x: c.x + c.w, y: c.y },
    { corner: 'sw', x: c.x, y: c.y + c.h },
    { corner: 'se', x: c.x + c.w, y: c.y + c.h },
  ];
  const cursors: Record<Corner, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' };
  return (
    <g className="aff-in">
      <rect
        x={c.x - pad}
        y={c.y - pad}
        width={c.w + pad * 2}
        height={c.h + pad * 2}
        fill="none"
        className={ACCENT}
        strokeWidth={1.5 / zoom}
        style={{ pointerEvents: 'none' }}
      />
      {corners.map(({ corner, x, y }) => (
        <rect
          key={corner}
          data-handle={corner}
          data-id={c.id}
          x={x - size / 2 + (corner.includes('w') ? -pad : pad)}
          y={y - size / 2 + (corner.includes('n') ? -pad : pad)}
          width={size}
          height={size}
          rx={2 / zoom}
          fill="#fff"
          className={ACCENT}
          strokeWidth={1 / zoom}
          style={{ cursor: cursors[corner] }}
        />
      ))}
    </g>
  );
}

function ConnectionSelection({ r, zoom }: { r: Routed; zoom: number }) {
  const first = r.points[0];
  const last = r.points[r.points.length - 1];
  return (
    <g className="aff-in">
      <path
        d={pathD(r.points)}
        fill="none"
        className={ACCENT_SOFT}
        strokeOpacity={0.4}
        strokeWidth={7 / zoom}
        strokeLinejoin="round"
        style={{ pointerEvents: 'none' }}
      />
      {(
        [
          ['from', first],
          ['to', last],
        ] as const
      ).map(([end, p]) => (
        <circle
          key={end}
          data-endpoint={end}
          data-id={r.conn.id}
          cx={p.x}
          cy={p.y}
          r={5 / zoom}
          fill="#fff"
          className={ACCENT}
          strokeWidth={1.5 / zoom}
          style={{ cursor: 'move' }}
        >
          <title>Drag to re-attach</title>
        </circle>
      ))}
    </g>
  );
}

function previewPath(start: Point, fromSide: Endpoint['side'], fromRect: Rect, end: Point, target: Target | null, byId: Map<string, Component>) {
  if (target) {
    const tc = byId.get(target.componentId);
    if (tc) {
      const p2 = endpointPoint(tc, target.side, target.fraction);
      return routeOrthogonal(start, fromSide, fromRect, p2, target.side, rectOf(tc));
    }
  }
  return routeOrthogonal(start, fromSide, fromRect, end, entrySideFor(start, end), { x: end.x, y: end.y, w: 0, h: 0 });
}

function TargetHighlight({ target, byId, zoom }: { target: Target; byId: Map<string, Component>; zoom: number }) {
  const tc = byId.get(target.componentId);
  if (!tc) return null;
  return (
    <polyline
      points={polyPoints(sidePolyline(tc, target.side))}
      fill="none"
      className={ACCENT}
      strokeOpacity={0.9}
      strokeWidth={4 / zoom}
      strokeLinecap="round"
    />
  );
}

function ConnectPreview(props: {
  from: Endpoint;
  start: Point;
  current: Point;
  target: Target | null;
  byId: Map<string, Component>;
  zoom: number;
}) {
  const { from, start, current, target, byId, zoom } = props;
  const src = byId.get(from.componentId);
  if (!src) return null;
  const pts = previewPath(start, from.side, rectOf(src), current, target, byId);
  return (
    <g style={{ pointerEvents: 'none' }}>
      {target && <TargetHighlight target={target} byId={byId} zoom={zoom} />}
      <path d={pathD(pts)} fill="none" className={ACCENT} strokeWidth={1.5 / zoom} strokeDasharray={`${5 / zoom} ${4 / zoom}`} />
      <polygon points={arrowHead(pts, 9 / Math.max(zoom, 0.5))} className="aff-fill" />
    </g>
  );
}

function ReconnectPreview({
  drag,
  routed,
  byId,
  zoom,
}: {
  drag: Extract<Drag, { kind: 'reconnect' }>;
  routed: Routed[];
  byId: Map<string, Component>;
  zoom: number;
}) {
  const r = routed.find((x) => x.conn.id === drag.connId);
  if (!r) return null;
  // Draw from the end that stays put towards the pointer.
  const fixed = drag.end === 'from' ? r.conn.to : r.conn.from;
  const fc = byId.get(fixed.componentId);
  if (!fc) return null;
  const start = endpointPoint(fc, fixed.side, fixed.fraction);
  const pts = previewPath(start, fixed.side, rectOf(fc), drag.current, drag.target, byId);
  return (
    <g style={{ pointerEvents: 'none' }}>
      {drag.target && <TargetHighlight target={drag.target} byId={byId} zoom={zoom} />}
      <path d={pathD(pts)} fill="none" className={ACCENT} strokeWidth={1.5 / zoom} strokeDasharray={`${5 / zoom} ${4 / zoom}`} />
    </g>
  );
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M13 9.5A5.5 5.5 0 1 1 6.5 3a4.5 4.5 0 0 0 6.5 6.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6 13 13M3 13l1.4-1.4M11.6 4.4 13 3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 13.5h11" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function SidebarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1.5" y="2.5" width="13" height="11" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <line x1="6" y1="2.5" x2="6" y2="13.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

