import { memo } from 'react';
import { FONT_FAMILY, LABEL_FONT_SIZE, STROKE } from '../model/constants';
import { arrowHead, pathD, type Routed } from './routes';

interface Props {
  r: Routed;
  hideLabel: boolean;
}

export const ConnectionView = memo(function ConnectionView({ r, hideLabel }: Props) {
  const { points, labelRect, conn } = r;
  return (
    <g>
      <path d={pathD(points)} fill="none" stroke="#000" strokeWidth={STROKE} strokeLinejoin="miter" />
      <polygon points={arrowHead(points)} fill="#000" stroke="#000" strokeWidth={1} strokeLinejoin="miter" />
      {labelRect && conn.label && !hideLabel && (
        <g style={{ pointerEvents: 'none', userSelect: 'none' }}>
          <rect x={labelRect.x} y={labelRect.y} width={labelRect.w} height={labelRect.h} fill="#fff" />
          <text
            x={labelRect.x + labelRect.w / 2}
            y={labelRect.y + labelRect.h / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily={FONT_FAMILY}
            fontSize={LABEL_FONT_SIZE}
            fill="#000"
          >
            {conn.label}
          </text>
        </g>
      )}
    </g>
  );
});
