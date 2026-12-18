import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isEfficiencyMap, parseContent } from "../src/core/model.ts";
import { renderParsedHtml, WIDGET_CSS } from "../src/core/render.ts";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "output", "render-snapshots");
const samples = [
  { id: "default", data: "samples/data/default.json", fileName: "example_loss_efficiency.json" },
  { id: "partial-unreachable", data: "samples/data/partial-unreachable.json", fileName: "example_loss_efficiency_partial.json" },
  { id: "no-limits", data: "samples/data/no-limits.json", fileName: "example_loss_efficiency_nolimits.json" },
  { id: "missing-fields", data: "samples/data/missing-fields.json", fileName: "incomplete_efficiency_map.json" },
  { id: "malformed", data: "samples/data/malformed.json", fileName: "malformed_efficiency_map.json" },
  { id: "other-json", data: "samples/data/other-json.json", fileName: "bldc_drive_config.json" },
  { id: "empty", data: "samples/data/empty.json", fileName: "empty.json" },
];
const varStyle =
  "--em-bg:#ffffff;--em-fg:#17212b;--em-muted:#f3f5f8;--em-muted-fg:#5b6673;--em-border:#dbe1e8;--em-primary:#0b6bcb;--em-danger:#c0392b;";

await mkdir(outDir, { recursive: true });
const summary = [];
for (const sample of samples) {
  const text = await readFile(path.join(root, sample.data), "utf8");
  const parsed = parseContent(text, { fileName: sample.fileName, byteSize: Buffer.byteLength(text, "utf8") });
  const body = renderParsedHtml(parsed);
  const doc =
    `<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${sample.fileName} · 电机效率分布热力图预览</title><style>${WIDGET_CSS}</style></head>` +
    `<body><div class="em-root" style="${varStyle}">${body}</div></body></html>\n`;
  await writeFile(path.join(outDir, `${sample.id}.html`), doc, "utf8");
  const entry = {
    id: sample.id,
    kind: parsed.kind,
    htmlBytes: Buffer.byteLength(doc, "utf8"),
    svgCount: (body.match(/<svg /g) ?? []).length,
    cellRects: (body.match(/class="em-cell(?:\s|")/g) ?? []).length,
    detailsBlocks: (body.match(/<details /g) ?? []).length,
  };
  if (isEfficiencyMap(parsed)) {
    entry.rows = parsed.speeds.length;
    entry.cols = parsed.torques.length;
    entry.validCount = parsed.heatmap.validCount;
    entry.nullCount = parsed.heatmap.nullCount;
    entry.infeasibleCount = parsed.heatmap.infeasibleCount;
    entry.maxEfficiencyPct = parsed.heatmap.maxPoint?.value ?? null;
    entry.legendTicks = parsed.heatmap.legendTicks.map((v) => Math.round(v * 100) / 100);
  }
  summary.push(entry);
}
await writeFile(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify(summary, null, 2));
