import { toFiniteNumber, trimNumber } from "./format.ts";
import { buildHeatmapModel, type HeatmapModel } from "./heatmap.ts";

export const EXPECTED_SCHEMA = "motor-design-calc/efficiency-map/v1";
export const DISCLAIMER_CORE = "简化解析模型估算，不能替代实测效率 map 或有限元仿真";
export const DEFAULT_DISCLAIMER = "简化解析模型估算，不能替代实测效率 map 或有限元仿真。";

export const MOTOR_TYPE_LABELS: Record<string, string> = {
  spm: "表贴式永磁 SPM（Ld≈Lq）",
  ipm: "内置式永磁 IPM（Ld≠Lq）",
};

export const MODEL_LABELS: Record<string, string> = {
  "simplified-analytical-loss-model": "简化解析损耗模型",
};

type Rec = Record<string, unknown>;

export function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonTypeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function boundedExcerpt(text: string, max = 800): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n…（内容过长，已截断显示前 ${max} 字符）`;
}

function boundedJsonPreview(value: unknown, max = 1200): string {
  try {
    const text = JSON.stringify(value, null, 2);
    if (typeof text !== "string") return "";
    return boundedExcerpt(text, max);
  } catch {
    return "";
  }
}

export interface ParseMeta {
  fileName: string;
  byteSize?: number;
  truncated?: boolean;
}

export interface EmptyContent {
  kind: "empty";
  fileName: string;
  byteSize?: number;
}

export interface InvalidJsonContent {
  kind: "invalid-json";
  fileName: string;
  byteSize?: number;
  message: string;
  excerpt: string;
  truncated: boolean;
}

export interface NonMapContent {
  kind: "non-map";
  fileName: string;
  byteSize?: number;
  reason: "not-object" | "missing-schema" | "schema-mismatch";
  valueType: string;
  foundSchema: string | null;
  topKeys: string[];
  keyCount: number;
  excerpt: string;
}

export interface IncompleteContent {
  kind: "incomplete";
  fileName: string;
  byteSize?: number;
  schema: string;
  problems: string[];
  presentKeys: string[];
}

export interface ParamEntry {
  key: string;
  label: string;
  value: string;
  unit: string;
  missing: boolean;
}

export interface LimitsInfo {
  vmaxPhasePeakV: number | null;
  currentLimitA: number | null;
  voltageConstrained: boolean | null;
  currentConstrained: boolean | null;
  infeasiblePoints: number | null;
  maxEfficiencyPct: number | null;
}

export interface LossGrids {
  copper: (number | null)[][] | null;
  iron: (number | null)[][] | null;
  mechanical: (number | null)[][] | null;
  stray: (number | null)[][] | null;
  input: (number | null)[][] | null;
  output: (number | null)[][] | null;
}

export interface EfficiencyMap {
  kind: "efficiency-map";
  fileName: string;
  byteSize?: number;
  schema: string;
  tool: string;
  version: string;
  command: string;
  model: string;
  disclaimerFromSource: string | null;
  meta: {
    generatedAt: string;
    motorType: string;
    motorTypeLabel: string;
    gridLayout: string;
  };
  speeds: number[];
  torques: number[];
  efficiencyPct: (number | null)[][];
  feasible: (boolean | null)[][] | null;
  phaseCurrent: (number | null)[][] | null;
  currentAngle: (number | null)[][] | null;
  lossGrids: LossGrids | null;
  limits: LimitsInfo | null;
  heatmap: HeatmapModel;
  params: ParamEntry[];
  paramsMissing: boolean;
  units: Array<{ key: string; value: string }>;
  assumptions: string[];
  warnings: string[];
  notEvaluated: string[];
  dataWarnings: string[];
  hints: string[];
  missingFields: string[];
}

export type ParsedContent =
  | EfficiencyMap
  | EmptyContent
  | InvalidJsonContent
  | NonMapContent
  | IncompleteContent;

export function isEfficiencyMap(parsed: ParsedContent): parsed is EfficiencyMap {
  return parsed.kind === "efficiency-map";
}

const PARAM_DEFS: Array<{ key: string; label: string; unit?: string }> = [
  { key: "pole_pairs_p", label: "极对数 p" },
  { key: "poles_2p", label: "极数 2p" },
  { key: "rs_ohm_at_temp_c", label: "相电阻 R(T)", unit: "Ω" },
  { key: "rs_ref_ohm", label: "参考温度相电阻 R_ref", unit: "Ω" },
  { key: "ref_temp_c", label: "电阻参考温度", unit: "℃" },
  { key: "temp_c", label: "绕组工作温度", unit: "℃" },
  { key: "alpha_cu_per_k", label: "铜电阻温度系数 α", unit: "1/K" },
  { key: "ld_h", label: "d 轴电感 Ld", unit: "H" },
  { key: "lq_h", label: "q 轴电感 Lq", unit: "H" },
  { key: "flux_wb", label: "永磁磁链 ψf", unit: "Wb" },
  { key: "dc_bus_v", label: "直流母线电压 V_dc", unit: "V" },
  { key: "current_limit_a", label: "电流极限（峰值）", unit: "A" },
  { key: "speeds_rpm", label: "转速网格", unit: "rpm" },
  { key: "torques_nm", label: "转矩网格", unit: "N·m" },
  { key: "iron_loss_ref_w", label: "铁损基准点损耗", unit: "W" },
  { key: "iron_loss_ref_rpm", label: "铁损基准转速", unit: "rpm" },
  { key: "iron_loss_eddy_fraction", label: "铁损涡流占比 s_eddy" },
  { key: "iron_loss_hyst_exponent", label: "磁滞指数 γ" },
  { key: "friction_torque_nm", label: "恒定摩擦转矩", unit: "N·m" },
  { key: "windage_coeff_nm_s2", label: "风阻系数", unit: "N·m·s²" },
  { key: "stray_loss_pct", label: "杂散损占比", unit: "% of P_out" },
];

const LOSS_KEYS: Array<{ key: keyof LossGrids; source: string; label: string }> = [
  { key: "copper", source: "copper_w", label: "losses.copper_w" },
  { key: "iron", source: "iron_w", label: "losses.iron_w" },
  { key: "mechanical", source: "mechanical_w", label: "losses.mechanical_w" },
  { key: "stray", source: "stray_w", label: "losses.stray_w" },
  { key: "input", source: "input_w", label: "losses.input_w" },
  { key: "output", source: "output_w", label: "losses.output_w" },
];

function formatParamValue(value: unknown): string {
  if (value === null) return "未提供";
  if (typeof value === "number") return Number.isFinite(value) ? trimNumber(value, 8) : "—";
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "是" : "否";
  if (Array.isArray(value)) {
    const parts = value.map((item) => (typeof item === "number" && Number.isFinite(item) ? trimNumber(item, 4) : String(item)));
    return parts.join(", ");
  }
  return boundedJsonPreview(value, 200);
}

function readText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readStringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.map((item) => {
    if (typeof item === "string") return item;
    if (item === null || item === undefined) return "";
    if (typeof item === "number" || typeof item === "boolean") return String(item);
    return boundedJsonPreview(item, 400);
  });
}

function readNumberGrid(
  value: unknown,
  rows: number,
  cols: number,
): { grid: (number | null)[][] | null; invalidCells: number } {
  if (!Array.isArray(value) || value.length !== rows) return { grid: null, invalidCells: 0 };
  const grid: (number | null)[][] = [];
  let invalidCells = 0;
  for (let i = 0; i < rows; i += 1) {
    const row = value[i];
    if (!Array.isArray(row) || row.length !== cols) return { grid: null, invalidCells: 0 };
    const outRow: (number | null)[] = [];
    for (let j = 0; j < cols; j += 1) {
      const cell = row[j];
      const num = toFiniteNumber(cell);
      if (num !== undefined) outRow.push(num);
      else {
        outRow.push(null);
        if (cell !== null) invalidCells += 1;
      }
    }
    grid.push(outRow);
  }
  return { grid, invalidCells };
}

function readBoolGrid(
  value: unknown,
  rows: number,
  cols: number,
): { grid: (boolean | null)[][] | null; invalidCells: number } {
  if (!Array.isArray(value) || value.length !== rows) return { grid: null, invalidCells: 0 };
  const grid: (boolean | null)[][] = [];
  let invalidCells = 0;
  for (let i = 0; i < rows; i += 1) {
    const row = value[i];
    if (!Array.isArray(row) || row.length !== cols) return { grid: null, invalidCells: 0 };
    const outRow: (boolean | null)[] = [];
    for (let j = 0; j < cols; j += 1) {
      const cell = row[j];
      if (typeof cell === "boolean") outRow.push(cell);
      else {
        outRow.push(null);
        invalidCells += 1;
      }
    }
    grid.push(outRow);
  }
  return { grid, invalidCells };
}

function readLimits(value: unknown): LimitsInfo | null {
  if (!isRecord(value)) return null;
  const num = (v: unknown): number | null => {
    const n = toFiniteNumber(v);
    return n === undefined ? null : n;
  };
  const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
  return {
    vmaxPhasePeakV: num(value.vmax_phase_peak_v),
    currentLimitA: num(value.current_limit_a),
    voltageConstrained: bool(value.voltage_constrained),
    currentConstrained: bool(value.current_constrained),
    infeasiblePoints: num(value.infeasible_points),
    maxEfficiencyPct: num(value.max_efficiency_pct),
  };
}

function buildParams(inputs: Rec): ParamEntry[] {
  const entries: ParamEntry[] = [];
  const known = new Set<string>();
  for (const def of PARAM_DEFS) {
    if (!(def.key in inputs)) continue;
    known.add(def.key);
    const raw = inputs[def.key];
    entries.push({
      key: def.key,
      label: def.label,
      value: formatParamValue(raw),
      unit: raw === null ? "" : (def.unit ?? ""),
      missing: raw === null || raw === undefined,
    });
  }
  for (const key of Object.keys(inputs)) {
    if (known.has(key)) continue;
    const raw = inputs[key];
    entries.push({
      key,
      label: key,
      value: formatParamValue(raw),
      unit: "",
      missing: raw === null || raw === undefined,
    });
  }
  return entries;
}

export function parseContent(text: string, meta: ParseMeta): ParsedContent {
  const fileName = meta.fileName;
  const byteSize = meta.byteSize;

  if (text.trim() === "") {
    return { kind: "empty", fileName, ...(byteSize !== undefined ? { byteSize } : {}) };
  }

  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      kind: "invalid-json",
      fileName,
      ...(byteSize !== undefined ? { byteSize } : {}),
      message,
      excerpt: boundedExcerpt(text, 600),
      truncated: meta.truncated === true,
    };
  }

  if (!isRecord(root)) {
    return {
      kind: "non-map",
      fileName,
      ...(byteSize !== undefined ? { byteSize } : {}),
      reason: "not-object",
      valueType: jsonTypeOf(root),
      foundSchema: null,
      topKeys: [],
      keyCount: 0,
      excerpt: boundedJsonPreview(root, 800),
    };
  }

  const schemaValue = root.schema;
  if (typeof schemaValue !== "string" || schemaValue === "") {
    const keys = Object.keys(root);
    return {
      kind: "non-map",
      fileName,
      ...(byteSize !== undefined ? { byteSize } : {}),
      reason: "missing-schema",
      valueType: "object",
      foundSchema: null,
      topKeys: keys.slice(0, 30),
      keyCount: keys.length,
      excerpt: boundedJsonPreview(root),
    };
  }

  if (schemaValue !== EXPECTED_SCHEMA) {
    const keys = Object.keys(root);
    return {
      kind: "non-map",
      fileName,
      ...(byteSize !== undefined ? { byteSize } : {}),
      reason: "schema-mismatch",
      valueType: "object",
      foundSchema: schemaValue,
      topKeys: keys.slice(0, 30),
      keyCount: keys.length,
      excerpt: boundedJsonPreview(root),
    };
  }

  const problems: string[] = [];
  const speedsRaw = root.speed_rpm;
  const torquesRaw = root.torque_nm;
  let speeds: number[] | null = null;
  let torques: number[] | null = null;

  if (!("speed_rpm" in root)) problems.push("缺少字段 speed_rpm（转速网格，rpm）");
  else if (!Array.isArray(speedsRaw) || speedsRaw.length === 0) problems.push("speed_rpm 应为非空数字数组");
  else if (!speedsRaw.every((item) => toFiniteNumber(item) !== undefined)) problems.push("speed_rpm 含有非数字元素");
  else speeds = speedsRaw as number[];

  if (!("torque_nm" in root)) problems.push("缺少字段 torque_nm（转矩网格，N·m）");
  else if (!Array.isArray(torquesRaw) || torquesRaw.length === 0) problems.push("torque_nm 应为非空数字数组");
  else if (!torquesRaw.every((item) => toFiniteNumber(item) !== undefined)) problems.push("torque_nm 含有非数字元素");
  else torques = torquesRaw as number[];

  const effRaw = root.efficiency_pct;
  let efficiencyPct: (number | null)[][] | null = null;
  let effInvalidCells = 0;

  if (!("efficiency_pct" in root)) {
    problems.push("缺少字段 efficiency_pct（效率网格，形状 [转速][转矩]，元素为 % 数值或 null）");
  } else if (!Array.isArray(effRaw)) {
    problems.push("efficiency_pct 应为二维数组 [转速][转矩]");
  } else if (speeds !== null && torques !== null) {
    if (effRaw.length !== speeds.length) {
      problems.push(`efficiency_pct 行数（${effRaw.length}）与 speed_rpm 长度（${speeds.length}）不一致`);
    } else {
      const grid: (number | null)[][] = [];
      let shapeOk = true;
      for (let i = 0; i < speeds.length; i += 1) {
        const row = effRaw[i];
        if (!Array.isArray(row) || row.length !== torques.length) {
          const got = Array.isArray(row) ? row.length : "非数组";
          problems.push(`efficiency_pct 第 ${i} 行列数（${got}）与 torque_nm 长度（${torques.length}）不一致`);
          shapeOk = false;
          break;
        }
        const outRow: (number | null)[] = [];
        for (let j = 0; j < torques.length; j += 1) {
          const cell = row[j];
          const num = toFiniteNumber(cell);
          if (num !== undefined) outRow.push(num);
          else {
            outRow.push(null);
            if (cell !== null) effInvalidCells += 1;
          }
        }
        grid.push(outRow);
      }
      if (shapeOk) efficiencyPct = grid;
    }
  }

  if (speeds === null || torques === null || efficiencyPct === null) {
    return {
      kind: "incomplete",
      fileName,
      ...(byteSize !== undefined ? { byteSize } : {}),
      schema: schemaValue,
      problems,
      presentKeys: Object.keys(root),
    };
  }

  const rows = speeds.length;
  const cols = torques.length;
  const dataWarnings: string[] = [];
  const missingFields: string[] = [];
  const hints: string[] = [];

  if (meta.truncated) {
    dataWarnings.push("读取被截断：文件超过读取上限，仅解析了前部内容，结果可能不完整。");
  }

  if (effInvalidCells > 0) {
    dataWarnings.push(`efficiency_pct 中有 ${effInvalidCells} 个单元格不是有限数字或 null，已按 null（—）处理。`);
  }

  const metaRaw = isRecord(root.metadata) ? root.metadata : null;
  if (metaRaw === null) missingFields.push("metadata");
  const metaShape = metaRaw && isRecord(metaRaw.grid_shape) ? metaRaw.grid_shape : null;
  if (metaShape !== null) {
    const sp = toFiniteNumber(metaShape.speed_points);
    const tp = toFiniteNumber(metaShape.torque_points);
    if ((sp !== undefined && Math.trunc(sp) !== rows) || (tp !== undefined && Math.trunc(tp) !== cols)) {
      dataWarnings.push(
        `metadata.grid_shape（speed_points=${sp ?? "?"}, torque_points=${tp ?? "?"}）与实际网格（${rows} × ${cols}）不一致，已按实际数组尺寸绘制。`,
      );
    }
  }
  const generatedAt = metaRaw ? readText(metaRaw.generated_at) : "";
  const motorType = metaRaw ? readText(metaRaw.motor_type) : "";
  const motorTypeLabel = motorType === "" ? "未注明" : (MOTOR_TYPE_LABELS[motorType] ?? motorType);
  const gridLayout = metaRaw ? readText(metaRaw.grid_layout) : "";

  let feasible: (boolean | null)[][] | null = null;
  if (!("feasible" in root)) missingFields.push("feasible");
  else {
    const parsedBool = readBoolGrid(root.feasible, rows, cols);
    if (parsedBool.grid === null) {
      dataWarnings.push("feasible 的形状与效率网格不一致或不是布尔二维数组，已忽略（无法判断可达性）。");
      missingFields.push("feasible（形状不符）");
    } else {
      feasible = parsedBool.grid;
      if (parsedBool.invalidCells > 0) {
        dataWarnings.push(`feasible 中有 ${parsedBool.invalidCells} 个单元格不是布尔值，已按“未知”处理。`);
      }
    }
  }

  const readOptionalGrid = (key: string, label: string): (number | null)[][] | null => {
    if (!(key in root)) {
      missingFields.push(label);
      return null;
    }
    const parsed = readNumberGrid(root[key], rows, cols);
    if (parsed.grid === null) {
      dataWarnings.push(`${label} 的形状与效率网格不一致或不是二维数字数组，已忽略。`);
      missingFields.push(`${label}（形状不符）`);
      return null;
    }
    if (parsed.invalidCells > 0) {
      dataWarnings.push(`${label} 中有 ${parsed.invalidCells} 个单元格不是有限数字或 null，已按 null（—）处理。`);
    }
    return parsed.grid;
  };

  const phaseCurrent = readOptionalGrid("phase_current_a", "phase_current_a");
  const currentAngle = readOptionalGrid("current_angle_deg", "current_angle_deg");

  let lossGrids: LossGrids | null = null;
  const lossesRaw = root.losses;
  if (!isRecord(lossesRaw)) {
    missingFields.push("losses");
  } else {
    const built: LossGrids = { copper: null, iron: null, mechanical: null, stray: null, input: null, output: null };
    let any = false;
    for (const def of LOSS_KEYS) {
      if (!(def.source in lossesRaw)) {
        missingFields.push(def.label);
        continue;
      }
      const parsed = readNumberGrid(lossesRaw[def.source], rows, cols);
      if (parsed.grid === null) {
        dataWarnings.push(`${def.label} 的形状与效率网格不一致或不是二维数字数组，已忽略。`);
        missingFields.push(`${def.label}（形状不符）`);
        continue;
      }
      if (parsed.invalidCells > 0) {
        dataWarnings.push(`${def.label} 中有 ${parsed.invalidCells} 个单元格不是有限数字或 null，已按 null（—）处理。`);
      }
      built[def.key] = parsed.grid;
      any = true;
    }
    if (any) lossGrids = built;
  }

  const limits = readLimits(root.limits);
  if (limits === null) missingFields.push("limits");

  const inputsRaw = isRecord(root.inputs) ? root.inputs : null;
  const paramsMissing = inputsRaw === null;
  if (paramsMissing) missingFields.push("inputs");
  const params = inputsRaw === null ? [] : buildParams(inputsRaw);

  const units: Array<{ key: string; value: string }> = [];
  if (isRecord(root.units)) {
    for (const [key, value] of Object.entries(root.units)) {
      units.push({ key, value: typeof value === "string" ? value : formatParamValue(value) });
    }
  } else {
    missingFields.push("units");
  }

  const assumptions = readStringList(root.assumptions);
  if (assumptions === null) missingFields.push("assumptions");
  const warnings = readStringList(root.warnings);
  if (warnings === null) missingFields.push("warnings");
  const notEvaluated = readStringList(root.not_evaluated);
  if (notEvaluated === null) missingFields.push("not_evaluated");

  const disclaimerSource = typeof root.disclaimer === "string" && root.disclaimer.trim() !== "" ? root.disclaimer.trim() : null;
  if (disclaimerSource === null) missingFields.push("disclaimer");

  const heatmap = buildHeatmapModel({
    speedRpm: speeds,
    torqueNm: torques,
    efficiencyPct,
    feasible,
    phaseCurrent,
    currentAngle,
    losses:
      lossGrids === null
        ? null
        : {
            copper: lossGrids.copper,
            iron: lossGrids.iron,
            mechanical: lossGrids.mechanical,
            stray: lossGrids.stray,
            input: lossGrids.input,
            output: lossGrids.output,
          },
  });

  if (limits !== null && limits.infeasiblePoints !== null && limits.infeasiblePoints !== heatmap.infeasibleCount) {
    dataWarnings.push(
      `limits.infeasible_points（${limits.infeasiblePoints}）与网格中 feasible=false 的点数（${heatmap.infeasibleCount}）不一致，以网格为准。`,
    );
  }
  if (limits !== null && limits.maxEfficiencyPct !== null && heatmap.maxPoint !== null) {
    if (Math.abs(limits.maxEfficiencyPct - heatmap.maxPoint.value) > 0.001) {
      dataWarnings.push(
        `limits.max_efficiency_pct（${trimNumber(limits.maxEfficiencyPct, 4)}）与网格最大值（${trimNumber(heatmap.maxPoint.value, 4)}）不一致，以网格为准。`,
      );
    }
  }
  if (heatmap.maxPoint === null && limits !== null && limits.maxEfficiencyPct !== null) {
    dataWarnings.push("limits.max_efficiency_pct 有值但网格中没有任何非空效率，已忽略该值。");
  }

  let unknownNulls = 0;
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < cols; j += 1) {
      if (heatmap.rows[i][j].nullReason === "unknown") unknownNulls += 1;
    }
  }
  if (unknownNulls > 0) {
    dataWarnings.push(
      `有 ${unknownNulls} 个非零转矩工况点效率为 null 且未被标记为不可达（feasible 非 false），按“无数据”显示。`,
    );
  }

  const voltsOff = limits?.voltageConstrained === false || (limits === null && inputsRaw?.dc_bus_v === null);
  const ampsOff = limits?.currentConstrained === false || (limits === null && inputsRaw?.current_limit_a === null);
  if (voltsOff) hints.push("未施加电压极限：高速弱磁工况的电流与铜损可能被低估，效率结果偏乐观。");
  if (ampsOff) hints.push("未施加电流极限：高转矩不可达点不会被标记为不可行，效率结果偏乐观。");

  return {
    kind: "efficiency-map",
    fileName,
    ...(byteSize !== undefined ? { byteSize } : {}),
    schema: schemaValue,
    tool: readText(root.tool),
    version: readText(root.version),
    command: readText(root.command),
    model: readText(root.model),
    disclaimerFromSource: disclaimerSource,
    meta: { generatedAt, motorType, motorTypeLabel, gridLayout },
    speeds,
    torques,
    efficiencyPct,
    feasible,
    phaseCurrent,
    currentAngle,
    lossGrids,
    limits,
    heatmap,
    params,
    paramsMissing,
    units,
    assumptions: assumptions ?? [],
    warnings: warnings ?? [],
    notEvaluated: notEvaluated ?? [],
    dataWarnings,
    hints,
    missingFields,
  };
}
