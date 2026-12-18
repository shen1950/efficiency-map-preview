import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { EXPECTED_SCHEMA, isEfficiencyMap, parseContent } from "../src/core/model.ts";

async function sampleText(name: string): Promise<string> {
  return readFile(new URL(`../samples/data/${name}.json`, import.meta.url), "utf8");
}

async function sampleModel(name: string, fileName = `${name}.json`) {
  const text = await sampleText(name);
  const parsed = parseContent(text, { fileName, byteSize: text.length });
  assert.equal(parsed.kind, "efficiency-map", `${name} 应解析为 efficiency-map`);
  if (!isEfficiencyMap(parsed)) throw new Error("unreachable");
  return { parsed, text };
}

test("真实样例 default：元信息、网格、最高点、参数与假设均按契约解析", async () => {
  const { parsed, text } = await sampleModel("default", "example_loss_efficiency.json");
  assert.equal(parsed.schema, EXPECTED_SCHEMA);
  assert.equal(parsed.tool, "motor-design-calc");
  assert.equal(parsed.version, "1.0.0");
  assert.equal(parsed.command, "loss-efficiency");
  assert.equal(parsed.model, "simplified-analytical-loss-model");
  assert.equal(parsed.fileName, "example_loss_efficiency.json");
  assert.equal(parsed.byteSize, text.length);
  assert.equal(parsed.meta.generatedAt, "2026-12-17T18:36:49Z");
  assert.equal(parsed.meta.motorType, "ipm");
  assert.equal(parsed.meta.motorTypeLabel, "内置式永磁 IPM（Ld≠Lq）");
  assert.match(parsed.meta.gridLayout, /speed_rpm\[i\] × torque_nm\[j\]/);
  assert.deepEqual(parsed.speeds, [1000, 3000, 6000]);
  assert.deepEqual(parsed.torques, [0, 25, 50, 75]);
  assert.equal(parsed.efficiencyPct.length, 3);
  assert.equal(parsed.efficiencyPct[0].length, 4);
  assert.equal(parsed.efficiencyPct[0][0], null);
  assert.equal(parsed.efficiencyPct[2][2], 92.9681);

  assert.deepEqual(parsed.heatmap.range, { min: 87.3117, max: 92.9681 });
  assert.deepEqual(parsed.heatmap.maxPoint, { i: 2, j: 2, value: 92.9681 });
  assert.deepEqual(parsed.heatmap.minPoint, { i: 0, j: 3, value: 87.3117 });
  assert.equal(parsed.heatmap.validCount, 9);
  assert.equal(parsed.heatmap.nullCount, 3);
  assert.equal(parsed.heatmap.zeroTorqueNullCount, 3);
  assert.equal(parsed.heatmap.infeasibleCount, 0);
  assert.equal(parsed.heatmap.rows[2][2].isMax, true);
  assert.equal(parsed.heatmap.rows[1][3].phaseCurrent, 140.7074);
  assert.equal(parsed.heatmap.rows[1][3].currentAngle, 22.171);
  assert.equal(parsed.heatmap.rows[1][3].losses.copper, 890.9357);
  assert.equal(parsed.heatmap.rows[1][3].losses.iron, 478.9451);
  assert.equal(parsed.heatmap.rows[1][3].losses.output, 23561.9449);

  assert.equal(parsed.disclaimerFromSource, "简化解析模型估算，不能替代实测效率 map 或有限元仿真。");
  assert.equal(parsed.assumptions.length, 7);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.notEvaluated.length, 3);
  assert.deepEqual(parsed.hints, []);
  assert.deepEqual(parsed.dataWarnings, []);
  assert.deepEqual(parsed.missingFields, []);
  assert.equal(parsed.paramsMissing, false);
  assert.equal(parsed.params.length, 21);
  const params = Object.fromEntries(parsed.params.map((p) => [p.key, p]));
  assert.equal(params.pole_pairs_p.value, "4");
  assert.equal(params.poles_2p.value, "8");
  assert.equal(params.ld_h.value, "0.0003");
  assert.equal(params.ld_h.unit, "H");
  assert.equal(params.dc_bus_v.value, "400");
  assert.equal(params.dc_bus_v.unit, "V");
  assert.equal(params.alpha_cu_per_k.value, "0.00393");
  assert.equal(params.speeds_rpm.value, "1000, 3000, 6000");
  assert.equal(params.stray_loss_pct.unit, "% of P_out");
  assert.equal(params.stray_loss_pct.missing, false);

  assert.equal(parsed.limits?.voltageConstrained, true);
  assert.equal(parsed.limits?.currentConstrained, true);
  assert.equal(parsed.limits?.vmaxPhasePeakV, 230.9401);
  assert.equal(parsed.limits?.maxEfficiencyPct, 92.9681);
  assert.equal(parsed.units.length, 7);
});

test("partial-unreachable：不可达点 null 归因为 infeasible，警告与 limits 一致", async () => {
  const { parsed } = await sampleModel("partial-unreachable");
  assert.deepEqual(parsed.torques, [0, 25, 50, 75, 125]);
  assert.equal(parsed.heatmap.validCount, 6);
  assert.equal(parsed.heatmap.nullCount, 9);
  assert.equal(parsed.heatmap.zeroTorqueNullCount, 3);
  assert.equal(parsed.heatmap.infeasibleCount, 6);
  assert.equal(parsed.limits?.infeasiblePoints, 6);
  assert.equal(parsed.heatmap.rows[0][3].feasible, false);
  assert.equal(parsed.heatmap.rows[0][3].nullReason, "infeasible");
  assert.equal(parsed.heatmap.rows[0][3].efficiency, null);
  assert.equal(parsed.heatmap.rows[0][3].phaseCurrent, null);
  assert.equal(parsed.heatmap.rows[0][3].losses.copper, null);
  assert.equal(parsed.heatmap.rows[0][0].nullReason, "zero-torque");
  assert.equal(parsed.heatmap.rows[0][0].feasible, true);
  assert.equal(parsed.heatmap.maxPoint?.value, 92.9681);
  assert.equal(parsed.warnings.length, 1);
  assert.match(parsed.warnings[0], /有 6\/15 个工况点不可达/);
  assert.deepEqual(parsed.dataWarnings, []);
  assert.deepEqual(parsed.hints, []);
});

test("no-limits：未施加电压/电流极限时给出偏乐观提示", async () => {
  const { parsed } = await sampleModel("no-limits");
  assert.equal(parsed.limits?.voltageConstrained, false);
  assert.equal(parsed.limits?.currentConstrained, false);
  assert.equal(parsed.limits?.vmaxPhasePeakV, null);
  assert.equal(parsed.limits?.currentLimitA, null);
  assert.equal(parsed.hints.length, 2);
  assert.match(parsed.hints[0], /未施加电压极限/);
  assert.match(parsed.hints[1], /未施加电流极限/);
  assert.equal(parsed.warnings.length, 2);
  const params = Object.fromEntries(parsed.params.map((p) => [p.key, p]));
  assert.equal(params.dc_bus_v.value, "未提供");
  assert.equal(params.dc_bus_v.missing, true);
  assert.equal(params.current_limit_a.value, "未提供");
  assert.equal(params.current_limit_a.unit, "");
});

test("missing-fields 样例：schema 匹配但缺 efficiency_pct → incomplete 并列出问题", async () => {
  const text = await sampleText("missing-fields");
  const parsed = parseContent(text, { fileName: "incomplete_efficiency_map.json" });
  assert.equal(parsed.kind, "incomplete");
  if (parsed.kind !== "incomplete") return;
  assert.equal(parsed.schema, EXPECTED_SCHEMA);
  assert.equal(parsed.problems.length, 1);
  assert.match(parsed.problems[0], /缺少字段 efficiency_pct/);
  assert.ok(parsed.presentKeys.includes("speed_rpm"));
  assert.ok(parsed.presentKeys.includes("torque_nm"));
  assert.ok(parsed.presentKeys.includes("note"));
  assert.equal(isEfficiencyMap(parsed), false);
});

test("malformed 样例：畸形截断 JSON → invalid-json，保留错误与原文节选", async () => {
  const text = await sampleText("malformed");
  const parsed = parseContent(text, { fileName: "malformed_efficiency_map.json" });
  assert.equal(parsed.kind, "invalid-json");
  if (parsed.kind !== "invalid-json") return;
  assert.ok(parsed.message.length > 0);
  assert.equal(parsed.truncated, false);
  assert.ok(parsed.excerpt.includes("<script>alert('xss')</script>"));
  assert.ok(parsed.excerpt.startsWith("{"));
});

test("other-json 样例：普通 JSON 缺少 schema → non-map（missing-schema）", async () => {
  const text = await sampleText("other-json");
  const parsed = parseContent(text, { fileName: "bldc_drive_config.json" });
  assert.equal(parsed.kind, "non-map");
  if (parsed.kind !== "non-map") return;
  assert.equal(parsed.reason, "missing-schema");
  assert.equal(parsed.foundSchema, null);
  assert.ok(parsed.topKeys.includes("name"));
  assert.ok(parsed.topKeys.includes("motor"));
  assert.ok(parsed.excerpt.includes("<img src=x onerror=alert(1)>"));
});

test("空文件与纯空白文件 → empty", async () => {
  const parsed = parseContent(await sampleText("empty"), { fileName: "empty.json", byteSize: 0 });
  assert.equal(parsed.kind, "empty");
  assert.equal(parseContent("   \n\t ", { fileName: "blank.json" }).kind, "empty");
});

test("顶层非对象 JSON → non-map（not-object）并记录类型", () => {
  for (const [text, type] of [
    ["[1,2,3]", "array"],
    ['"hello"', "string"],
    ["123", "number"],
    ["true", "boolean"],
    ["null", "null"],
  ] as const) {
    const parsed = parseContent(text, { fileName: "x.json" });
    assert.equal(parsed.kind, "non-map");
    if (parsed.kind !== "non-map") continue;
    assert.equal(parsed.reason, "not-object");
    assert.equal(parsed.valueType, type);
    assert.equal(parsed.topKeys.length, 0);
  }
});

test("schema 不匹配 → non-map（schema-mismatch），保留检测到的 schema 与顶层键", () => {
  const parsed = parseContent(
    JSON.stringify({ schema: "motor-design-calc/efficiency-map/v2", speed_rpm: [1000], extra: true }),
    { fileName: "v2.json" },
  );
  assert.equal(parsed.kind, "non-map");
  if (parsed.kind !== "non-map") return;
  assert.equal(parsed.reason, "schema-mismatch");
  assert.equal(parsed.foundSchema, "motor-design-calc/efficiency-map/v2");
  assert.deepEqual(parsed.topKeys, ["schema", "speed_rpm", "extra"]);
});

test("核心网格形状不一致 → incomplete，逐项列出问题", () => {
  const base = { schema: EXPECTED_SCHEMA, speed_rpm: [1000, 3000], torque_nm: [0, 25] };
  const rowMismatch = parseContent(JSON.stringify({ ...base, efficiency_pct: [[null, 90]] }), { fileName: "a.json" });
  assert.equal(rowMismatch.kind, "incomplete");
  if (rowMismatch.kind === "incomplete") {
    assert.ok(rowMismatch.problems.some((p) => /行数（1）与 speed_rpm 长度（2）不一致/.test(p)));
  }

  const colMismatch = parseContent(JSON.stringify({ ...base, efficiency_pct: [[null, 90], [null]] }), { fileName: "b.json" });
  assert.equal(colMismatch.kind, "incomplete");
  if (colMismatch.kind === "incomplete") {
    assert.ok(colMismatch.problems.some((p) => /第 1 行列数（1）与 torque_nm 长度（2）不一致/.test(p)));
  }

  const badSpeed = parseContent(
    JSON.stringify({ schema: EXPECTED_SCHEMA, speed_rpm: ["1000"], torque_nm: [0], efficiency_pct: [[null]] }),
    { fileName: "c.json" },
  );
  assert.equal(badSpeed.kind, "incomplete");
  if (badSpeed.kind === "incomplete") {
    assert.ok(badSpeed.problems.some((p) => /speed_rpm 含有非数字元素/.test(p)));
  }

  const missingBoth = parseContent(JSON.stringify({ schema: EXPECTED_SCHEMA }), { fileName: "d.json" });
  assert.equal(missingBoth.kind, "incomplete");
  if (missingBoth.kind === "incomplete") {
    assert.equal(missingBoth.problems.length, 3);
  }
});

test("次要字段缺失时仍渲染热力图，并记录缺失字段与固定声明兜底", () => {
  const minimal = {
    schema: EXPECTED_SCHEMA,
    speed_rpm: [1000],
    torque_nm: [0, 25],
    efficiency_pct: [[null, 90]],
  };
  const parsed = parseContent(JSON.stringify(minimal), { fileName: "minimal.json" });
  assert.equal(parsed.kind, "efficiency-map");
  if (parsed.kind !== "efficiency-map") return;
  assert.equal(parsed.paramsMissing, true);
  assert.deepEqual(parsed.params, []);
  assert.equal(parsed.disclaimerFromSource, null);
  for (const key of [
    "metadata",
    "feasible",
    "phase_current_a",
    "current_angle_deg",
    "losses",
    "limits",
    "inputs",
    "units",
    "assumptions",
    "warnings",
    "not_evaluated",
    "disclaimer",
  ]) {
    assert.ok(parsed.missingFields.includes(key), `missingFields 应包含 ${key}`);
  }
  assert.equal(parsed.heatmap.maxPoint?.value, 90);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.assumptions.length, 0);
  assert.equal(parsed.meta.motorTypeLabel, "未注明");
  assert.deepEqual(parsed.hints, []);
});

test("效率网格中的非数字单元格按 null 处理并给出数据提示", () => {
  const parsed = parseContent(
    JSON.stringify({
      schema: EXPECTED_SCHEMA,
      speed_rpm: [1000],
      torque_nm: [0, 25, 50],
      efficiency_pct: [[null, "abc", 91]],
      feasible: [[true, "yes", true]],
    }),
    { fileName: "cells.json" },
  );
  assert.equal(parsed.kind, "efficiency-map");
  if (parsed.kind !== "efficiency-map") return;
  assert.equal(parsed.heatmap.validCount, 1);
  assert.equal(parsed.heatmap.rows[0][1].efficiency, null);
  assert.equal(parsed.heatmap.rows[0][1].nullReason, "unknown");
  assert.equal(parsed.heatmap.rows[0][1].feasible, null);
  assert.ok(parsed.dataWarnings.some((w) => /efficiency_pct 中有 1 个单元格/.test(w)));
  assert.ok(parsed.dataWarnings.some((w) => /feasible 中有 1 个单元格/.test(w)));
  assert.ok(parsed.dataWarnings.some((w) => /非零转矩工况点效率为 null/.test(w)));
});

test("次要网格形状不符时被忽略且不影响主图", async () => {
  const raw = JSON.parse(await sampleText("default"));
  raw.losses.copper_w = [[1, 2]];
  raw.phase_current_a = "bad";
  raw.feasible = [[true]];
  const parsed = parseContent(JSON.stringify(raw), { fileName: "broken-grids.json" });
  assert.equal(parsed.kind, "efficiency-map");
  if (parsed.kind !== "efficiency-map") return;
  assert.equal(parsed.lossGrids?.copper, null);
  assert.equal(parsed.lossGrids?.iron?.[0][1], 71.6572);
  assert.equal(parsed.heatmap.rows[0][1].phaseCurrent, null);
  assert.equal(parsed.heatmap.rows[0][1].losses.copper, null);
  assert.equal(parsed.heatmap.rows[0][1].feasible, null);
  assert.ok(parsed.missingFields.includes("phase_current_a（形状不符）"));
  assert.ok(parsed.missingFields.includes("feasible（形状不符）"));
  assert.ok(parsed.dataWarnings.some((w) => /losses\.copper_w 的形状与效率网格不一致/.test(w)));
});

test("一致性校验：grid_shape、limits 计数与最大值不一致时给出提示", async () => {
  const raw = JSON.parse(await sampleText("default"));
  raw.metadata.grid_shape.speed_points = 99;
  raw.limits.infeasible_points = 5;
  raw.limits.max_efficiency_pct = 50;
  const parsed = parseContent(JSON.stringify(raw), { fileName: "inconsistent.json" });
  assert.equal(parsed.kind, "efficiency-map");
  if (parsed.kind !== "efficiency-map") return;
  assert.ok(parsed.dataWarnings.some((w) => /metadata\.grid_shape/.test(w)));
  assert.ok(parsed.dataWarnings.some((w) => /limits\.infeasible_points（5）/.test(w)));
  assert.ok(parsed.dataWarnings.some((w) => /limits\.max_efficiency_pct（50）/.test(w)));
  assert.equal(parsed.heatmap.maxPoint?.value, 92.9681);
});

test("读取被截断时在模型中追加数据提示", async () => {
  const text = await sampleText("default");
  const parsed = parseContent(text, { fileName: "truncated.json", truncated: true });
  assert.equal(parsed.kind, "efficiency-map");
  if (parsed.kind !== "efficiency-map") return;
  assert.match(parsed.dataWarnings[0], /读取被截断/);
});

test("inputs 中的 null 显示为未提供，未知键追加展示", async () => {
  const raw = JSON.parse(await sampleText("default"));
  raw.inputs.custom_note = "自定义说明";
  raw.inputs.windage_coeff_nm_s2 = 0.0000012;
  const parsed = parseContent(JSON.stringify(raw), { fileName: "extra-input.json" });
  assert.equal(parsed.kind, "efficiency-map");
  if (parsed.kind !== "efficiency-map") return;
  const params = Object.fromEntries(parsed.params.map((p) => [p.key, p]));
  assert.equal(params.custom_note.value, "自定义说明");
  assert.equal(params.custom_note.label, "custom_note");
  assert.equal(params.windage_coeff_nm_s2.value, "0.0000012");
  assert.equal(params.windage_coeff_nm_s2.unit, "N·m·s²");
});

test("XSS 载荷在解析阶段原样保留（转义由渲染层负责）", () => {
  const payload = `<script>alert("x")</script>`;
  const crafted = {
    schema: EXPECTED_SCHEMA,
    tool: payload,
    version: payload,
    command: payload,
    model: payload,
    disclaimer: payload,
    metadata: { generated_at: payload, motor_type: payload, grid_shape: { speed_points: 1, torque_points: 2 }, grid_layout: payload },
    inputs: { pole_pairs_p: payload, ld_h: "<img src=x onerror=alert(1)>" },
    units: { speed: payload },
    speed_rpm: [1000],
    torque_nm: [0, 25],
    efficiency_pct: [[null, 90]],
    feasible: [[true, true]],
    limits: { vmax_phase_peak_v: 230, current_limit_a: 250, voltage_constrained: true, current_constrained: true, infeasible_points: 0, max_efficiency_pct: 90 },
    assumptions: [payload],
    warnings: [payload],
    not_evaluated: [payload],
  };
  const parsed = parseContent(JSON.stringify(crafted), { fileName: `<img src=x onerror=alert(1)>.json` });
  assert.equal(parsed.kind, "efficiency-map");
  if (parsed.kind !== "efficiency-map") return;
  assert.equal(parsed.tool, payload);
  assert.equal(parsed.disclaimerFromSource, payload);
  assert.equal(parsed.assumptions[0], payload);
  assert.equal(parsed.params[0].value, payload);
  assert.equal(parsed.fileName, `<img src=x onerror=alert(1)>.json`);
  assert.equal(parsed.meta.motorTypeLabel, payload);
});
