# STATUS — efficiency-map-preview

## 目标

开发并发布玻尔 `file-preview` Widget「电机效率分布热力图预览」（`efficiency-map-preview`）：打开 `motor-design-calc` 技能 `loss-efficiency` 产出的效率 map JSON（`schema: motor-design-calc/efficiency-map/v1`）时，渲染中文转速-转矩效率 SVG 热力图，支持悬停/点击查看格子数值与损耗明细，展示效率表、输入参数摘要、模型假设、警告、未评估项与醒目的免责声明；对非本 schema、缺字段、畸形、空 JSON 友好降级，全文本转义、不联网。

## 当前状态（2026-12-18）

- 本地工程完成：`src/core/*` 纯逻辑与 `src/widget.ts` 胶水分离；7 个样例（真实主样例 + 真实生成的 partial-unreachable / no-limits + 4 个降级样例）；`preview/fixtures.json` 与 `manifest.json` 的 `samples` 由 `npm run samples:sync` 生成。
- 本地验证全部通过：
  - `npm test`：61/61 通过（`output/tests.log`）
  - `tsc --noEmit`：通过
  - `npm run build`：`dist/widget.js` 119,479 B
  - `bohr-widget check . --json`：`ok=true`，6 项全过（`output/check.json`）
  - `bohr-widget doctor . --json`：`ok=true, ready=true`（`output/doctor.json`）
  - `bohr-widget pack`：`ok=true`，ZIP 130,390 B，9 个资源，sha256 `ef916a606ac0fb7f8c96bdb36e6bb8cc0b1738ffc9da20dd122b9674dbea3649`（`output/pack.json`）
  - 离线渲染快照：7 个 HTML + `summary.json`（`output/render-snapshots/`）
- 平台发布（`bohr` CLI 3.2.0，个人账号 AccessKey 已登录）：
  - 查重：`bohr widgets list --query efficiency-map` 0 条（`output/widgets-list-before.json`）。
  - `+publish --visibility private --dry-run`：4 步计划，digest 一致（`output/publish-dryrun.json`）。
  - private 真实发布：**成功**。`widgetId = SlQ6Jw2po1CoJg_M`，`mode = created`，`versionId = c7981c9d60aa992cc6fda475f3049ba0`（v1，`status = active`，`visibility = private`），4 步完成（upload/commit/release-checks/publish）；`releaseChecks.publishable = true`，package/manifest/bundle/package_limits/entry passed，security 为 SDK 自带 `network-api` warning（`output/publish-private.json`、`output/release-checks.json`）。
  - 送审：`bohr widgets versions submit-review c7981c9d60aa992cc6fda475f3049ba0` **成功**，返回 `data.version.status = pending_review`、`visibility = public`（`output/submit-review.json`）。送审后复核：versions list 显示 v1 `pending_review` / `public`；`widgets get` 的 widget 级 `visibility` 仍为 `private`、`package.status = preview`（`output/versions-list-after-review.json`、`output/widget-get-after-review.json`）。
- 回执与离线渲染快照在 `output/`（索引见 `output/VERIFICATION.md`）。

## 发布标识

| 项 | 值 |
|---|---|
| widgetId | `SlQ6Jw2po1CoJg_M` |
| versionId（v1） | `c7981c9d60aa992cc6fda475f3049ba0` |
| visibility（当前） | 版本 `pending_review` / `public`；Widget 级仍 `private` |
| vault digest / ZIP sha256 | `sha256:ef916a606ac0fb7f8c96bdb36e6bb8cc0b1738ffc9da20dd122b9674dbea3649` |
| rollback | `bohr widgets versions unpublish c7981c9d60aa992cc6fda475f3049ba0`（未执行，仅备查） |

## 下一步（待用户）

1. 在玻尔客户端/网页实际打开 7 个 sample 目检渲染与交互（本机严禁启动浏览器/`bohr-widget dev`，未做真实 UI 目检）。
2. 等待平台公开审核结果：`pending_review` 期间未调用 `set-visibility public`（需要审核通过的版本才允许）。通过后如需公开执行 `bohr widgets set-visibility SlQ6Jw2po1CoJg_M public`；若想撤回送审/恢复私有活跃版本用 `bohr widgets versions ...` 处理（本次未擅自动作）。
3. 如需绑定 Agent：`bohr agents dev widget-bindings available --agent <agent-id>` 后按手册 set。
4. 若后续要更新版本：改代码 → `npm test` → `npm run build` → `npm run snapshots` → `bohr-widget pack` → `bohr widgets +publish --file ... --widget SlQ6Jw2po1CoJg_M --visibility private`。

## 已知坑

- `file-preview` 只能按扩展名匹配；`extensions:["json"]` 会接管工作区全部 `.json` 预览，非效率 map JSON 依赖本 Widget 的降级卡片。
- `context.files.read` 统一用 base64 分块 + 字节拼接 + TextDecoder；首块 `resource-limit` 自动减半；旧 Host 无游标字段时按单次完整响应兼容；可重试失败自动重试 1 次。
- 无浏览器环境下悬停/点击只验证了纯逻辑（`hitTestCell`、`renderTooltipHtml`、`renderCellDetailHtml` 与转义），浮层定位/滚动行为需真实客户端确认。
- `security` 扫描 warning `network-api` 来自 SDK 运行时，不阻断发布，本 Widget 不调用 `context.network`。
- `wsweep` 会把根目录必需的 `manifest.json`、`widget-toolchain.json`、`tsdown.config.ts`、`.widget-build-receipt.json` 当散落文件；已在 `.wsproject` 登记 `keep_in_root`，不要移除。
- 送审后版本状态由 `active/private` 变为 `pending_review/public`，widget 级 visibility 仍是 `private`；public 切换必须等审核通过。
