import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { FONT_FAMILY } from '../model/constants';

export type EditTarget =
  | { kind: 'text'; id: string; initial?: string }
  | { kind: 'title'; id: string; initial?: string }
  | { kind: 'cell'; id: string; row: number; col: number }
  | { kind: 'label'; id: string };

interface Props {
  /** Screen rectangle the editor covers, relative to the canvas. */
  left: number;
  top: number;
  width: number;
  height: number;
  value: string;
  multiline: boolean;
  align: 'left' | 'center';
  fontSize: number;
  lineHeight: number;
  bold?: boolean;
  /** Text width for a multiline editor; it is centred in the rectangle. */
  innerWidth?: number;
  padding?: number;
  backing?: boolean;
  onCommit(value: string): void;
  onCancel(): void;
  /** When set, Tab hands the value over instead of committing and closing. */
  onTab?(value: string, back: boolean): void;
}

/**
 * Enter commits, Shift+Enter adds a line in a shape, Escape cancels, clicking away commits.
 * Exactly one of commit, cancel or tab ever fires.
 */
export function TextEditor(props: Props) {
  const [value, setValue] = useState(props.value);
  const done = useRef(false);
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);

  const autosize = () => {
    const el = ref.current;
    if (!el || !props.multiline) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const end = el.value.length;
    el.setSelectionRange(end, end);
    autosize();
    // Focus once, on mount.
  }, []);

  useLayoutEffect(autosize, [value, props.fontSize, props.innerWidth]);

  const finish = (how: 'commit' | 'cancel') => {
    if (done.current) return;
    done.current = true;
    if (how === 'commit') props.onCommit(value);
    else props.onCancel();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      finish('cancel');
    } else if (e.key === 'Enter' && !(props.multiline && e.shiftKey) && !e.nativeEvent.isComposing) {
      e.preventDefault();
      finish('commit');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      if (props.onTab) {
        if (done.current) return;
        done.current = true;
        props.onTab(value, e.shiftKey);
      } else finish('commit');
    }
  };

  const text: CSSProperties = {
    fontFamily: FONT_FAMILY,
    fontSize: props.fontSize,
    lineHeight: `${props.lineHeight}px`,
    fontWeight: props.bold ? 600 : 400,
    textAlign: props.align,
    color: 'var(--ink)',
    background: props.backing ? 'var(--paper)' : 'transparent',
    border: 'none',
    outline: 'none',
    margin: 0,
    padding: props.multiline ? 0 : `0 ${props.padding ?? 0}px`,
    resize: 'none',
    overflow: 'hidden',
    boxSizing: 'border-box',
  };

  const box: CSSProperties = {
    position: 'absolute',
    left: props.left,
    top: props.top,
    width: props.width,
    height: props.height,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  };

  return (
    <div style={box} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {props.multiline ? (
        <textarea
          ref={ref}
          rows={1}
          value={value}
          spellCheck={false}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => finish('commit')}
          style={{ ...text, width: props.innerWidth ?? props.width, display: 'block' }}
        />
      ) : (
        <input
          ref={ref}
          value={value}
          spellCheck={false}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => finish('commit')}
          style={{ ...text, width: '100%', height: '100%' }}
        />
      )}
    </div>
  );
}
