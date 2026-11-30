import { DrawingType } from '@/types/trading';

export type DrawingGroup = 'lines' | 'channels' | 'pitchforks';

export interface DrawingToolMeta {
  id: DrawingType;
  label: string;
  group: DrawingGroup;
  /** How many chart clicks are needed to finish the shape. */
  points: 1 | 2 | 3;
  /** Shown in the tool menu, e.g. "Alt + T". */
  shortcut?: string;
}

export const DRAWING_GROUP_LABELS: Record<DrawingGroup, string> = {
  lines: 'Lines',
  channels: 'Channels',
  pitchforks: 'Pitchforks',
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
];

const META_BY_ID = new Map<DrawingType, DrawingToolMeta>(
  DRAWING_TOOLS.map((tool) => [tool.id, tool])
);

export function getDrawingToolMeta(type: DrawingType): DrawingToolMeta {
  return META_BY_ID.get(type) ?? { id: type, label: type, group: 'lines', points: 2 };
}

export function getRequiredPoints(type: DrawingType): number {
  return getDrawingToolMeta(type).points;
}

export function isDrawingType(tool: string): tool is DrawingType {
  return META_BY_ID.has(tool as DrawingType);
}

/** Point-count summary used by the on-chart hint, e.g. "Click point 2 of 3". */
export function getDraftHint(type: DrawingType, placed: number): string {
  const meta = getDrawingToolMeta(type);
  const next = Math.min(placed + 1, meta.points);
  return `${meta.label}: Click point ${next} of ${meta.points}`;
}
