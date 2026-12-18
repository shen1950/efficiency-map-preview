import type { FileReference, RenderRequest, WidgetContext } from "@dp-bohrium/widget-sdk";
import type { ReadFn } from "./core/file-reader.ts";
import { readFileText } from "./core/file-reader.ts";
import type { HeatmapCell } from "./core/heatmap.ts";
import type { EfficiencyMap, ParsedContent } from "./core/model.ts";
import { isEfficiencyMap, parseContent } from "./core/model.ts";
import {
  renderCellDetailHtml,
  renderLoadingHtml,
  renderParsedHtml,
  renderReadErrorHtml,
  renderTooltipHtml,
  renderUnsupportedRequestHtml,
  safeColor,
  WIDGET_CSS,
} from "./core/render.ts";

const CHUNK_BYTES = 65536;
const MAX_BYTES = 4_000_000;
const RETRY_ATTEMPTS = 1;
const RETRY_DELAY_MS = 150;

interface CacheEntry {
  key: string;
  parsed: ParsedContent;
}

function activate(context: WidgetContext) {
  const style = document.createElement("style");
  style.textContent = WIDGET_CSS;
  document.head.append(style);
  context.subscriptions.add(() => style.remove());

  const root = document.createElement("div");
  root.className = "em-root";
  document.body.replaceChildren(root);
  context.subscriptions.add(() => root.remove());

  let seq = 0;
  let resized = false;
  let currentRequest: RenderRequest | null = null;
  let cache: CacheEntry | null = null;
  let currentModel: EfficiencyMap | null = null;

  const paint = (html: string): void => {
    if (root.innerHTML !== html) root.innerHTML = html;
  };

  const applyTheme = (request: RenderRequest): void => {
    const tokens = request.context?.theme?.tokens;
    root.style.setProperty("--em-bg", safeColor(tokens?.background, "#ffffff"));
    root.style.setProperty("--em-fg", safeColor(tokens?.foreground, "#17212b"));
    root.style.setProperty("--em-muted", safeColor(tokens?.muted, "#f3f5f8"));
    root.style.setProperty("--em-muted-fg", safeColor(tokens?.mutedForeground, "#5b6673"));
    root.style.setProperty("--em-border", safeColor(tokens?.border, "#dbe1e8"));
    root.style.setProperty("--em-primary", safeColor(tokens?.primary, "#0b6bcb"));
    root.style.setProperty("--em-danger", safeColor(tokens?.danger, "#c0392b"));
  };

  const makeReadFn = (file: FileReference): ReadFn => {
    return (input) =>
      context.files.read(
        {
          file,
          offset: input.offset,
          length: input.length,
          encoding: input.encoding,
          ...(input.expectedRevision !== undefined ? { expectedRevision: input.expectedRevision } : {}),
        },
        { signal: context.signal },
      );
  };

  const showParsed = (parsed: ParsedContent): void => {
    currentModel = isEfficiencyMap(parsed) ? parsed : null;
    paint(renderParsedHtml(parsed));
  };

  const load = async (mySeq: number, file: FileReference, fileName: string, key: string): Promise<void> => {
    const sizeHint = typeof file.size === "number" && Number.isFinite(file.size) ? file.size : undefined;
    let outcome;
    try {
      outcome = await readFileText(makeReadFn(file), file, {
        chunkBytes: CHUNK_BYTES,
        maxBytes: MAX_BYTES,
        ...(sizeHint !== undefined ? { sizeHint } : {}),
        retryAttempts: RETRY_ATTEMPTS,
        retryDelayMs: RETRY_DELAY_MS,
      });
    } catch (error) {
      if (mySeq !== seq) return;
      currentModel = null;
      const message = error instanceof Error ? error.message : String(error);
      paint(renderReadErrorHtml({ fileName, reason: "exception", message, canRetry: true }));
      return;
    }
    if (mySeq !== seq) return;
    if (!outcome.ok) {
      currentModel = null;
      const canRetry =
        outcome.retryable || outcome.reason === "timeout" || outcome.reason === "internal-error" || outcome.reason === "exception";
      paint(
        renderReadErrorHtml({
          fileName,
          reason: outcome.reason,
          message: outcome.message,
          retryable: outcome.retryable,
          canRetry,
        }),
      );
      return;
    }
    const parsed = parseContent(outcome.text, {
      fileName,
      ...(sizeHint !== undefined ? { byteSize: sizeHint } : {}),
      truncated: outcome.truncated,
    });
    cache = { key, parsed };
    showParsed(parsed);
  };

  const handleRender = (request: RenderRequest): void => {
    applyTheme(request);
    if (!resized) {
      resized = true;
      try {
        context.resize(720, 640);
      } catch {
        // 旧 Host 或已填充布局的宿主可能不支持尺寸请求，忽略。
      }
    }
    currentRequest = request;
    const mySeq = ++seq;

    if (request.contribution !== "file-preview") {
      currentModel = null;
      paint(renderUnsupportedRequestHtml("当前内容类型不是 file-preview，无法按文件预览渲染。"));
      return;
    }
    const content = request.content;
    const file: FileReference | undefined = content && typeof content === "object" ? content.file : undefined;
    if (!file || typeof file.id !== "string" || file.kind !== "file") {
      currentModel = null;
      paint(renderUnsupportedRequestHtml("预览请求缺少有效的文件引用（file）。"));
      return;
    }
    const fileName = typeof file.name === "string" && file.name !== "" ? file.name : "未命名.json";

    if (request.state === "loading") {
      paint(renderLoadingHtml(fileName));
      return;
    }
    if (request.state === "error") {
      currentModel = null;
      paint(renderReadErrorHtml({ fileName, reason: "render-state-error" }));
      return;
    }

    const key = [
      file.id,
      typeof file.revision === "string" ? file.revision : "",
      typeof file.size === "number" ? String(file.size) : "",
      String(request.revision ?? ""),
      request.state ?? "",
    ].join("|");
    if (cache && cache.key === key) {
      showParsed(cache.parsed);
      return;
    }

    currentModel = null;
    paint(renderLoadingHtml(fileName));
    void load(mySeq, file, fileName, key);
  };

  const cellFromEvent = (event: Event): { cell: HeatmapCell; el: Element } | null => {
    if (!currentModel) return null;
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return null;
    const el = target.closest("[data-cell]");
    if (!el) return null;
    const iAttr = el.getAttribute("data-i");
    const jAttr = el.getAttribute("data-j");
    if (iAttr === null || jAttr === null) return null;
    const i = Number(iAttr);
    const j = Number(jAttr);
    if (!Number.isInteger(i) || !Number.isInteger(j)) return null;
    const cell = currentModel.heatmap.rows[i]?.[j];
    return cell ? { cell, el } : null;
  };

  const showTooltip = (event: Event, cell: HeatmapCell): void => {
    const wrap = root.querySelector(".em-map-wrap") as HTMLElement | null;
    const tip = root.querySelector("#em-tooltip") as HTMLElement | null;
    if (!wrap || !tip) return;
    tip.innerHTML = renderTooltipHtml(cell);
    tip.style.display = "block";
    const rect = wrap.getBoundingClientRect();
    const mouse = event as MouseEvent;
    const clientX = typeof mouse.clientX === "number" ? mouse.clientX : rect.left + 12;
    const clientY = typeof mouse.clientY === "number" ? mouse.clientY : rect.top + 12;
    let x = clientX - rect.left + 14;
    const y = clientY - rect.top + 14;
    const maxX = wrap.clientWidth - tip.offsetWidth - 6;
    if (x > maxX) x = Math.max(4, clientX - rect.left - tip.offsetWidth - 14);
    tip.style.left = `${Math.max(4, Math.round(x))}px`;
    tip.style.top = `${Math.max(4, Math.round(y))}px`;
  };

  const hideTooltip = (): void => {
    const tip = root.querySelector("#em-tooltip") as HTMLElement | null;
    if (tip) tip.style.display = "none";
  };

  const onClick = (event: Event): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const trigger = target.closest("[data-em-action]");
    if (trigger && trigger.getAttribute("data-em-action") === "retry" && currentRequest) {
      cache = null;
      handleRender(currentRequest);
      return;
    }
    const hit = cellFromEvent(event);
    if (!hit) return;
    const pinned = root.querySelector("#em-pinned") as HTMLElement | null;
    if (pinned) pinned.innerHTML = renderCellDetailHtml(hit.cell);
    const prev = root.querySelector(".em-cell.is-selected");
    if (prev) prev.classList.remove("is-selected");
    hit.el.classList.add("is-selected");
    hideTooltip();
  };

  const onMouseOver = (event: Event): void => {
    const hit = cellFromEvent(event);
    if (!hit) return;
    showTooltip(event, hit.cell);
  };

  const onMouseMove = (event: Event): void => {
    const hit = cellFromEvent(event);
    if (!hit) return;
    showTooltip(event, hit.cell);
  };

  const onMouseOut = (event: Event): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const cellEl = target.closest("[data-cell]");
    if (!cellEl) return;
    const related = (event as MouseEvent).relatedTarget as Node | null;
    if (related && cellEl.contains(related)) return;
    hideTooltip();
  };

  root.addEventListener("click", onClick);
  root.addEventListener("mouseover", onMouseOver);
  root.addEventListener("mousemove", onMouseMove);
  root.addEventListener("mouseout", onMouseOut);
  context.subscriptions.add(() => root.removeEventListener("click", onClick));
  context.subscriptions.add(() => root.removeEventListener("mouseover", onMouseOver));
  context.subscriptions.add(() => root.removeEventListener("mousemove", onMouseMove));
  context.subscriptions.add(() => root.removeEventListener("mouseout", onMouseOut));
  context.subscriptions.add(() => {
    seq += 1;
  });

  context.render((request) => {
    handleRender(request);
  });
}

export { activate };
