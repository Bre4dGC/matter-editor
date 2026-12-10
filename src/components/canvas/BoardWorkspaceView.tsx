import { Popover } from '@base-ui/react/popover';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpRight,
  ArrowUpToLine,
  Circle,
  Copy,
  Diamond,
  Download,
  FileCode2,
  Grid,
  Hand,
  Image as ImageIcon,
  Magnet,
  Maximize2,
  Minus,
  MousePointer2,
  Pencil,
  RectangleHorizontal,
  Redo2,
  Save,
  Shapes,
  Square,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, LayoutGroup, m } from 'motion/react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { boardController } from '@/canvas/boardController';
import {
  applyResizeHandle,
  findNearestShapeAnchor,
  getObjectBounds,
  getShapeAnchorPoint,
  hitTestScene,
  isShapeObject,
  rectIntersects,
  resolveConnectorEndpoints,
  simplifyFreehandPoints,
  snapCoord,
  translateObject,
  type BoundingBox,
  type Point,
  type ResizeHandle,
} from '@/canvas/geometry';
import {
  createBoardObjectId,
  type AnchorBinding,
  type BoardObject,
  type BoardTool,
  type FillTone,
  type StrokeTone,
  type StrokeWidth,
  type TextSize,
} from '@/canvas/schema';
import { resolveBoardPalette } from '@/canvas/themePalette';
import { Collapse, CountBadge, EmptyArt, SegmentedControl, SpringButton, SpringIconButton } from '@/components/ui/Expressive';
import { editorController } from '@/editor/editorController';
import { useMotionPreferences } from '@/motion';
import { useSettingsStore } from '@/store/useSettingsStore';

const TOOL_BUTTONS: Array<{ id: BoardTool; label: string; key: string; icon: typeof MousePointer2 }> = [
  { id: 'select', label: 'Select', key: 'V', icon: MousePointer2 },
  { id: 'pan', label: 'Pan', key: 'H', icon: Hand },
  { id: 'rect', label: 'Rectangle', key: 'R', icon: Square },
  { id: 'roundRect', label: 'Rounded Rectangle', key: 'U', icon: RectangleHorizontal },
  { id: 'ellipse', label: 'Ellipse', key: 'O', icon: Circle },
  { id: 'diamond', label: 'Diamond', key: 'D', icon: Diamond },
  { id: 'line', label: 'Line', key: 'L', icon: Minus },
  { id: 'arrow', label: 'Arrow Connector', key: 'A', icon: ArrowUpRight },
  { id: 'text', label: 'Text', key: 'T', icon: Type },
  { id: 'freehand', label: 'Freehand', key: 'P', icon: Pencil },
];

const STROKE_TONES: Array<{ id: StrokeTone; label: string }> = [
  { id: 'primary', label: 'Primary stroke' },
  { id: 'muted', label: 'Muted stroke' },
  { id: 'accent', label: 'Accent stroke' },
  { id: 'success', label: 'Success stroke' },
  { id: 'warning', label: 'Warning stroke' },
  { id: 'error', label: 'Error stroke' },
];

const FILL_TONES: Array<{ id: FillTone; label: string }> = [
  { id: 'none', label: 'Transparent fill' },
  { id: 'surface', label: 'Surface fill' },
  { id: 'subtle', label: 'Subtle fill' },
  { id: 'emphasis', label: 'Emphasis fill' },
  { id: 'accent', label: 'Accent fill' },
];

type ActiveGesture =
  | { kind: 'pan'; startScreen: Point; origPan: Point }
  | { kind: 'drawShape'; tool: 'rect' | 'roundRect' | 'ellipse' | 'diamond'; start: Point; current: Point; moved: boolean }
  | { kind: 'drawConnector'; tool: 'line' | 'arrow'; start: Point; current: Point; fromAnchor?: AnchorBinding; toAnchor?: AnchorBinding; moved: boolean }
  | { kind: 'drawFreehand'; points: Array<[number, number]>; moved: boolean }
  | { kind: 'move'; startWorld: Point; origObjects: BoardObject[]; moved: boolean }
  | { kind: 'resize'; objectId: string; handle: ResizeHandle; startWorld: Point; origBounds: BoundingBox; origObjects: BoardObject[]; moved: boolean }
  | { kind: 'moveEndpoint'; objectId: string; end: 'start' | 'end'; current: Point; anchor?: AnchorBinding; origObjects: BoardObject[]; moved: boolean }
  | { kind: 'marquee'; start: Point; current: Point; moved: boolean };

function clientToWorld(svgEl: SVGSVGElement, clientX: number, clientY: number, panX: number, panY: number, zoom: number): Point {
  const rect = svgEl.getBoundingClientRect();
  return {
    x: (clientX - rect.left - panX) / zoom,
    y: (clientY - rect.top - panY) / zoom,
  };
}

function renderSvgTextLines(
  text: string,
  cx: number,
  cy: number,
  fill: string,
  fontPx: number,
  anchor: 'middle' | 'start' = 'middle',
) {
  const lines = text.split(/\r?\n/);
  const lineH = Math.round(fontPx * 1.32);
  const startY = cy - ((lines.length - 1) * lineH) / 2;
  return (
    <text
      fill={fill}
      fontFamily="Inter, Segoe UI, system-ui, sans-serif"
      fontSize={fontPx}
      fontWeight={500}
      textAnchor={anchor}
      dominantBaseline="central"
      className="select-none pointer-events-none"
    >
      {lines.map((line, i) => (
        <tspan key={i} x={cx} y={startY + i * lineH}>
          {line || ' '}
        </tspan>
      ))}
    </text>
  );
}

export function BoardWorkspaceView({ docId }: { docId: string }) {
  const record = useSyncExternalStore(
    (cb) => boardController.registry.subscribeDoc(docId, cb),
    () => boardController.registry.get(docId),
    () => boardController.registry.get(docId),
  );
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const accent = useSettingsStore((s) => s.settings.accent);
  const palette = useMemo(() => {
    void accent;
    return resolveBoardPalette(resolvedTheme);
  }, [resolvedTheme, accent]);
  const { isFull, isOff, transitions } = useMotionPreferences();

  const svgRef = useRef<SVGSVGElement>(null);
  const gestureRef = useRef<ActiveGesture | null>(null);
  const spaceDownRef = useRef(false);

  const [gestureTick, setGestureTick] = useState(0);
  const [liveObjects, setLiveObjects] = useState<BoardObject[] | null>(null);
  const [livePan, setLivePan] = useState<Point | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    setEditingTextId(null);
    gestureRef.current = null;
    setLiveObjects(null);
    setLivePan(null);
  }, [docId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDownRef.current = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDownRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  if (!record) return null;

  if (record.corruptError || record.versionError || !record.doc) {
    const message = record.versionError ?? record.corruptError ?? 'Unable to open diagram board.';
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-4 bg-[var(--md-sys-color-surface)]">
        <div className="flex items-center justify-center w-12 h-12 rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="max-w-md space-y-1.5">
          <h2 className="text-[1.15rem] font-semibold text-[var(--md-sys-color-on-surface)]">
            {record.versionError ? 'Unsupported Diagram Version' : 'Malformed Diagram Board'}
          </h2>
          <p className="text-[0.9rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
            {message}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {record.metadata.path && (
            <button
              type="button"
              onClick={() => {
                const targetPath = record.metadata.path!;
                void boardController.closeBoardTab(docId).then((closed) => {
                  if (closed) {
                    void editorController.openFilePath(targetPath, { forceCode: true });
                  }
                });
              }}
              className="m3-morph-pill inline-flex items-center gap-1.5 px-4 h-8.5 text-[0.885rem] font-semibold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] cursor-pointer"
            >
              <FileCode2 className="w-4 h-4" />
              <span>Open Raw JSON in Editor</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void editorController.closeTab(docId)}
            className="m3-morph-pill px-4 h-8.5 text-[0.885rem] font-medium border border-[var(--md-sys-color-outline-variant)] cursor-pointer"
          >
            Close Tab
          </button>
        </div>
      </div>
    );
  }

  const doc = record.doc;
  const objects = liveObjects ?? doc.objects;
  const byId = new Map<string, BoardObject>(objects.map((o) => [o.id, o]));
  const selectedSet = new Set(record.selectedIds);
  const selectedObjects = objects.filter((o) => selectedSet.has(o.id));
  const singleSelected = selectedObjects.length === 1 ? selectedObjects[0]! : null;
  const { viewport, showGrid, snapToGrid, gridSize, background } = doc.settings;
  const panX = livePan?.x ?? viewport.panX;
  const panY = livePan?.y ?? viewport.panY;
  const zoom = viewport.zoom;

  const startInlineTextEdit = (obj: BoardObject) => {
    setEditingTextId(obj.id);
    setTextDraft(
      obj.type === 'text'
        ? obj.text
        : obj.type === 'rect' ||
            obj.type === 'roundRect' ||
            obj.type === 'ellipse' ||
            obj.type === 'diamond' ||
            obj.type === 'line' ||
            obj.type === 'arrow'
          ? obj.text ?? ''
          : '',
    );
  };

  const commitInlineTextEdit = () => {
    if (!editingTextId) return;
    const id = editingTextId;
    setEditingTextId(null);
    const next = doc.objects.map((o) => {
      if (o.id !== id) return o;
      if (o.type === 'text') {
        return { ...o, text: textDraft.trim() || 'Text' };
      }
      if (o.type === 'freehand') return o;
      return { ...o, text: textDraft.trim() || undefined };
    });
    boardController.commitObjects(docId, next);
  };

  const styleSelected = (patch: {
    stroke?: StrokeTone;
    fill?: FillTone;
    strokeWidth?: StrokeWidth;
    fontSize?: TextSize;
  }) => {
    if (selectedSet.size === 0) return;
    const next = doc.objects.map((obj) => {
      if (!selectedSet.has(obj.id)) return obj;
      if (isShapeObject(obj)) {
        return {
          ...obj,
          ...(patch.stroke ? { stroke: patch.stroke } : {}),
          ...(patch.fill ? { fill: patch.fill } : {}),
          ...(patch.strokeWidth ? { strokeWidth: patch.strokeWidth } : {}),
        };
      }
      if (obj.type === 'text') {
        return {
          ...obj,
          ...(patch.stroke ? { stroke: patch.stroke } : {}),
          ...(patch.fontSize ? { fontSize: patch.fontSize } : {}),
        };
      }
      return {
        ...obj,
        ...(patch.stroke ? { stroke: patch.stroke } : {}),
        ...(patch.strokeWidth ? { strokeWidth: patch.strokeWidth } : {}),
      };
    });
    boardController.commitObjects(docId, next);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (editingTextId) commitInlineTextEdit();
    const svg = svgRef.current;
    if (!svg) return;
    if (record.activeTool !== 'text') {
      svg.focus({ preventScroll: true });
    }

    try {
      svg.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events in headless tests without active pointerId
    }

    const world = clientToWorld(svg, e.clientX, e.clientY, panX, panY, zoom);

    // Pan gesture
    if (e.button === 1 || spaceDownRef.current || record.activeTool === 'pan') {
      gestureRef.current = {
        kind: 'pan',
        startScreen: { x: e.clientX, y: e.clientY },
        origPan: { x: panX, y: panY },
      };
      setGestureTick((n) => n + 1);
      return;
    }

    if (e.button !== 0) return;

    const snapped = {
      x: snapCoord(world.x, gridSize, snapToGrid),
      y: snapCoord(world.y, gridSize, snapToGrid),
    };

    if (record.activeTool === 'select') {
      // 1) Resize handle on single selected shape/text
      if (singleSelected && (isShapeObject(singleSelected) || singleSelected.type === 'text')) {
        const b = getObjectBounds(singleSelected, byId);
        const handles: Array<{ id: ResizeHandle; x: number; y: number }> = [
          { id: 'nw', x: b.x, y: b.y },
          { id: 'n', x: b.x + b.width / 2, y: b.y },
          { id: 'ne', x: b.x + b.width, y: b.y },
          { id: 'e', x: b.x + b.width, y: b.y + b.height / 2 },
          { id: 'se', x: b.x + b.width, y: b.y + b.height },
          { id: 's', x: b.x + b.width / 2, y: b.y + b.height },
          { id: 'sw', x: b.x, y: b.y + b.height },
          { id: 'w', x: b.x, y: b.y + b.height / 2 },
        ];
        const hitHandle = handles.find(
          (h) => Math.hypot(world.x - h.x, world.y - h.y) <= 9 / zoom,
        );
        if (hitHandle) {
          gestureRef.current = {
            kind: 'resize',
            objectId: singleSelected.id,
            handle: hitHandle.id,
            startWorld: world,
            origBounds: b,
            origObjects: doc.objects,
            moved: false,
          };
          setGestureTick((n) => n + 1);
          return;
        }
      }

      // 2) Endpoint handle on single selected connector
      if (singleSelected && (singleSelected.type === 'line' || singleSelected.type === 'arrow')) {
        const pts = resolveConnectorEndpoints(singleSelected, byId);
        const distStart = Math.hypot(world.x - pts.x1, world.y - pts.y1);
        const distEnd = Math.hypot(world.x - pts.x2, world.y - pts.y2);
        if (distStart <= 10 / zoom || distEnd <= 10 / zoom) {
          const end = distStart <= distEnd ? 'start' : 'end';
          gestureRef.current = {
            kind: 'moveEndpoint',
            objectId: singleSelected.id,
            end,
            current: world,
            origObjects: doc.objects,
            moved: false,
          };
          setGestureTick((n) => n + 1);
          return;
        }
      }

      // 3) Hit existing object
      const hit = hitTestScene(doc.objects, world, 8 / zoom);
      if (hit) {
        let nextSel = record.selectedIds;
        if (e.shiftKey) {
          nextSel = selectedSet.has(hit.id)
            ? record.selectedIds.filter((id) => id !== hit.id)
            : [...record.selectedIds, hit.id];
          boardController.setSelection(docId, nextSel);
        } else if (!selectedSet.has(hit.id)) {
          nextSel = [hit.id];
          boardController.setSelection(docId, nextSel);
        }
        gestureRef.current = {
          kind: 'move',
          startWorld: world,
          origObjects: doc.objects,
          moved: false,
        };
        setGestureTick((n) => n + 1);
        return;
      }

      // 4) Marquee empty canvas
      if (!e.shiftKey) boardController.setSelection(docId, []);
      gestureRef.current = { kind: 'marquee', start: world, current: world, moved: false };
      setGestureTick((n) => n + 1);
      return;
    }

    if (
      record.activeTool === 'rect' ||
      record.activeTool === 'roundRect' ||
      record.activeTool === 'ellipse' ||
      record.activeTool === 'diamond'
    ) {
      gestureRef.current = {
        kind: 'drawShape',
        tool: record.activeTool,
        start: snapped,
        current: snapped,
        moved: false,
      };
      setGestureTick((n) => n + 1);
      return;
    }

    if (record.activeTool === 'line' || record.activeTool === 'arrow') {
      const anchor = findNearestShapeAnchor(doc.objects, world, 24);
      const startPt = anchor ? anchor.point : snapped;
      gestureRef.current = {
        kind: 'drawConnector',
        tool: record.activeTool,
        start: startPt,
        current: startPt,
        fromAnchor: anchor?.binding,
        moved: false,
      };
      setGestureTick((n) => n + 1);
      return;
    }

    if (record.activeTool === 'text') {
      e.preventDefault();
      const id = createBoardObjectId('txt');
      const obj: BoardObject = {
        id,
        type: 'text',
        x: snapped.x,
        y: snapped.y,
        width: 170,
        height: 40,
        text: 'Label',
        fontSize: 'md',
        stroke: 'primary',
      };
      boardController.commitObjects(docId, [...doc.objects, obj], { nextSelectedIds: [id] });
      boardController.setTool(docId, 'select');
      startInlineTextEdit(obj);
      return;
    }

    if (record.activeTool === 'freehand') {
      gestureRef.current = {
        kind: 'drawFreehand',
        points: [[world.x, world.y]],
        moved: false,
      };
      setGestureTick((n) => n + 1);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = gestureRef.current;
    const svg = svgRef.current;
    if (!g || !svg) return;

    if (g.kind === 'pan') {
      setLivePan({
        x: g.origPan.x + (e.clientX - g.startScreen.x),
        y: g.origPan.y + (e.clientY - g.startScreen.y),
      });
      return;
    }

    const world = clientToWorld(svg, e.clientX, e.clientY, panX, panY, zoom);

    if (g.kind === 'drawShape') {
      const pt = { x: snapCoord(world.x, gridSize, snapToGrid), y: snapCoord(world.y, gridSize, snapToGrid) };
      if (!g.moved && Math.hypot(world.x - g.start.x, world.y - g.start.y) < 4) return;
      g.moved = true;
      g.current = pt;
      setGestureTick((n) => n + 1);
      return;
    }

    if (g.kind === 'drawConnector') {
      const anchor = findNearestShapeAnchor(doc.objects, world, 24, g.fromAnchor?.objectId);
      const pt = anchor
        ? anchor.point
        : { x: snapCoord(world.x, gridSize, snapToGrid), y: snapCoord(world.y, gridSize, snapToGrid) };
      if (!g.moved && Math.hypot(world.x - g.start.x, world.y - g.start.y) < 4) return;
      g.moved = true;
      g.current = pt;
      g.toAnchor = anchor?.binding;
      setGestureTick((n) => n + 1);
      return;
    }

    if (g.kind === 'drawFreehand') {
      const last = g.points[g.points.length - 1]!;
      const dist = Math.hypot(world.x - last[0], world.y - last[1]);
      if (dist < 2) return;
      g.moved = true;
      g.points.push([Math.round(world.x * 100) / 100, Math.round(world.y * 100) / 100]);
      setGestureTick((n) => n + 1);
      return;
    }

    if (g.kind === 'move') {
      const rawDx = world.x - g.startWorld.x;
      const rawDy = world.y - g.startWorld.y;
      if (!g.moved && Math.hypot(rawDx, rawDy) < 3) return;
      g.moved = true;
      const dx = snapCoord(rawDx, gridSize, snapToGrid);
      const dy = snapCoord(rawDy, gridSize, snapToGrid);
      setLiveObjects(
        g.origObjects.map((o) => (selectedSet.has(o.id) ? translateObject(o, dx, dy) : o)),
      );
      return;
    }

    if (g.kind === 'resize') {
      const rawDx = world.x - g.startWorld.x;
      const rawDy = world.y - g.startWorld.y;
      if (!g.moved && Math.hypot(rawDx, rawDy) < 3) return;
      g.moved = true;
      const dx = snapCoord(rawDx, gridSize, snapToGrid);
      const dy = snapCoord(rawDy, gridSize, snapToGrid);
      const resized = applyResizeHandle(g.origBounds, g.handle, dx, dy);
      setLiveObjects(
        g.origObjects.map((o) =>
          o.id === g.objectId && (isShapeObject(o) || o.type === 'text')
            ? { ...o, ...resized }
            : o,
        ),
      );
      return;
    }

    if (g.kind === 'moveEndpoint') {
      g.moved = true;
      const anchor = findNearestShapeAnchor(g.origObjects, world, 24);
      const pt = anchor
        ? anchor.point
        : { x: snapCoord(world.x, gridSize, snapToGrid), y: snapCoord(world.y, gridSize, snapToGrid) };
      g.current = pt;
      g.anchor = anchor?.binding;
      setLiveObjects(
        g.origObjects.map((o) => {
          if (o.id !== g.objectId || (o.type !== 'line' && o.type !== 'arrow')) return o;
          if (g.end === 'start') {
            return { ...o, x1: pt.x, y1: pt.y, fromAnchor: anchor?.binding };
          }
          return { ...o, x2: pt.x, y2: pt.y, toAnchor: anchor?.binding };
        }),
      );
      return;
    }

    if (g.kind === 'marquee') {
      if (!g.moved && Math.hypot(world.x - g.start.x, world.y - g.start.y) < 4) return;
      g.moved = true;
      g.current = world;
      setGestureTick((n) => n + 1);
    }
  };

  const finishPointerGesture = (cancelled: boolean) => {
    const g = gestureRef.current;
    gestureRef.current = null;
    if (!g) return;

    if (cancelled) {
      setLiveObjects(null);
      setLivePan(null);
      setGestureTick((n) => n + 1);
      return;
    }

    if (g.kind === 'pan') {
      if (livePan) {
        boardController.updateSettings(docId, {
          viewport: { ...viewport, panX: Math.round(livePan.x), panY: Math.round(livePan.y) },
        });
      }
      setLivePan(null);
      return;
    }

    if (g.kind === 'drawShape') {
      if (g.moved) {
        const x = Math.min(g.start.x, g.current.x);
        const y = Math.min(g.start.y, g.current.y);
        const width = Math.max(24, Math.abs(g.current.x - g.start.x));
        const height = Math.max(24, Math.abs(g.current.y - g.start.y));
        const id = createBoardObjectId('shp');
        const created: BoardObject = {
          id,
          type: g.tool,
          x,
          y,
          width,
          height,
          stroke: 'primary',
          fill: 'subtle',
          strokeWidth: 2.5,
        };
        boardController.commitObjects(docId, [...doc.objects, created], { nextSelectedIds: [id] });
        boardController.setTool(docId, 'select');
      }
      setGestureTick((n) => n + 1);
      return;
    }

    if (g.kind === 'drawConnector') {
      if (g.moved && Math.hypot(g.current.x - g.start.x, g.current.y - g.start.y) >= 8) {
        const id = createBoardObjectId('con');
        const created: BoardObject = {
          id,
          type: g.tool,
          x1: g.start.x,
          y1: g.start.y,
          x2: g.current.x,
          y2: g.current.y,
          ...(g.fromAnchor ? { fromAnchor: g.fromAnchor } : {}),
          ...(g.toAnchor ? { toAnchor: g.toAnchor } : {}),
          stroke: 'primary',
          strokeWidth: 2.5,
        };
        boardController.commitObjects(docId, [...doc.objects, created], { nextSelectedIds: [id] });
        boardController.setTool(docId, 'select');
      }
      setGestureTick((n) => n + 1);
      return;
    }

    if (g.kind === 'drawFreehand') {
      if (g.moved && g.points.length >= 2) {
        const id = createBoardObjectId('ink');
        const created: BoardObject = {
          id,
          type: 'freehand',
          points: simplifyFreehandPoints(g.points, 1.2),
          stroke: 'primary',
          strokeWidth: 2.5,
        };
        boardController.commitObjects(docId, [...doc.objects, created], { nextSelectedIds: [id] });
      }
      setGestureTick((n) => n + 1);
      return;
    }

    if (g.kind === 'move' || g.kind === 'resize' || g.kind === 'moveEndpoint') {
      const committed = liveObjects;
      setLiveObjects(null);
      if (g.moved && committed) {
        boardController.commitObjects(docId, committed);
      }
      return;
    }

    if (g.kind === 'marquee') {
      if (g.moved) {
        const box: BoundingBox = {
          x: Math.min(g.start.x, g.current.x),
          y: Math.min(g.start.y, g.current.y),
          width: Math.abs(g.current.x - g.start.x),
          height: Math.abs(g.current.y - g.start.y),
        };
        const hits = doc.objects
          .filter((o) => rectIntersects(box, getObjectBounds(o, byId)))
          .map((o) => o.id);
        boardController.setSelection(docId, hits);
      }
      setGestureTick((n) => n + 1);
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const nextZoom = Math.round(Math.max(0.25, Math.min(3, zoom * factor)) * 100) / 100;
      const wx = (cx - panX) / zoom;
      const wy = (cy - panY) / zoom;
      boardController.updateSettings(docId, {
        viewport: {
          zoom: nextZoom,
          panX: Math.round(cx - wx * nextZoom),
          panY: Math.round(cy - wy * nextZoom),
        },
      });
      return;
    }

    boardController.updateSettings(docId, {
      viewport: {
        ...viewport,
        panX: Math.round(panX - e.deltaX),
        panY: Math.round(panY - e.deltaY),
      },
    });
  };

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.stopPropagation();
      boardController.undo(docId);
      return;
    }
    if ((mod && e.shiftKey && e.key.toLowerCase() === 'z') || (mod && e.key.toLowerCase() === 'y')) {
      e.preventDefault();
      e.stopPropagation();
      boardController.redo(docId);
      return;
    }
    if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      e.stopPropagation();
      boardController.duplicateSelected(docId);
      return;
    }
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      e.stopPropagation();
      boardController.setSelection(
        docId,
        doc.objects.map((o) => o.id),
      );
      return;
    }
    if (mod && e.key === '0') {
      e.preventDefault();
      e.stopPropagation();
      const box = svgRef.current?.getBoundingClientRect();
      boardController.fitToView(docId, box?.width, box?.height);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (record.selectedIds.length > 0) {
        e.preventDefault();
        boardController.deleteSelected(docId);
      }
      return;
    }
    if (e.key === 'Escape') {
      if (gestureRef.current) {
        finishPointerGesture(true);
      } else if (record.selectedIds.length > 0) {
        boardController.setSelection(docId, []);
      }
      return;
    }
    if (e.key === 'Enter' && singleSelected) {
      e.preventDefault();
      startInlineTextEdit(singleSelected);
      return;
    }
    if (!mod && !e.altKey) {
      const k = e.key.toLowerCase();
      const toolMatch = TOOL_BUTTONS.find((t) => t.key.toLowerCase() === k);
      if (toolMatch) {
        e.preventDefault();
        boardController.setTool(docId, toolMatch.id);
      } else if (k === '=' || k === '+') {
        e.preventDefault();
        boardController.updateSettings(docId, {
          viewport: { ...viewport, zoom: Math.min(3, Math.round((zoom + 0.15) * 100) / 100) },
        });
      } else if (k === '-') {
        e.preventDefault();
        boardController.updateSettings(docId, {
          viewport: { ...viewport, zoom: Math.max(0.25, Math.round((zoom - 0.15) * 100) / 100) },
        });
      }
    }
  };

  const activeGesture = gestureRef.current;
  void gestureTick;

  const editingObject = editingTextId ? byId.get(editingTextId) ?? null : null;
  const editingBounds = editingObject ? getObjectBounds(editingObject, byId) : null;

  return (
    <div
      className="matter-board-host flex-1 flex flex-col min-h-0 bg-[var(--md-sys-color-surface)] select-none outline-none"
      tabIndex={0}
      onKeyDown={handleCanvasKeyDown}
    >
      {/* Material 3 Expressive Connected Pill Toolbar */}
      <div
        role="toolbar"
        aria-label="Board Toolbar"
        className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--md-sys-color-outline-variant)]/75 bg-[var(--md-sys-color-surface-container-low)]/80 overflow-x-auto shrink-0"
      >
        {/* Essential Drawing Tools Dock */}
        <LayoutGroup id={`board-tools-${docId}`}>
          <div
            className="flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/65 shrink-0"
            role="group"
            aria-label="Drawing Tools"
          >
            {TOOL_BUTTONS.map((tool) => {
              const Icon = tool.icon;
              const active = record.activeTool === tool.id;
              return (
                <m.button
                  key={tool.id}
                  type="button"
                  aria-label={`${tool.label} (${tool.key})`}
                  aria-pressed={active}
                  title={`${tool.label} (${tool.key})`}
                  onClick={() => boardController.setTool(docId, tool.id)}
                  whileTap={isFull ? { scale: 0.9 } : undefined}
                  transition={transitions.micro}
                  className={`relative flex items-center justify-center w-7.5 h-7 rounded-full cursor-pointer transition-colors ${
                    active
                      ? 'text-[var(--md-sys-color-on-secondary-container)]'
                      : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] hover:text-[var(--md-sys-color-on-surface)]'
                  }`}
                >
                  {active &&
                    (isOff ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                      />
                    ) : (
                      <m.span
                        layoutId="board-active-tool-pill"
                        transition={transitions.bounce}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                      />
                    ))}
                  <span className="relative z-10 flex items-center justify-center">
                    <Icon className="w-3.75 h-3.75" strokeWidth={active ? 2.2 : 1.85} />
                  </span>
                </m.button>
              );
            })}
          </div>
        </LayoutGroup>

        {/* History + Grid/Snap + Zoom + Export */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/65">
            <SpringIconButton
              label="Undo (Ctrl+Z)"
              title="Undo (Ctrl+Z)"
              disabled={!record.history.canUndo()}
              onClick={() => boardController.undo(docId)}
              className="w-7 h-7"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </SpringIconButton>
            <SpringIconButton
              label="Redo (Ctrl+Y)"
              title="Redo (Ctrl+Y)"
              disabled={!record.history.canRedo()}
              onClick={() => boardController.redo(docId)}
              className="w-7 h-7"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </SpringIconButton>
          </div>

          <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/65">
            <m.button
              type="button"
              aria-label="Toggle Grid"
              aria-pressed={showGrid}
              title="Toggle Grid"
              onClick={() => boardController.updateSettings(docId, { showGrid: !showGrid })}
              whileHover={isFull ? { scale: 1.08 } : undefined}
              whileTap={isFull ? { scale: 0.9 } : undefined}
              transition={transitions.micro}
              className={`flex items-center justify-center w-7 h-7 rounded-full cursor-pointer transition-colors ${
                showGrid
                  ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)]'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
            </m.button>
            <m.button
              type="button"
              aria-label="Toggle Snap to Grid"
              aria-pressed={snapToGrid}
              title="Snap to Grid"
              onClick={() => boardController.updateSettings(docId, { snapToGrid: !snapToGrid })}
              whileHover={isFull ? { scale: 1.08 } : undefined}
              whileTap={isFull ? { scale: 0.9 } : undefined}
              transition={transitions.micro}
              className={`flex items-center justify-center w-7 h-7 rounded-full cursor-pointer transition-colors ${
                snapToGrid
                  ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)]'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
            </m.button>
          </div>

          <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/65">
            <SpringIconButton
              label="Zoom Out"
              title="Zoom Out (-)"
              onClick={() =>
                boardController.updateSettings(docId, {
                  viewport: { ...viewport, zoom: Math.max(0.25, Math.round((zoom - 0.15) * 100) / 100) },
                })
              }
              className="w-7 h-7"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </SpringIconButton>
            <button
              type="button"
              aria-label="Reset Zoom"
              title="Reset zoom to 100%"
              onClick={() =>
                boardController.updateSettings(docId, { viewport: { panX: 0, panY: 0, zoom: 1 } })
              }
              className="px-2 h-7 rounded-full text-[0.79rem] tabular-nums font-medium text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            <SpringIconButton
              label="Zoom In"
              title="Zoom In (+)"
              onClick={() =>
                boardController.updateSettings(docId, {
                  viewport: { ...viewport, zoom: Math.min(3, Math.round((zoom + 0.15) * 100) / 100) },
                })
              }
              className="w-7 h-7"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </SpringIconButton>
            <SpringIconButton
              label="Fit Content to View"
              title="Fit content to view (Ctrl+0)"
              onClick={() => {
                const box = svgRef.current?.getBoundingClientRect();
                boardController.fitToView(docId, box?.width, box?.height);
              }}
              className="w-7 h-7"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </SpringIconButton>
          </div>

          <SpringButton
            tone="outline"
            onClick={() => void boardController.saveBoard(docId)}
            title="Save board (Ctrl+S)"
            className="px-3 h-8 text-[0.79rem] font-medium !bg-[var(--md-sys-color-surface-container)] hover:!bg-[var(--md-sys-color-surface-container-high)]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {record.saving
                ? 'Saving...'
                : record.readOnly
                  ? 'Read-only'
                  : record.metadata.isDirty
                    ? 'Unsaved'
                    : 'Saved'}
            </span>
          </SpringButton>

          <Popover.Root open={exportOpen} onOpenChange={setExportOpen}>
            <Popover.Trigger
              aria-label="Export Diagram"
              className="m3-morph-pill inline-flex items-center gap-1.5 px-3.5 h-8 text-[0.81rem] font-semibold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] hover:bg-[var(--md-sys-color-primary)] hover:text-[var(--md-sys-color-on-primary)] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
                <Popover.Popup className="matter-animate-pop w-56 rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] p-2.5 shadow-[var(--md-sys-elevation-2)] text-[var(--md-sys-color-on-surface)] space-y-2">
                  <div className="px-1 text-[0.76rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                    Export Background
                  </div>
                  <SegmentedControl<'solid' | 'transparent'>
                    ariaLabel="Export Background"
                    value={background}
                    onChange={(bg) => boardController.updateSettings(docId, { background: bg })}
                    buttonClassName="h-6.5 text-[0.79rem] capitalize"
                    options={[
                      { id: 'solid', label: 'Solid' },
                      { id: 'transparent', label: 'Transparent' },
                    ]}
                  />
                  <div className="space-y-1 pt-1 border-t border-[var(--md-sys-color-outline-variant)]">
                    <button
                      type="button"
                      onClick={() => {
                        setExportOpen(false);
                        void boardController.exportBoardPng(docId, background);
                      }}
                      className="m3-state-layer flex w-full items-center gap-2 rounded-[var(--md-sys-shape-corner-large)] px-3 py-1.5 text-[0.86rem] font-medium cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>Export PNG (2x)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportOpen(false);
                        void boardController.exportBoardSvg(docId, background);
                      }}
                      className="m3-state-layer flex w-full items-center gap-2 rounded-[var(--md-sys-shape-corner-large)] px-3 py-1.5 text-[0.86rem] font-medium cursor-pointer"
                    >
                      <FileCode2 className="w-4 h-4" />
                      <span>Export SVG</span>
                    </button>
                  </div>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </div>

      {/* Contextual Selection Styling & Ordering Strip */}
      <Collapse open={selectedObjects.length > 0}>
        <div
          aria-label="Selection Properties"
          className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-low)] text-[0.79rem] overflow-x-auto shrink-0"
        >
          <div className="flex items-center gap-2 shrink-0">
            <CountBadge>{selectedObjects.length} selected</CountBadge>

            {/* Stroke swatches */}
            <div
              className="flex items-center gap-1 px-1.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/55"
              role="group"
              aria-label="Stroke Color"
            >
              {STROKE_TONES.map((s) => (
                <m.button
                  key={s.id}
                  type="button"
                  aria-label={s.label}
                  title={s.label}
                  onClick={() => styleSelected({ stroke: s.id })}
                  whileHover={isFull ? { scale: 1.16 } : undefined}
                  whileTap={isFull ? { scale: 0.88 } : undefined}
                  transition={transitions.micro}
                  className="w-4.5 h-4.5 rounded-full border border-[var(--md-sys-color-outline)] cursor-pointer"
                  style={{ backgroundColor: palette.strokes[s.id] }}
                />
              ))}
            </div>

            {/* Fill swatches when at least 1 shape is selected */}
            {selectedObjects.some(isShapeObject) && (
              <div
                className="flex items-center gap-1 px-1.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/55"
                role="group"
                aria-label="Fill Color"
              >
                {FILL_TONES.map((f) => (
                  <m.button
                    key={f.id}
                    type="button"
                    aria-label={f.label}
                    title={f.label}
                    onClick={() => styleSelected({ fill: f.id })}
                    whileHover={isFull ? { scale: 1.16 } : undefined}
                    whileTap={isFull ? { scale: 0.88 } : undefined}
                    transition={transitions.micro}
                    className="w-4.5 h-4.5 rounded-[5px] border border-[var(--md-sys-color-outline)] cursor-pointer"
                    style={{
                      background:
                        f.id === 'none'
                          ? 'linear-gradient(135deg, transparent 45%, var(--md-sys-color-outline) 50%, transparent 55%)'
                          : palette.fills[f.id],
                    }}
                  />
                ))}
              </div>
            )}

            {/* Stroke width */}
            {selectedObjects.some((o) => o.type !== 'text') && (
              <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/55">
                {([1.5, 2.5, 4] as StrokeWidth[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    aria-label={`Stroke width ${w}`}
                    onClick={() => styleSelected({ strokeWidth: w })}
                    className="px-2 h-5.5 rounded-full hover:bg-[var(--md-sys-state-hover)] text-[var(--md-sys-color-on-surface)] cursor-pointer transition-colors"
                  >
                    {w}px
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {singleSelected && singleSelected.type !== 'freehand' && (
              <SpringButton
                tone="outline"
                onClick={() => startInlineTextEdit(singleSelected)}
                className="px-2.5 h-6.5 !bg-[var(--md-sys-color-surface-container)] font-medium"
              >
                Edit Text
              </SpringButton>
            )}
            <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/55">
              <SpringIconButton
                label="Bring to Front"
                title="Bring to Front"
                onClick={() => boardController.reorderSelected(docId, 'front')}
                className="p-1"
              >
                <ArrowUpToLine className="w-3.5 h-3.5" />
              </SpringIconButton>
              <SpringIconButton
                label="Send to Back"
                title="Send to Back"
                onClick={() => boardController.reorderSelected(docId, 'back')}
                className="p-1"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
              </SpringIconButton>
              <SpringIconButton
                label="Duplicate Selected"
                title="Duplicate (Ctrl+D)"
                onClick={() => boardController.duplicateSelected(docId)}
                className="p-1"
              >
                <Copy className="w-3.5 h-3.5" />
              </SpringIconButton>
              <SpringIconButton
                label="Delete Selected"
                title="Delete (Del)"
                danger
                onClick={() => boardController.deleteSelected(docId)}
                className="p-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </SpringIconButton>
            </div>
          </div>
        </div>
      </Collapse>

      {/* Read-only Save Banner */}
      {record.saveError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--md-sys-color-error)]/40 bg-[var(--md-sys-color-error-container)]/30 text-[0.82rem] shrink-0"
        >
          <span>{record.saveError}</span>
          <button
            type="button"
            onClick={() => void boardController.saveBoardAs(docId)}
            className="px-2.5 py-0.5 rounded-full font-semibold bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
          >
            Save As...
          </button>
        </div>
      )}

      {/* Interactive SVG Canvas */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <svg
          ref={svgRef}
          data-testid="matter-board-canvas"
          aria-label="Drawing Canvas"
          className={`w-full h-full block touch-none ${
            record.activeTool === 'pan' || spaceDownRef.current
              ? 'cursor-grab'
              : record.activeTool === 'select'
                ? 'cursor-default'
                : 'cursor-crosshair'
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => finishPointerGesture(false)}
          onPointerCancel={() => finishPointerGesture(true)}
          onWheel={handleWheel}
          onDoubleClick={(e) => {
            const svg = svgRef.current;
            if (!svg) return;
            const world = clientToWorld(svg, e.clientX, e.clientY, panX, panY, zoom);
            const hit = hitTestScene(doc.objects, world, 8 / zoom);
            if (hit && hit.type !== 'freehand') {
              boardController.setSelection(docId, [hit.id]);
              startInlineTextEdit(hit);
            }
          }}
        >
          <defs>
            {showGrid && (
              <pattern
                id={`matter-board-grid-${docId.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
                width={gridSize * zoom}
                height={gridSize * zoom}
                patternUnits="userSpaceOnUse"
                x={panX}
                y={panY}
              >
                <circle
                  cx={Math.max(1, (gridSize * zoom) / 2)}
                  cy={Math.max(1, (gridSize * zoom) / 2)}
                  r={1}
                  fill={palette.gridDot}
                  opacity={0.75}
                />
              </pattern>
            )}
            {STROKE_TONES.map((tone) => (
              <marker
                key={tone.id}
                id={`matter-arrow-live-${tone.id}`}
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto-start-reverse"
              >
                <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill={palette.strokes[tone.id]} />
              </marker>
            ))}
          </defs>

          {showGrid && (
            <rect
              width="100%"
              height="100%"
              fill={`url(#matter-board-grid-${docId.replace(/[^a-zA-Z0-9_-]/g, '_')})`}
            />
          )}

          <g transform={`translate(${panX}, ${panY}) scale(${zoom})`}>
            {/* Subtle Unobtrusive Origin Frame Guide */}
            <rect
              x={0}
              y={0}
              width={960}
              height={600}
              rx={12}
              fill="none"
              stroke={palette.gridDot}
              strokeWidth={1 / zoom}
              strokeDasharray={`${4 / zoom} ${4 / zoom}`}
              opacity={0.45}
            />

            {/* Scene Objects */}
            {objects.map((obj) => {
              const stroke = palette.strokes[obj.stroke];
              if (isShapeObject(obj)) {
                const fill = palette.fills[obj.fill];
                const isEditing = editingTextId === obj.id;
                return (
                  <g key={obj.id} data-object-id={obj.id}>
                    {obj.type === 'rect' || obj.type === 'roundRect' ? (
                      <rect
                        x={obj.x}
                        y={obj.y}
                        width={obj.width}
                        height={obj.height}
                        rx={obj.type === 'roundRect' ? Math.min(16, obj.width / 4, obj.height / 4) : 2}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={obj.strokeWidth}
                      />
                    ) : obj.type === 'ellipse' ? (
                      <ellipse
                        cx={obj.x + obj.width / 2}
                        cy={obj.y + obj.height / 2}
                        rx={obj.width / 2}
                        ry={obj.height / 2}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={obj.strokeWidth}
                      />
                    ) : (
                      <polygon
                        points={`${obj.x + obj.width / 2},${obj.y} ${obj.x + obj.width},${obj.y + obj.height / 2} ${obj.x + obj.width / 2},${obj.y + obj.height} ${obj.x},${obj.y + obj.height / 2}`}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={obj.strokeWidth}
                        strokeLinejoin="round"
                      />
                    )}
                    {!isEditing &&
                      obj.text?.trim() &&
                      renderSvgTextLines(
                        obj.text,
                        obj.x + obj.width / 2,
                        obj.y + obj.height / 2,
                        palette.foreground,
                        13.5,
                      )}
                  </g>
                );
              }

              if (obj.type === 'line' || obj.type === 'arrow') {
                const pts = resolveConnectorEndpoints(obj, byId);
                const isEditing = editingTextId === obj.id;
                return (
                  <g key={obj.id} data-object-id={obj.id}>
                    <line
                      x1={pts.x1}
                      y1={pts.y1}
                      x2={pts.x2}
                      y2={pts.y2}
                      stroke={stroke}
                      strokeWidth={obj.strokeWidth}
                      strokeLinecap="round"
                      markerEnd={obj.type === 'arrow' ? `url(#matter-arrow-live-${obj.stroke})` : undefined}
                    />
                    {!isEditing &&
                      obj.text?.trim() &&
                      renderSvgTextLines(
                        obj.text,
                        (pts.x1 + pts.x2) / 2,
                        (pts.y1 + pts.y2) / 2 - 12,
                        palette.foreground,
                        12.5,
                      )}
                  </g>
                );
              }

              if (obj.type === 'text') {
                const fontPx = obj.fontSize === 'sm' ? 12 : obj.fontSize === 'lg' ? 18 : 14;
                if (editingTextId === obj.id) return null;
                return (
                  <g key={obj.id} data-object-id={obj.id}>
                    {renderSvgTextLines(obj.text, obj.x + 4, obj.y + fontPx, stroke, fontPx, 'start')}
                  </g>
                );
              }

              if (obj.type === 'freehand') {
                const d = obj.points
                  .map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${py}`)
                  .join(' ');
                return (
                  <path
                    key={obj.id}
                    data-object-id={obj.id}
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={obj.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              }
              return null;
            })}

            {/* Live Creation Previews */}
            {activeGesture?.kind === 'drawShape' && activeGesture.moved && (
              <rect
                x={Math.min(activeGesture.start.x, activeGesture.current.x)}
                y={Math.min(activeGesture.start.y, activeGesture.current.y)}
                width={Math.max(4, Math.abs(activeGesture.current.x - activeGesture.start.x))}
                height={Math.max(4, Math.abs(activeGesture.current.y - activeGesture.start.y))}
                rx={activeGesture.tool === 'roundRect' ? 12 : 2}
                fill={palette.fills.subtle}
                stroke={palette.selection}
                strokeWidth={2}
                strokeDasharray="4 3"
              />
            )}

            {activeGesture?.kind === 'drawConnector' && activeGesture.moved && (
              <line
                x1={activeGesture.start.x}
                y1={activeGesture.start.y}
                x2={activeGesture.current.x}
                y2={activeGesture.current.y}
                stroke={palette.selection}
                strokeWidth={2}
                strokeDasharray="4 3"
                markerEnd={activeGesture.tool === 'arrow' ? 'url(#matter-arrow-live-accent)' : undefined}
              />
            )}

            {activeGesture?.kind === 'drawFreehand' && activeGesture.points.length > 1 && (
              <path
                d={activeGesture.points
                  .map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${py}`)
                  .join(' ')}
                fill="none"
                stroke={palette.strokes.primary}
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            )}

            {activeGesture?.kind === 'marquee' && activeGesture.moved && (
              <rect
                x={Math.min(activeGesture.start.x, activeGesture.current.x)}
                y={Math.min(activeGesture.start.y, activeGesture.current.y)}
                width={Math.abs(activeGesture.current.x - activeGesture.start.x)}
                height={Math.abs(activeGesture.current.y - activeGesture.start.y)}
                fill={palette.fills.accent}
                fillOpacity={0.22}
                stroke={palette.selection}
                strokeWidth={1.5 / zoom}
                strokeDasharray={`${4 / zoom} ${3 / zoom}`}
              />
            )}

            {/* Shape Anchor Snap Indicators during connector draw / endpoint drag */}
            {(activeGesture?.kind === 'drawConnector' ||
              activeGesture?.kind === 'moveEndpoint' ||
              record.activeTool === 'line' ||
              record.activeTool === 'arrow') &&
              objects.filter(isShapeObject).map((sh) =>
                (['top', 'right', 'bottom', 'left'] as const).map((port) => {
                  const pt = getShapeAnchorPoint(sh, port);
                  const isSnapped =
                    (activeGesture?.kind === 'drawConnector' &&
                      ((activeGesture.fromAnchor?.objectId === sh.id &&
                        activeGesture.fromAnchor.port === port) ||
                        (activeGesture.toAnchor?.objectId === sh.id &&
                          activeGesture.toAnchor.port === port))) ||
                    (activeGesture?.kind === 'moveEndpoint' &&
                      activeGesture.anchor?.objectId === sh.id &&
                      activeGesture.anchor.port === port);
                  return (
                    <circle
                      key={`${sh.id}-${port}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={(isSnapped ? 5 : 3) / zoom}
                      fill={isSnapped ? palette.selection : palette.background}
                      stroke={palette.selection}
                      strokeWidth={1.5 / zoom}
                    />
                  );
                }),
              )}

            {/* Selection Outlines & Handles */}
            {selectedObjects.map((sel) => {
              const b = getObjectBounds(sel, byId);
              const pad = 4 / zoom;
              return (
                <rect
                  key={`sel-${sel.id}`}
                  x={b.x - pad}
                  y={b.y - pad}
                  width={b.width + pad * 2}
                  height={b.height + pad * 2}
                  fill="none"
                  stroke={palette.selection}
                  strokeWidth={1.5 / zoom}
                  strokeDasharray={`${4 / zoom} ${3 / zoom}`}
                  pointerEvents="none"
                />
              );
            })}

            {singleSelected &&
              (isShapeObject(singleSelected) || singleSelected.type === 'text') &&
              (() => {
                const b = getObjectBounds(singleSelected, byId);
                const size = 8 / zoom;
                const pts = [
                  { id: 'nw', x: b.x, y: b.y },
                  { id: 'n', x: b.x + b.width / 2, y: b.y },
                  { id: 'ne', x: b.x + b.width, y: b.y },
                  { id: 'e', x: b.x + b.width, y: b.y + b.height / 2 },
                  { id: 'se', x: b.x + b.width, y: b.y + b.height },
                  { id: 's', x: b.x + b.width / 2, y: b.y + b.height },
                  { id: 'sw', x: b.x, y: b.y + b.height },
                  { id: 'w', x: b.x, y: b.y + b.height / 2 },
                ];
                return pts.map((h) => (
                  <rect
                    key={h.id}
                    data-resize-handle={h.id}
                    x={h.x - size / 2}
                    y={h.y - size / 2}
                    width={size}
                    height={size}
                    rx={2 / zoom}
                    fill={palette.background}
                    stroke={palette.selection}
                    strokeWidth={1.5 / zoom}
                    pointerEvents="none"
                  />
                ));
              })()}

            {singleSelected &&
              (singleSelected.type === 'line' || singleSelected.type === 'arrow') &&
              (() => {
                const pts = resolveConnectorEndpoints(singleSelected, byId);
                return (
                  <>
                    <circle
                      cx={pts.x1}
                      cy={pts.y1}
                      r={5 / zoom}
                      fill={palette.background}
                      stroke={palette.selection}
                      strokeWidth={1.75 / zoom}
                      pointerEvents="none"
                    />
                    <circle
                      cx={pts.x2}
                      cy={pts.y2}
                      r={5 / zoom}
                      fill={palette.background}
                      stroke={palette.selection}
                      strokeWidth={1.75 / zoom}
                      pointerEvents="none"
                    />
                  </>
                );
              })()}
          </g>
        </svg>

        {/* Quiet Empty Board Hint */}
        <AnimatePresence>
          {objects.length === 0 && !editingTextId && (
            <m.div
              key="empty-board-hint"
              initial={isFull ? { opacity: 0, scale: 0.92, y: 8 } : false}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={isFull ? { opacity: 0, scale: 0.94, y: -6 } : { opacity: 0 }}
              transition={transitions.bounce}
              className="pointer-events-none absolute inset-0 flex items-center justify-center px-4"
            >
              <div className="flex flex-col items-center rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)]/75 bg-[var(--md-sys-color-surface-container-low)]/92 px-6 py-4 text-center space-y-2 shadow-[var(--md-sys-elevation-1)]">
                <EmptyArt icon={Shapes} />
                <div className="m3-emphasized-title text-[0.95rem] text-[var(--md-sys-color-on-surface)]">
                  Empty Diagram Board
                </div>
                <div className="text-[0.81rem] text-[var(--md-sys-color-on-surface-variant)]">
                  Pick Rectangle (<kbd className="font-mono">R</kbd>), Diamond (<kbd className="font-mono">D</kbd>), Arrow (<kbd className="font-mono">A</kbd>), or Text (<kbd className="font-mono">T</kbd>) above and drag on the canvas.
                </div>
              </div>
            </m.div>
          )}
        </AnimatePresence>

        {/* Inline Text Editor Overlay */}
        {editingObject && editingBounds && (
          <textarea
            aria-label="Edit shape text"
            autoFocus
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            onBlur={commitInlineTextEdit}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setEditingTextId(null);
              } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || editingObject.type === 'text')) {
                e.preventDefault();
                commitInlineTextEdit();
              }
            }}
            style={{
              left: `${Math.max(12, Math.round(panX + editingBounds.x * zoom))}px`,
              top: `${Math.max(12, Math.round(panY + editingBounds.y * zoom))}px`,
              width: `${Math.max(120, Math.round(editingBounds.width * zoom))}px`,
              height: `${Math.max(40, Math.round(editingBounds.height * zoom))}px`,
            }}
            className="absolute z-20 rounded-[var(--md-sys-shape-corner-medium)] border-2 border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-surface)]/95 px-2 py-1 text-center text-[0.9rem] font-medium text-[var(--md-sys-color-on-surface)] focus:outline-none resize-none"
          />
        )}
      </div>
    </div>
  );
}
