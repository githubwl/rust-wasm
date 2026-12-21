const params = new URLSearchParams(location.search);
const pkgPath = params.get("pkg") === "dev" ? "./pkg-dev/wasm_test.js" : "./pkg/wasm_test.js";
const { default: init, Life } = await import(pkgPath);

await init();

const WIDTH = 320;
const HEIGHT = 240;
const WARMUP = 30;
const COUNT = 300;    //测量次数 
const ROUNDS = 5;     //测量轮数

const life = new Life(WIDTH, HEIGHT);

// 测量
function measure(fn) {
  const started = performance.now();
  for (let i = 0; i < COUNT; i++) {
    fn();
  }
  return (performance.now() - started) / COUNT;
}

// 预热：让 JIT 和 wasm 进入稳定状态
for (let i = 0; i < WARMUP; i++) {
  life.step();
}

const rows = [];
for (let round = 1; round <= ROUNDS; round++) {
  const step = measure(() => life.step());
  const silent = measure(() => life.stepSilent());
  const population = measure(() => life.population);

  rows.push({
    round,
    step,
    silent,
    render: step - silent,
    population,
  });
}

function average(key) {
  return rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
}

function format(value) {
  return value.toFixed(3).padStart(8);
}

const lines = [
  `ms/frame（320×240，300 次平均） · ${pkgPath}`,
  "",
  "round     step   silent   render   population",
  "-----  -------  -------  -------  -----------",
];

for (const row of rows) {
  lines.push(
    `${String(row.round).padStart(5)}  ${format(row.step)}  ${format(row.silent)}  ` +
      `${format(row.render)}  ${format(row.population)}`
  );
}

lines.push("-----  -------  -------  -------  -----------");
lines.push(
  `  avg  ${format(average("step"))}  ${format(average("silent"))}  ` +
    `${format(average("render"))}  ${format(average("population"))}`
);
lines.push("");
lines.push("step = 计算 + render；silent = 只计算；render = step - silent。");
lines.push("population 每次读取都会扫描 width×height 个格子。");

document.querySelector("#out").textContent = lines.join("\n");
