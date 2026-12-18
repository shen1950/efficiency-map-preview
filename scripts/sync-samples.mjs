import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sampleDefs = [
  {
    id: "default",
    title: "IPM 效率分布（真实样例 3×4）",
    fileName: "example_loss_efficiency.json",
    data: "samples/data/default.json",
  },
  {
    id: "partial-unreachable",
    title: "部分不可达与零转矩 null（3×5）",
    fileName: "example_loss_efficiency_partial.json",
    data: "samples/data/partial-unreachable.json",
  },
  {
    id: "no-limits",
    title: "未施加电压/电流极限（结果偏乐观）",
    fileName: "example_loss_efficiency_nolimits.json",
    data: "samples/data/no-limits.json",
  },
  {
    id: "missing-fields",
    title: "缺字段降级（缺少效率网格）",
    fileName: "incomplete_efficiency_map.json",
    data: "samples/data/missing-fields.json",
  },
  {
    id: "malformed",
    title: "畸形/截断 JSON 降级",
    fileName: "malformed_efficiency_map.json",
    data: "samples/data/malformed.json",
  },
  {
    id: "other-json",
    title: "非效率 map 普通 JSON 降级",
    fileName: "bldc_drive_config.json",
    data: "samples/data/other-json.json",
  },
  {
    id: "empty",
    title: "空文件降级",
    fileName: "empty.json",
    data: "samples/data/empty.json",
  },
];

const theme = {
  mode: "light",
  tokens: {
    background: "#ffffff",
    foreground: "#17212b",
    muted: "#f3f5f8",
    mutedForeground: "#5b6673",
    border: "#dbe1e8",
    primary: "#0b6bcb",
    danger: "#c0392b",
  },
};

const capabilities = [
  { name: "files.metadata", limits: { callsPerMinute: 30 } },
  { name: "files.read", limits: { bytesPerRequest: 65536, callsPerMinute: 120 } },
];

const fixtures = { schemaVersion: 1, files: { read: {} } };
const manifestSamples = [];

for (const def of sampleDefs) {
  const dataPath = path.join(root, def.data);
  const content = await readFile(dataPath, "utf8");
  const size = (await stat(dataPath)).size;
  const fileId = `sample-${def.id}`;
  const request = {
    schemaVersion: 1,
    requestId: fileId,
    instanceId: fileId,
    revision: 1,
    contribution: "file-preview",
    state: "complete",
    content: {
      contribution: "file-preview",
      file: {
        id: fileId,
        kind: "file",
        name: def.fileName,
        extension: "json",
        mimeType: "application/json",
        size,
      },
      preview: { format: "text" },
    },
    context: {
      locale: "zh-CN",
      theme,
      viewport: { width: 720, height: 640 },
      capabilities,
      correlationId: fileId,
    },
  };
  await writeFile(path.join(root, "samples", `${def.id}.json`), JSON.stringify(request, null, 2) + "\n", "utf8");
  fixtures.files.read[fileId] = { content, encoding: "utf8" };
  manifestSamples.push({ id: def.id, title: def.title, request: `samples/${def.id}.json` });
}

await mkdir(path.join(root, "preview"), { recursive: true });
await writeFile(path.join(root, "preview", "fixtures.json"), JSON.stringify(fixtures, null, 2) + "\n", "utf8");

const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
manifest.samples = manifestSamples;
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ ok: true, samples: manifestSamples.length, fixtures: Object.keys(fixtures.files.read) }, null, 2));
