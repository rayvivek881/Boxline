import type { Rect } from '../model/types';

/** Pixels per diagram unit in the exported PNG. 3× keeps lines and text sharp when zoomed or printed. */
export const EXPORT_SCALE = 3;
const EXPORT_PADDING = 40;
/** Browsers refuse canvases much bigger than this on a side. */
const MAX_CANVAS_SIDE = 16000;
const MAX_CANVAS_AREA = 200_000_000;

/** The theme's drawing colours at the moment of export. */
export interface ExportColors {
  ink: string;
  paper: string;
}

/**
 * Render the whole diagram, not just what is on screen, to a PNG and download it.
 * `drawing` is the live <g> holding only the components and arrows (no selection or hover
 * affordances); it is cloned, so the page is not touched.
 */
export async function exportDiagramPng(
  drawing: SVGGElement,
  bounds: Rect,
  fileName: string,
  colors: ExportColors = { ink: '#000', paper: '#fff' },
): Promise<void> {
  const x = bounds.x - EXPORT_PADDING;
  const y = bounds.y - EXPORT_PADDING;
  const w = Math.ceil(bounds.w + EXPORT_PADDING * 2);
  const h = Math.ceil(bounds.h + EXPORT_PADDING * 2);

  let scale = EXPORT_SCALE;
  scale = Math.min(scale, MAX_CANVAS_SIDE / w, MAX_CANVAS_SIDE / h, Math.sqrt(MAX_CANVAS_AREA / (w * h)));

  const svg = svgDocument(drawing, x, y, w, h, colors);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available in this browser.');
    ctx.fillStyle = colors.paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('The browser could not encode the image.');
    download(blob, fileName);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * A standalone SVG document of the drawing, cropped to the given box. The page's theme
 * stylesheet does not reach an SVG drawn as an image, so the same ink/paper mapping is
 * written into the document with fixed colours.
 */
export function svgDocument(
  drawing: SVGGElement,
  x: number,
  y: number,
  w: number,
  h: number,
  colors: ExportColors = { ink: '#000', paper: '#fff' },
): string {
  const clone = drawing.cloneNode(true) as SVGGElement;
  clone.removeAttribute('transform');
  const body = new XMLSerializer().serializeToString(clone);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">` +
    `<style>[stroke="#000"]{stroke:${colors.ink}}[fill="#000"],text:not([fill]){fill:${colors.ink}}` +
    `[fill="#fff"]{fill:${colors.paper}}</style>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${colors.paper}" style="fill:${colors.paper}"/>` +
    body +
    `</svg>`
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The diagram could not be rendered to an image.'));
    img.src = src;
  });
}

function download(blob: Blob, fileName: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** A safe file name from a page name. */
export function exportFileName(pageName: string): string {
  const base = pageName.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'diagram';
  return `${base}.png`;
}
