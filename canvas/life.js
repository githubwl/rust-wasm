import init, { Life } from "./pkg/canvas.js";

await init();

const WIDTH = 820;
const HEIGHT = 540;

const canvas = document.querySelector("#life");
canvas.width = WIDTH;
canvas.height = HEIGHT;

const ctx = canvas.getContext("2d", { alpha: false });
const life = new Life(WIDTH, HEIGHT);

// 零拷贝：Rust 返回的是 wasm 内存上的 Uint8Array 视图。
// ImageData 需要 Uint8ClampedArray，于是在同一个 ArrayBuffer 上再包一层视图。
const raw = life.pixels();
const pixels = new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength);
const image = new ImageData(pixels, life.width, life.height);

const generationEl = document.querySelector("#generation");
const populationEl = document.querySelector("#population");
const fpsEl = document.querySelector("#fps");
const pauseBtn = document.querySelector("#pause");

let running = true;
let frames = 0;
let lastSample = performance.now();

function blit() {
  ctx.putImageData(image, 0, 0);
  generationEl.textContent = life.generation;
  populationEl.textContent = life.population;
}

function loop(now) {
  if (running) {
    life.step();   // ① 计算
    blit();        // ② 浏览器读取共享的像素缓冲
    frames++;
  }

  // 500ms更新一次FPS显示
  const elapsed = now - lastSample;
  if (elapsed >= 500) {
    fpsEl.textContent = running ? Math.round((frames * 1000) / elapsed) : 0;
    frames = 0;
    lastSample = now;
  }

  requestAnimationFrame(loop);
}

blit();
// 启动循环
requestAnimationFrame(loop);

pauseBtn.addEventListener("click", () => {
  running = !running;
  pauseBtn.textContent = running ? "暂停" : "继续";
});

document.querySelector("#step").addEventListener("click", () => {
  life.step();
  blit();
});

document.querySelector("#random").addEventListener("click", () => {
  life.randomize();
  blit();
});

document.querySelector("#clear").addEventListener("click", () => {
  life.clear();
  blit();
});

// // 点击画布切换细胞：屏幕坐标 -> 网格坐标。
// canvas.addEventListener("click", (event) => {
//   const rect = canvas.getBoundingClientRect();
//   const x = Math.floor(((event.clientX - rect.left) / rect.width) * canvas.width);
//   const y = Math.floor(((event.clientY - rect.top) / rect.height) * canvas.height);
//   life.toggle(x, y);
//   blit();
// });

let painting = false;
let paintAlive = true;

function cellFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * canvas.width);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * canvas.height);
  return { x, y };
}

function paint(event) {
  const { x, y } = cellFromEvent(event);
  life.setAlive(x, y, paintAlive);
  blit();
}

canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 && event.button !== 2) return;
  event.preventDefault();
  painting = true;
  paintAlive = event.button === 0;   // 左键画，右键擦
  canvas.setPointerCapture(event.pointerId);
  paint(event);
});

canvas.addEventListener("pointermove", (event) => {
  if (painting) paint(event);
});

function stopPainting(event) {
  painting = false;
  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
}

canvas.addEventListener("pointerup", stopPainting);
canvas.addEventListener("pointercancel", stopPainting);

// 右键拖动时不要弹出浏览器菜单
canvas.addEventListener("contextmenu", (event) => event.preventDefault());

const N = 1000;
let total = 0;
for (let i = 0; i < N; i++) {
  const t0 = performance.now();
  life.step();
  total += performance.now() - t0;
}
console.log(`平均单步: ${(total / N).toFixed(3)} ms`);

