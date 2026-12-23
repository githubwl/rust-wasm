// OffscreenCanvas 页面的消息协议。
// 和 worker.html 不同：像素不再经过 postMessage，主线程只发命令、收统计。

export type OffscreenCommand =
  | { type: "init"; canvas: OffscreenCanvas; width: number; height: number }
  | { type: "tick" }
  | { type: "set-alive"; x: number; y: number; alive: boolean }
  | { type: "randomize" }
  | { type: "clear" }
  | { type: "batch"; steps: number };

export type StatsKind = "init" | "tick" | "command" | "batch";

export interface OffscreenStats {
  type: "stats";
  kind: StatsKind;
  generation: number;
  population: number;
  stepMs: number;
  renderMs: number;
}
