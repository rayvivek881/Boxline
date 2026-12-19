import type { ComponentType } from '../model/types';
import { COMPONENT_TYPES } from '../model/types';

export const TYPE_LABEL: Record<ComponentType, string> = {
  box: 'Box',
  diamond: 'Diamond',
  ellipse: 'Ellipse',
  table: 'Table',
};

export function TypeGlyph({ type, size = 16 }: { type: ComponentType; size?: number }) {
  const s = size;
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 };
  return (
    <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden="true">
      {type === 'box' && <rect x="1.5" y="3.5" width="13" height="9" {...common} />}
      {type === 'diamond' && <polygon points="8,1.5 14.5,8 8,14.5 1.5,8" {...common} />}
      {type === 'ellipse' && <ellipse cx="8" cy="8" rx="6.5" ry="4.5" {...common} />}
      {type === 'table' && (
        <g {...common}>
          <rect x="1.5" y="2.5" width="13" height="11" />
          <line x1="1.5" y1="5.5" x2="14.5" y2="5.5" strokeWidth={1} />
          <line x1="1.5" y1="9.5" x2="14.5" y2="9.5" strokeWidth={1} />
          <line x1="8" y1="5.5" x2="8" y2="13.5" strokeWidth={1} />
        </g>
      )}
    </svg>
  );
}

interface Props {
  left: number;
  top: number;
  onPick(type: ComponentType): void;
}

/** Opens where an arrow was dropped on blank canvas. Keys 1–4 are handled by the canvas. */
export function TypePicker({ left, top, onPick }: Props) {
  return (
    <div
      className="picker"
      style={{ left, top }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      role="menu"
      aria-label="New component type"
    >
      {COMPONENT_TYPES.map((t, i) => (
        <button key={t} type="button" role="menuitem" onClick={() => onPick(t)} title={`${TYPE_LABEL[t]} (${i + 1})`}>
          <TypeGlyph type={t} />
          <span className="key">{i + 1}</span>
        </button>
      ))}
    </div>
  );
}
