import init, { Life } from "../rust-lib/pkg/rust_lib.js";
import type { FrameMessage, FromWorker, ToWorker } from "./protocol.js";
import "./style.css";

const WIDTH = 640;
const HEIGHT = 480;
const STRESS_STEPS = 600;

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`找不到元素：${selector}`);
  }
  return element;
}

async function main(): Promise<void> {
  await init();

  const canvas = requireElement<HTMLCanvasElement>("#life");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  const maybeContext = canvas.getContext("2d", { alpha: false });
  if (!maybeContext) {
    throw new Error("浏览器不支持 2D canvas");
  }
  const context: CanvasRenderingContext2D = maybeContext;

  // 主线程也有一份 Life，用来做对照实验。
  const mainLife = new Life(WIDTH, HEIGHT);
  mainLife.randomize();

  const raw = mainLife.pixels();
  const buffer = raw.buffer;
  if (!(buffer instanceof ArrayBuffer)) {
    throw new Error("wasm 内存不是 ArrayBuffer");
  }
  const mainPixels = new Uint8ClampedArray(buffer, raw.byteOffset, raw.byteLength);
  const mainImage = new ImageData(mainPixels, WIDTH, HEIGHT);

  const generationEl = requireElement<HTMLElement>("#generation");
  const populationEl = requireElement<HTMLElement>("#population");
  const computeEl = requireElement<HTMLElement>("#compute");
  const heartbeatEl = requireElement<HTMLElement>("#heartbeat");
  const statusEl = requireElement<HTMLElement>("#status");
  const pauseBtn = requireElement<HTMLButtonElement>("#pause");
  const modeSelect = requireElement<HTMLSelectElement>("#mode-select");

  let mode: "main" | "worker" = "worker";
  let running = true;
  let worker: Worker | null = null;
  let awaitingFrame = false;
  let busy = false;
  let lastSentAt = 0;
  let lastCompute = 0;
  let nextRequestId = 1;

  function updateStats(generation: number, population: number, computeMs: number): void {
    generationEl.textContent = String(generation);
    populationEl.textContent = String(population);
    computeEl.textContent = computeMs > 0 ? computeMs.toFixed(2) : "—";
  }

  function blitMain(computeMs: number): void {
    context.putImageData(mainImage, 0, 0);
    updateStats(mainLife.generation, mainLife.population, computeMs);
  }

  function blitFrame(frame: FrameMessage): void {
    const pixels = new Uint8ClampedArray(frame.buffer);
    const image = new ImageData(pixels, frame.width, frame.height);
    context.putImageData(image, 0, 0);
    updateStats(frame.generation, frame.population, frame.computeMs);
  }

  function onWorkerMessage(event: MessageEvent<FromWorker>): void {
    const message = event.data;
    if (message.type === "ready") {
      statusEl.textContent = "Worker 就绪，帧通过 postMessage 传回";
      return;
    }
    awaitingFrame = false;
    if (mode === "worker") {
      blitFrame(message);
    }
  }

  function ensureWorker(): Worker {
    if (!worker) {
      worker = new Worker(new URL("./life-worker.ts", import.meta.url), {
        type: "module",
      });
      worker.addEventListener("message", onWorkerMessage);
      worker.addEventListener("error", (event) => {
        statusEl.textContent = `Worker 错误：${event.message}`;
        console.error(event);
      });
    }
    worker.postMessage({ type: "init", width: WIDTH, height: HEIGHT } satisfies ToWorker);
    return worker;
  }

  function setMode(next: "main" | "worker"): void {
    if (mode === next) {
      return;
    }
    mode = next;
    awaitingFrame = false;

    if (next === "worker") {
      ensureWorker();
      statusEl.textContent = "正在启动 Worker…";
    } else {
      // 两边的网格状态并不共享，切回主线程时直接重新随机，避免假装同步。
      worker?.terminate();
      worker = null;
      mainLife.randomize();
      blitMain(0);
      statusEl.textContent = "主线程模式：计算和渲染都在同一个线程";
    }
  }

  function stepOnce(): void {
    if (busy) {
      return;
    }
    if (mode === "main") {
      const start = performance.now();
      mainLife.step();
      lastCompute = performance.now() - start;
      blitMain(lastCompute);
      return;
    }
    worker?.postMessage({
      type: "step",
      steps: 1,
      requestId: nextRequestId++,
    } satisfies ToWorker);
  }

  function randomize(): void {
    if (mode === "main") {
      mainLife.randomize();
      blitMain(0);
      return;
    }
    worker?.postMessage({ type: "randomize" } satisfies ToWorker);
  }

  function clear(): void {
    if (mode === "main") {
      mainLife.clear();
      blitMain(0);
      return;
    }
    worker?.postMessage({ type: "clear" } satisfies ToWorker);
  }

  function loop(now: number): void {
    if (running && !busy) {
      if (mode === "main") {
        const start = performance.now();
        mainLife.step();
        lastCompute = performance.now() - start;
        blitMain(lastCompute);
      } else if (worker && !awaitingFrame && now - lastSentAt >= 16) {
        worker.postMessage({
          type: "step",
          steps: 1,
          requestId: nextRequestId++,
        } satisfies ToWorker);
        awaitingFrame = true;
        lastSentAt = now;
      }
    }
    requestAnimationFrame(loop);
  }

  function togglePause(): void {
    running = !running;
    pauseBtn.textContent = running ? "暂停" : "继续";
  }

  pauseBtn.addEventListener("click", togglePause);

  requireElement<HTMLButtonElement>("#step").addEventListener("click", stepOnce);
  requireElement<HTMLButtonElement>("#random").addEventListener("click", randomize);
  requireElement<HTMLButtonElement>("#clear").addEventListener("click", clear);

  modeSelect.addEventListener("change", () => {
    setMode(modeSelect.value === "main" ? "main" : "worker");
  });

  // 压力测试：连续算 60 步。
  // 主线程模式下，这 60 步会阻塞事件循环；Worker 模式下，主线程只是在等消息。
  requireElement<HTMLButtonElement>("#stress").addEventListener("click", () => {
    void runStress();
  });

  async function runStress(): Promise<void> {
    if (busy) {
      return;
    }

    if (mode === "main") {
      busy = true;
      const start = performance.now();
      for (let i = 0; i < STRESS_STEPS; i++) {
        mainLife.step();
      }
      const elapsed = performance.now() - start;
      blitMain(elapsed / STRESS_STEPS);
      busy = false;
      statusEl.textContent = `主线程连续 ${STRESS_STEPS} 步：阻塞 ${elapsed.toFixed(1)} ms`;
      return;
    }

    const active = worker;
    if (!active) {
      return;
    }

    const requestId = nextRequestId++;
    busy = true;
    statusEl.textContent = `等待 Worker 连续 ${STRESS_STEPS} 步…`;

    const frame = await new Promise<FrameMessage>((resolve) => {
      const onFrame = (event: MessageEvent<FromWorker>): void => {
        if (event.data.type === "frame" && event.data.requestId === requestId) {
          active.removeEventListener("message", onFrame);
          resolve(event.data);
        }
      };
      active.addEventListener("message", onFrame);
      active.postMessage({
        type: "step",
        steps: STRESS_STEPS,
        requestId,
      } satisfies ToWorker);
    });

    busy = false;
    awaitingFrame = false;
    blitFrame(frame);
    statusEl.textContent =
      `Worker 连续 ${STRESS_STEPS} 步：计算 ${frame.computeMs.toFixed(1)} ms，` +
      "主线程在此期间照常响应";
  }

  // 主线程心跳：每 50 ms 加一。主线程被阻塞时，这个数字会停住。
  let heartbeat = 0;
  setInterval(() => {
    heartbeat++;
    heartbeatEl.textContent = String(heartbeat);
  }, 50);

  // 拖动绘制
  let painting = false;
  let paintAlive = true;

  function paintAt(event: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * WIDTH);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * HEIGHT);
    if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) {
      return;
    }

    if (mode === "main") {
      mainLife.setAlive(x, y, paintAlive);
      blitMain(0);
    } else if (worker) {
      worker.postMessage({
        type: "set-alive",
        x,
        y,
        alive: paintAlive,
      } satisfies ToWorker);
    }
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.button !== 2) {
      return;
    }
    event.preventDefault();
    painting = true;
    paintAlive = event.button === 0;
    canvas.setPointerCapture(event.pointerId);
    paintAt(event);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (painting) {
      paintAt(event);
    }
  });

  function stopPainting(event: PointerEvent): void {
    painting = false;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
  }

  canvas.addEventListener("pointerup", stopPainting);
  canvas.addEventListener("pointercancel", stopPainting);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  document.addEventListener("keydown", (event) => {
    if (event.code === "Space") {
      event.preventDefault();
      togglePause();
    }
  });

  ensureWorker();
  statusEl.textContent = "正在启动 Worker…";
  requestAnimationFrame(loop);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  document.body.textContent = `启动失败：${message}`;
  console.error(error);
});
