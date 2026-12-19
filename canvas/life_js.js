// ========== 常量（与 Rust 版一致） ==========
const ALIVE = [0x7c, 0xf7, 0xc4, 0xff]; // 年龄 1
const YOUNG = [0x4f, 0xa3, 0xff, 0xff]; // 年龄 2–4
const OLD   = [0xf2, 0x5f, 0x5f, 0xff]; // 年龄 5+
const DEAD  = [0x0b, 0x10, 0x20, 0xff]; // 死亡

function colorFor(age) {
  if (age === 0) return DEAD;
  if (age === 1) return ALIVE;
  if (age <= 4) return YOUNG;
  return OLD;
}

// ========== Life 类（对应 Rust 的 Life 结构体） ==========
class Life {
  constructor(width, height) {
    if (width <= 0 || height <= 0) throw new Error("尺寸必须大于0");
    this.width = width;
    this.height = height;
    this.cells = new Uint8Array(width * height);  // 年龄
    this.next  = new Uint8Array(width * height);
    this.pixels = new Uint8Array(width * height * 4);
    this.generation = 0;
    this.randomize();
  }

  get population() {
    let count = 0;
    const cells = this.cells;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] > 0) count++;
    }
    return count;
  }

  randomize() {
    let seed = 0x12345678;
    const cells = this.cells;
    for (let i = 0; i < cells.length; i++) {
      // 模拟 Rust 的 wrapping_mul / wrapping_add（32 位无符号）
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      cells[i] = (seed >>> 16) & 1;
    }
    this.generation = 0;
    this.render();
  }

  clear() {
    this.cells.fill(0);
    this.generation = 0;
    this.render();
  }

  toggle(x, y) {
    if (x >= this.width || y >= this.height) return;
    const index = y * this.width + x;
    this.cells[index] = this.cells[index] === 0 ? 1 : 0;
    this.render();
  }

  setAlive(x, y, alive) {
    if (x >= this.width || y >= this.height) return;
    const value = alive ? 1 : 0;
    const index = y * this.width + x;
    if (this.cells[index] !== value) {
      this.cells[index] = value;
      this.render();
    }
  }

  // 核心计算：与 Rust 版 advance() 完全对应
  advance() {
    const width = this.width;
    const height = this.height;
    const cells = this.cells;
    const next = this.next;

    for (let y = 0; y < height; y++) {
      const row = y * width;
      const rowUp   = y === 0 ? (height - 1) * width : row - width;
      const rowDown = y + 1 === height ? 0 : row + width;

      for (let x = 0; x < width; x++) {
        const xm1 = x === 0 ? width - 1 : x - 1;
        const xp1 = x + 1 === width ? 0 : x + 1;

        const neighbors =
          (cells[rowUp + xm1] > 0 ? 1 : 0) +
          (cells[rowUp + x]   > 0 ? 1 : 0) +
          (cells[rowUp + xp1] > 0 ? 1 : 0) +
          (cells[row + xm1]   > 0 ? 1 : 0) +
          (cells[row + xp1]   > 0 ? 1 : 0) +
          (cells[rowDown + xm1] > 0 ? 1 : 0) +
          (cells[rowDown + x]   > 0 ? 1 : 0) +
          (cells[rowDown + xp1] > 0 ? 1 : 0);

        const cell = cells[row + x];
        if (cell > 0) {
          if (neighbors === 2 || neighbors === 3) {
            next[row + x] = cell < 255 ? cell + 1 : 255; // saturating_add
          } else {
            next[row + x] = 0;
          }
        } else if (neighbors === 3) {
          next[row + x] = 1;
        } else {
          next[row + x] = 0;
        }
      }
    }

    // 交换 cells 和 next
    this.cells = next;
    this.next = cells;
    this.generation++;
  }

  step() {
    this.advance();
    this.render();
  }

  // 返回像素缓冲（与 Rust 版 pixels() 对应）
  pixelsView() {
    return this.pixels;
  }

  render() {
    const cells = this.cells;
    const pixels = this.pixels;
    for (let i = 0; i < cells.length; i++) {
      const color = colorFor(cells[i]);
      const start = i * 4;
      pixels[start]     = color[0];
      pixels[start + 1] = color[1];
      pixels[start + 2] = color[2];
      pixels[start + 3] = color[3];
    }
  }
}

// ========== 主逻辑（与 JS 胶水代码对应） ==========
const WIDTH = 820;
const HEIGHT = 540;

const canvas = document.querySelector("#life");
canvas.width = WIDTH;
canvas.height = HEIGHT;

const ctx = canvas.getContext("2d", { alpha: false });
const life = new Life(WIDTH, HEIGHT);

const rawPixels = life.pixelsView();
const pixels = new Uint8ClampedArray(rawPixels.buffer, rawPixels.byteOffset, rawPixels.byteLength);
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
    life.step();
    blit();
    frames++;
  }

  const elapsed = now - lastSample;
  if (elapsed >= 500) {
    fpsEl.textContent = running ? Math.round((frames * 1000) / elapsed) : 0;
    frames = 0;
    lastSample = now;
  }

  requestAnimationFrame(loop);
}

blit();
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

// 画笔交互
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
  paintAlive = event.button === 0;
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
canvas.addEventListener("contextmenu", (event) => event.preventDefault());

const N = 1000;
let total = 0;
for (let i = 0; i < N; i++) {
  const t0 = performance.now();
  life.step();
  total += performance.now() - t0;
}
console.log(`平均单步: ${(total / N).toFixed(3)} ms`);