import init, { Life } from "../rust-lib/pkg/rust_lib";
import type { OffscreenCommand, OffscreenStats, StatsKind } from "./offscreen-protocol";

interface WorkerScope {
  onmessage: ((event: MessageEvent<OffscreenCommand>) => void) | null;
  postMessage(message: OffscreenStats): void;
}

const workerScope = self as unknown as WorkerScope;

let life: Life | null = null;
let context: OffscreenCanvasRenderingContext2D | null = null;
let image: ImageData | null = null;

// 和 life-worker.ts 一样：init 是异步的，早到的命令必须等它完成，
// 不能直接丢弃——丢一条 tick 会让主线程的背压标志永远卡住。
let readyPromise: Promise<void> | null = null;

function postStats(kind: StatsKind, stepMs: number, renderMs: number): void {
  if (!life) {
    return;
  }
  workerScope.postMessage({
    type: "stats",
    kind,
    generation: life.generation,
    population: life.population,
    stepMs,
    renderMs,
  });
}

function render(): number {
  const start = performance.now();
  context!.putImageData(image!, 0, 0);
  return performance.now() - start;
}

async function handle(message: OffscreenCommand): Promise<void> {
  if (message.type === "init") {
    readyPromise = (async () => {
      await init();

      const canvas = message.canvas;
      canvas.width = message.width;
      canvas.height = message.height;

      const maybeContext = canvas.getContext("2d", { alpha: false });
      if (!maybeContext) {
        throw new Error("OffscreenCanvas 不支持 2D context");
      }
      context = maybeContext;

      life = new Life(message.width, message.height);
      life.randomize();

      // 和主线程版本完全一样：ImageData 直接包在 wasm 线性内存上。
      // 前提是之后不再触发 memory.grow；Life 的缓冲区在构造时一次性分配，
      // 所以只要不新增 wasm 分配，这个视图就一直有效。
      const view = life.pixels();
      const buffer = view.buffer;
      if (!(buffer instanceof ArrayBuffer)) {
        throw new Error("wasm 内存不是 ArrayBuffer");
      }
      const pixels = new Uint8ClampedArray(buffer, view.byteOffset, view.byteLength);
      image = new ImageData(pixels, message.width, message.height);
    })();

    await readyPromise;
    postStats("init", 0, render());
    return;
  }

  // 初始化完成前到达的命令在这里排队等待，而不是被丢掉。
  if (!readyPromise) {
    return;
  }
  await readyPromise;

  if (!life || !context || !image) {
    return;
  }

  switch (message.type) {
    case "tick": {
      const start = performance.now();
      life.step();
      const stepMs = performance.now() - start;
      postStats("tick", stepMs, render());
      break;
    }
    case "set-alive":
      life.setAlive(message.x, message.y, message.alive);
      postStats("command", 0, render());
      break;
    case "randomize":
      life.randomize();
      postStats("command", 0, render());
      break;
    case "clear":
      life.clear();
      postStats("command", 0, render());
      break;
    case "batch": {
      const start = performance.now();
      for (let i = 0; i < message.steps; i++) {
        life.step();
      }
      const stepMs = performance.now() - start;
      postStats("batch", stepMs, render());
      break;
    }
  }
}

workerScope.onmessage = (event) => {
  void handle(event.data).catch((error: unknown) => {
    console.error("offscreen worker 处理消息失败", error);
  });
};
