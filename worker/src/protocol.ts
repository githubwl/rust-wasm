// 主线程与 Worker 之间的消息协议。
// 两边都 import 这个文件，编译后类型会被擦除，不会产生运行时代码。

export type ToWorker =
  | { type: "init"; width: number; height: number }
  | { type: "step"; steps: number; requestId: number }
  | { type: "set-alive"; x: number; y: number; alive: boolean }
  | { type: "randomize" }
  | { type: "clear" };

export interface ReadyMessage {
  type: "ready";
  width: number;
  height: number;
}

export interface FrameMessage {
  type: "frame";
  generation: number;
  population: number;
  computeMs: number;
  requestId: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
}

export type FromWorker = ReadyMessage | FrameMessage;
