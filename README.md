# efficiency-map-preview — 电机效率分布热力图预览

玻尔（Bohrium / 科学空间）的 `file-preview` 类型 Widget：在玻尔里点开 `motor-design-calc` 技能 `loss-efficiency` 命令产出的效率 map JSON（`schema = "motor-design-calc/efficiency-map/v1"`）时，直接渲染中文可视化。

- Widget 名称：`efficiency-map-preview`，版本 `0.1.0`
- 已发布 widgetId：`SlQ6Jw2po1CoJg_M`（v1 `c7981c9d60aa992cc6fda475f3049ba0`，先 private 发布，后送审 `pending_review`，见 [STATUS.md](./STATUS.md)）
- SDK：`@dp-bohrium/widget-sdk@0.11.1`，工具链锁 `widget-toolchain.json`（CLI 0.7.2）

## 界面功能

打开符合契约的 JSON 时：

1. **标题与元信息**：`schema`、`generated_at`（UTC）、电机类型（`spm`/`ipm` 中文标签）、网格尺寸（转速点 × 转矩点）、工具版本、命令、模型名。
2. **SVG 热力图**：Y 轴转速（rpm，向上增大）、X 轴转矩（N·m，向右增大），格子颜色按效率 `%` 映射（7 段 RdYlBu 风格色带，`min→max` 自动定标），带坐标刻度、颜色条图例与刻度值、最高效率点星标 `★`（同时给格子加深色描边）。
3. **悬停 / 点击看数值**：
   - 悬停格子显示浮层：转速、转矩、效率、可行域、相电流（峰值）、电流角 β，并提示可点击。
   - 点击格子固定到热力图下方的「工况明细」面板：除上述数值外，还列出铜损、铁损、机械损、杂散损、输入功率、输出功率（单位 W）。
   - 全部由 `data-cell="i,j"` 事件委托驱动；命中逻辑另以纯函数 `hitTestCell(layout, x, y)` 在 Node 单测中验证（格子中心/边界/越界），不依赖浏览器。
4. **null 语义**：`efficiency_pct` 为 `null` 的格子用中性灰（零转矩）或斜纹灰（不可达/无数据）填充并显示 `—`，绝不当作 0%；浮层/明细/效率表分别写明「零转矩点，效率不适用」「不可达：超出电压/电流约束」「无数据」。
5. **效率表**：`<details>` 可折叠，行=转速、列=转矩，空值显示 `—`，最高效率格加粗。
6. **输入参数摘要**：按契约 `inputs` 字段稳定顺序展示中文标签、数值与单位；`null` 显示「未提供」；未知键追加展示；附 `units` 字典 chips。
7. **假设 / 警告 / 未评估项 / 声明**：
   - 顶部醒目标注固定声明：**简化解析模型估算，不能替代实测效率 map 或有限元仿真**，并附 JSON 顶层 `disclaimer` 原文（缺失时说明已用固定声明兜底）。
   - 契约 `warnings` 显示为「警告与提示」卡片。
   - `limits.voltage_constrained=false` 或 `current_constrained=false`（或 `limits` 缺失但 `inputs.dc_bus_v`/`current_limit_a` 为 `null`）时显示「约束提示」并提示结果偏乐观。
   - `assumptions`、`not_evaluated` 各一张卡片。
   - 数据一致性提示（`grid_shape` 与数组尺寸不一致、`limits` 计数/最大值与网格不一致、非数字单元格、截断读取等）单独列出，不静默吞掉。

## 降级行为（不白屏、不误报）

| 输入情形 | `data-kind` | 页面 |
|---|---|---|
| JSON 解析失败 / 截断 | `invalid-json` | 「JSON 解析失败」+ 错误信息 + 转义后的原文节选 |
| 空文件 / 纯空白 | `empty` | 「文件为空」+ 重新生成命令提示 |
| 顶层不是对象（数组/字符串/数字/布尔/null） | `non-map` | 「该文件不是 JSON 对象」+ 实际类型 |
| 对象缺少 `schema` | `non-map` | 「该 JSON 不是电机效率分布结果」+ 顶层字段 chips + 节选 |
| `schema` 不是 `motor-design-calc/efficiency-map/v1` | `non-map` | 列出检测到的 schema；同为 `motor-design-calc/*` 时提示这是该工具另一种输出 |
| `schema` 匹配但核心网格字段缺失/形状不符 | `incomplete` | 「效率分布 JSON 结构不完整」+ 逐项问题清单 + 核心字段要求 |
| 核心网格可用但次要字段缺失/形状不符 | `efficiency-map` | 照常画图，顶部显示「缺失字段（已按缺省处理）」与「数据一致性提示」 |
| 读取失败 | `read-error` | 中文原因映射 + 错误信息；可重试错误提供「重试读取」按钮 |
| 非 `file-preview` 请求或缺文件引用 | `unsupported` | 说明无法预览 |

安全：所有来自 JSON 与文件名的文本经 `escapeHtml` 转义后输出；主题色经 `safeColor` 白名单校验；热力图颜色只来自内置调色板；Widget 不调用 `context.network`、不做任何网络请求。

## 输入数据契约

只读参考：`../motor-design-calc/references/efficiency_map_json_contract.md`、`../motor-design-calc/output/example_loss_efficiency.json`、`../motor-design-calc/scripts/motor_calc.py` 的 `cmd_loss_efficiency`。

关键约定：

- 顶层 `schema` 固定 `motor-design-calc/efficiency-map/v1`；`speed_rpm`（行）、`torque_nm`（列）、`efficiency_pct[speed][torque]`（`number | null`）。
- 不可达点（`feasible=false`）所有数值网格为 `null`；零转矩点 `feasible` 可为 `true`、损耗照算但 `efficiency_pct=null`。
- `losses.*`、`phase_current_a`、`current_angle_deg` 与效率网格同形状；组件逐格读取做明细。
- 单元格值的显示精度：热力图格内 2 位小数，浮层/明细/效率表最多 4 位小数（与契约「保留 4 位小数」一致，去掉末尾多余零）。

样例（`samples/data/`，7 个）：

| id | 数据来源 | 用途 |
|---|---|---|
| `default` | 逐字节复制 `motor-design-calc/output/example_loss_efficiency.json`（IPM，3×4） | 真实主样例 |
| `partial-unreachable` | 用 `motor_calc.py loss-efficiency` 真实生成（`--current-limit-a 120 --torques 0,25,50,75,125`，3×5） | 6 个不可达点 + 3 个零转矩 null + 警告 |
| `no-limits` | 真实生成（不给 `--dc-bus-v`/`--current-limit-a`） | 未施加电压/电流极限提示 |
| `missing-fields` | 手写：schema 匹配但缺 `efficiency_pct` 等 | 缺字段降级页 |
| `malformed` | 手写：截断 JSON，内含 `<script>` 载荷 | 畸形 JSON 降级 + 转义 |
| `other-json` | 手写：普通配置 JSON，内含 `<img>` 载荷 | 非本 schema 降级 |
| `empty` | 0 字节 | 空文件降级 |

`npm run samples:sync` 会由 `samples/data/*.json` 生成 `samples/<id>.json`（RenderRequest）、`preview/fixtures.json` 夹具并回写 `manifest.json` 的 `samples`。

## 工程结构

```
efficiency-map-preview/
├── manifest.json                  Widget 声明（displayName/版本/extensions/capabilities/samples）
├── package.json / package-lock.json
├── tsconfig.json / tsdown.config.ts / widget-toolchain.json
├── src/
│   ├── widget.ts                  胶水：主题、文件分块读取、重试、事件委托（悬停/点击）
│   ├── widget-host.ts             入口：runWidgetHost
│   └── core/
│       ├── escape.ts              HTML 转义
│       ├── format.ts              数值/字节格式化
│       ├── file-reader.ts         context.files.read 分块（base64）+ revision 防拼接 + 截断 + 有限重试
│       ├── heatmap.ts             色带/定标/null 归因/布局几何/命中测试/格子明细描述（纯函数）
│       ├── model.ts               契约解析、降级分类、一致性校验（纯函数）
│       └── render.ts              SVG/HTML 渲染、CSS、降级/错误/加载页（纯函数）
├── samples/                       样例 RenderRequest（data/ 为样例原文）
├── preview/fixtures.json          check 用的样例文件内容夹具（不随上传 ZIP 打包）
├── scripts/                       rename-iife / sync-samples / render-snapshots
├── tests/                         5 个 node --test 测试文件，共 61 项
└── output/                        发布回执、测试日志、离线渲染快照（索引见 output/VERIFICATION.md）
```

## 命令

```bash
npm ci                 # 安装依赖（SDK 0.11.1 + tsdown 0.22.14 + typescript 5.9.3）
npm test               # 61 项单元测试（escape/format、file-reader、heatmap、model、render）
npm run build          # tsc --noEmit && tsdown（IIFE，minify）&& 改名 dist/widget.js
npx bohr-widget check . --json
npx bohr-widget doctor . --json
npm run snapshots      # 生成 output/render-snapshots/*.html 与 summary.json（不启动浏览器）
npx bohr-widget pack . --out output/efficiency-map-preview-0.1.0.zip --json
npm run samples:sync   # 改样例数据后重新生成 RenderRequest/fixtures/manifest.samples
```

## 验证结果（2026-12-18）

- `npm test`：61 通过 / 0 失败（日志 `output/tests.log`）。
- `npm run build`：通过，`dist/widget.js` 119,479 B（< 1 MiB 上限）。
- `bohr-widget check . --json`：`ok=true`，6 项全过（`output/check.json`）。
- `bohr-widget doctor . --json`：`ok=true, ready=true, hostCompatibility=unknown`（`output/doctor.json`）。
- `bohr-widget pack`：`ok=true`，ZIP 130,390 B，sha256 `ef916a606ac0fb7f8c96bdb36e6bb8cc0b1738ffc9da20dd122b9674dbea3649`，9 个资源（`dist/widget.js` + `manifest.json` + 7 个 `samples/*.json`）；唯一 warning 是 `preview/fixtures.json` 不随上传包（预期，`output/pack.json`）。
- 离线渲染快照：7 个样例（`output/render-snapshots/`，`summary.json` 记录格子数/可行点数/最高效率/图例刻度等）。

## 读取与重试

沿用 `context.files.read` 分块读取：每块 64 KiB、以 base64 请求并按字节拼接（避免 utf8 分块切断多字节字符）、首块返回的 `revision` 作为后续块 `expectedRevision`、首块遇 `resource-limit` 自动减半块长、文件超过 4 MiB 只嗅探首块并标记截断。`exception` 或 `retryable` 失败自动重试 1 次（间隔 150 ms）；`permission-denied`、`invalid-encoding` 不重试；最终失败显示原因并提供手动「重试读取」按钮。旧 Host 只返回 `{content, encoding}` 时按整份文件兼容。

## 限制与待用户事项

- 本机禁止启动浏览器/Playwright/CDP 与 `bohr-widget dev`，**没有做真实玻尔客户端 UI 目检**；悬停/点击逻辑的坐标命中与 HTML 由 Node 单测验证，浮层定位/滚动手感需在玻尔客户端实际打开样例确认。
- `contributes.widget.extensions = ["json"]` 会接管工作区全部 `.json` 预览，非效率 map 的 JSON 依赖本 Widget 的降级页。
- 图片导出、多文件对比、大网格虚拟化未做；超大网格（> 数百列）仍一次性渲染所有 SVG 格子，只隐藏格内数字并稀疏化刻度。
- 公开上架尚未完成：`versions submit-review` 已成功，版本 v1 处于 `pending_review` / `public`；需等平台审核通过后再 `bohr widgets set-visibility SlQ6Jw2po1CoJg_M public`（本次未执行，待用户决定）。
- 服务端 `release-checks` 的 `security` warning 来自打包进 `dist/widget.js` 的 SDK 运行时（`network-api` 特征），本 Widget 自身不发起网络请求。

## 已知坑

- `wsweep` 会把工程根必需的 `manifest.json`、`widget-toolchain.json`、`tsdown.config.ts`、`.widget-build-receipt.json` 当散落文件，已在 `.wsproject` 的 `keep_in_root` 登记，不要移除。
- 改样例数据后必须 `npm run samples:sync`，否则 `check` 的 fixtures 覆盖检查会失败；`manifest.json` 的 `samples` 也由该脚本回写。
- `preview/fixtures.json` 只供本地 `check` 使用，不进上传包；`pack` 的 warning 属预期。
- 测试直接跑 `.ts`（Node v24 原生类型剥离），只使用可擦除的 TS 语法（无 enum/namespace），类型导入需带 `type` 关键字。

## 开源许可与仓库

- GitHub：https://github.com/shen1950/efficiency-map-preview
- 许可证：MIT（见 [LICENSE](./LICENSE)）
