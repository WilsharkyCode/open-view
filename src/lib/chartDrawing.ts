import {
  CandleData,
  ChartPoint,
  Drawing,
  RulerMeasurement,
  Timeframe,
} from '@/types/trading';
import { formatPrice, getTimeframeSeconds } from '@/lib/symbols';

/** A point in canvas pixel space. */
export interface PixelPoint {
  x: number;
  y: number;
}

/** A straight line between two pixel-space points. */
export interface PixelSegment {
  a: PixelPoint;
  b: PixelPoint;
}

/** Context and coordinate projections needed to render a drawing. */
export interface DrawingRenderOptions {
  width: number;
  height: number;
  logicalToX: (logical: number) => number | null;
  priceToY: (price: number) => number | null;
  selected?: boolean;
  preview?: boolean;
  candles?: CandleData[];
  timeframe?: Timeframe;
}

/** Screen-space segments, fills and draggable handles for one drawing. */
export interface DrawingGeometry {
  segments: PixelSegment[];
  polygons: PixelPoint[][];
  anchors: PixelPoint[];
}

/** Human-readable elapsed time, e.g. `2h 15m`, used in measurement cards. */
export function formatDuration(seconds: number): string {
  const abs = Math.abs(Math.round(seconds));
  if (abs < 60) return `${abs}s`;
  if (abs < 3600) {
    const m = Math.floor(abs / 60);
    return `${m}m`;
  }
  if (abs < 86400) {
    const h = Math.floor(abs / 3600);
    const m = Math.floor((abs % 3600) / 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(abs / 86400);
  const h = Math.floor((abs % 86400) / 3600);
  return h > 0 ? `${d}d ${h}h` : `${d}d`;
}

/** Project a logical/price chart point onto the canvas, or null if off-scale. */
export function pointToPixel(
  point: ChartPoint,
  logicalToX: (logical: number) => number | null,
  priceToY: (price: number) => number | null
): PixelPoint | null {
  const x = logicalToX(point.logical);
  const y = priceToY(point.price);
  if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y };
}

// Convert a hex accent colour into an rgba() string with the given opacity.
function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(41, 98, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Liang–Barsky clip of the parametric line a + t*(b-a) against the drawing area.
 * `segment` keeps t in [0,1], `ray` keeps t >= 0, `line` is infinite in both directions.
 */
function clipLine(
  a: PixelPoint,
  b: PixelPoint,
  width: number,
  height: number,
  mode: 'segment' | 'ray' | 'line'
): PixelSegment | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) {
    return mode === 'segment' ? { a, b } : null;
  }

  let t0 = mode === 'line' ? -1e9 : 0;
  let t1 = mode === 'line' ? 1e9 : mode === 'ray' ? 1e9 : 1;

  const edges: Array<[number, number]> = [
    [-dx, a.x],
    [dx, width - a.x],
    [-dy, a.y],
    [dy, height - a.y],
  ];

  for (const [p, q] of edges) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }

  if (t0 > t1) return null;
  return {
    a: { x: a.x + dx * t0, y: a.y + dy * t0 },
    b: { x: a.x + dx * t1, y: a.y + dy * t1 },
  };
}

function lineYAtX(origin: PixelPoint, dir: PixelPoint, x: number): number {
  if (Math.abs(dir.x) < 1e-9) return origin.y;
  return origin.y + (dir.y / dir.x) * (x - origin.x);
}

// Endpoints of a fitted line plus the half-width of its channel band.
interface RegressionLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  offset: number;
}

// Least-squares fit of closing prices across the drawing's logical span.
function computeRegression(
  drawing: Drawing,
  opts: DrawingRenderOptions
): RegressionLine | null {
  const candles = opts.candles;
  if (!candles || candles.length < 2 || drawing.points.length < 2) return null;

  const lo = Math.min(drawing.points[0].logical, drawing.points[1].logical);
  const hi = Math.max(drawing.points[0].logical, drawing.points[1].logical);
  const start = Math.max(0, Math.floor(lo));
  const end = Math.min(candles.length - 1, Math.ceil(hi));
  if (end - start < 1) return null;

  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let i = start; i <= end; i++) {
    const x = i;
    const y = candles[i].close;
    n += 1;
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
  }

  const denom = n * sxx - sx * sx;
  if (Math.abs(denom) < 1e-9) return null;

  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;

  const x1 = opts.logicalToX(lo);
  const x2 = opts.logicalToX(hi);
  const y1 = opts.priceToY(intercept + slope * lo);
  const y2 = opts.priceToY(intercept + slope * hi);
  const ya = opts.priceToY(drawing.points[0].price);
  const yb = opts.priceToY(drawing.points[1].price);

  if (x1 === null || x2 === null || y1 === null || y2 === null || ya === null || yb === null) {
    return null;
  }
  if (![x1, x2, y1, y2, ya, yb].every(Number.isFinite)) return null;

  const offset = Math.max(8, Math.abs(yb - ya) / 2);
  return { x1, y1, x2, y2, offset };
}

/** Screen-space geometry shared by rendering and hit-testing. */
export function getDrawingGeometry(
  drawing: Drawing,
  opts: DrawingRenderOptions
): DrawingGeometry | null {
  const { width, height } = opts;
  const pts: PixelPoint[] = [];
  for (const point of drawing.points) {
    const px = pointToPixel(point, opts.logicalToX, opts.priceToY);
    if (!px) return null;
    pts.push(px);
  }
  if (pts.length === 0) return null;

  const geometry: DrawingGeometry = { segments: [], polygons: [], anchors: [] };
  const [p1, p2, p3] = pts;

  switch (drawing.type) {
    case 'horizontal': {
      geometry.segments.push({ a: { x: 0, y: p1.y }, b: { x: width, y: p1.y } });
      geometry.anchors.push(p1);
      break;
    }
    case 'horizontalRay': {
      geometry.segments.push({ a: p1, b: { x: width, y: p1.y } });
      geometry.anchors.push(p1);
      break;
    }
    case 'vertical': {
      geometry.segments.push({ a: { x: p1.x, y: 0 }, b: { x: p1.x, y: height } });
      geometry.anchors.push(p1);
      break;
    }
    case 'crossline': {
      geometry.segments.push({ a: { x: 0, y: p1.y }, b: { x: width, y: p1.y } });
      geometry.segments.push({ a: { x: p1.x, y: 0 }, b: { x: p1.x, y: height } });
      geometry.anchors.push(p1);
      break;
    }
    case 'trendline':
    case 'infoLine':
    case 'trendAngle': {
      if (!p2) return null;
      geometry.segments.push({ a: p1, b: p2 });
      geometry.anchors.push(p1, p2);
      break;
    }
    case 'ray': {
      if (!p2) return null;
      const seg = clipLine(p1, p2, width, height, 'ray');
      if (seg) geometry.segments.push(seg);
      geometry.anchors.push(p1, p2);
      break;
    }
    case 'extendedLine': {
      if (!p2) return null;
      const seg = clipLine(p1, p2, width, height, 'line');
      if (seg) geometry.segments.push(seg);
      geometry.anchors.push(p1, p2);
      break;
    }
    case 'regressionTrend': {
      if (!p2) return null;
      const reg = computeRegression(drawing, opts);
      if (!reg) return null;
      const { x1, y1, x2, y2, offset } = reg;
      geometry.segments.push({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
      geometry.segments.push({
        a: { x: x1, y: y1 - offset },
        b: { x: x2, y: y2 - offset },
      });
      geometry.segments.push({
        a: { x: x1, y: y1 + offset },
        b: { x: x2, y: y2 + offset },
      });
      geometry.polygons.push([
        { x: x1, y: y1 - offset },
        { x: x2, y: y2 - offset },
        { x: x2, y: y2 + offset },
        { x: x1, y: y1 + offset },
      ]);
      geometry.anchors.push(p1, p2);
      break;
    }
    case 'parallelChannel':
    case 'disjointChannel': {
      if (!p2 || !p3) return null;
      const delta = { x: p2.x - p1.x, y: p2.y - p1.y };
      const q2 = { x: p3.x + delta.x, y: p3.y + delta.y };
      geometry.segments.push({ a: p1, b: p2 });
      geometry.segments.push({ a: p3, b: q2 });
      geometry.polygons.push([p1, p2, q2, p3]);
      geometry.anchors.push(p1, p2, p3);
      break;
    }
    case 'flatTopBottom': {
      if (!p2 || !p3) return null;
      const leftPoint = p1.x <= p2.x ? p1 : p2;
      const rightPoint = p1.x <= p2.x ? p2 : p1;
      const left = leftPoint.x;
      const right = rightPoint.x;
      const flatY = p3.y;
      geometry.segments.push({ a: p1, b: p2 });
      geometry.segments.push({ a: { x: left, y: flatY }, b: { x: right, y: flatY } });
      geometry.polygons.push([
        leftPoint,
        rightPoint,
        { x: right, y: flatY },
        { x: left, y: flatY },
      ]);
      geometry.anchors.push(p1, p2, p3);
      break;
    }
    case 'pitchfork':
    case 'schiffPitchfork':
    case 'modifiedSchiffPitchfork':
    case 'insidePitchfork': {
      if (!p2 || !p3) return null;
      const mid = { x: (p2.x + p3.x) / 2, y: (p2.y + p3.y) / 2 };
      let origin = p1;
      if (drawing.type === 'schiffPitchfork') {
        origin = { x: p1.x, y: (p1.y + mid.y) / 2 };
      } else if (drawing.type === 'modifiedSchiffPitchfork') {
        origin = { x: (p1.x + mid.x) / 2, y: p1.y };
      } else if (drawing.type === 'insidePitchfork') {
        origin = { x: (p1.x + mid.x) / 2, y: (p1.y + mid.y) / 2 };
      }

      const dir = { x: mid.x - origin.x, y: mid.y - origin.y };
      const median = clipLine(origin, mid, width, height, 'line');
      const throughB = clipLine(
        p2,
        { x: p2.x + dir.x, y: p2.y + dir.y },
        width,
        height,
        'line'
      );
      const throughC = clipLine(
        p3,
        { x: p3.x + dir.x, y: p3.y + dir.y },
        width,
        height,
        'line'
      );

      if (median) geometry.segments.push(median);
      if (throughB) geometry.segments.push(throughB);
      if (throughC) geometry.segments.push(throughC);

      if (Math.abs(dir.x) > 1) {
        geometry.polygons.push([
          { x: 0, y: lineYAtX(p2, dir, 0) },
          { x: width, y: lineYAtX(p2, dir, width) },
          { x: width, y: lineYAtX(p3, dir, width) },
          { x: 0, y: lineYAtX(p3, dir, 0) },
        ]);
      }

      geometry.anchors.push(p1, p2, p3);
      break;
    }
    case 'fibRetracement':
    case 'fibExtension': {
      if (!p2) return null;
      const ratios =
        drawing.type === 'fibRetracement'
          ? [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]
          : [0, 0.382, 0.618, 1, 1.272, 1.618, 2.618];
      for (const ratio of ratios) {
        const y = p1.y + (p2.y - p1.y) * ratio;
        geometry.segments.push({ a: { x: 0, y }, b: { x: width, y } });
      }
      geometry.polygons.push([
        { x: 0, y: p1.y },
        { x: width, y: p1.y },
        { x: width, y: p2.y },
        { x: 0, y: p2.y },
      ]);
      geometry.anchors.push(p1, p2);
      break;
    }
    case 'rectangle': {
      if (!p2) return null;
      const corners = [
        p1,
        { x: p2.x, y: p1.y },
        p2,
        { x: p1.x, y: p2.y },
      ];
      geometry.polygons.push(corners);
      for (let i = 0; i < corners.length; i++) {
        geometry.segments.push({ a: corners[i], b: corners[(i + 1) % corners.length] });
      }
      geometry.anchors.push(p1, p2);
      break;
    }
    case 'ellipse': {
      if (!p2) return null;
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const rx = Math.max(2, Math.abs(p2.x - p1.x) / 2);
      const ry = Math.max(2, Math.abs(p2.y - p1.y) / 2);
      const outline: PixelPoint[] = [];
      for (let i = 0; i <= 48; i++) {
        const angle = (i / 48) * Math.PI * 2;
        outline.push({
          x: cx + Math.cos(angle) * rx,
          y: cy + Math.sin(angle) * ry,
        });
      }
      geometry.polygons.push(outline);
      for (let i = 1; i < outline.length; i++) {
        geometry.segments.push({ a: outline[i - 1], b: outline[i] });
      }
      geometry.anchors.push(p1, p2);
      break;
    }
    case 'brush':
    case 'highlighter': {
      for (let i = 1; i < pts.length; i++) {
        geometry.segments.push({ a: pts[i - 1], b: pts[i] });
      }
      if (pts.length > 0) geometry.anchors.push(pts[0], pts[pts.length - 1]);
      break;
    }
    case 'text':
    case 'callout': {
      // A tiny invisible segment makes the label hit-testable.
      geometry.segments.push({ a: p1, b: { x: p1.x + 1, y: p1.y } });
      geometry.anchors.push(p1);
      break;
    }
    case 'longPosition':
    case 'shortPosition': {
      if (!p2 || !p3) return null;
      for (const point of [p1, p2, p3]) {
        geometry.segments.push({ a: { x: 0, y: point.y }, b: { x: width, y: point.y } });
      }
      geometry.polygons.push([
        { x: 0, y: p2.y },
        { x: width, y: p2.y },
        { x: width, y: p3.y },
        { x: 0, y: p3.y },
      ]);
      geometry.anchors.push(p1, p2, p3);
      break;
    }
    default:
      return null;
  }

  return geometry;
}

/** Draw the circular drag handle shown on selected/preview drawings. */
export function drawAnchorHandle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#131722';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

// Two-line measurement card, flipped to stay inside the visible canvas.
function drawInfoCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  line1: string,
  line2: string,
  accent: string,
  width: number,
  height: number
) {
  ctx.save();
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  const w1 = ctx.measureText(line1).width;
  ctx.font = '500 11px Inter, system-ui, sans-serif';
  const w2 = ctx.measureText(line2).width;

  const boxW = Math.max(w1, w2) + 20;
  const boxH = 44;
  let cardX = x + 12;
  let cardY = y - boxH - 10;

  if (cardX + boxW > width - 8) cardX = x - boxW - 12;
  if (cardX < 8) cardX = 8;
  if (cardY + boxH > height - 8) cardY = y + 10;
  if (cardY < 8) cardY = 8;

  ctx.fillStyle = accent;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, boxW, boxH, 6);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'top';
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  ctx.fillText(line1, cardX + 10, cardY + 7);
  ctx.font = '500 11px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillText(line2, cardX + 10, cardY + 24);
  ctx.restore();
}

// Price/percent/bars/duration readout for an info line, preferring real bar times.
function measureDelta(
  drawing: Drawing,
  opts: DrawingRenderOptions
): { line1: string; line2: string; up: boolean } | null {
  if (drawing.points.length < 2) return null;
  const [p1, p2] = drawing.points;
  const priceDiff = p2.price - p1.price;
  const pctDiff = p1.price !== 0 ? (priceDiff / p1.price) * 100 : 0;
  const sign = priceDiff >= 0 ? '+' : '-';
  const bars = Math.abs(Math.round(p2.logical) - Math.round(p1.logical));

  let elapsedSec = bars * getTimeframeSeconds(opts.timeframe ?? '1D');
  const candles = opts.candles;
  if (candles && candles.length > 0) {
    const idx1 = Math.round(p1.logical);
    const idx2 = Math.round(p2.logical);
    if (candles[idx1] && candles[idx2]) {
      elapsedSec = Math.abs(candles[idx2].time - candles[idx1].time);
    }
  }

  return {
    line1: `${sign}${formatPrice(Math.abs(priceDiff))} (${sign}${Math.abs(pctDiff).toFixed(2)}%)`,
    line2: `${bars} ${bars === 1 ? 'bar' : 'bars'}, ${formatDuration(elapsedSec)}`,
    up: priceDiff >= 0,
  };
}

/** Paint one drawing onto the overlay canvas with its labels and handles. */
export function renderDrawing(
  ctx: CanvasRenderingContext2D,
  drawing: Drawing,
  opts: DrawingRenderOptions
) {
  const geometry = getDrawingGeometry(drawing, opts);
  if (!geometry) return;

  const { width, height, selected, preview } = opts;
  const accent = drawing.color;

  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = selected ? drawing.lineWidth + 1 : drawing.lineWidth;
  if (drawing.type === 'highlighter' && !preview) {
    ctx.lineWidth = Math.max(7, drawing.lineWidth * 4);
    ctx.globalAlpha = 0.35;
  }
  if (preview) ctx.setLineDash([5, 4]);
  else if (drawing.lineStyle === 'dashed') ctx.setLineDash([9, 5]);
  else if (drawing.lineStyle === 'dotted') ctx.setLineDash([2, 4]);

  // Channel / pitchfork fill
  for (const poly of geometry.polygons) {
    if (poly.length < 3) continue;
    ctx.beginPath();
    poly.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fillStyle = withAlpha(accent, selected ? 0.16 : 0.1);
    ctx.fill();
  }

  for (const seg of geometry.segments) {
    ctx.beginPath();
    ctx.moveTo(seg.a.x, seg.a.y);
    ctx.lineTo(seg.b.x, seg.b.y);
    ctx.stroke();
  }

  // Right-edge price badge for plain horizontal lines
  if (drawing.type === 'horizontal') {
    const y = geometry.anchors[0]?.y;
    if (y !== undefined && Number.isFinite(y)) {
      const label = formatPrice(drawing.points[0].price);
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const padX = 6;
      const textW = ctx.measureText(label).width;
      const boxW = textW + padX * 2;
      const boxH = 18;
      const boxX = Math.max(0, width - boxW - 2);
      const boxY = Math.max(2, Math.min(height - boxH - 2, y - boxH / 2));

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 3);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, boxX + padX, boxY + boxH / 2);
    }
  }

  // Measurement card for info lines
  if (drawing.type === 'infoLine' && geometry.anchors.length >= 2) {
    const delta = measureDelta(drawing, opts);
    if (delta) {
      const midX = (geometry.anchors[0].x + geometry.anchors[1].x) / 2;
      const midY = (geometry.anchors[0].y + geometry.anchors[1].y) / 2;
      drawInfoCard(
        ctx,
        midX,
        midY,
        delta.line1,
        delta.line2,
        delta.up ? '#089981' : '#f23645',
        width,
        height
      );
    }
  }

  // Angle read-out for trend angle
  if (drawing.type === 'trendAngle' && geometry.anchors.length >= 2) {
    const [a, b] = geometry.anchors;
    let deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (deg > 90) deg -= 180;
    if (deg < -90) deg += 180;

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = withAlpha(accent, 0.8);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(a.x + 40, a.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const label = `${deg.toFixed(1)}°`;
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const boxW = textW + 12;
    const boxH = 18;
    const boxX = a.x + 46;
    const boxY = a.y - boxH / 2;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 3);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, boxX + 6, boxY + boxH / 2);
    ctx.restore();
  }

  if (
    drawing.type === 'fibRetracement' ||
    drawing.type === 'fibExtension'
  ) {
    const p1Price = drawing.points[0]?.price ?? 0;
    const p2Price = drawing.points[1]?.price ?? p1Price;
    const ratios =
      drawing.type === 'fibRetracement'
        ? [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]
        : [0, 0.382, 0.618, 1, 1.272, 1.618, 2.618];
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = withAlpha(accent, 0.9);
    for (const ratio of ratios) {
      const index = geometry.segments[ratio === 0 ? 0 : ratios.indexOf(ratio)];
      const y = index?.a.y ?? geometry.anchors[0]?.y ?? 0;
      if (!Number.isFinite(y)) continue;
      ctx.fillText(
        `${(ratio * 100).toFixed(1)}%  ${formatPrice(p1Price + (p2Price - p1Price) * ratio)}`,
        6,
        Math.max(10, Math.min(height - 10, y - 7))
      );
    }
  }

  if (drawing.type === 'longPosition' || drawing.type === 'shortPosition') {
    const labels =
      drawing.type === 'longPosition'
        ? ['ENTRY', 'STOP', 'TARGET']
        : ['ENTRY', 'STOP', 'TARGET'];
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    geometry.anchors.slice(0, 3).forEach((anchor, index) => {
      const y = Math.max(10, Math.min(height - 10, anchor.y - 8));
      const text = labels[index];
      const textW = ctx.measureText(text).width;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(width - textW - 12, y - 8, textW + 10, 16, 3);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, width - textW - 7, y);
    });
  }

  if (drawing.type === 'text' || drawing.type === 'callout') {
    const anchor = geometry.anchors[0];
    if (anchor) {
      const label = drawing.text || (drawing.type === 'text' ? 'Text' : 'Callout');
      ctx.font = '600 11px Inter, system-ui, sans-serif';
      const textW = ctx.measureText(label).width;
      const boxW = textW + 14;
      const boxH = 22;
      const x = Math.max(2, Math.min(anchor.x, width - boxW - 2));
      const y = Math.max(2, Math.min(anchor.y - boxH - 6, height - boxH - 2));
      ctx.fillStyle = withAlpha(accent, 0.18);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();
      if (drawing.type === 'callout') {
        ctx.beginPath();
        ctx.moveTo(x + 12, y + boxH);
        ctx.lineTo(x + 6, y + boxH + 8);
        ctx.lineTo(x + 20, y + boxH);
        ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + 7, y + boxH / 2);
    }
  }

  if (selected || preview) {
    for (const anchor of geometry.anchors) {
      drawAnchorHandle(ctx, anchor.x, anchor.y, accent);
    }
  }

  ctx.restore();
}

/** Draw the shaded ruler box, arrow and price/time summary between two points. */
export function renderRuler(
  ctx: CanvasRenderingContext2D,
  ruler: RulerMeasurement,
  width: number,
  height: number,
  logicalToX: (logical: number) => number | null,
  priceToY: (price: number) => number | null,
  candles: CandleData[],
  timeframe: Timeframe
) {
  const p1 = pointToPixel(ruler.p1, logicalToX, priceToY);
  const p2 = pointToPixel(ruler.p2, logicalToX, priceToY);
  if (!p1 || !p2) return;

  const priceDiff = ruler.p2.price - ruler.p1.price;
  const pctDiff = ruler.p1.price !== 0 ? (priceDiff / ruler.p1.price) * 100 : 0;
  const isUp = priceDiff >= 0;

  const accent = isUp ? '#2962ff' : '#f23645';
  const fill = isUp ? 'rgba(41, 98, 255, 0.16)' : 'rgba(242, 54, 69, 0.16)';

  const left = Math.min(p1.x, p2.x);
  const top = Math.min(p1.y, p2.y);
  const rectW = Math.abs(p2.x - p1.x);
  const rectH = Math.abs(p2.y - p1.y);

  ctx.save();

  // Shaded measurement box
  ctx.fillStyle = fill;
  ctx.fillRect(left, top, rectW, rectH);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1;
  ctx.strokeRect(left, top, rectW, rectH);

  // Dashed center cross-axes inside box
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(p1.x, (p1.y + p2.y) / 2);
  ctx.lineTo(p2.x, (p1.y + p2.y) / 2);
  ctx.moveTo((p1.x + p2.x) / 2, p1.y);
  ctx.lineTo((p1.x + p2.x) / 2, p2.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Arrowhead from p1 -> p2
  const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
  if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 12) {
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const headLen = 8;
    ctx.beginPath();
    ctx.moveTo(p2.x, p2.y);
    ctx.lineTo(
      p2.x - headLen * Math.cos(angle - Math.PI / 6),
      p2.y - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      p2.x - headLen * Math.cos(angle + Math.PI / 6),
      p2.y - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
  }

  drawAnchorHandle(ctx, p1.x, p1.y, accent);
  drawAnchorHandle(ctx, p2.x, p2.y, accent);

  // Calculate bar count & time elapsed
  const bars = Math.abs(Math.round(ruler.p2.logical) - Math.round(ruler.p1.logical));
  const idx1 = Math.max(0, Math.min(candles.length - 1, Math.round(ruler.p1.logical)));
  const idx2 = Math.max(0, Math.min(candles.length - 1, Math.round(ruler.p2.logical)));
  let elapsedSec = bars * getTimeframeSeconds(timeframe);
  if (
    candles[idx1] &&
    candles[idx2] &&
    Math.round(ruler.p1.logical) >= 0 &&
    Math.round(ruler.p2.logical) < candles.length
  ) {
    elapsedSec = Math.abs(candles[idx2].time - candles[idx1].time);
  }

  const sign = priceDiff >= 0 ? '+' : '-';
  const line1 = `${sign}${formatPrice(Math.abs(priceDiff))} (${sign}${Math.abs(pctDiff).toFixed(2)}%)`;
  const line2 = `${bars} ${bars === 1 ? 'bar' : 'bars'}, ${formatDuration(elapsedSec)}`;

  ctx.font = '600 12px Inter, system-ui, sans-serif';
  const w1 = ctx.measureText(line1).width;
  ctx.font = '500 11px Inter, system-ui, sans-serif';
  const w2 = ctx.measureText(line2).width;

  const boxW = Math.max(w1, w2) + 20;
  const boxH = 44;
  let cardX = p2.x + 12;
  let cardY = isUp ? p2.y - boxH - 10 : p2.y + 10;

  if (cardX + boxW > width - 8) cardX = p2.x - boxW - 12;
  if (cardX < 8) cardX = 8;
  if (cardY + boxH > height - 8) cardY = p2.y - boxH - 10;
  if (cardY < 8) cardY = 8;

  ctx.fillStyle = accent;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, boxW, boxH, 6);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'top';
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  ctx.fillText(line1, cardX + 10, cardY + 7);
  ctx.font = '500 11px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillText(line2, cardX + 10, cardY + 24);

  ctx.restore();
}

// Shortest distance from a point to a line segment (clamped projection).
function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Topmost drawing whose handle or stroke lies within `threshold` pixels. */
export function hitTestDrawing(
  px: number,
  py: number,
  drawings: Drawing[],
  opts: DrawingRenderOptions,
  threshold = 8
): string | null {
  for (let i = drawings.length - 1; i >= 0; i--) {
    const drawing = drawings[i];
    const geometry = getDrawingGeometry(drawing, opts);
    if (!geometry) continue;

    // Anchors first so selected handles stay easy to grab
    for (const anchor of geometry.anchors) {
      if (Math.hypot(px - anchor.x, py - anchor.y) <= threshold + 2) {
        return drawing.id;
      }
    }

    for (const seg of geometry.segments) {
      if (distToSegment(px, py, seg.a.x, seg.a.y, seg.b.x, seg.b.y) <= threshold) {
        return drawing.id;
      }
    }
  }
  return null;
}

/** Rolling simple moving average using a running sum over `period` closes. */
export function computeSMA(candles: CandleData[], period: number) {
  const result: { time: number; value: number }[] = [];
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) sum -= candles[i - period].close;
    if (i >= period - 1) {
      result.push({ time: candles[i].time, value: sum / period });
    }
  }
  return result;
}

/** Exponential moving average seeded with the first close. */
export function computeEMA(candles: CandleData[], period: number) {
  const result: { time: number; value: number }[] = [];
  if (candles.length === 0) return result;
  const k = 2 / (period + 1);
  let ema = candles[0].close;
  for (let i = 0; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    if (i >= period - 1) {
      result.push({ time: candles[i].time, value: ema });
    }
  }
  return result;
}

/** Bollinger Bands: middle SMA plus upper/lower bands at `multiplier` σ. */
export function computeBollingerBands(
  candles: CandleData[],
  period = 20,
  multiplier = 2
) {
  const middle: { time: number; value: number }[] = [];
  const upper: { time: number; value: number }[] = [];
  const lower: { time: number; value: number }[] = [];
  if (candles.length < period) return { middle, upper, lower };

  let sum = 0;
  let sumSquares = 0;
  for (let i = 0; i < candles.length; i++) {
    const close = candles[i].close;
    sum += close;
    sumSquares += close * close;
    if (i >= period) {
      const dropped = candles[i - period].close;
      sum -= dropped;
      sumSquares -= dropped * dropped;
    }
    if (i < period - 1) continue;

    const mean = sum / period;
    const variance = Math.max(0, sumSquares / period - mean * mean);
    const deviation = Math.sqrt(variance) * multiplier;
    const time = candles[i].time;
    middle.push({ time, value: mean });
    upper.push({ time, value: mean + deviation });
    lower.push({ time, value: mean - deviation });
  }
  return { middle, upper, lower };
}

/** Wilder's Relative Strength Index (RSI), 0–100 scale. */
export function computeRSI(candles: CandleData[], period = 14) {
  const result: { time: number; value: number }[] = [];
  if (candles.length <= period || period <= 0) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gainSum += diff;
    else lossSum += -diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  const toRsi = (g: number, l: number) =>
    l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);

  result.push({ time: candles[period].time, value: toRsi(avgGain, avgLoss) });

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff >= 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result.push({ time: candles[i].time, value: toRsi(avgGain, avgLoss) });
  }

  return result;
}
