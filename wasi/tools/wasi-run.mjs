// 用 Node 自带的 WASI 运行 wasm32-wasip1 产物。
//
// 用法：
//   node tools/wasi-run.mjs <app.wasm> [参数...]
//
// 环境变量：
//   WASI_PREOPEN=/host/path  把这个宿主目录映射为 /data（不设置则不开放文件系统）
//   APP_MODE=...             透传给程序的普通环境变量

import { readFile } from "node:fs/promises";
import { WASI } from "node:wasi";

const [wasmPath, ...args] = process.argv.slice(2);

if (!wasmPath) {
  console.error("用法：node tools/wasi-run.mjs <app.wasm> [参数...]");
  process.exit(2);
}

const preopen = process.env.WASI_PREOPEN;
const preopenGuest = process.env.WASI_PREOPEN_TO ?? "/data";

const wasi = new WASI({
  version: "preview1",
  args: [wasmPath, ...args],
  env: { APP_MODE: process.env.APP_MODE ?? "wasi" },
  // 能力模型：宿主动作显式声明子进程能看哪一块目录，映射到 /data。
  // 不传 preopens 时，程序没有任何文件系统访问权。
  preopens: preopen ? { [preopenGuest]: preopen } : {},
});

// Windows 控制台（尤其代码页非 65001 时）下，uvwasi 直接把 UTF-8 原始字节写到 fd，
// 会按当前代码页解码成乱码。这里拦一层 fd_write：stdout/stderr 交给 Node 的
// process.stdout/stderr.write 输出（TTY 上 libuv 会转成 UTF-16 用 WriteConsoleW 写，
// 与代码页无关；管道里也仍是原始 UTF-8）。
const imports = wasi.getImportObject();
const wasiImports = imports.wasi_snapshot_preview1;
const origFdWrite = wasiImports.fd_write;
let memory;
wasiImports.fd_write = (fd, iovs, iovsLen, nwritten) => {
  if (fd === 1 || fd === 2) {
    const view = new DataView(memory.buffer);
    const chunks = [];
    let total = 0;
    for (let i = 0; i < iovsLen; i++) {
      const ptr = view.getUint32(iovs + i * 8, true);
      const len = view.getUint32(iovs + i * 8 + 4, true);
      // 拷贝一份，避免异步写入期间 wasm 内存被复用
      chunks.push(Buffer.from(new Uint8Array(memory.buffer, ptr, len)));
      total += len;
    }
    const out = Buffer.concat(chunks);
    if (fd === 1) process.stdout.write(out);
    else process.stderr.write(out);
    view.setUint32(nwritten, total, true);
    return 0;
  }
  return origFdWrite(fd, iovs, iovsLen, nwritten);
};

const bytes = await readFile(wasmPath);
const module = await WebAssembly.compile(bytes);
const instance = await WebAssembly.instantiate(module, imports);
memory = instance.exports.memory;

// wasi.start 会调用 wasm 的 _start，并在 proc_exit 时返回退出码。
process.exit(wasi.start(instance));
