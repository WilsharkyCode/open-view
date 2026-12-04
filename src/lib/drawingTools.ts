import { DrawingType } from '@/types/trading';

/** Sections used to group tools in the drawing toolbar menu. */
export type DrawingGroup =
  | 'lines'
  | 'channels'
  | 'pitchforks'
  | 'fibonacci'
  | 'shapes'
  | 'annotations'
  | 'positions';

/** Static metadata describing how a drawing tool behaves. */
export interface DrawingToolMeta {
  id: DrawingType;
  label: string;
  group: DrawingGroup;
  /** How many chart clicks are needed to finish the shape. */
  points: 1 | 2 | 3;
  /** Shown in the tool menu, e.g. "Alt + T". */
  shortcut?: string;
  /** Freehand tools collect points while the mouse is held down. */
  freehand?: boolean;
}

export const DRAWING_GROUP_LABELS: Record<DrawingGroup, string> = {
  lines: 'Lines',
  channels: 'Channels',
  pitchforks: 'Pitchforks',
  fibonacci: 'Fibonacci',
  shapes: 'Shapes',
  annotations: 'Annotations',
  positions: 'Positions',
};

export const DRAWING_TOOLS: DrawingToolMeta[] = [
  { id: 'trendline', label: 'Trendline', group: 'lines', points: 2, shortcut: 'Alt + T' },
  { id: 'ray', label: 'Ray', group: 'lines', points: 2 },
  { id: 'infoLine', label: 'Info line', group: 'lines', points: 2 },
  { id: 'extendedLine', label: 'Extended line', group: 'lines', points: 2 },
  { id: 'trendAngle', label: 'Trend angle', group: 'lines', points: 2 },
  { id: 'horizontal', label: 'Horizontal line', group: 'lines', points: 1, shortcut: 'Alt + H' },
  { id: 'horizontalRay', label: 'Horizontal ray', group: 'lines', points: 1, shortcut: 'Alt + J' },
  { id: 'vertical', label: 'Vertical line', group: 'lines', points: 1, shortcut: 'Alt + V' },
  { id: 'crossline', label: 'Crossline', group: 'lines', points: 1, shortcut: 'Alt + C' },

  { id: 'parallelChannel', label: 'Parallel channel', group: 'channels', points: 3 },
  { id: 'regressionTrend', label: 'Regression trend', group: 'channels', points: 2 },
  { id: 'flatTopBottom', label: 'Flat top/bottom', group: 'channels', points: 3 },
  { id: 'disjointChannel', label: 'Disjoint channel', group: 'channels', points: 3 },

  { id: 'pitchfork', label: 'Pitchfork', group: 'pitchforks', points: 3 },
  { id: 'schiffPitchfork', label: 'Schiff pitchfork', group: 'pitchforks', points: 3 },
  {
    id: 'modifiedSchiffPitchfork',
    label: 'Modified Schiff pitchfork',
    group: 'pitchforks',
    points: 3,
  },
  { id: 'insidePitchfork', label: 'Inside pitchfork', group: 'pitchforks', points: 3 },

  { id: 'fibRetracement', label: 'Fib retracement', group: 'fibonacci', points: 2 },
  { id: 'fibExtension', label: 'Fib extension', group: 'fibonacci', points: 2 },

  { id: 'rectangle', label: 'Rectangle', group: 'shapes', points: 2 },
  { id: 'ellipse', label: 'Ellipse', group: 'shapes', points: 2 },
  { id: 'brush', label: 'Brush', group: 'shapes', points: 2, freehand: true },
  { id: 'highlighter', label: 'Highlighter', group: 'shapes', points: 2, freehand: true },

  { id: 'text', label: 'Text', group: 'annotations', points: 1 },
  { id: 'callout', label: 'Callout', group: 'annotations', points: 1 },

  { id: 'longPosition', label: 'Long position', group: 'positions', points: 3 },
  { id: 'shortPosition', label: 'Short position', group: 'positions', points: 3 },
];

// Index for O(1) lookups during interaction, with a safe fallback for unknowns.
const META_BY_ID = new Map<DrawingType, DrawingToolMeta>(
  DRAWING_TOOLS.map((tool) => [tool.id, tool])
);

/** Metadata for a tool, falling back to a generic two-click definition. */
export function getDrawingToolMeta(type: DrawingType): DrawingToolMeta {
  return META_BY_ID.get(type) ?? { id: type, label: type, group: 'lines', points: 2 };
}

export function getRequiredPoints(type: DrawingType): number {
  return getDrawingToolMeta(type).points;
}

/** Type guard: is this string a known, drawable tool id? */
export function isDrawingType(tool: string): tool is DrawingType {
  return META_BY_ID.has(tool as DrawingType);
}

/** Point-count summary used by the on-chart hint, e.g. "Click point 2 of 3". */
export function getDraftHint(type: DrawingType, placed: number): string {
  const meta = getDrawingToolMeta(type);
  if (meta.freehand) return `${meta.label}: Click and drag to draw`;
  const next = Math.min(placed + 1, meta.points);
  return `${meta.label}: Click point ${next} of ${meta.points}`;
}
