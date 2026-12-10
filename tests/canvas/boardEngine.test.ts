import { describe, expect, it } from 'vitest';

import { renderBoardToPngBytes, renderBoardToSvgString } from '@/canvas/exportService';
import {
  applyResizeHandle,
  findNearestShapeAnchor,
  reorderStack,
  resolveConnectorEndpoints,
  simplifyFreehandPoints,
  snapCoord,
  translateObject,
} from '@/canvas/geometry';
import { BoardHistory } from '@/canvas/history';
import {
  CURRENT_BOARD_SCHEMA_VERSION,
  createEmptyBoardDocument,
  parseBoardDocument,
  serializeBoardDocument,
  type BoardObject,
} from '@/canvas/schema';

describe('Phase 4 Canvas Engine: Schema, Geometry, History & Export', () => {
  it('round-trips canonical v1 board documents across all object types and detects malformed or future versions', () => {
    const doc = createEmptyBoardDocument('System Architecture');
    const objects: BoardObject[] = [
      { id: 'r1', type: 'rect', x: 40, y: 40, width: 140, height: 70, text: 'Web UI', stroke: 'primary', fill: 'subtle', strokeWidth: 2.5 },
      { id: 'rr1', type: 'roundRect', x: 240, y: 40, width: 150, height: 70, text: 'IPC Bridge', stroke: 'accent', fill: 'accent', strokeWidth: 2.5 },
      { id: 'e1', type: 'ellipse', x: 460, y: 40, width: 120, height: 70, text: 'Rust Core', stroke: 'success', fill: 'surface', strokeWidth: 1.5 },
      { id: 'd1', type: 'diamond', x: 250, y: 180, width: 130, height: 80, text: 'Valid?', stroke: 'warning', fill: 'warning', strokeWidth: 2.5 },
      {
        id: 'a1',
        type: 'arrow',
        x1: 180,
        y1: 75,
        x2: 240,
        y2: 75,
        fromAnchor: { objectId: 'r1', port: 'right' },
        toAnchor: { objectId: 'rr1', port: 'left' },
        text: 'invoke',
        stroke: 'primary',
        strokeWidth: 2.5,
      },
      { id: 'l1', type: 'line', x1: 315, y1: 110, x2: 315, y2: 180, stroke: 'muted', strokeWidth: 1.5 },
      { id: 't1', type: 'text', x: 40, y: 200, width: 160, height: 36, text: 'Notes <v1>', fontSize: 'md', stroke: 'primary' },
      { id: 'f1', type: 'freehand', points: [[20, 280], [60, 290], [110, 275]], stroke: 'primary', strokeWidth: 2.5 },
    ];
    doc.objects = objects;

    const json = serializeBoardDocument(doc);
    const parsed = parseBoardDocument(json);
    expect(parsed.corruptError).toBeNull();
    expect(parsed.versionError).toBeNull();
    expect(parsed.doc?.schemaVersion).toBe(CURRENT_BOARD_SCHEMA_VERSION);
    expect(parsed.doc?.objects).toHaveLength(8);

    const corrupt = parseBoardDocument('{ broken json ');
    expect(corrupt.doc).toBeNull();
    expect(corrupt.corruptError).toMatch(/Invalid JSON/);

    const future = parseBoardDocument(
      JSON.stringify({ format: 'matter-board', schemaVersion: 99, title: 'Future', objects: [] }),
    );
    expect(future.doc).toBeNull();
    expect(future.versionError).toMatch(/newer than supported version 1/);
  });

  it('supports connector anchor attachment, moving, resizing, grid snap, freehand simplification, and stacking order', () => {
    const boxA: BoardObject = {
      id: 'a',
      type: 'rect',
      x: 40,
      y: 40,
      width: 100,
      height: 60,
      stroke: 'primary',
      fill: 'subtle',
      strokeWidth: 2.5,
    };
    const boxB: BoardObject = {
      id: 'b',
      type: 'roundRect',
      x: 240,
      y: 40,
      width: 100,
      height: 60,
      stroke: 'primary',
      fill: 'subtle',
      strokeWidth: 2.5,
    };
    const arrow: BoardObject = {
      id: 'c1',
      type: 'arrow',
      x1: 140,
      y1: 70,
      x2: 240,
      y2: 70,
      fromAnchor: { objectId: 'a', port: 'right' },
      toAnchor: { objectId: 'b', port: 'left' },
      stroke: 'primary',
      strokeWidth: 2.5,
    };

    const anchor = findNearestShapeAnchor([boxA, boxB], { x: 142, y: 72 }, 24);
    expect(anchor?.binding).toEqual({ objectId: 'a', port: 'right' });

    // Move boxB down and verify arrow endpoint tracks shape B automatically
    const movedB = translateObject(boxB, 0, 80);
    const byId = new Map<string, BoardObject>([
      ['a', boxA],
      ['b', movedB],
      ['c1', arrow],
    ]);
    const resolved = resolveConnectorEndpoints(arrow, byId);
    expect(resolved).toEqual({ x1: 140, y1: 70, x2: 240, y2: 150 });

    const resized = applyResizeHandle({ x: 40, y: 40, width: 100, height: 60 }, 'se', 40, 20, 16);
    expect(resized).toEqual({ x: 40, y: 40, width: 140, height: 80 });
    expect(snapCoord(53, 20, true)).toBe(60);

    const simplified = simplifyFreehandPoints([
      [0, 0],
      [10, 0.1],
      [20, 0],
      [30, 15],
    ]);
    expect(simplified.length).toBeLessThan(4);

    const reordered = reorderStack([boxA, boxB, arrow], ['a'], 'front');
    expect(reordered.map((o) => o.id)).toEqual(['b', 'c1', 'a']);
  });

  it('tracks undo/redo history and clears dirty state when undone back to saved snapshot', () => {
    const initial: BoardObject[] = [];
    const history = new BoardHistory(initial);

    const step1: BoardObject[] = [
      { id: 'r1', type: 'rect', x: 10, y: 10, width: 80, height: 50, stroke: 'primary', fill: 'subtle', strokeWidth: 2.5 },
    ];
    history.commit(initial);
    expect(history.isDirty(step1)).toBe(true);
    expect(history.canUndo()).toBe(true);

    const undone = history.undo(step1);
    expect(undone).toEqual([]);
    expect(history.isDirty(undone!)).toBe(false);
    expect(history.canRedo()).toBe(true);

    const redone = history.redo(undone!);
    expect(redone).toEqual(step1);
  });

  it('exports valid SVG (solid/transparent, light/dark, escaped XML) and PNG signature bytes', async () => {
    const doc = createEmptyBoardDocument('Auth & Sync <v1>');
    doc.objects.push(
      { id: 'r1', type: 'rect', x: 40, y: 40, width: 140, height: 60, text: 'Client & UI', stroke: 'primary', fill: 'subtle', strokeWidth: 2.5 },
      { id: 'r2', type: 'diamond', x: 260, y: 40, width: 120, height: 70, text: 'Auth', stroke: 'accent', fill: 'accent', strokeWidth: 2.5 },
      { id: 'a1', type: 'arrow', x1: 180, y1: 70, x2: 260, y2: 75, stroke: 'primary', strokeWidth: 2.5 },
    );

    const svgSolidDark = renderBoardToSvgString(doc, { theme: 'dark', background: 'solid' });
    expect(svgSolidDark).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svgSolidDark).toContain('Client &amp; UI');
    expect(svgSolidDark).toContain('<marker id="matter-arrow-1"');
    expect(svgSolidDark).toContain('fill="#141417"');

    const svgTransparentLight = renderBoardToSvgString(doc, { theme: 'light', background: 'transparent' });
    expect(svgTransparentLight).not.toContain('fill="#ffffff" width=');

    const pngBytes = await renderBoardToPngBytes(doc, { theme: 'dark', background: 'solid' });
    expect(pngBytes[0]).toBe(0x89);
    expect(pngBytes[1]).toBe(0x50);
    expect(pngBytes[2]).toBe(0x4e);
    expect(pngBytes[3]).toBe(0x47);
  });
});
