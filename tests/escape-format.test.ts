import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml } from "../src/core/escape.ts";
import { fixedEfficiency, fmtAxis, fmtBytes, fmtEfficiency, fmtInt, fmtWithUnit, toFiniteNumber, trimNumber } from "../src/core/format.ts";
import { safeColor } from "../src/core/render.ts";

test("escapeHtml 转义 HTML 特殊字符并保留中文", () => {
  assert.equal(escapeHtml(`<script>alert("x&y'z")</script>`), "&lt;script&gt;alert(&quot;x&amp;y&#39;z&quot;)&lt;/script&gt;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(0), "0");
  assert.equal(escapeHtml("简化解析模型"), "简化解析模型");
});

test("toFiniteNumber 只接受有限数字", () => {
  assert.equal(toFiniteNumber(3.5), 3.5);
  assert.equal(toFiniteNumber(0), 0);
  assert.equal(toFiniteNumber(Number.NaN), undefined);
  assert.equal(toFiniteNumber(Number.POSITIVE_INFINITY), undefined);
  assert.equal(toFiniteNumber("3.5"), undefined);
  assert.equal(toFiniteNumber(null), undefined);
  assert.equal(toFiniteNumber(undefined), undefined);
});

test("trimNumber 去除多余零并处理 -0 与非有限值", () => {
  assert.equal(trimNumber(92.9681, 4), "92.9681");
  assert.equal(trimNumber(0.0003, 8), "0.0003");
  assert.equal(trimNumber(1000, 4), "1000");
  assert.equal(trimNumber(-0, 4), "0");
  assert.equal(trimNumber(-1e-12, 4), "0");
  assert.equal(trimNumber(1.00004, 4), "1");
  assert.equal(trimNumber(Number.NaN), "—");
});

test("效率/坐标/单位格式化", () => {
  assert.equal(fixedEfficiency(92.9681, 2), "92.97");
  assert.equal(fmtEfficiency(null), "—");
  assert.equal(fmtEfficiency(89.4939), "89.49");
  assert.equal(fmtAxis(6000), "6000");
  assert.equal(fmtInt(2.6), "3");
  assert.equal(fmtWithUnit(51.1801, "A"), "51.1801 A");
  assert.equal(fmtWithUnit(null, "A"), "—");
  assert.equal(fmtBytes(0), "0 B");
  assert.equal(fmtBytes(2048), "2.0 KiB");
  assert.equal(fmtBytes(1024 * 1024 * 2), "2.00 MiB");
  assert.equal(fmtBytes(undefined), "");
});

test("safeColor 仅接受合法颜色值，拒绝 CSS 注入", () => {
  assert.equal(safeColor("#0b6bcb", "#fff"), "#0b6bcb");
  assert.equal(safeColor("#abc", "#fff"), "#abc");
  assert.equal(safeColor("rgba(10, 20, 30, 0.5)", "#fff"), "rgba(10, 20, 30, 0.5)");
  assert.equal(safeColor("hsl(200, 50%, 40%)", "#fff"), "hsl(200, 50%, 40%)");
  assert.equal(safeColor("white", "#fff"), "white");
  assert.equal(safeColor("red; background:url(//evil)", "#fff"), "#fff");
  assert.equal(safeColor("url(javascript:alert(1))", "#fff"), "#fff");
  assert.equal(safeColor("expression(alert(1))", "#fff"), "#fff");
  assert.equal(safeColor("#123456789012345678901234567890123456789012345678901234567890123456789", "#fff"), "#fff");
  assert.equal(safeColor(42, "#fff"), "#fff");
  assert.equal(safeColor(undefined, "#fff"), "#fff");
});
