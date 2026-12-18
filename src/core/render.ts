import { escapeHtml } from "./escape.ts";
import { fixedEfficiency, fmtAxis, fmtBytes, trimNumber } from "./format.ts";
import {
  buildHeatmapLayout,
  cellRectAt,
  describeCell,
  NULL_CELL_COLOR,
  PALETTE_STOPS,
  type CellDetailItem,
  type HeatmapCell,
  type HeatmapModel,
  nullReasonText,
} from "./heatmap.ts";
import {
  DISCLAIMER_CORE,
  MODEL_LABELS,
  type EfficiencyMap,
  type EmptyContent,
  type IncompleteContent,
  type InvalidJsonContent,
  type NonMapContent,
  type ParsedContent,
} from "./model.ts";

export const WIDGET_VERSION = "0.1.0";

export function safeColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const text = value.trim();
  if (text === "" || text.length > 64) return fallback;
  if (/^#[0-9a-fA-F]{3,8}$/.test(text)) return text;
  if (/^[a-zA-Z]{3,24}$/.test(text)) return text;
  if (/^rgba?\(\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*){2,3}\)$/.test(text)) return text;
  if (/^hsla?\(\s*[\d.]+(?:deg)?\s*(,\s*[\d.]+%?\s*){2,3}\)$/.test(text)) return text;
  return fallback;
}

export function describeReadFailure(reason: string): string {
  switch (reason) {
    case "permission-denied":
      return "当前预览没有获得读取该文件的权限（files.read）。";
    case "resource-limit":
      return "读取请求超出宿主授予的额度或大小限制。";
    case "timeout":
      return "读取文件超时。";
    case "unsupported":
      return "当前宿主不支持读取该文件。";
    case "invalid-reference":
      return "文件引用无效或已失效，请重新打开该文件。";
    case "revision-conflict":
      return "文件在读取过程中发生了变化，请重新打开预览。";
    case "internal-error":
      return "宿主内部错误导致读取失败。";
    case "render-state-error":
      return "宿主未能准备该文件的预览请求。";
    case "invalid-encoding":
      return "文件内容编码异常，无法解码为文本。";
    case "exception":
      return "读取文件时发生异常。";
    default:
      return "无法读取文件内容。";
  }
}

export const WIDGET_CSS = `
* { box-sizing: border-box; }
html, body { height: 100%; min-height: 0; margin: 0; }
body { font-family: system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif; overflow: hidden; background: var(--em-bg, #ffffff); color: var(--em-fg, #17212b); }
.em-root { position: relative; height: 100%; min-height: 0; min-width: 0; overflow: auto; -webkit-overflow-scrolling: touch; background: var(--em-bg, #ffffff); color: var(--em-fg, #17212b); }
.em-root button { font: inherit; }
.em { max-width: 980px; margin: 0 auto; padding: 16px 18px 28px; display: flex; flex-direction: column; gap: 14px; line-height: 1.55; font-size: 14px; }
.em h1, .em h2, .em h3, .em p { margin: 0; }
.em code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; background: rgba(127, 127, 127, 0.14); border-radius: 4px; padding: 1px 5px; word-break: break-all; }
.em-muted { color: var(--em-muted-fg, #5b6673); font-size: 13px; }
.em-head { display: flex; flex-direction: column; gap: 8px; }
.em-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.em-title-row h1 { font-size: 19px; font-weight: 650; word-break: break-all; }
.em-file { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; color: var(--em-muted-fg, #5b6673); word-break: break-all; }
.em-badge { display: inline-block; font-size: 12px; font-weight: 600; padding: 2px 9px; border-radius: 999px; background: rgba(37, 99, 235, 0.13); border: 1px solid rgba(37, 99, 235, 0.35); white-space: nowrap; }
.em-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--em-muted-fg, #5b6673); }
.em-meta span { word-break: break-word; }
.em-disclaimer { border: 1px solid rgba(217, 119, 6, 0.55); background: rgba(217, 119, 6, 0.12); border-radius: 10px; padding: 10px 14px; display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.em-disclaimer strong { font-size: 14px; }
.em-disclaimer p { color: var(--em-fg, #17212b); }
.em-card { border: 1px solid var(--em-border, #dbe1e8); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.em-card h2 { font-size: 15px; font-weight: 650; }
.em-card ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
.em-card li { overflow-wrap: anywhere; }
.em-card-warn { border-color: rgba(217, 119, 6, 0.55); background: rgba(217, 119, 6, 0.08); }
.em-card-soft { border-style: dashed; }
.em-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.em-chip { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; padding: 1px 7px; border-radius: 5px; background: rgba(127, 127, 127, 0.12); border: 1px solid var(--em-border, #dbe1e8); overflow-wrap: anywhere; }
.em-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
.em-stat { border: 1px solid var(--em-border, #dbe1e8); border-radius: 10px; padding: 9px 12px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.em-stat-label { font-size: 11.5px; color: var(--em-muted-fg, #5b6673); }
.em-stat-value { font-size: 17px; font-weight: 650; word-break: break-word; }
.em-stat-hint { font-size: 11px; color: var(--em-muted-fg, #5b6673); word-break: break-word; }
.em-stat-good { border-color: rgba(22, 163, 74, 0.45); }
.em-stat-warn { border-color: rgba(217, 119, 6, 0.55); background: rgba(217, 119, 6, 0.08); }
.em-map-head { display: flex; flex-direction: column; gap: 2px; }
.em-sub { font-size: 12px; color: var(--em-muted-fg, #5b6673); }
.em-map-wrap { position: relative; }
.em-map-scroll { overflow-x: auto; border-radius: 8px; }
.em-svg { display: block; width: 100%; height: auto; font-family: inherit; }
.em-axis { fill: var(--em-muted-fg, #5b6673); font-size: 10.5px; }
.em-axis-title { fill: var(--em-muted-fg, #5b6673); font-size: 11px; font-weight: 600; }
.em-legend-title { fill: var(--em-muted-fg, #5b6673); font-size: 10.5px; }
.em-legend-tick { fill: var(--em-muted-fg, #5b6673); font-size: 9.5px; }
.em-cell { cursor: pointer; }
.em-cell:hover { stroke: var(--em-fg, #17212b); stroke-width: 1.6; }
.em-cell-max { stroke: #111827; stroke-width: 2.5; }
.em-cell.is-selected { stroke: var(--em-fg, #17212b); stroke-width: 3; }
.em-cell-text { font-size: 11px; font-weight: 600; pointer-events: none; user-select: none; }
.em-cell-star { font-size: 10px; pointer-events: none; user-select: none; }
.em-tooltip { position: absolute; display: none; z-index: 5; pointer-events: none; width: max-content; max-width: 250px; background: var(--em-bg, #ffffff); color: var(--em-fg, #17212b); border: 1px solid var(--em-border, #dbe1e8); border-radius: 8px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18); padding: 8px 10px; font-size: 12px; line-height: 1.5; }
.em-tip-hint { margin-top: 6px; font-size: 11px; color: var(--em-muted-fg, #5b6673); }
.em-map-foot { font-size: 12px; color: var(--em-muted-fg, #5b6673); }
.em-pinned { border: 1px dashed var(--em-border, #dbe1e8); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
.em-pinned-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.em-pinned-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
.em-pinned-cols h3 { font-size: 13px; font-weight: 650; margin: 0 0 6px; }
.em-detail-grid { margin: 0; display: grid; grid-template-columns: 1fr; gap: 4px; }
.em-detail-item { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
.em-detail-item dt { color: var(--em-muted-fg, #5b6673); font-size: 12px; margin: 0; }
.em-detail-item dd { margin: 0; font-weight: 600; font-size: 12.5px; text-align: right; word-break: break-word; }
.em-details { border: 1px solid var(--em-border, #dbe1e8); border-radius: 10px; padding: 8px 12px; font-size: 13px; }
.em-details summary { cursor: pointer; font-weight: 600; }
.em-table-wrap { overflow-x: auto; margin-top: 8px; }
.em-table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
.em-table th, .em-table td { border: 1px solid var(--em-border, #dbe1e8); padding: 4px 8px; text-align: right; white-space: nowrap; }
.em-table thead th { background: rgba(127, 127, 127, 0.1); font-weight: 600; }
.em-table tbody th { background: rgba(127, 127, 127, 0.06); font-weight: 600; text-align: left; }
.em-table td.em-null { color: var(--em-muted-fg, #6b7280); }
.em-table td.em-max { font-weight: 700; }
.em-params { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 6px 14px; }
.em-param { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; border-bottom: 1px dashed var(--em-border, #dbe1e8); padding-bottom: 3px; min-width: 0; }
.em-param dt { color: var(--em-muted-fg, #5b6673); font-size: 12px; margin: 0; }
.em-param dd { margin: 0; font-weight: 600; font-size: 12.5px; text-align: right; word-break: break-word; }
.em-param-missing dd { color: var(--em-muted-fg, #6b7280); font-weight: 400; }
.em-unit { font-weight: 400; color: var(--em-muted-fg, #5b6673); font-size: 11.5px; }
.em-empty-card { border: 1px dashed var(--em-border, #dbe1e8); border-radius: 10px; padding: 16px; display: flex; flex-direction: column; gap: 8px; background: rgba(127, 127, 127, 0.06); }
.em-empty-card p { overflow-wrap: anywhere; }
.em-warn-inline { color: #b45309; }
.em-code { margin: 0; padding: 8px 10px; border-radius: 6px; background: rgba(127, 127, 127, 0.12); border: 1px solid var(--em-border, #dbe1e8); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 260px; overflow: auto; }
.em-problem-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
.em-loading { display: flex; align-items: center; justify-content: center; min-height: 160px; padding: 24px; font-size: 14px; color: var(--em-muted-fg, #5b6673); text-align: center; }
.em-action { appearance: none; font-size: 13px; padding: 6px 14px; border-radius: 6px; border: 1px solid var(--em-primary, #0b6bcb); background: var(--em-primary, #0b6bcb); color: #ffffff; cursor: pointer; align-self: flex-start; }
.em-foot { font-size: 12px; color: var(--em-muted-fg, #5b6673); padding-top: 4px; }
@media (max-width: 560px) {
  .em { padding: 12px 10px 20px; }
  .em-title-row h1 { font-size: 17px; }
  .em-stats { grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); }
  .em-stat-value { font-size: 15px; }
}
`;

function page(kind: string, inner: string): string {
  return `<div class="em" data-kind="${kind}">${inner}<footer class="em-foot">efficiency-map-preview v${WIDGET_VERSION} · 离线渲染，不发起网络请求</footer></div>`;
}

function noticeHead(title: string, fileName: string): string {
  return `<header class="em-head"><div class="em-title-row"><h1>${escapeHtml(title)}</h1>${
    fileName ? `<span class="em-file">${escapeHtml(fileName)}</span>` : ""
  }</div></header>`;
}

function statCard(value: string, label: string, hint: string, tone = ""): string {
  return `<div class="em-stat${tone ? ` ${tone}` : ""}"><div class="em-stat-value">${escapeHtml(value)}</div><div class="em-stat-label">${escapeHtml(label)}</div>${
    hint ? `<div class="em-stat-hint">${escapeHtml(hint)}</div>` : ""
  }</div>`;
}

function renderDetailGrid(items: CellDetailItem[]): string {
  return `<dl class="em-detail-grid">${items
    .map(
      (item) =>
        `<div class="em-detail-item"><dt>${escapeHtml(item.label)}</dt><dd>${escapeHtml(item.value)}</dd></div>`,
    )
    .join("")}</dl>`;
}

export function renderTooltipHtml(cell: HeatmapCell): string {
  const basics = describeCell(cell).filter((item) => item.group === "basic");
  return `${renderDetailGrid(basics)}<div class="em-tip-hint">点击查看损耗与功率明细</div>`;
}

export function renderCellDetailHtml(cell: HeatmapCell, options: { compact?: boolean } = {}): string {
  const all = describeCell(cell);
  const basics = all.filter((item) => item.group === "basic");
  const losses = all.filter((item) => item.group === "loss");
  if (options.compact === true) {
    return `${renderDetailGrid(basics)}<div class="em-tip-hint">点击查看损耗与功率明细</div>`;
  }
  const effBadge =
    cell.efficiency !== null
      ? `效率 ${escapeHtml(trimNumber(cell.efficiency, 4))} %`
      : escapeHtml(nullReasonText(cell.nullReason));
  return `<div class="em-pinned-head"><strong>工况明细：转速 ${escapeHtml(trimNumber(cell.speed, 4))} rpm × 转矩 ${escapeHtml(
    trimNumber(cell.torque, 4),
  )} N·m</strong><span class="em-badge">${effBadge}</span></div><div class="em-pinned-cols"><div><h3>工况数值</h3>${renderDetailGrid(
    basics,
  )}</div><div><h3>损耗与功率明细</h3>${renderDetailGrid(losses)}</div></div>`;
}

function nullReasonShort(reason: HeatmapCell["nullReason"]): string {
  switch (reason) {
    case "zero-torque":
      return "零转矩，效率不适用";
    case "infeasible":
      return "不可达";
    case "unknown":
      return "无数据";
    default:
      return "null";
  }
}

export function renderHeatmapSvg(model: HeatmapModel): string {
  const rowCount = model.speeds.length;
  const colCount = model.torques.length;
  const layout = buildHeatmapLayout(rowCount, colCount, model.speeds, model.torques);

  const gradStops = PALETTE_STOPS.map(
    (stop) => `<stop offset="${Math.round(stop.t * 100)}%" stop-color="${stop.color}"/>`,
  ).join("");

  const cells: string[] = [];
  for (let i = 0; i < rowCount; i += 1) {
    for (let j = 0; j < colCount; j += 1) {
      const cell = model.rows[i][j];
      const rect = cellRectAt(layout, i, j);
      const isNull = cell.efficiency === null;
      const fill = isNull
        ? cell.nullReason === "infeasible" || cell.nullReason === "unknown"
          ? "url(#em-null-hatch)"
          : NULL_CELL_COLOR
        : cell.color;
      const cls = cell.isMax ? "em-cell em-cell-max" : "em-cell";
      const aria = `转速 ${trimNumber(cell.speed, 4)} rpm，转矩 ${trimNumber(cell.torque, 4)} N·m，效率 ${
        isNull ? `null（${nullReasonShort(cell.nullReason)}）` : `${trimNumber(cell.efficiency as number, 4)} %`
      }`;
      cells.push(
        `<rect class="${cls}" x="${rect.x}" y="${rect.y}" width="${rect.w}" height="${rect.h}" fill="${fill}" stroke="#ffffff" stroke-width="1" data-cell="${i},${j}" data-i="${i}" data-j="${j}" data-null="${isNull}" aria-label="${escapeHtml(
          aria,
        )}"/>`,
      );
      if (layout.showCellText) {
        const label = isNull ? "—" : fixedEfficiency(cell.efficiency as number, 2);
        cells.push(
          `<text class="em-cell-text" x="${rect.x + rect.w / 2}" y="${rect.y + rect.h / 2 + 4}" text-anchor="middle" fill="${
            cell.textColor
          }">${escapeHtml(label)}</text>`,
        );
      }
      if (cell.isMax && layout.showStar) {
        cells.push(
          `<text class="em-cell-star" x="${rect.x + rect.w - 5}" y="${rect.y + 12}" text-anchor="end" fill="${
            cell.textColor
          }">★</text>`,
        );
      }
    }
  }

  const speedTicks = layout.speedTicks
    .map(
      (tick) =>
        `<text class="em-axis" x="${tick.x}" y="${tick.y}" text-anchor="${tick.anchor}">${escapeHtml(tick.label)}</text>`,
    )
    .join("");
  const torqueTicks = layout.torqueTicks
    .map(
      (tick) =>
        `<text class="em-axis" x="${tick.x}" y="${tick.y}" text-anchor="${tick.anchor}">${escapeHtml(tick.label)}</text>`,
    )
    .join("");

  const legendCount = model.legendTicks.length;
  const legendTicks = model.legendTicks
    .map((value, k) => {
      const x =
        legendCount <= 1
          ? layout.legend.x + layout.legend.w / 2
          : layout.legend.x + (k / (legendCount - 1)) * layout.legend.w;
      const anchor = legendCount <= 1 ? "middle" : k === 0 ? "start" : k === legendCount - 1 ? "end" : "middle";
      return `<text class="em-legend-tick" x="${x}" y="${layout.legend.tickY}" text-anchor="${anchor}">${escapeHtml(
        trimNumber(value, 2),
      )}</text>`;
    })
    .join("");

  const ariaLabel = `效率热力图：${rowCount} 个转速点 × ${colCount} 个转矩点${
    model.maxPoint ? `，最高效率 ${trimNumber(model.maxPoint.value, 4)} %` : "，暂无有效效率数据"
  }`;

  return `<svg class="em-svg" viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="${escapeHtml(
    ariaLabel,
  )}" preserveAspectRatio="xMinYMin meet">
<defs>
<linearGradient id="em-legend-grad" x1="0" y1="0" x2="1" y2="0">${gradStops}</linearGradient>
<pattern id="em-null-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${NULL_CELL_COLOR}"/><line x1="0" y1="0" x2="0" y2="6" stroke="#c3c8d0" stroke-width="2"/></pattern>
</defs>
<g class="em-cells">${cells.join("")}</g>
<g class="em-y-axis">${speedTicks}</g>
<g class="em-x-axis">${torqueTicks}</g>
<text class="em-axis-title" x="14" y="${layout.plotY + layout.plotH / 2}" text-anchor="middle" transform="rotate(-90 14 ${
    layout.plotY + layout.plotH / 2
  })">转速 (rpm)</text>
<text class="em-axis-title" x="${layout.plotX + layout.plotW / 2}" y="${layout.plotY + layout.plotH + 34}" text-anchor="middle">转矩 (N·m)</text>
<g class="em-legend">
<text class="em-legend-title" x="${layout.legend.x}" y="${layout.legend.y - 4}">效率 η (%)</text>
<rect x="${layout.legend.x}" y="${layout.legend.y}" width="${layout.legend.w}" height="${layout.legend.h}" rx="2" fill="url(#em-legend-grad)" stroke="#9ca3af" stroke-width="0.6"/>
${legendTicks}
</g>
</svg>`;
}

function renderListCard(title: string, items: string[], cls: string, emptyText: string): string {
  return `<section class="em-card${cls ? ` ${cls}` : ""}"><h2>${escapeHtml(title)}</h2>${
    items.length > 0
      ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
      : `<p class="em-muted">${escapeHtml(emptyText)}</p>`
  }</section>`;
}

function renderEfficiencyTable(map: EfficiencyMap): string {
  const header = map.torques.map((torque) => `<th scope="col">${escapeHtml(fmtAxis(torque))}</th>`).join("");
  const body = map.heatmap.rows
    .map((row, i) => {
      const cells = row
        .map((cell) => {
          const value = cell.efficiency !== null ? trimNumber(cell.efficiency, 4) : "—";
          const cls = cell.efficiency === null ? "em-null" : cell.isMax ? "em-max" : "";
          return `<td class="${cls}">${escapeHtml(value)}</td>`;
        })
        .join("");
      return `<tr><th scope="row">${escapeHtml(fmtAxis(map.speeds[i]))}</th>${cells}</tr>`;
    })
    .join("");
  return `<details class="em-details"><summary>效率表数据（${map.speeds.length} 个转速 × ${map.torques.length} 个转矩，单位 %）</summary><div class="em-table-wrap"><table class="em-table"><thead><tr><th scope="col">转速 \\ 转矩</th>${header}</tr></thead><tbody>${body}</tbody></table></div><p class="em-muted">“—”表示不可达工况点或零转矩点（null），不表示 0%。</p></details>`;
}

function renderParamsCard(map: EfficiencyMap): string {
  if (map.paramsMissing) {
    return `<section class="em-card"><h2>输入参数摘要</h2><p class="em-muted">JSON 缺少 inputs 字段，无法展示输入参数回显。</p></section>`;
  }
  if (map.params.length === 0) {
    return `<section class="em-card"><h2>输入参数摘要</h2><p class="em-muted">inputs 为空对象，没有可展示的参数。</p></section>`;
  }
  const params = map.params
    .map(
      (param) =>
        `<div class="em-param${param.missing ? " em-param-missing" : ""}"><dt>${escapeHtml(param.label)}</dt><dd>${escapeHtml(
          param.value,
        )}${param.unit ? ` <span class="em-unit">${escapeHtml(param.unit)}</span>` : ""}</dd></div>`,
    )
    .join("");
  const units =
    map.units.length > 0
      ? `<div class="em-chips">${map.units
          .map((unit) => `<span class="em-chip">${escapeHtml(unit.key)}=${escapeHtml(unit.value)}</span>`)
          .join("")}</div>`
      : "";
  return `<section class="em-card"><h2>输入参数摘要</h2><dl class="em-params">${params}</dl>${
    units ? `<p class="em-muted">单位字典：</p>${units}` : ""
  }</section>`;
}

export function renderMapHtml(map: EfficiencyMap): string {
  const rows = map.speeds.length;
  const cols = map.torques.length;
  const heat = map.heatmap;
  const limits = map.limits;
  const total = rows * cols;
  const unknownNulls = Math.max(0, heat.nullCount - heat.zeroTorqueNullCount - heat.infeasibleCount);

  const motorBadge = map.meta.motorType ? `<span class="em-badge">${escapeHtml(map.meta.motorType.toUpperCase())}</span>` : "";
  const sizeText = map.byteSize !== undefined && map.byteSize > 0 ? ` · 文件大小 ${fmtBytes(map.byteSize)}` : "";
  const modelLabel = map.model === "" ? "未注明" : (MODEL_LABELS[map.model] ?? map.model);
  const generated = map.meta.generatedAt === "" ? "未提供" : `${map.meta.generatedAt}（UTC）`;

  const maxPoint = heat.maxPoint;
  const minPoint = heat.minPoint;
  const maxValue = maxPoint ? `${trimNumber(maxPoint.value, 4)} %` : "—";
  const maxHint = maxPoint
    ? `转速 ${trimNumber(map.speeds[maxPoint.i], 4)} rpm × 转矩 ${trimNumber(map.torques[maxPoint.j], 4)} N·m（第 ${
        maxPoint.i + 1
      } 行第 ${maxPoint.j + 1} 列）`
    : "网格中没有非空效率";
  const minValue = minPoint ? `${trimNumber(minPoint.value, 4)} %` : "—";
  const minHint = minPoint
    ? `转速 ${trimNumber(map.speeds[minPoint.i], 4)} rpm × 转矩 ${trimNumber(map.torques[minPoint.j], 4)} N·m`
    : "网格中没有非空效率";
  const nullHintParts = [`零转矩 ${heat.zeroTorqueNullCount}`];
  if (heat.infeasibleCount > 0) nullHintParts.push(`不可达 ${heat.infeasibleCount}`);
  if (unknownNulls > 0) nullHintParts.push(`无数据 ${unknownNulls}`);

  let voltValue = "未提供";
  let voltHint = "缺少 limits 约束信息";
  let voltTone = "";
  if (limits !== null && limits.voltageConstrained === false) {
    voltValue = "未施加";
    voltHint = "高速区电流/铜损可能被低估，结果偏乐观";
    voltTone = "em-stat-warn";
  } else if (limits !== null && limits.voltageConstrained === true) {
    voltValue = limits.vmaxPhasePeakV !== null ? `${trimNumber(limits.vmaxPhasePeakV, 2)} V（相峰值）` : "已施加";
    voltHint = "V_max = V_dc/√3";
  } else if (limits !== null && limits.vmaxPhasePeakV !== null) {
    voltValue = `${trimNumber(limits.vmaxPhasePeakV, 2)} V（相峰值）`;
    voltHint = "未提供电压约束开关";
  }

  let curValue = "未提供";
  let curHint = "缺少 limits 约束信息";
  let curTone = "";
  if (limits !== null && limits.currentConstrained === false) {
    curValue = "未施加";
    curHint = "高转矩不可达点不会被标记，结果偏乐观";
    curTone = "em-stat-warn";
  } else if (limits !== null && limits.currentConstrained === true) {
    curValue = limits.currentLimitA !== null ? `${trimNumber(limits.currentLimitA, 4)} A（峰值）` : "已施加";
    curHint = "峰值相电流约束";
  } else if (limits !== null && limits.currentLimitA !== null) {
    curValue = `${trimNumber(limits.currentLimitA, 4)} A（峰值）`;
    curHint = "未提供电流约束开关";
  }

  const infeasibleHint =
    limits !== null && limits.infeasiblePoints !== null
      ? `limits.infeasible_points = ${trimNumber(limits.infeasiblePoints, 0)}`
      : "未提供 limits.infeasible_points";

  const stats = `<div class="em-stats">
${statCard(maxValue, "最高效率 η_max", maxHint, "em-stat-good")}
${statCard(minValue, "最低效率 η_min", minHint)}
${statCard(`${heat.validCount} / ${total}`, "有效工况点", `null 点 ${heat.nullCount}（${nullHintParts.join(" · ")}）`)}
${statCard(String(heat.infeasibleCount), "不可达点数（网格统计）", infeasibleHint, heat.infeasibleCount > 0 ? "em-stat-warn" : "")}
${statCard(voltValue, "电压极限", voltHint, voltTone)}
${statCard(curValue, "电流极限", curHint, curTone)}
</div>`;

  const hintsBlock =
    map.hints.length > 0
      ? `<section class="em-card em-card-warn" role="alert"><h2>约束提示（${map.hints.length}）</h2><ul>${map.hints
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join("")}</ul></section>`
      : "";
  const warningsBlock =
    map.warnings.length > 0
      ? `<section class="em-card em-card-warn" role="alert"><h2>警告与提示（${map.warnings.length}）</h2><ul>${map.warnings
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join("")}</ul></section>`
      : "";
  const dataWarningsBlock =
    map.dataWarnings.length > 0
      ? `<section class="em-card em-card-soft"><h2>数据一致性提示（${map.dataWarnings.length}）</h2><ul>${map.dataWarnings
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join("")}</ul></section>`
      : "";
  const missingBlock =
    map.missingFields.length > 0
      ? `<section class="em-card em-card-soft"><h2>缺失字段（已按缺省处理）</h2><p class="em-muted">以下契约字段未提供或形状不符，页面已降级展示可用内容：</p><div class="em-chips">${map.missingFields
          .map((field) => `<span class="em-chip">${escapeHtml(field)}</span>`)
          .join("")}</div></section>`
      : "";

  const disclaimerParagraphs: string[] = [];
  if (map.disclaimerFromSource !== null) {
    disclaimerParagraphs.push(`<p>来源声明：${escapeHtml(map.disclaimerFromSource)}</p>`);
  } else {
    disclaimerParagraphs.push(`<p class="em-muted">JSON 缺少 disclaimer 字段，已显示固定声明。</p>`);
  }

  const mapFoot = `— 表示不可达工况点（null）、零转矩点（效率不适用）或缺失数据，不按 0% 处理。${
    maxPoint
      ? ` ★ 标出网格最高效率点：转速 ${trimNumber(map.speeds[maxPoint.i], 4)} rpm × 转矩 ${trimNumber(
          map.torques[maxPoint.j],
          4,
        )} N·m，η = ${trimNumber(maxPoint.value, 4)} %。`
      : " 网格中没有有效效率数据，所有格子按 null 显示。"
  }`;

  const inner = `<header class="em-head">
<div class="em-title-row"><h1>电机效率分布热力图</h1>${motorBadge}<span class="em-file">${escapeHtml(map.fileName || "未命名.json")}</span></div>
<div class="em-meta">
<span>schema：<code>${escapeHtml(map.schema)}</code></span>
<span>生成时间：${escapeHtml(generated)}</span>
<span>电机类型：${escapeHtml(map.meta.motorTypeLabel)}</span>
<span>网格：${rows} 个转速点 × ${cols} 个转矩点${escapeHtml(sizeText)}</span>
<span>工具：${escapeHtml(map.tool || "—")} ${escapeHtml(map.version)}</span>
<span>命令：${escapeHtml(map.command || "—")}</span>
<span>模型：${escapeHtml(modelLabel)}</span>
</div>
</header>
<section class="em-disclaimer" role="note"><strong>${escapeHtml(DISCLAIMER_CORE)}</strong>${disclaimerParagraphs.join("")}</section>
${hintsBlock}${warningsBlock}${dataWarningsBlock}${missingBlock}
${stats}
<section class="em-card em-map-card">
<div class="em-map-head"><h2>转速-转矩效率热力图</h2><span class="em-sub">Y 轴：转速 (rpm，向上增大) · X 轴：转矩 (N·m，向右增大) · 颜色：效率 η (%) · 悬停查看数值，点击固定格子明细</span></div>
<div class="em-map-wrap"><div class="em-map-scroll">${renderHeatmapSvg(heat)}</div><div id="em-tooltip" class="em-tooltip" style="display:none"></div></div>
<div class="em-map-foot">${escapeHtml(mapFoot)}</div>
<div id="em-pinned" class="em-pinned" aria-live="polite"><div class="em-muted">点击热力图任意格子，查看该工况点的完整数值与损耗明细。</div></div>
</section>
${renderEfficiencyTable(map)}
${renderParamsCard(map)}
${renderListCard("模型假设", map.assumptions, "", "未提供模型假设列表。")}
${renderListCard("未评估项", map.notEvaluated, "", "未列出未评估项。")}`;
  return page("efficiency-map", inner);
}

function renderEmptyHtml(content: EmptyContent): string {
  return page(
    "empty",
    `${noticeHead("文件为空", content.fileName)}<section class="em-empty-card"><p>当前 JSON 文件没有内容（0 字节或仅空白字符），无法绘制效率热力图。</p><p class="em-muted">请确认文件已完整写出，或重新运行 motor-design-calc 的 loss-efficiency 命令并加 <code>--out-json</code> 生成 JSON。</p></section>`,
  );
}

function renderInvalidJsonHtml(content: InvalidJsonContent): string {
  const truncatedNote =
    content.truncated
      ? `<p class="em-warn-inline">读取被截断：文件超过读取上限，只读到前部内容，JSON 未能闭合。</p>`
      : "";
  return page(
    "invalid-json",
    `${noticeHead("JSON 解析失败", content.fileName)}<section class="em-empty-card"><p>无法解析该 JSON 文件：${escapeHtml(
      content.message,
    )}</p>${truncatedNote}<p class="em-muted">这通常是文件被截断、手工编辑出错或写入未完成导致。期望的有效内容是 schema 为 <code>motor-design-calc/efficiency-map/v1</code> 的效率分布 JSON。</p><pre class="em-code">${escapeHtml(
      content.excerpt,
    )}</pre></section>`,
  );
}

function renderNonMapHtml(content: NonMapContent): string {
  let title = "该文件不是 JSON 对象";
  let detail = `<p>顶层 JSON 的类型是 <code>${escapeHtml(content.valueType)}</code>，而效率分布结果应为 JSON 对象。</p>`;
  if (content.reason === "missing-schema") {
    title = "该 JSON 不是电机效率分布结果";
    detail = `<p>顶层对象缺少 <code>schema</code> 字段，无法识别为 efficiency-map JSON。</p>`;
  } else if (content.reason === "schema-mismatch") {
    title = "该 JSON 的 schema 不是效率分布图";
    const extra =
      content.foundSchema !== null && content.foundSchema.startsWith("motor-design-calc/")
        ? `<p class="em-muted">检测到这是 motor-design-calc 的另一种输出（${escapeHtml(
            content.foundSchema,
          )}），不是 loss-efficiency 的转速-转矩效率网格；请查看原始 JSON 或对应的预览。</p>`
        : "";
    detail = `<p>检测到的 schema：<code>${escapeHtml(content.foundSchema ?? "")}</code>；本预览只识别 <code>motor-design-calc/efficiency-map/v1</code>。</p>${extra}`;
  }
  const keysBlock =
    content.topKeys.length > 0
      ? `<p class="em-muted">顶层字段（共 ${content.keyCount} 个${content.keyCount > content.topKeys.length ? `，显示前 ${content.topKeys.length} 个` : ""}）：</p><div class="em-chips">${content.topKeys
          .map((key) => `<span class="em-chip">${escapeHtml(key)}</span>`)
          .join("")}</div>`
      : "";
  return page(
    "non-map",
    `${noticeHead(title, content.fileName)}<section class="em-empty-card">${detail}${keysBlock}<p class="em-muted">预览只识别 schema 为 <code>motor-design-calc/efficiency-map/v1</code> 的效率分布 JSON（motor-design-calc loss-efficiency 输出）。以下为文件内容节选：</p><pre class="em-code">${escapeHtml(
      content.excerpt,
    )}</pre></section>`,
  );
}

function renderIncompleteHtml(content: IncompleteContent): string {
  const problems = content.problems.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const keys =
    content.presentKeys.length > 0
      ? `<p class="em-muted">文件中已有的顶层字段：</p><div class="em-chips">${content.presentKeys
          .map((key) => `<span class="em-chip">${escapeHtml(key)}</span>`)
          .join("")}</div>`
      : "";
  return page(
    "incomplete",
    `${noticeHead("效率分布 JSON 结构不完整", content.fileName)}<section class="em-empty-card"><p>schema 匹配 <code>${escapeHtml(
      content.schema,
    )}</code>，但核心网格字段缺失或形状不一致，无法绘制热力图。问题清单：</p><ul class="em-problem-list">${problems}</ul><p class="em-muted">核心字段要求：<code>speed_rpm</code>（转速数组，rpm）、<code>torque_nm</code>（转矩数组，N·m）、<code>efficiency_pct</code>（形状 [转速][转矩]，元素为百分比数值或 null）。完整契约见 motor-design-calc/references/efficiency_map_json_contract.md。</p>${keys}</section>`,
  );
}

export function renderParsedHtml(parsed: ParsedContent): string {
  switch (parsed.kind) {
    case "efficiency-map":
      return renderMapHtml(parsed);
    case "empty":
      return renderEmptyHtml(parsed);
    case "invalid-json":
      return renderInvalidJsonHtml(parsed);
    case "non-map":
      return renderNonMapHtml(parsed);
    case "incomplete":
      return renderIncompleteHtml(parsed);
    default: {
      const never: never = parsed;
      return String(never);
    }
  }
}

export function renderLoadingHtml(fileName: string): string {
  return page("loading", `<div class="em-loading">正在读取 ${escapeHtml(fileName || "JSON 文件")} …</div>`);
}

export interface ReadErrorInfo {
  fileName?: string;
  reason: string;
  message?: string;
  retryable?: boolean;
  canRetry?: boolean;
}

export function renderReadErrorHtml(info: ReadErrorInfo): string {
  const retry =
    info.canRetry === true
      ? `<button type="button" class="em-action" data-em-action="retry">重试读取</button>`
      : "";
  return page(
    "read-error",
    `${noticeHead("无法读取 JSON 文件", info.fileName ?? "")}<section class="em-empty-card"><p>${escapeHtml(
      describeReadFailure(info.reason),
    )}</p><p class="em-muted">错误原因：${escapeHtml(info.reason)}${
      info.message ? ` · ${escapeHtml(info.message)}` : ""
    }</p>${retry}</section>`,
  );
}

export function renderUnsupportedRequestHtml(message: string): string {
  return page("unsupported", `${noticeHead("无法预览该内容", "")}<section class="em-empty-card"><p>${escapeHtml(message)}</p></section>`);
}
