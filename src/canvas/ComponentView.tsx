import { memo, type ReactNode, type SVGProps } from 'react';
import {
  FONT_FAMILY,
  FONT_SIZE,
  LINE_HEIGHT,
  STROKE,
  TABLE_INNER_STROKE,
} from '../model/constants';
import { cellRect, tableLayout } from '../model/geometry';
import type { Component } from '../model/types';
import { measureText, textWrapWidth, wrapText } from '../lib/text';

export type HiddenText = 'text' | 'title' | { row: number; col: number } | null;

interface Props {
  c: Component;
  /** Which piece of text an open editor is covering, so it is not drawn twice. */
  hidden: HiddenText;
}

const CELL_PAD = 6;

export function outlineElement(c: Component, props: SVGProps<SVGElement> = {}) {
  const common = { ...props } as Record<string, unknown>;
  switch (c.type) {
    case 'diamond': {
      const cx = c.x + c.w / 2;
      const cy = c.y + c.h / 2;
      const pts = `${cx},${c.y} ${c.x + c.w},${cy} ${cx},${c.y + c.h} ${c.x},${cy}`;
      return <polygon points={pts} {...common} />;
    }
    case 'ellipse':
      return <ellipse cx={c.x + c.w / 2} cy={c.y + c.h / 2} rx={c.w / 2} ry={c.h / 2} {...common} />;
    default:
      return <rect x={c.x} y={c.y} width={c.w} height={c.h} {...common} />;
  }
}

function truncate(text: string, width: number, weight: number): string {
  if (measureText(text, FONT_SIZE, weight) <= width) return text;
  let s = text;
  while (s.length > 0 && measureText(s + '…', FONT_SIZE, weight) > width) s = s.slice(0, -1);
  return s + '…';
}

function CenteredText({ c, text }: { c: Component; text: string }) {
  if (!text) return null;
  const lines = wrapText(text, textWrapWidth(c));
  const cx = c.x + c.w / 2;
  const top = c.y + c.h / 2 - (lines.length * LINE_HEIGHT) / 2;
  return (
    <text
      x={cx}
      textAnchor="middle"
      fontFamily={FONT_FAMILY}
      fontSize={FONT_SIZE}
      fill="#000"
      style={{ pointerEvents: 'none', userSelect: 'none' }}
    >
      {lines.map((line, i) => (
        <tspan key={i} x={cx} y={top + i * LINE_HEIGHT + LINE_HEIGHT / 2} dominantBaseline="central">
          {line}
        </tspan>
      ))}
    </text>
  );
}

function TableView({ c, hidden }: Props) {
  const l = tableLayout(c);
  const cells = c.cells ?? [];
  const textStyle = { pointerEvents: 'none' as const, userSelect: 'none' as const };
  const lines: ReactNode[] = [];
  const top = c.y + l.titleH;
  lines.push(
    <line key="title" x1={c.x} y1={top} x2={c.x + c.w} y2={top} stroke="#000" strokeWidth={TABLE_INNER_STROKE} />,
  );
  for (let r = 1; r < l.rows; r++) {
    const y = top + r * l.rowH;
    lines.push(
      <line key={`r${r}`} x1={c.x} y1={y} x2={c.x + c.w} y2={y} stroke="#000" strokeWidth={TABLE_INNER_STROKE} />,
    );
  }
  for (let k = 1; k < l.cols; k++) {
    const x = c.x + k * l.colW;
    lines.push(
      <line key={`c${k}`} x1={x} y1={top} x2={x} y2={c.y + c.h} stroke="#000" strokeWidth={TABLE_INNER_STROKE} />,
    );
  }

  return (
    <g>
      <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="#fff" stroke="#000" strokeWidth={STROKE} />
      {lines}
      {hidden !== 'title' && c.text && (
        <text
          x={c.x + c.w / 2}
          y={c.y + l.titleH / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily={FONT_FAMILY}
          fontSize={FONT_SIZE}
          fontWeight={600}
          style={textStyle}
        >
          {truncate(c.text, c.w - CELL_PAD * 2, 600)}
        </text>
      )}
      {cells.map((row, r) =>
        row.map((value, k) => {
          if (!value) return null;
          if (hidden && typeof hidden === 'object' && hidden.row === r && hidden.col === k) return null;
          const rect = cellRect(c, r, k);
          const weight = r === 0 ? 600 : 400;
          return (
            <text
              key={`${r}:${k}`}
              x={rect.x + CELL_PAD}
              y={rect.y + rect.h / 2}
              dominantBaseline="central"
              fontFamily={FONT_FAMILY}
              fontSize={FONT_SIZE}
              fontWeight={weight}
              style={textStyle}
            >
              {truncate(value, rect.w - CELL_PAD * 2, weight)}
            </text>
          );
        }),
      )}
    </g>
  );
}

export const ComponentView = memo(function ComponentView({ c, hidden }: Props) {
  if (c.type === 'table') return <TableView c={c} hidden={hidden} />;
  return (
    <g>
      {outlineElement(c, { fill: '#fff', stroke: '#000', strokeWidth: STROKE })}
      {hidden !== 'text' && <CenteredText c={c} text={c.text} />}
    </g>
  );
});
