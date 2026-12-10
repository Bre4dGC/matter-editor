export const CURRENT_BOARD_SCHEMA_VERSION = 1;
export const BOARD_FORMAT_ID = 'matter-board';
export const BOARD_FILE_SUFFIX = '.matter-board.json';
export const BOARDS_REL_DIR = '.matter/diagrams';

export type StrokeTone = 'primary' | 'muted' | 'accent' | 'success' | 'warning' | 'error';
export type FillTone = 'none' | 'surface' | 'subtle' | 'emphasis' | 'accent' | 'warning';
export type StrokeWidth = 1.5 | 2.5 | 4;
export type AnchorPort = 'top' | 'right' | 'bottom' | 'left';
export type TextSize = 'sm' | 'md' | 'lg';

export type BoardTool =
  | 'select'
  | 'pan'
  | 'rect'
  | 'roundRect'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'text'
  | 'freehand';

export interface AnchorBinding {
  objectId: string;
  port: AnchorPort;
}

export interface ShapeObject {
  id: string;
  type: 'rect' | 'roundRect' | 'ellipse' | 'diamond';
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  stroke: StrokeTone;
  fill: FillTone;
  strokeWidth: StrokeWidth;
}

export interface ConnectorObject {
  id: string;
  type: 'line' | 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fromAnchor?: AnchorBinding;
  toAnchor?: AnchorBinding;
  text?: string;
  stroke: StrokeTone;
  strokeWidth: StrokeWidth;
}

export interface TextObject {
  id: string;
  type: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize?: TextSize;
  stroke: StrokeTone;
}

export interface FreehandObject {
  id: string;
  type: 'freehand';
  points: Array<[number, number]>;
  stroke: StrokeTone;
  strokeWidth: StrokeWidth;
}

export type BoardObject = ShapeObject | ConnectorObject | TextObject | FreehandObject;

export interface BoardViewport {
  panX: number;
  panY: number;
  zoom: number;
}

export interface BoardSettings {
  showGrid: boolean;
  snapToGrid: boolean;
  gridSize: number;
  background: 'transparent' | 'solid';
  viewport: BoardViewport;
}

export interface BoardDocumentV1 {
  format: 'matter-board';
  schemaVersion: 1;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  settings: BoardSettings;
  objects: BoardObject[];
}

export interface ParseBoardResult {
  doc: BoardDocumentV1 | null;
  migratedFromVersion: number | null;
  corruptError: string | null;
  versionError: string | null;
  warnings: string[];
}

const VALID_STROKE_TONES = new Set<StrokeTone>(['primary', 'muted', 'accent', 'success', 'warning', 'error']);
const VALID_FILL_TONES = new Set<FillTone>(['none', 'surface', 'subtle', 'emphasis', 'accent', 'warning']);
const VALID_PORTS = new Set<AnchorPort>(['top', 'right', 'bottom', 'left']);

export function isBoardFilePath(path: string | null | undefined): boolean {
  if (!path) return false;
  return path.toLowerCase().endsWith(BOARD_FILE_SUFFIX);
}

export function createBoardObjectId(prefix = 'obj'): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${ts}-${rand}`;
}

export function createBoardId(): string {
  return createBoardObjectId('board');
}

export function createDefaultBoardSettings(): BoardSettings {
  return {
    showGrid: true,
    snapToGrid: true,
    gridSize: 20,
    background: 'solid',
    viewport: {
      panX: 0,
      panY: 0,
      zoom: 1,
    },
  };
}

export function createEmptyBoardDocument(title: string): BoardDocumentV1 {
  const now = new Date().toISOString();
  return {
    format: BOARD_FORMAT_ID,
    schemaVersion: CURRENT_BOARD_SCHEMA_VERSION,
    id: createBoardId(),
    title: title.trim() || 'Untitled Board',
    createdAt: now,
    updatedAt: now,
    settings: createDefaultBoardSettings(),
    objects: [],
  };
}

function finiteNum(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val * 100) / 100 : fallback;
}

function normalizeStrokeTone(val: unknown): StrokeTone {
  return typeof val === 'string' && VALID_STROKE_TONES.has(val as StrokeTone)
    ? (val as StrokeTone)
    : 'primary';
}

function normalizeFillTone(val: unknown): FillTone {
  return typeof val === 'string' && VALID_FILL_TONES.has(val as FillTone)
    ? (val as FillTone)
    : 'subtle';
}

function normalizeStrokeWidth(val: unknown): StrokeWidth {
  if (val === 1.5 || val === 2.5 || val === 4) return val;
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (val <= 2) return 1.5;
    if (val >= 3.25) return 4;
  }
  return 2.5;
}

function normalizeAnchor(val: unknown): AnchorBinding | undefined {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined;
  const obj = val as Record<string, unknown>;
  const objectId = typeof obj.objectId === 'string' ? obj.objectId.trim() : '';
  const port = obj.port;
  if (!objectId || typeof port !== 'string' || !VALID_PORTS.has(port as AnchorPort)) {
    return undefined;
  }
  return { objectId, port: port as AnchorPort };
}

function normalizeBoardObject(
  entry: unknown,
  idx: number,
  seenIds: Set<string>,
  warnings: string[],
): BoardObject | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    warnings.push(`Skipped invalid object at index ${idx}.`);
    return null;
  }
  const raw = entry as Record<string, unknown>;
  const rawType = typeof raw.type === 'string' ? raw.type : '';

  let id =
    typeof raw.id === 'string' && raw.id.trim().length > 0
      ? raw.id.trim().slice(0, 80)
      : createBoardObjectId();
  while (seenIds.has(id)) {
    id = createBoardObjectId();
  }
  seenIds.add(id);

  if (rawType === 'rect' || rawType === 'roundRect' || rawType === 'ellipse' || rawType === 'diamond') {
    const x = finiteNum(raw.x, 0);
    const y = finiteNum(raw.y, 0);
    const width = Math.max(16, Math.abs(finiteNum(raw.width, 120)));
    const height = Math.max(16, Math.abs(finiteNum(raw.height, 72)));
    const text = typeof raw.text === 'string' && raw.text.length > 0 ? raw.text.slice(0, 1000) : undefined;
    return {
      id,
      type: rawType,
      x,
      y,
      width,
      height,
      ...(text ? { text } : {}),
      stroke: normalizeStrokeTone(raw.stroke),
      fill: normalizeFillTone(raw.fill),
      strokeWidth: normalizeStrokeWidth(raw.strokeWidth),
    };
  }

  if (rawType === 'line' || rawType === 'arrow') {
    const x1 = finiteNum(raw.x1, 0);
    const y1 = finiteNum(raw.y1, 0);
    const x2 = finiteNum(raw.x2, 100);
    const y2 = finiteNum(raw.y2, 0);
    const fromAnchor = normalizeAnchor(raw.fromAnchor);
    const toAnchor = normalizeAnchor(raw.toAnchor);
    const text = typeof raw.text === 'string' && raw.text.length > 0 ? raw.text.slice(0, 400) : undefined;
    return {
      id,
      type: rawType,
      x1,
      y1,
      x2,
      y2,
      ...(fromAnchor ? { fromAnchor } : {}),
      ...(toAnchor ? { toAnchor } : {}),
      ...(text ? { text } : {}),
      stroke: normalizeStrokeTone(raw.stroke),
      strokeWidth: normalizeStrokeWidth(raw.strokeWidth),
    };
  }

  if (rawType === 'text') {
    const x = finiteNum(raw.x, 0);
    const y = finiteNum(raw.y, 0);
    const width = Math.max(40, Math.abs(finiteNum(raw.width, 160)));
    const height = Math.max(24, Math.abs(finiteNum(raw.height, 36)));
    const text = typeof raw.text === 'string' ? raw.text.slice(0, 2000) : 'Text';
    const fontSize: TextSize =
      raw.fontSize === 'sm' || raw.fontSize === 'lg' || raw.fontSize === 'md'
        ? raw.fontSize
        : 'md';
    return {
      id,
      type: 'text',
      x,
      y,
      width,
      height,
      text,
      fontSize,
      stroke: normalizeStrokeTone(raw.stroke),
    };
  }

  if (rawType === 'freehand') {
    if (!Array.isArray(raw.points) || raw.points.length === 0) {
      warnings.push(`Skipped empty freehand object '${id}'.`);
      return null;
    }
    const points: Array<[number, number]> = [];
    for (const pt of raw.points) {
      if (
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === 'number' &&
        Number.isFinite(pt[0]) &&
        typeof pt[1] === 'number' &&
        Number.isFinite(pt[1])
      ) {
        points.push([Math.round(pt[0] * 100) / 100, Math.round(pt[1] * 100) / 100]);
      }
      if (points.length >= 4000) break;
    }
    if (points.length === 0) {
      warnings.push(`Skipped invalid freehand points for '${id}'.`);
      return null;
    }
    return {
      id,
      type: 'freehand',
      points,
      stroke: normalizeStrokeTone(raw.stroke),
      strokeWidth: normalizeStrokeWidth(raw.strokeWidth),
    };
  }

  warnings.push(`Skipped unsupported board object type '${rawType}'.`);
  return null;
}

export function parseBoardDocument(rawText: string, fallbackTitle = 'Untitled Board'): ParseBoardResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      doc: createEmptyBoardDocument(fallbackTitle),
      migratedFromVersion: null,
      corruptError: null,
      versionError: null,
      warnings: [],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      doc: null,
      migratedFromVersion: null,
      corruptError: `Invalid JSON in board file: ${err instanceof Error ? err.message : String(err)}`,
      versionError: null,
      warnings: [],
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      doc: null,
      migratedFromVersion: null,
      corruptError: 'Malformed board document: expected a JSON object.',
      versionError: null,
      warnings: [],
    };
  }

  const root = parsed as Record<string, unknown>;
  if (root.format !== undefined && root.format !== BOARD_FORMAT_ID) {
    return {
      doc: null,
      migratedFromVersion: null,
      corruptError: `Unexpected board format '${String(root.format)}'. Expected '${BOARD_FORMAT_ID}'.`,
      versionError: null,
      warnings: [],
    };
  }

  const rawVersion =
    typeof root.schemaVersion === 'number' && Number.isFinite(root.schemaVersion)
      ? root.schemaVersion
      : typeof root.version === 'number' && Number.isFinite(root.version)
        ? root.version
        : 0;

  if (rawVersion > CURRENT_BOARD_SCHEMA_VERSION) {
    return {
      doc: null,
      migratedFromVersion: null,
      corruptError: null,
      versionError: `Board schema version ${rawVersion} is newer than supported version ${CURRENT_BOARD_SCHEMA_VERSION}.`,
      warnings: [],
    };
  }

  if (!Array.isArray(root.objects)) {
    return {
      doc: null,
      migratedFromVersion: null,
      corruptError: 'Malformed board document: expected an "objects" array.',
      versionError: null,
      warnings: [],
    };
  }

  const warnings: string[] = [];
  const seenIds = new Set<string>();
  const objects: BoardObject[] = [];
  for (let i = 0; i < root.objects.length; i++) {
    const normalized = normalizeBoardObject(root.objects[i], i, seenIds, warnings);
    if (normalized) objects.push(normalized);
  }

  // Strip dangling connector anchors cleanly
  const shapeIds = new Set(
    objects
      .filter((o) => o.type === 'rect' || o.type === 'roundRect' || o.type === 'ellipse' || o.type === 'diamond')
      .map((o) => o.id),
  );
  for (const obj of objects) {
    if (obj.type === 'line' || obj.type === 'arrow') {
      if (obj.fromAnchor && !shapeIds.has(obj.fromAnchor.objectId)) {
        delete obj.fromAnchor;
      }
      if (obj.toAnchor && !shapeIds.has(obj.toAnchor.objectId)) {
        delete obj.toAnchor;
      }
    }
  }

  const defaults = createDefaultBoardSettings();
  const rawSettings =
    root.settings && typeof root.settings === 'object' && !Array.isArray(root.settings)
      ? (root.settings as Record<string, unknown>)
      : {};
  const rawViewport =
    rawSettings.viewport &&
    typeof rawSettings.viewport === 'object' &&
    !Array.isArray(rawSettings.viewport)
      ? (rawSettings.viewport as Record<string, unknown>)
      : {};

  const now = new Date().toISOString();
  const createdAt =
    typeof root.createdAt === 'string' && !Number.isNaN(Date.parse(root.createdAt))
      ? new Date(root.createdAt).toISOString()
      : now;
  const updatedAt =
    typeof root.updatedAt === 'string' && !Number.isNaN(Date.parse(root.updatedAt))
      ? new Date(root.updatedAt).toISOString()
      : createdAt;

  const zoomRaw = finiteNum(rawViewport.zoom, defaults.viewport.zoom);
  const gridRaw = Math.round(finiteNum(rawSettings.gridSize, defaults.gridSize));

  const doc: BoardDocumentV1 = {
    format: BOARD_FORMAT_ID,
    schemaVersion: CURRENT_BOARD_SCHEMA_VERSION,
    id:
      typeof root.id === 'string' && root.id.trim().length > 0
        ? root.id.trim().slice(0, 80)
        : createBoardId(),
    title:
      typeof root.title === 'string' && root.title.trim().length > 0
        ? root.title.trim()
        : fallbackTitle,
    createdAt,
    updatedAt,
    settings: {
      showGrid: typeof rawSettings.showGrid === 'boolean' ? rawSettings.showGrid : defaults.showGrid,
      snapToGrid:
        typeof rawSettings.snapToGrid === 'boolean' ? rawSettings.snapToGrid : defaults.snapToGrid,
      gridSize: Math.max(8, Math.min(80, gridRaw)),
      background:
        rawSettings.background === 'transparent' || rawSettings.background === 'solid'
          ? rawSettings.background
          : defaults.background,
      viewport: {
        panX: finiteNum(rawViewport.panX, 0),
        panY: finiteNum(rawViewport.panY, 0),
        zoom: Math.max(0.25, Math.min(3, zoomRaw)),
      },
    },
    objects,
  };

  return {
    doc,
    migratedFromVersion: rawVersion < CURRENT_BOARD_SCHEMA_VERSION ? rawVersion : null,
    corruptError: null,
    versionError: null,
    warnings,
  };
}

export function serializeBoardDocument(doc: BoardDocumentV1): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}
