import init, { Life } from "../rust-lib/pkg/rust_lib";
import type { FromWorker, ToWorker } from "./protocol";

// Worker 里没有 window，tsconfig 也只加载了 DOM lib。
// 用一个最小接口描述 Worker 全局对象，避免引入 WebWorker lib 和 DOM lib 冲突。
interface WorkerScope {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
}

const workerScope = self as unknown as WorkerScope;

// 每个 Worker 都有自己的一份 wasm 实例。
// 主线程里的 Life 和这里的 Life 是两个完全不同的对象，不共享任何内存。
let lifePromise: Promise<Life> | null = null;

function postFrame(life: Life, computeMs: number, requestId: number): void {
  const view = life.pixels();

  // wasm 线性内存不能直接 transfer 出去（它是整个 Memory 的一部分），
  // 所以先复制到一个独立的 ArrayBuffer，再把所有权转移给主线程。
  const buffer = new ArrayBuffer(view.byteLength);
  new Uint8Array(buffer).set(view);     //唯一一次复制

  workerScope.postMessage(
    {
      type: "frame",
      generation: life.generation,
      population: life.population,
      computeMs,
      requestId,
      width: life.width,
      height: life.height,
      buffer,
    },
    [buffer],
  );
}

async function handle(message: ToWorker): Promise<void> {
  if (message.type === "init") {
    lifePromise = (async () => {
      await init();         // Worker 自己的 wasm 实例
      const life = new Life(message.width, message.height);
      life.randomize();
      workerScope.postMessage({
        type: "ready",
        width: message.width,
        height: message.height,
      });
      return life;
    })();

    const life = await lifePromise;
    postFrame(life, 0, 0);
    return;
  }

  // 初始化还没完成就收到的命令，会在这里排队等待同一个 Promise。
  if (!lifePromise) {
    return;
  }
  const life = await lifePromise;

  switch (message.type) {
    case "step": {
      const start = performance.now();
      for (let i = 0; i < message.steps; i++) {
        life.step();
      }
      postFrame(life, performance.now() - start, message.requestId);
      break;
    }
    case "set-alive":
      life.setAlive(message.x, message.y, message.alive);
      postFrame(life, 0, 0);
      break;
    case "randomize":
      life.randomize();
      postFrame(life, 0, 0);
      break;
    case "clear":
      life.clear();
      postFrame(life, 0, 0);
      break;
  }
}

workerScope.onmessage = (event) => {
  void handle(event.data).catch((error: unknown) => {
    console.error("worker 处理消息失败", error);
  });
};
