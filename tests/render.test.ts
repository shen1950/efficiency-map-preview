import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseContent } from "../src/core/model.ts";
import type { EfficiencyMap } from "../src/core/model.ts";
import {
  describeReadFailure,
  renderCellDetailHtml,
  renderLoadingHtml,
  renderParsedHtml,
  renderReadErrorHtml,
  renderTooltipHtml,
  renderUnsupportedRequestHtml,
} from "../src/core/render.ts";

async function loadModel(name: string, fileName = `${name}.json`): Promise<{ html: string; map: EfficiencyMap }> {
  const text = await readFile(new URL(`../samples/data/${name}.json`, import.meta.url), "utf8");
  const parsed = parseContent(text, { fileName, byteSize: text.length });
  return { html: renderParsedHtml(parsed), map: parsed as EfficiencyMap };
}

async function renderSample(name: string, fileName = `${name}.json`): Promise<string> {
  return (await loadModel(name, fileName)).html;
}

test("默认样例渲染：标题、元信息、SVG 热力图、图例、统计、效率表、参数、假设与声明齐全", async () => {
  const html = await renderSample("default", "example_loss_efficiency.json");
  assert.ok(html.includes('data-kind="efficiency-map"'));
  assert.ok(html.includes("电机效率分布热力图"));
  assert.ok(html.includes("example_loss_efficiency.json"));
  assert.ok(html.includes("motor-design-calc/efficiency-map/v1"));
  assert.ok(html.includes("生成时间：2026-12-17T18:36:49Z（UTC）"));
  assert.ok(html.includes("内置式永磁 IPM（Ld≠Lq）"));
  assert.ok(html.includes("网格：3 个转速点 × 4 个转矩点"));
  assert.ok(html.includes("电机类型："));
  assert.ok(html.includes("<strong>简化解析模型估算，不能替代实测效率 map 或有限元仿真</strong>"));
  assert.ok(html.includes("来源声明：简化解析模型估算，不能替代实测效率 map 或有限元仿真。"));

  assert.equal((html.match(/<svg /g) ?? []).length, 1);
  assert.equal((html.match(/<rect class="em-cell/g) ?? []).length, 12);
  assert.ok(html.includes('data-cell="0,0"'));
  assert.ok(html.includes('data-cell="2,3"'));
  assert.equal((html.match(/data-null="true"/g) ?? []).length, 3);
  assert.ok(html.includes("转速 (rpm)"));
  assert.ok(html.includes("转矩 (N·m)"));
  assert.ok(html.includes("效率 η (%)"));
  assert.ok(html.includes(">87.31<"));
  assert.ok(html.includes(">92.97<"));
  assert.ok(html.includes("url(#em-legend-grad)"));
  assert.ok(html.includes("url(#em-null-hatch)") === false, "默认样例没有不可达点，不应出现斜纹引用");
  assert.ok(html.includes("★"));
  assert.ok(html.includes("em-cell-max"));
  assert.ok(html.includes("92.97"));
  assert.ok(html.includes("—"));
  assert.ok(html.includes("点击热力图任意格子"));

  assert.ok(html.includes("92.9681 %"));
  assert.ok(html.includes("87.3117 %"));
  assert.ok(html.includes("9 / 12"));
  assert.ok(html.includes("null 点 3（零转矩 3）"));
  assert.ok(html.includes("limits.infeasible_points = 0"));
  assert.ok(html.includes("230.94 V（相峰值）"));
  assert.ok(html.includes("250 A（峰值）"));

  assert.ok(html.includes("<details class=\"em-details\">"));
  assert.ok(html.includes("效率表数据（3 个转速 × 4 个转矩，单位 %）"));
  assert.ok(html.includes("转速 \\ 转矩"));
  assert.ok(html.includes("<td class=\"em-max\">92.9681</td>"));
  assert.ok(html.includes("<td class=\"em-null\">—</td>"));

  assert.ok(html.includes("输入参数摘要"));
  assert.ok(html.includes("极对数 p"));
  assert.ok(html.includes("0.0003 <span class=\"em-unit\">H</span>"));
  assert.ok(html.includes("单位字典："));
  assert.ok(html.includes("speed=rpm"));
  assert.ok(html.includes("模型假设"));
  assert.ok(html.includes("MTPA"));
  assert.ok(html.includes("未评估项"));
  assert.ok(html.includes("实测效率 map / 有限元电磁-损耗联合仿真（本工具仅为估算）"));
  assert.ok(html.includes("离线渲染，不发起网络请求"));
});

test("partial-unreachable：警告卡片、斜纹不可达格、统计与效率表空值（不写成 0）", async () => {
  const html = await renderSample("partial-unreachable");
  assert.ok(html.includes("警告与提示（1）"));
  assert.ok(html.includes("有 6/15 个工况点不可达"));
  assert.equal((html.match(/<rect class="em-cell/g) ?? []).length, 15);
  assert.equal((html.match(/data-null="true"/g) ?? []).length, 9);
  assert.equal((html.match(/fill="url\(#em-null-hatch\)"/g) ?? []).length, 6);
  assert.ok(html.includes("不可达点数（网格统计）"));
  assert.ok(html.includes('<div class="em-stat-value">6</div><div class="em-stat-label">不可达点数（网格统计）</div>'));
  assert.ok(html.includes("6 / 15"));
  assert.ok(html.includes("null 点 9（零转矩 3 · 不可达 6）"));
  assert.ok(html.includes("数据一致性提示") === false);
  assert.ok(!html.includes(">0.00<"), "null 格子绝不能显示成 0.00");
});

test("no-limits：约束提示与未施加状态醒目展示", async () => {
  const html = await renderSample("no-limits");
  assert.ok(html.includes("约束提示（2）"));
  assert.ok(html.includes("未施加电压极限：高速弱磁工况的电流与铜损可能被低估，效率结果偏乐观。"));
  assert.ok(html.includes("未施加电流极限：高转矩不可达点不会被标记为不可行，效率结果偏乐观。"));
  assert.equal((html.match(/<div class="em-stat em-stat-warn">/g) ?? []).length, 2);
  assert.equal((html.match(/<div class="em-stat-value">未施加<\/div>/g) ?? []).length, 2);
  assert.ok(html.includes("警告与提示（2）"));
  assert.ok(html.includes("未提供 --dc-bus-v"));
  assert.ok(html.includes("未提供 --current-limit-a"));
});

test("missing-fields 样例：缺口径说明页，列出缺失字段与已有字段", async () => {
  const html = await renderSample("missing-fields", "incomplete_efficiency_map.json");
  assert.ok(html.includes('data-kind="incomplete"'));
  assert.ok(html.includes("效率分布 JSON 结构不完整"));
  assert.ok(html.includes("缺少字段 efficiency_pct"));
  assert.ok(html.includes("incomplete_efficiency_map.json"));
  assert.ok(html.includes("motor-design-calc/references/efficiency_map_json_contract.md"));
  assert.ok(html.includes('<span class="em-chip">speed_rpm</span>'));
  assert.ok(html.includes('<span class="em-chip">note</span>'));
  assert.ok(!html.includes("<svg "));
});

test("malformed 样例：JSON 解析失败页，原文节选被转义且不误报", async () => {
  const html = await renderSample("malformed", "malformed_efficiency_map.json");
  assert.ok(html.includes('data-kind="invalid-json"'));
  assert.ok(html.includes("JSON 解析失败"));
  assert.ok(html.includes("无法解析该 JSON 文件"));
  assert.ok(html.includes("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;"));
  assert.ok(!html.includes("<script"));
  assert.ok(!html.includes('data-kind="efficiency-map"'));
  assert.ok(html.includes('<pre class="em-code">'));
});

test("other-json 样例：非效率 map JSON 友好降级，展示顶层字段与转义节选", async () => {
  const html = await renderSample("other-json", "bldc_drive_config.json");
  assert.ok(html.includes('data-kind="non-map"'));
  assert.ok(html.includes("该 JSON 不是电机效率分布结果"));
  assert.ok(html.includes("缺少 <code>schema</code> 字段"));
  for (const key of ["name", "version", "motor", "controller", "notes"]) {
    assert.ok(html.includes(`<span class="em-chip">${key}</span>`), `应展示顶层字段 ${key}`);
  }
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<svg "));
});

test("empty 样例：空文件说明页", async () => {
  const html = await renderSample("empty", "empty.json");
  assert.ok(html.includes('data-kind="empty"'));
  assert.ok(html.includes("文件为空"));
  assert.ok(html.includes("empty.json"));
  assert.ok(html.includes("--out-json"));
});

test("schema 不匹配的 motor-design-calc 其他输出给出针对性提示", () => {
  const text = JSON.stringify({ schema: "motor-design-calc/torque-ripple/v1", peaks: [1, 2] });
  const html = renderParsedHtml(parseContent(text, { fileName: "ripple.json" }));
  assert.ok(html.includes('data-kind="non-map"'));
  assert.ok(html.includes("该 JSON 的 schema 不是效率分布图"));
  assert.ok(html.includes("motor-design-calc/torque-ripple/v1"));
  assert.ok(html.includes("检测到这是 motor-design-calc 的另一种输出"));
  assert.ok(html.includes('<span class="em-chip">peaks</span>'));
});

test("传入载荷到所有字符串字段：渲染输出全部转义（XSS 防护）", () => {
  const payload = `<script>alert("x")</script>`;
  const imgPayload = `<img src=x onerror=alert(1)>`;
  const crafted = {
    schema: "motor-design-calc/efficiency-map/v1",
    tool: payload,
    version: imgPayload,
    command: payload,
    model: `<svg onload=alert(1)>`,
    disclaimer: payload,
    metadata: {
      generated_at: payload,
      motor_type: payload,
      grid_shape: { speed_points: 1, torque_points: 2 },
      grid_layout: imgPayload,
    },
    inputs: { pole_pairs_p: payload, ld_h: `<b>bold</b>` },
    units: { speed: imgPayload },
    speed_rpm: [1000],
    torque_nm: [0, 25],
    efficiency_pct: [[null, 90]],
    feasible: [[true, true]],
    phase_current_a: [[0, 50]],
    current_angle_deg: [[0, 10]],
    losses: {
      copper_w: [[0, 100]],
      iron_w: [[0, 100]],
      mechanical_w: [[0, 100]],
      stray_w: [[0, 100]],
      input_w: [[0, 2500]],
      output_w: [[0, 2356]],
    },
    limits: {
      vmax_phase_peak_v: 230,
      current_limit_a: 250,
      voltage_constrained: true,
      current_constrained: true,
      infeasible_points: 0,
      max_efficiency_pct: 90,
    },
    assumptions: [payload],
    warnings: [imgPayload],
    not_evaluated: [`<b>bold</b>`],
  };
  const html = renderParsedHtml(parseContent(JSON.stringify(crafted), { fileName: `${imgPayload}.json` }));
  assert.ok(html.includes('data-kind="efficiency-map"'));
  assert.ok(!html.includes("<script"));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<b>bold</b>"));
  assert.ok(!html.includes("<svg onload"));
  assert.ok(!html.includes('onload=alert(1)>') || html.includes("&lt;svg onload=alert(1)&gt;"));
  assert.ok(html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;.json"));
  assert.ok(html.includes("&lt;b&gt;bold&lt;/b&gt;"));

  const nonMap = renderParsedHtml(
    parseContent(
      JSON.stringify({ schema: `"><script>alert(1)</script>`, "<img src=x>": 1 }),
      { fileName: `evil"<script>.json` },
    ),
  );
  assert.ok(nonMap.includes('data-kind="non-map"'));
  assert.ok(!nonMap.includes("<script"));
  assert.ok(!nonMap.includes("<img"));
  assert.ok(nonMap.includes("evil&quot;&lt;script&gt;.json"));
  assert.ok(nonMap.includes("&lt;img src=x&gt;"));
});

test("次要字段缺失时仍渲染主图并给出降级说明；全 null 网格有专门提示", () => {
  const minimal = {
    schema: "motor-design-calc/efficiency-map/v1",
    speed_rpm: [1000],
    torque_nm: [0, 25],
    efficiency_pct: [[null, 90]],
  };
  const html = renderParsedHtml(parseContent(JSON.stringify(minimal), { fileName: "minimal.json" }));
  assert.ok(html.includes('data-kind="efficiency-map"'));
  assert.ok(html.includes("缺失字段（已按缺省处理）"));
  assert.ok(html.includes('<span class="em-chip">metadata</span>'));
  assert.ok(html.includes('<span class="em-chip">inputs</span>'));
  assert.ok(html.includes('<span class="em-chip">disclaimer</span>'));
  assert.ok(html.includes("JSON 缺少 disclaimer 字段，已显示固定声明。"));
  assert.ok(html.includes("JSON 缺少 inputs 字段"));
  assert.ok(html.includes("生成时间：未提供"));
  assert.ok(html.includes("电机类型：未注明"));
  assert.ok(html.includes("未提供模型假设列表。"));
  assert.ok(html.includes("未列出未评估项。"));
  assert.ok(html.includes('<div class="em-stat-value">72.00</div>') === false, "单点不应误算成其它数值");
  assert.ok(html.includes("90 %"));

  const allNull = {
    schema: "motor-design-calc/efficiency-map/v1",
    speed_rpm: [1000],
    torque_nm: [0, 25],
    efficiency_pct: [[null, null]],
  };
  const nullHtml = renderParsedHtml(parseContent(JSON.stringify(allNull), { fileName: "all-null.json" }));
  assert.ok(nullHtml.includes("网格中没有有效效率数据，所有格子按 null 显示。"));
  assert.ok(nullHtml.includes("网格中没有非空效率"));
  assert.equal((nullHtml.match(/<rect class="em-cell/g) ?? []).length, 2);
  assert.ok(!nullHtml.includes(">0.00<"));
});

test("热力图格子提示与点击明细：正常格含完整损耗，零转矩/不可达格显示原因而非 0%", async () => {
  const { map } = await loadModel("default", "example_loss_efficiency.json");
  const normal = map.heatmap.rows[1][1];
  const tip = renderTooltipHtml(normal);
  assert.ok(tip.includes("3000 rpm"));
  assert.ok(tip.includes("25 N·m"));
  assert.ok(tip.includes("90.8212 %"));
  assert.ok(tip.includes("51.1801 A"));
  assert.ok(tip.includes("10.344 °"));
  assert.ok(tip.includes("点击查看损耗与功率明细"));
  assert.ok(!tip.includes("铜损"));

  const full = renderCellDetailHtml(normal);
  assert.ok(full.includes("工况明细：转速 3000 rpm × 转矩 25 N·m"));
  assert.ok(full.includes("效率 90.8212 %"));
  assert.ok(full.includes("工况数值"));
  assert.ok(full.includes("损耗与功率明细"));
  assert.ok(full.includes("铜损 P_cu"));
  assert.ok(full.includes("117.8729 W"));
  assert.ok(full.includes("铁损 P_fe"));
  assert.ok(full.includes("322.4574 W"));
  assert.ok(full.includes("输入功率 P_in"));
  assert.ok(full.includes("8647.7412 W"));
  assert.ok(full.includes("输出功率 P_out"));
  assert.ok(full.includes("7853.9816 W"));

  const compact = renderCellDetailHtml(normal, { compact: true });
  assert.ok(!compact.includes("铜损 P_cu"));
  assert.ok(compact.includes("90.8212 %"));

  const zeroTip = renderTooltipHtml(map.heatmap.rows[0][0]);
  assert.ok(zeroTip.includes("—（零转矩点，效率不适用）"));
  assert.ok(zeroTip.includes("0 A"));
  assert.ok(!zeroTip.includes("0.00 %"));
  const zeroFull = renderCellDetailHtml(map.heatmap.rows[0][0]);
  assert.ok(zeroFull.includes("—（零转矩点，效率不适用）"));
  assert.ok(zeroFull.includes("66.6667 W"));
  assert.ok(zeroFull.includes("0 W"));

  const partial = await loadModel("partial-unreachable");
  const infeasibleCell = partial.map.heatmap.rows[0][3];
  const infTip = renderTooltipHtml(infeasibleCell);
  assert.ok(infTip.includes("—（不可达：超出电压/电流约束）"));
  assert.ok(infTip.includes("不可达"));
  assert.ok(!infTip.includes("%"));
  const infFull = renderCellDetailHtml(infeasibleCell);
  assert.ok(infFull.includes("—（不可达：超出电压/电流约束）"));
  assert.ok(infFull.includes("<dd>—</dd>"));
});

test("读取失败、加载态与不支持请求：原因映射、转义与重试按钮", () => {
  assert.match(describeReadFailure("permission-denied"), /权限/);
  assert.match(describeReadFailure("resource-limit"), /额度|限制/);
  assert.match(describeReadFailure("revision-conflict"), /发生了变化/);
  assert.match(describeReadFailure("timeout"), /超时/);
  assert.match(describeReadFailure("weird-code"), /无法读取/);

  const loading = renderLoadingHtml(`<img src=x>.json`);
  assert.ok(loading.includes('data-kind="loading"'));
  assert.ok(!loading.includes("<img"));
  assert.ok(loading.includes("&lt;img src=x&gt;.json"));

  const denied = renderReadErrorHtml({ fileName: "a.json", reason: "permission-denied", retryable: false });
  assert.ok(denied.includes('data-kind="read-error"'));
  assert.ok(denied.includes("permission-denied"));
  assert.ok(!denied.includes('data-em-action="retry"'));

  const retry = renderReadErrorHtml({ fileName: "a.json", reason: "timeout", message: "<b>慢</b>", retryable: true, canRetry: true });
  assert.ok(retry.includes('data-em-action="retry"'));
  assert.ok(retry.includes("&lt;b&gt;慢&lt;/b&gt;"));
  assert.ok(!retry.includes("<b>"));

  const unsupported = renderUnsupportedRequestHtml("非 file-preview <x>");
  assert.ok(unsupported.includes('data-kind="unsupported"'));
  assert.ok(unsupported.includes("&lt;x&gt;"));
});
