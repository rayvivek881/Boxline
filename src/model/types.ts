export type ComponentType = 'box' | 'diamond' | 'ellipse' | 'table';

export const COMPONENT_TYPES: readonly ComponentType[] = ['box', 'diamond', 'ellipse', 'table'];

export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Component {
  id: string;
  type: ComponentType;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Centred text for the three shapes; the title-bar text for a table. */
  text: string;
  /** Only for tables: rows of cell strings. The first row holds the column headers. */
  cells?: string[][];
}

/**
 * Where a connection meets a component. Not a coordinate: a side plus how far along it,
 * so the point follows the component through every move and resize.
 */
export interface Endpoint {
  componentId: string;
  side: Side;
  /** 0..1 along the side: left-to-right for top/bottom, top-to-bottom for left/right. */
  fraction: number;
}

export interface Connection {
  id: string;
  from: Endpoint;
  to: Endpoint;
  label?: string;
}

export interface Page {
  name: string;
  components: Component[];
  connections: Connection[];
}

export interface PageMeta {
  id: string;
  name: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
