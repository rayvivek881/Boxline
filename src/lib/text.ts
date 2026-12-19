import { FONT_FAMILY, FONT_SIZE, LINE_HEIGHT } from '../model/constants';
import type { Component } from '../model/types';

let ctx: CanvasRenderingContext2D | null | undefined;

/** Text width in pixels at the given size, measured with the same font the SVG uses. */
export function measureText(text: string, size = FONT_SIZE, weight = 400): number {
  if (ctx === undefined) {
    ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  }
  if (!ctx) return text.length * size * 0.55;
  ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
  return ctx.measureText(text).width;
}

/** Break text into lines no wider than maxWidth. Explicit newlines are kept. */
export function wrapText(text: string, maxWidth: number, size = FONT_SIZE, weight = 400): string[] {
  const out: string[] = [];
  const width = Math.max(10, maxWidth);
  const fits = (s: string) => measureText(s, size, weight) <= width;
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) out.push(line);
      if (fits(word)) {
        line = word;
        continue;
      }
      // A single word wider than the line: break it by characters.
      let chunk = '';
      for (const ch of word) {
        if (chunk && !fits(chunk + ch)) {
          out.push(chunk);
          chunk = ch;
        } else chunk += ch;
      }
      line = chunk;
    }
    out.push(line);
  }
  return out;
}

/** The share of a shape's width and height that text may use. */
function textAreaFactor(c: Component): { fw: number; fh: number } {
  switch (c.type) {
    case 'diamond':
      return { fw: 0.55, fh: 0.55 };
    case 'ellipse':
      return { fw: 0.75, fh: 0.75 };
    default:
      return { fw: 1, fh: 1 };
  }
}

export const TEXT_PAD = 8;

export function textWrapWidth(c: Component): number {
  return c.w * textAreaFactor(c).fw - TEXT_PAD * 2;
}

/** Height the shape needs so its wrapped text fits; never shrinks it. */
export function fittedHeight(c: Component, text: string): number {
  if (c.type === 'table') return c.h;
  const lines = wrapText(text, textWrapWidth(c)).length;
  const needed = (lines * LINE_HEIGHT + TEXT_PAD * 2) / textAreaFactor(c).fh;
  return Math.max(c.h, Math.ceil(needed));
}
