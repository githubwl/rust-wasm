import type { OffscreenCommand, OffscreenStats } from "./offscreen-protocol";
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

function main(): void {
  const canvas = requireElement<HTMLCanvasElement>("#life");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  const generationEl = requireElement<HTMLElement>("#generation");
  const populationEl = requireElement<HTMLElement>("#population");
  const stepEl = requireElement<HTMLElement>("#step-time");
  const renderEl = requireElement<HTMLElement>("#render-time");
  const fpsEl = requireElement<HTMLElement>("#fps");
  const heartbeatEl = requireElement<HTMLElement>("#heartbeat");
  const statusEl = requireElement<HTMLElement>("#status");
  const pauseBtn = requireElement<HTMLButtonElement>("#pause");

  let running = true;
  let pendingTick = false;
  let busy = false;
  let ticks = 0;
  let lastFpsSample = performance.now();

  const worker = new Worker(new URL("./offscreen-worker.ts", import.meta.url), {
    type: "module",
  });

  function onStats(stats: OffscreenStats): void {
    generationEl.textContent = String(stats.generation);
    populationEl.textContent = String(stats.population);
    stepEl.textContent = stats.stepMs > 0 ? stats.stepMs.toFixed(2) : "—";
    renderEl.textContent = stats.renderMs > 0 ? stats.renderMs.toFixed(2) : "—";

    if (stats.kind === "tick") {
      pendingTick = false;
      ticks++;

      const now = performance.now();
      const elapsed = now - lastFpsSample;
      if (elapsed >= 500) {
        fpsEl.textContent = String(Math.round((ticks * 1000) / elapsed));
        ticks = 0;
        lastFpsSample = now;
      }
    }

    if (stats.kind === "batch") {
      busy = false;
      stepEl.textContent = (stats.stepMs / STRESS_STEPS).toFixed(2);
      statusEl.textContent =
        `Worker 连续 ${STRESS_STEPS} 步：总计 ${stats.stepMs.toFixed(1)} ms，` +
        `平均每步 ${(stats.stepMs / STRESS_STEPS).toFixed(2)} ms；主线程期间照常响应`;
    }
  }

  worker.addEventListener("message", (event: MessageEvent<OffscreenStats>) => {
    onStats(event.data);
  });

  worker.addEventListener("error", (event) => {
    statusEl.textContent = `Worker 错误：${event.message}`;
    console.error(event);
  });

  // 关键一步：把 canvas 的控制权整个交给 Worker。
  // 转移之后主线程再调用 getContext() 会抛异常。
  const offscreen = canvas.transferControlToOffscreen();
  worker.postMessage(
    { type: "init", canvas: offscreen, width: WIDTH, height: HEIGHT } satisfies OffscreenCommand,
    [offscreen],
  );

  function togglePause(): void {
    running = !running;
    pauseBtn.textContent = running ? "暂停" : "继续";
    if (!running) {
      fpsEl.textContent = "0";
      ticks = 0;
    } else {
      lastFpsSample = performance.now();
    }
  }

  pauseBtn.addEventListener("click", togglePause);

  requireElement<HTMLButtonElement>("#step").addEventListener("click", () => {
    if (pendingTick) {
      return;
    }
    pendingTick = true;
    worker.postMessage({ type: "tick" } satisfies OffscreenCommand);
  });

  requireElement<HTMLButtonElement>("#random").addEventListener("click", () => {
    worker.postMessage({ type: "randomize" } satisfies OffscreenCommand);
  });

  requireElement<HTMLButtonElement>("#clear").addEventListener("click", () => {
    worker.postMessage({ type: "clear" } satisfies OffscreenCommand);
  });

  requireElement<HTMLButtonElement>("#stress").addEventListener("click", () => {
    if (busy) {
      return;
    }
    busy = true;
    statusEl.textContent = `Worker 正在连续计算 ${STRESS_STEPS} 步…`;
    worker.postMessage({ type: "batch", steps: STRESS_STEPS } satisfies OffscreenCommand);
  });

  // 主线程只负责“节奏”和“输入”，不做任何像素工作。
  function loop(): void {
    if (running && !busy && !pendingTick) {
      worker.postMessage({ type: "tick" } satisfies OffscreenCommand);
      pendingTick = true;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  let heartbeat = 0;
  setInterval(() => {
    heartbeat++;
    heartbeatEl.textContent = String(heartbeat);
  }, 50);

  let painting = false;
  let paintAlive = true;

  function paintAt(event: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * WIDTH);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * HEIGHT);
    if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) {
      return;
    }
    worker.postMessage({
      type: "set-alive",
      x,
      y,
      alive: paintAlive,
    } satisfies OffscreenCommand);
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

  statusEl.textContent = "Worker 拥有 canvas；像素从未经过 postMessage";
}

main();
