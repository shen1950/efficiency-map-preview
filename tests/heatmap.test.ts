import assert from "node:assert/strict";
import test from "node:test";
import {
  buildHeatmapLayout,
  buildHeatmapModel,
  cellRectAt,
  colorForValue,
  computeRange,
  describeCell,
  feasibleLabel,
  hitTestCell,
  legendTicks,
  NULL_CELL_COLOR,
  NULL_CELL_TEXT,
  normalizeToRange,
  nullReasonText,
  paletteColor,
  paletteRgb,
  PALETTE_STOPS,
  pickTickIndices,
  textColorForValue,
  type HeatmapModel,
} from "../src/core/heatmap.ts";

function sampleMap(): HeatmapModel {
  return buildHeatmapModel({
    speedRpm: [1000, 3000],
    torqueNm: [0, 25, 50],
    efficiencyPct: [
      [null, 88, 90],
      [null, 89, null],
    ],
    feasible: [
      [true, true, true],
      [true, true, false],
    ],
    phaseCurrent: [
      [0, 51.18, 98.32],
      [0, 51.18, null],
    ],
    currentAngle: [
      [0, 10.344, 17.555],
      [0, 10.344, null],
    ],
    losses: {
      copper: [
        [0, 117.87, 435.01],
        [0, 117.87, null],
      ],
      iron: [
        [66.67, 71.66, 85.62],
        [300, 322.46, null],
      ],
      mechanical: [
        [104.72, 104.72, 104.72],
        [314.16, 314.16, null],
      ],
      stray: [
        [0, 13.09, 26.18],
        [0, 39.27, null],
      ],
      input: [
        [171.39, 2925.33, 5887.52],
        [614.16, 8647.74, null],
      ],
      output: [
        [2, 2617.99, 5235.99],
        [0, 7853.98, null],
      ],
    },
  });
}

test("调色板：端点颜色固定、区间内连续、越界钳制", () => {
  assert.equal(PALETTE_STOPS.length, 7);
  assert.equal(paletteColor(0), "#313695");
  assert.equal(paletteColor(1), "#d73027");
  assert.equal(paletteColor(-1), "#313695");
  assert.equal(paletteColor(2), "#d73027");
  assert.equal(paletteColor(0.5), paletteColor(0.5));
  assert.match(paletteColor(0.33), /^#[0-9a-f]{6}$/);
  const r1 = paletteRgb(0.25);
  const r2 = paletteRgb(0.5);
  assert.ok(r2[0] >= r1[0], "中段红色分量应不低于低段");
  assert.ok(paletteColor(0.25) !== paletteColor(0.75));
});

test("文字对比色：深色底用白字、浅黄底用深字、null 用中性深字", () => {
  assert.equal(textColorForValue(null, { min: 80, max: 95 }), NULL_CELL_TEXT);
  assert.equal(textColorForValue(80, { min: 80, max: 95 }), "#ffffff");
  assert.equal(textColorForValue(95, { min: 80, max: 95 }), "#ffffff");
  assert.equal(textColorForValue(87, { min: 80, max: 95 }), "#1f2328");
  assert.equal(textColorForValue(90, null), "#1f2328");
});

test("computeRange 只统计有限非空值", () => {
  assert.deepEqual(computeRange([[null, 88.5, 90], [null, 92.25, null]]), { min: 88.5, max: 92.25 });
  assert.equal(computeRange([[null, null], [null, null]]), null);
  assert.equal(computeRange([]), null);
  assert.deepEqual(computeRange([[5, 5]]), { min: 5, max: 5 });
});

test("归一化与着色：null 走中性色、退化范围取中段、越界钳制", () => {
  assert.equal(normalizeToRange(90, null), 0.5);
  assert.equal(normalizeToRange(5, { min: 5, max: 5 }), 0.5);
  assert.equal(normalizeToRange(80, { min: 80, max: 90 }), 0);
  assert.equal(normalizeToRange(100, { min: 80, max: 90 }), 1);
  assert.equal(normalizeToRange(85, { min: 80, max: 90 }), 0.5);

  assert.equal(colorForValue(null, { min: 80, max: 90 }), NULL_CELL_COLOR);
  assert.equal(colorForValue(80, { min: 80, max: 90 }), paletteColor(0));
  assert.equal(colorForValue(90, { min: 80, max: 90 }), paletteColor(1));
  assert.equal(colorForValue(85, { min: 80, max: 90 }), paletteColor(0.5));
  assert.equal(colorForValue(5, { min: 5, max: 5 }), paletteColor(0.5));
  assert.equal(colorForValue(85, null), paletteColor(0.5));
});

test("图例刻度：5 个等距刻度；单值范围只给一个刻度；空范围返回空数组", () => {
  const ticks = legendTicks({ min: 87.3117, max: 92.9681 });
  assert.equal(ticks.length, 5);
  assert.ok(Math.abs(ticks[0] - 87.3117) < 1e-9);
  assert.ok(Math.abs(ticks[4] - 92.9681) < 1e-9);
  assert.ok(Math.abs(ticks[2] - (87.3117 + 92.9681) / 2) < 1e-9);
  for (let k = 1; k < ticks.length; k += 1) assert.ok(ticks[k] > ticks[k - 1]);
  assert.deepEqual(legendTicks({ min: 90, max: 90 }), [90]);
  assert.deepEqual(legendTicks(null), []);
});

test("buildHeatmapModel：null 归因（零转矩/不可达）、最高最低点、计数与颜色", () => {
  const model = sampleMap();
  assert.equal(model.rows.length, 2);
  assert.equal(model.rows[0].length, 3);
  assert.deepEqual(model.range, { min: 88, max: 90 });
  assert.deepEqual(model.maxPoint, { i: 0, j: 2, value: 90 });
  assert.deepEqual(model.minPoint, { i: 0, j: 1, value: 88 });
  assert.equal(model.validCount, 3);
  assert.equal(model.nullCount, 3);
  assert.equal(model.zeroTorqueNullCount, 2);
  assert.equal(model.infeasibleCount, 1);
  assert.equal(model.rows[0][0].nullReason, "zero-torque");
  assert.equal(model.rows[1][0].nullReason, "zero-torque");
  assert.equal(model.rows[1][2].nullReason, "infeasible");
  assert.equal(model.rows[1][2].feasible, false);
  assert.equal(model.rows[0][2].isMax, true);
  assert.equal(model.rows[0][1].isMax, false);
  assert.equal(model.rows[0][0].color, NULL_CELL_COLOR);
  assert.equal(model.rows[0][2].color, paletteColor(1));
  assert.equal(model.rows[0][1].color, paletteColor(0));
  assert.equal(model.rows[0][1].color, paletteColor(0));
  assert.equal(model.legendTicks.length, 5);
});

test("buildHeatmapModel：缺少可选网格时字段为 null，不抛错", () => {
  const model = buildHeatmapModel({
    speedRpm: [1000],
    torqueNm: [0, 25],
    efficiencyPct: [[null, 90]],
  });
  const cell = model.rows[0][1];
  assert.equal(cell.efficiency, 90);
  assert.equal(cell.feasible, null);
  assert.equal(cell.phaseCurrent, null);
  assert.equal(cell.currentAngle, null);
  assert.equal(cell.losses.copper, null);
  assert.equal(cell.losses.input, null);
  assert.equal(model.rows[0][0].nullReason, "zero-torque");
});

test("buildHeatmapModel：非零转矩 null 且 feasible 非 false 归为无数据", () => {
  const model = buildHeatmapModel({
    speedRpm: [1000],
    torqueNm: [0, 25, 50],
    efficiencyPct: [[null, null, 90]],
    feasible: [[true, null, true]],
  });
  assert.equal(model.rows[0][1].nullReason, "unknown");
  assert.equal(model.rows[0][0].nullReason, "zero-torque");
  assert.equal(model.infeasibleCount, 0);
  assert.equal(model.zeroTorqueNullCount, 1);
  assert.equal(model.nullCount, 2);
});

test("buildHeatmapModel：全 null 网格无最高点、范围为 null、全中性色", () => {
  const model = buildHeatmapModel({
    speedRpm: [1000, 3000],
    torqueNm: [0, 25],
    efficiencyPct: [
      [null, null],
      [null, null],
    ],
  });
  assert.equal(model.range, null);
  assert.equal(model.maxPoint, null);
  assert.equal(model.minPoint, null);
  assert.equal(model.validCount, 0);
  assert.equal(model.nullCount, 4);
  assert.deepEqual(model.legendTicks, []);
  for (const row of model.rows) for (const cell of row) assert.equal(cell.color, NULL_CELL_COLOR);
});

test("布局几何：3×4 网格尺寸、坐标轴方向（转速向上增大、转矩向右增大）", () => {
  const layout = buildHeatmapLayout(3, 4, [1000, 3000, 6000], [0, 25, 50, 75]);
  assert.equal(layout.cellW, 72);
  assert.equal(layout.cellH, 40);
  assert.equal(layout.plotX, 58);
  assert.equal(layout.plotY, 10);
  assert.equal(layout.plotW, 288);
  assert.equal(layout.plotH, 120);
  assert.equal(layout.width, 360);
  assert.equal(layout.height, 10 + 120 + 44 + 52);
  assert.equal(layout.showCellText, true);
  assert.equal(layout.showStar, true);

  const bottomLeft = cellRectAt(layout, 0, 0);
  const topLeft = cellRectAt(layout, 2, 0);
  const topRight = cellRectAt(layout, 2, 3);
  assert.deepEqual(bottomLeft, { x: 58, y: 90, w: 72, h: 40 });
  assert.deepEqual(topLeft, { x: 58, y: 10, w: 72, h: 40 });
  assert.deepEqual(topRight, { x: 58 + 3 * 72, y: 10, w: 72, h: 40 });

  assert.equal(layout.speedTicks.length, 3);
  assert.equal(layout.speedTicks[0].label, "1000");
  assert.equal(layout.speedTicks[2].label, "6000");
  assert.ok(layout.speedTicks[0].y > layout.speedTicks[2].y, "低转速应在下方");
  assert.equal(layout.speedTicks[0].x, 50);
  assert.equal(layout.speedTicks[0].anchor, "end");

  assert.equal(layout.torqueTicks.length, 4);
  assert.equal(layout.torqueTicks[0].label, "0");
  assert.equal(layout.torqueTicks[3].label, "75");
  assert.ok(layout.torqueTicks[3].x > layout.torqueTicks[0].x, "高转矩应在右侧");
  assert.equal(layout.torqueTicks[0].y, 10 + 120 + 16);
});

test("命中测试 hitTestCell：每个格子中心都映射到自身，边界与越界返回 null", () => {
  const layout = buildHeatmapLayout(3, 4, [1000, 3000, 6000], [0, 25, 50, 75]);
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      const rect = cellRectAt(layout, i, j);
      assert.deepEqual(hitTestCell(layout, rect.x + rect.w / 2, rect.y + rect.h / 2), { i, j });
      assert.deepEqual(hitTestCell(layout, rect.x + 0.01, rect.y + 0.01), { i, j });
      assert.deepEqual(hitTestCell(layout, rect.x + rect.w - 0.01, rect.y + rect.h - 0.01), { i, j });
    }
  }
  assert.deepEqual(hitTestCell(layout, layout.plotX, layout.plotY), { i: 2, j: 0 });
  assert.equal(hitTestCell(layout, layout.plotX - 1, layout.plotY + 5), null);
  assert.equal(hitTestCell(layout, layout.plotX + layout.plotW, layout.plotY + 5), null);
  assert.equal(hitTestCell(layout, layout.plotX + 5, layout.plotY + layout.plotH), null);
  assert.equal(hitTestCell(layout, Number.NaN, 20), null);
  assert.equal(hitTestCell(layout, -100, -100), null);
});

test("大网格自动缩小格子并隐藏格内文字；刻度稀疏化保留首尾且不重复", () => {
  const layout = buildHeatmapLayout(25, 20, Array.from({ length: 25 }, (_, k) => (k + 1) * 200), Array.from({ length: 20 }, (_, k) => k * 5));
  assert.equal(layout.cellW, Math.floor(560 / 20));
  assert.equal(layout.cellH, Math.floor(360 / 25));
  assert.equal(layout.showCellText, false);
  assert.equal(layout.width, 58 + 20 * Math.floor(560 / 20) + 14);
  assert.ok(layout.speedTicks.length <= 12);
  assert.ok(layout.torqueTicks.length <= 12);
  assert.equal(layout.speedTicks[0].value, 200);
  assert.equal(layout.speedTicks[layout.speedTicks.length - 1].value, 5000);
  assert.equal(layout.torqueTicks[0].value, 0);
  assert.equal(layout.torqueTicks[layout.torqueTicks.length - 1].value, 95);

  assert.deepEqual(pickTickIndices(4), [0, 1, 2, 3]);
  assert.deepEqual(pickTickIndices(0), []);
  const picked = pickTickIndices(100);
  assert.ok(picked.length <= 12);
  assert.equal(picked[0], 0);
  assert.equal(picked[picked.length - 1], 99);
  assert.equal(new Set(picked).size, picked.length);
  for (let k = 1; k < picked.length; k += 1) assert.ok(picked[k] > picked[k - 1]);
});

test("describeCell：正常格显示效率与损耗单位，null 格不显示 0%", () => {
  const model = sampleMap();
  const normal = describeCell(model.rows[0][1]);
  const map = Object.fromEntries(normal.map((item) => [item.label, item.value]));
  assert.equal(map["转速"], "1000 rpm");
  assert.equal(map["转矩"], "25 N·m");
  assert.equal(map["效率 η"], "88 %");
  assert.equal(map["可行域"], "可达");
  assert.equal(map["相电流（峰值）"], "51.18 A");
  assert.equal(map["电流角 β"], "10.344 °");
  assert.equal(map["铜损 P_cu"], "117.87 W");
  assert.equal(map["输入功率 P_in"], "2925.33 W");
  assert.equal(normal.filter((item) => item.group === "loss").length, 6);

  const zero = describeCell(model.rows[0][0]);
  const zeroMap = Object.fromEntries(zero.map((item) => [item.label, item.value]));
  assert.equal(zeroMap["效率 η"], "—（零转矩点，效率不适用）");
  assert.ok(!zeroMap["效率 η"].includes("0.00"));
  assert.equal(zeroMap["相电流（峰值）"], "0 A");

  const infeasible = describeCell(model.rows[1][2]);
  const infMap = Object.fromEntries(infeasible.map((item) => [item.label, item.value]));
  assert.equal(infMap["效率 η"], "—（不可达：超出电压/电流约束）");
  assert.equal(infMap["可行域"], "不可达");
  assert.equal(infMap["相电流（峰值）"], "—");
  assert.equal(infMap["铜损 P_cu"], "—");
  assert.equal(infMap["可行域"], "不可达");
});

test("nullReasonText 与 feasibleLabel 覆盖全部取值", () => {
  assert.equal(nullReasonText("zero-torque"), "—（零转矩点，效率不适用）");
  assert.equal(nullReasonText("infeasible"), "—（不可达：超出电压/电流约束）");
  assert.equal(nullReasonText("unknown"), "—（无数据）");
  assert.equal(nullReasonText(""), "—");
  assert.equal(feasibleLabel(true), "可达");
  assert.equal(feasibleLabel(false), "不可达");
  assert.equal(feasibleLabel(null), "未知（缺少 feasible）");
});
