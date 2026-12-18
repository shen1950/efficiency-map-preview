import { fmtAxis, trimNumber } from "./format.ts";

export interface ValueRange {
  min: number;
  max: number;
}

export type NullReason = "" | "zero-torque" | "infeasible" | "unknown";

export interface LossValues {
  copper: number | null;
  iron: number | null;
  mechanical: number | null;
  stray: number | null;
  input: number | null;
  output: number | null;
}

export interface HeatmapInput {
  speedRpm: number[];
  torqueNm: number[];
  efficiencyPct: (number | null)[][];
  feasible?: (boolean | null)[][] | null;
  phaseCurrent?: (number | null)[][] | null;
  currentAngle?: (number | null)[][] | null;
  losses?: {
    copper?: (number | null)[][] | null;
    iron?: (number | null)[][] | null;
    mechanical?: (number | null)[][] | null;
    stray?: (number | null)[][] | null;
    input?: (number | null)[][] | null;
    output?: (number | null)[][] | null;
  } | null;
}

export interface HeatmapCell {
  i: number;
  j: number;
  speed: number;
  torque: number;
  efficiency: number | null;
  feasible: boolean | null;
  phaseCurrent: number | null;
  currentAngle: number | null;
  losses: LossValues;
  nullReason: NullReason;
  color: string;
  textColor: string;
  isMax: boolean;
}

export interface HeatmapModel {
  speeds: number[];
  torques: number[];
  rows: HeatmapCell[][];
  range: ValueRange | null;
  maxPoint: { i: number; j: number; value: number } | null;
  minPoint: { i: number; j: number; value: number } | null;
  validCount: number;
  nullCount: number;
  zeroTorqueNullCount: number;
  infeasibleCount: number;
  legendTicks: number[];
}

export const NULL_CELL_COLOR = "#e5e7eb";
export const NULL_CELL_TEXT = "#374151";
export const MAX_RING_COLOR = "#111827";

interface PaletteStop {
  t: number;
  rgb: readonly [number, number, number];
}

const PALETTE: readonly PaletteStop[] = [
  { t: 0.0, rgb: [49, 54, 149] },
  { t: 0.2, rgb: [69, 117, 180] },
  { t: 0.4, rgb: [116, 173, 209] },
  { t: 0.55, rgb: [171, 217, 233] },
  { t: 0.7, rgb: [254, 224, 144] },
  { t: 0.85, rgb: [253, 174, 97] },
  { t: 1.0, rgb: [215, 48, 39] },
];

export const PALETTE_STOPS = PALETTE.map((stop) => ({ t: stop.t, color: rgbToHex(stop.rgb) }));

const LAYOUT_LEFT = 58;
const LAYOUT_TOP = 10;
const LAYOUT_RIGHT = 14;
const X_TICK_HEIGHT = 44;
const LEGEND_AREA_HEIGHT = 52;
const MAX_TICKS = 12;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function hex2(n: number): string {
  return Math.round(clamp01(n / 255) * 255)
    .toString(16)
    .padStart(2, "0");
}

export function rgbToHex(rgb: readonly [number, number, number]): string {
  return `#${hex2(rgb[0])}${hex2(rgb[1])}${hex2(rgb[2])}`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function paletteRgb(t: number): [number, number, number] {
  const clamped = clamp01(t);
  for (let k = 0; k < PALETTE.length - 1; k += 1) {
    const a = PALETTE[k];
    const b = PALETTE[k + 1];
    if (clamped >= a.t && clamped <= b.t) {
      const span = b.t - a.t;
      const local = span === 0 ? 0 : (clamped - a.t) / span;
      return [lerp(a.rgb[0], b.rgb[0], local), lerp(a.rgb[1], b.rgb[1], local), lerp(a.rgb[2], b.rgb[2], local)];
    }
  }
  const last = PALETTE[PALETTE.length - 1];
  return [last.rgb[0], last.rgb[1], last.rgb[2]];
}

export function paletteColor(t: number): string {
  return rgbToHex(paletteRgb(t));
}

export function luminanceOfRgb(rgb: readonly [number, number, number]): number {
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
}

export function textColorForRgb(rgb: readonly [number, number, number]): string {
  return luminanceOfRgb(rgb) > 0.6 ? "#1f2328" : "#ffffff";
}

export function paletteTextColor(t: number): string {
  return textColorForRgb(paletteRgb(t));
}

export function computeRange(efficiencyPct: (number | null)[][]): ValueRange | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const row of efficiencyPct) {
    for (const value of row) {
      if (typeof value === "number" && Number.isFinite(value)) {
        if (value < min) min = value;
        if (value > max) max = value;
      }
    }
  }
  if (min === Number.POSITIVE_INFINITY || max === Number.NEGATIVE_INFINITY) return null;
  return { min, max };
}

export function normalizeToRange(value: number, range: ValueRange | null): number {
  if (range === null) return 0.5;
  const span = range.max - range.min;
  if (span <= 1e-12) return 0.5;
  return clamp01((value - range.min) / span);
}

export function colorForValue(value: number | null, range: ValueRange | null): string {
  if (value === null || !Number.isFinite(value)) return NULL_CELL_COLOR;
  return paletteColor(normalizeToRange(value, range));
}

export function textColorForValue(value: number | null, range: ValueRange | null): string {
  if (value === null || !Number.isFinite(value)) return NULL_CELL_TEXT;
  return paletteTextColor(normalizeToRange(value, range));
}

export function legendTicks(range: ValueRange | null, count = 5): number[] {
  if (range === null) return [];
  const n = Math.max(2, Math.trunc(count));
  if (Math.abs(range.max - range.min) <= 1e-12) return [range.min];
  const ticks: number[] = [];
  for (let k = 0; k < n; k += 1) {
    ticks.push(lerp(range.min, range.max, k / (n - 1)));
  }
  return ticks;
}

function cellNumber(grid: (number | null)[][] | null | undefined, i: number, j: number): number | null {
  if (!grid) return null;
  const row = grid[i];
  if (!row) return null;
  const value = row[j];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function cellBool(grid: (boolean | null)[][] | null | undefined, i: number, j: number): boolean | null {
  if (!grid) return null;
  const row = grid[i];
  if (!row) return null;
  const value = row[j];
  return typeof value === "boolean" ? value : null;
}

export function buildHeatmapModel(input: HeatmapInput): HeatmapModel {
  const speeds = input.speedRpm;
  const torques = input.torqueNm;
  const range = computeRange(input.efficiencyPct);
  const rows: HeatmapCell[][] = [];
  let maxPoint: { i: number; j: number; value: number } | null = null;
  let minPoint: { i: number; j: number; value: number } | null = null;
  let validCount = 0;
  let nullCount = 0;
  let zeroTorqueNullCount = 0;
  let infeasibleCount = 0;

  for (let i = 0; i < speeds.length; i += 1) {
    const row: HeatmapCell[] = [];
    for (let j = 0; j < torques.length; j += 1) {
      const raw = input.efficiencyPct[i]?.[j];
      const efficiency = typeof raw === "number" && Number.isFinite(raw) ? raw : null;
      const feasible = cellBool(input.feasible, i, j);
      const torque = torques[j];
      let nullReason: NullReason = "";
      if (efficiency === null) {
        nullCount += 1;
        if (torque === 0) {
          nullReason = "zero-torque";
          zeroTorqueNullCount += 1;
        } else if (feasible === false) {
          nullReason = "infeasible";
          infeasibleCount += 1;
        } else {
          nullReason = "unknown";
        }
      } else {
        validCount += 1;
        if (maxPoint === null || efficiency > maxPoint.value) maxPoint = { i, j, value: efficiency };
        if (minPoint === null || efficiency < minPoint.value) minPoint = { i, j, value: efficiency };
      }
      row.push({
        i,
        j,
        speed: speeds[i],
        torque,
        efficiency,
        feasible,
        phaseCurrent: cellNumber(input.phaseCurrent, i, j),
        currentAngle: cellNumber(input.currentAngle, i, j),
        losses: {
          copper: cellNumber(input.losses?.copper, i, j),
          iron: cellNumber(input.losses?.iron, i, j),
          mechanical: cellNumber(input.losses?.mechanical, i, j),
          stray: cellNumber(input.losses?.stray, i, j),
          input: cellNumber(input.losses?.input, i, j),
          output: cellNumber(input.losses?.output, i, j),
        },
        nullReason,
        color: colorForValue(efficiency, range),
        textColor: textColorForValue(efficiency, range),
        isMax: false,
      });
    }
    rows.push(row);
  }

  if (maxPoint !== null) {
    rows[maxPoint.i][maxPoint.j].isMax = true;
  }

  return {
    speeds,
    torques,
    rows,
    range,
    maxPoint,
    minPoint,
    validCount,
    nullCount,
    zeroTorqueNullCount,
    infeasibleCount,
    legendTicks: legendTicks(range),
  };
}

export interface AxisTick {
  index: number;
  value: number;
  label: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}

export interface HeatmapLayout {
  width: number;
  height: number;
  rows: number;
  cols: number;
  plotX: number;
  plotY: number;
  plotW: number;
  plotH: number;
  cellW: number;
  cellH: number;
  showCellText: boolean;
  showStar: boolean;
  speedTicks: AxisTick[];
  torqueTicks: AxisTick[];
  legend: { x: number; y: number; w: number; h: number; tickY: number };
}

export function pickTickIndices(count: number, maxTicks = MAX_TICKS): number[] {
  if (count <= 0) return [];
  if (count <= maxTicks) return Array.from({ length: count }, (_, k) => k);
  const picked = new Set<number>([0, count - 1]);
  const steps = maxTicks - 1;
  for (let k = 1; k < steps; k += 1) {
    picked.add(Math.round((k * (count - 1)) / steps));
  }
  return [...picked].sort((a, b) => a - b);
}

export function buildHeatmapLayout(
  rows: number,
  cols: number,
  speeds: number[],
  torques: number[],
): HeatmapLayout {
  const safeRows = Math.max(1, rows);
  const safeCols = Math.max(1, cols);
  const cellW = safeCols <= 8 ? 72 : Math.max(18, Math.floor(560 / safeCols));
  const cellH = safeRows <= 10 ? 40 : Math.max(14, Math.floor(360 / safeRows));
  const plotX = LAYOUT_LEFT;
  const plotY = LAYOUT_TOP;
  const plotW = safeCols * cellW;
  const plotH = safeRows * cellH;
  const width = plotX + plotW + LAYOUT_RIGHT;
  const height = plotY + plotH + X_TICK_HEIGHT + LEGEND_AREA_HEIGHT;

  const speedTicks: AxisTick[] = pickTickIndices(safeRows).map((i) => ({
    index: i,
    value: speeds[i] ?? i,
    label: fmtAxis(speeds[i] ?? i),
    x: plotX - 8,
    y: plotY + (safeRows - 1 - i) * cellH + cellH / 2 + 4,
    anchor: "end",
  }));
  const torqueTicks: AxisTick[] = pickTickIndices(safeCols).map((j) => ({
    index: j,
    value: torques[j] ?? j,
    label: fmtAxis(torques[j] ?? j),
    x: plotX + j * cellW + cellW / 2,
    y: plotY + plotH + 16,
    anchor: "middle",
  }));

  const legendW = Math.min(240, Math.max(140, Math.round(plotW * 0.5)));
  const legend = {
    x: plotX,
    y: plotY + plotH + X_TICK_HEIGHT + 16,
    w: legendW,
    h: 10,
    tickY: plotY + plotH + X_TICK_HEIGHT + 40,
  };

  return {
    width,
    height,
    rows: safeRows,
    cols: safeCols,
    plotX,
    plotY,
    plotW,
    plotH,
    cellW,
    cellH,
    showCellText: cellW >= 44 && cellH >= 24,
    showStar: cellW >= 28 && cellH >= 20,
    speedTicks,
    torqueTicks,
    legend,
  };
}

export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function cellRectAt(layout: HeatmapLayout, i: number, j: number): CellRect {
  return {
    x: layout.plotX + j * layout.cellW,
    y: layout.plotY + (layout.rows - 1 - i) * layout.cellH,
    w: layout.cellW,
    h: layout.cellH,
  };
}

export function hitTestCell(layout: HeatmapLayout, x: number, y: number): { i: number; j: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < layout.plotX || x >= layout.plotX + layout.plotW) return null;
  if (y < layout.plotY || y >= layout.plotY + layout.plotH) return null;
  const j = Math.floor((x - layout.plotX) / layout.cellW);
  const rowFromTop = Math.floor((y - layout.plotY) / layout.cellH);
  const i = layout.rows - 1 - rowFromTop;
  if (i < 0 || i >= layout.rows || j < 0 || j >= layout.cols) return null;
  return { i, j };
}

export function nullReasonText(reason: NullReason): string {
  switch (reason) {
    case "zero-torque":
      return "—（零转矩点，效率不适用）";
    case "infeasible":
      return "—（不可达：超出电压/电流约束）";
    case "unknown":
      return "—（无数据）";
    default:
      return "—";
  }
}

export function feasibleLabel(feasible: boolean | null): string {
  if (feasible === true) return "可达";
  if (feasible === false) return "不可达";
  return "未知（缺少 feasible）";
}

export interface CellDetailItem {
  label: string;
  value: string;
  group: "basic" | "loss";
}

function fmtLoss(value: number | null): string {
  return value === null ? "—" : `${trimNumber(value, 4)} W`;
}

export function describeCell(cell: HeatmapCell): CellDetailItem[] {
  const effText = cell.efficiency !== null ? `${trimNumber(cell.efficiency, 4)} %` : nullReasonText(cell.nullReason);
  return [
    { label: "转速", value: `${trimNumber(cell.speed, 4)} rpm`, group: "basic" },
    { label: "转矩", value: `${trimNumber(cell.torque, 4)} N·m`, group: "basic" },
    { label: "效率 η", value: effText, group: "basic" },
    { label: "可行域", value: feasibleLabel(cell.feasible), group: "basic" },
    {
      label: "相电流（峰值）",
      value: cell.phaseCurrent === null ? "—" : `${trimNumber(cell.phaseCurrent, 4)} A`,
      group: "basic",
    },
    {
      label: "电流角 β",
      value: cell.currentAngle === null ? "—" : `${trimNumber(cell.currentAngle, 3)} °`,
      group: "basic",
    },
    { label: "铜损 P_cu", value: fmtLoss(cell.losses.copper), group: "loss" },
    { label: "铁损 P_fe", value: fmtLoss(cell.losses.iron), group: "loss" },
    { label: "机械损 P_mech", value: fmtLoss(cell.losses.mechanical), group: "loss" },
    { label: "杂散损 P_stray", value: fmtLoss(cell.losses.stray), group: "loss" },
    { label: "输入功率 P_in", value: fmtLoss(cell.losses.input), group: "loss" },
    { label: "输出功率 P_out", value: fmtLoss(cell.losses.output), group: "loss" },
  ];
}
