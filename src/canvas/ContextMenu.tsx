import { useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import { COMPONENT_TYPES, type ComponentType } from '../model/types';
import { TYPE_LABEL, TypeGlyph } from './TypePicker';

export type MenuTarget =
  | { kind: 'component'; id: string; type: ComponentType; arrows: number }
  | { kind: 'connection'; id: string; hasLabel: boolean };

interface Props {
  target: MenuTarget;
  /** Where the right-click happened, relative to the canvas. */
  left: number;
  top: number;
  /** Canvas size, to keep the menu on screen. */
  boundsW: number;
  boundsH: number;
  onEdit(): void;
  onChangeType(type: ComponentType): void;
  onReverse(): void;
  onDelete(): void;
}

/**
 * Right-click menu for a component or an arrow. Keys work while it is open (handled by the
 * canvas): 1–4 change the type, ⌫/Delete deletes, Enter edits, Esc closes.
 */
export function ContextMenu(props: Props) {
  const { target } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: props.left, top: props.top });

  // Open towards the free side when the click was near the right or bottom edge.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = props.left + 2;
    let top = props.top + 2;
    if (left + w > props.boundsW - 8) left = Math.max(8, props.left - w - 2);
    if (top + h > props.boundsH - 8) top = Math.max(8, props.boundsH - h - 8);
    setPos({ left, top });
  }, [props.left, props.top, props.boundsW, props.boundsH]);

  const stop = (e: SyntheticEvent) => e.stopPropagation();

  return (
    <div
      ref={ref}
      className="ctx-menu"
      style={pos}
      role="menu"
      aria-label={target.kind === 'component' ? 'Component actions' : 'Arrow actions'}
      onPointerDown={stop}
      onDoubleClick={stop}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {target.kind === 'component' ? (
        <>
          <button type="button" role="menuitem" className="ctx-item" onClick={props.onEdit}>
            <span>{target.type === 'table' ? 'Edit title' : 'Edit text'}</span>
            <kbd>↵</kbd>
          </button>
          <div className="ctx-label">Change to</div>
          <div className="ctx-types" role="group" aria-label="Change type">
            {COMPONENT_TYPES.map((t, i) => (
              <button
                key={t}
                type="button"
                role="menuitemradio"
                aria-checked={t === target.type}
                className={`ctx-type${t === target.type ? ' current' : ''}`}
                title={`${TYPE_LABEL[t]} (${i + 1})`}
                onClick={() => props.onChangeType(t)}
              >
                <TypeGlyph type={t} />
                <span className="key">{i + 1}</span>
              </button>
            ))}
          </div>
          <div className="ctx-sep" />
          <button type="button" role="menuitem" className="ctx-item danger" onClick={props.onDelete}>
            <span>
              Delete
              {target.arrows > 0 && (
                <span className="ctx-sub">
                  {' '}
                  and {target.arrows} arrow{target.arrows === 1 ? '' : 's'}
                </span>
              )}
            </span>
            <kbd>⌫</kbd>
          </button>
        </>
      ) : (
        <>
          <button type="button" role="menuitem" className="ctx-item" onClick={props.onEdit}>
            <span>{target.hasLabel ? 'Edit label' : 'Add label'}</span>
            <kbd>↵</kbd>
          </button>
          <button type="button" role="menuitem" className="ctx-item" onClick={props.onReverse}>
            <span>Reverse direction</span>
          </button>
          <div className="ctx-sep" />
          <button type="button" role="menuitem" className="ctx-item danger" onClick={props.onDelete}>
            <span>Delete arrow</span>
            <kbd>⌫</kbd>
          </button>
        </>
      )}
    </div>
  );
}
