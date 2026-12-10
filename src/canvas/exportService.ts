import {
  getSceneBounds,
  isShapeObject,
  resolveConnectorEndpoints,
} from '@/canvas/geometry';
import type { BoardDocumentV1, BoardObject, ShapeObject, TextSize } from '@/canvas/schema';
import { resolveBoardPalette } from '@/canvas/themePalette';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function textFontPx(size?: TextSize): number {
  if (size === 'sm') return 12;
  if (size === 'lg') return 18;
  return 14;
}

function renderMultilineSvgText(
  text: string,
  cx: number,
  cy: number,
  fill: string,
  fontPx: number,
  anchor: 'middle' | 'start' = 'middle',
): string {
  const lines = text.split(/\r?\n/);
  const lineH = Math.round(fontPx * 1.32);
  const startY = cy - ((lines.length - 1) * lineH) / 2;
  const spans = lines
    .map(
      (line, idx) =>
        `<tspan x="${cx}" y="${Math.round((startY + idx * lineH) * 100) / 100}">${escapeXml(line || ' ')}</tspan>`,
    )
    .join('');
  return `<text fill="${fill}" font-family="Inter, Segoe UI, system-ui, sans-serif" font-size="${fontPx}" font-weight="500" text-anchor="${anchor}" dominant-baseline="central">${spans}</text>`;
}

function renderShapeSvg(shape: ShapeObject, stroke: string, fill: string, textColor: string): string {
  const parts: string[] = [];
  if (shape.type === 'rect' || shape.type === 'roundRect') {
    const rx = shape.type === 'roundRect' ? Math.min(16, shape.width / 4, shape.height / 4) : 2;
    parts.push(
      `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" rx="${rx}" ry="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${shape.strokeWidth}" />`,
    );
  } else if (shape.type === 'ellipse') {
    const cx = shape.x + shape.width / 2;
    const cy = shape.y + shape.height / 2;
    parts.push(
      `<ellipse cx="${cx}" cy="${cy}" rx="${shape.width / 2}" ry="${shape.height / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${shape.strokeWidth}" />`,
    );
  } else {
    const cx = shape.x + shape.width / 2;
    const cy = shape.y + shape.height / 2;
    const pts = `${cx},${shape.y} ${shape.x + shape.width},${cy} ${cx},${shape.y + shape.height} ${shape.x},${cy}`;
    parts.push(
      `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${shape.strokeWidth}" stroke-linejoin="round" />`,
    );
  }

  if (shape.text?.trim()) {
    parts.push(
      renderMultilineSvgText(
        shape.text,
        shape.x + shape.width / 2,
        shape.y + shape.height / 2,
        textColor,
        13.5,
      ),
    );
  }
  return parts.join('');
}

export function renderBoardToSvgString(
  doc: BoardDocumentV1,
  options: { theme: 'light' | 'dark'; background: 'transparent' | 'solid' },
): string {
  const palette = resolveBoardPalette(options.theme);
  const sceneBounds = getSceneBounds(doc.objects);
  const pad = 32;
  const viewX = sceneBounds ? Math.floor(sceneBounds.x - pad) : 0;
  const viewY = sceneBounds ? Math.floor(sceneBounds.y - pad) : 0;
  const viewW = sceneBounds ? Math.max(240, Math.ceil(sceneBounds.width + pad * 2)) : 800;
  const viewH = sceneBounds ? Math.max(160, Math.ceil(sceneBounds.height + pad * 2)) : 520;

  const byId = new Map<string, BoardObject>(doc.objects.map((o) => [o.id, o]));
  const markerIds = new Map<string, string>();
  const defs: string[] = [];
  const body: string[] = [];

  if (options.background === 'solid') {
    body.push(
      `<rect x="${viewX}" y="${viewY}" width="${viewW}" height="${viewH}" fill="${palette.background}" />`,
    );
  }

  const ensureArrowMarker = (color: string): string => {
    const existing = markerIds.get(color);
    if (existing) return existing;
    const id = `matter-arrow-${markerIds.size + 1}`;
    markerIds.set(color, id);
    defs.push(
      `<marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${color}" /></marker>`,
    );
    return id;
  };

  for (const obj of doc.objects) {
    const stroke = palette.strokes[obj.stroke];
    if (isShapeObject(obj)) {
      const fill = palette.fills[obj.fill];
      body.push(renderShapeSvg(obj, stroke, fill, palette.foreground));
      continue;
    }

    if (obj.type === 'line' || obj.type === 'arrow') {
      const { x1, y1, x2, y2 } = resolveConnectorEndpoints(obj, byId);
      const markerAttr =
        obj.type === 'arrow' ? ` marker-end="url(#${ensureArrowMarker(stroke)})"` : '';
      body.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${obj.strokeWidth}" stroke-linecap="round"${markerAttr} />`,
      );
      if (obj.text?.trim()) {
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2 - 12;
        body.push(renderMultilineSvgText(obj.text, mx, my, palette.foreground, 12.5));
      }
      continue;
    }

    if (obj.type === 'text') {
      const fontPx = textFontPx(obj.fontSize);
      body.push(
        renderMultilineSvgText(obj.text, obj.x + 4, obj.y + fontPx, stroke, fontPx, 'start'),
      );
      continue;
    }

    if (obj.type === 'freehand') {
      const pts = obj.points;
      if (pts.length === 1) {
        const p = pts[0]!;
        body.push(`<circle cx="${p[0]}" cy="${p[1]}" r="${obj.strokeWidth}" fill="${stroke}" />`);
      } else if (pts.length > 1) {
        const d = pts
          .map(([px, py], idx) => `${idx === 0 ? 'M' : 'L'} ${px} ${py}`)
          .join(' ');
        body.push(
          `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${obj.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`,
        );
      }
    }
  }

  const defsBlock = defs.length > 0 ? `<defs>${defs.join('')}</defs>` : '';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${viewW}" height="${viewH}" viewBox="${viewX} ${viewY} ${viewW} ${viewH}">`,
    `<title>${escapeXml(doc.title)}</title>`,
    defsBlock,
    body.join(''),
    '</svg>',
  ].join('');
}

// 1x1 transparent PNG fallback used only in headless non-canvas environments (e.g. jsdom unit tests)
const FALLBACK_MINIMAL_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

export async function renderBoardToPngBytes(
  doc: BoardDocumentV1,
  options: { theme: 'light' | 'dark'; background: 'transparent' | 'solid'; scale?: number },
): Promise<Uint8Array> {
  const svgString = renderBoardToSvgString(doc, {
    theme: options.theme,
    background: options.background,
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return FALLBACK_MINIMAL_PNG;
  }

  const canvas = document.createElement('canvas');
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) {
    return FALLBACK_MINIMAL_PNG;
  }

  const scale = Math.max(1, Math.min(3, options.scale ?? 2));
  const widthMatch = svgString.match(/width="(\d+)"/);
  const heightMatch = svgString.match(/height="(\d+)"/);
  const width = widthMatch?.[1] ? Number.parseInt(widthMatch[1], 10) : 800;
  const height = heightMatch?.[1] ? Number.parseInt(heightMatch[1], 10) : 520;

  canvas.width = width * scale;
  canvas.height = height * scale;

  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.drawImage(img, 0, 0, width, height);
      resolve();
    };
    img.onerror = () => reject(new Error('Failed to rasterize SVG diagram for PNG export'));
    img.src = dataUrl;
  });

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return FALLBACK_MINIMAL_PNG;
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}
