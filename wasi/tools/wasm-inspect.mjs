// 列出任意 .wasm 的导入和导出，用来对比浏览器模块与 WASI 命令模块。
//
// 用法：node tools/wasm-inspect.mjs <file.wasm>

import { readFile } from "node:fs/promises";

const path = process.argv[2];
if (!path) {
  console.error("用法：node tools/wasm-inspect.mjs <file.wasm>");
  process.exit(2);
}

const module = await WebAssembly.compile(await readFile(path));

console.log("imports:");
for (const item of WebAssembly.Module.imports(module)) {
  console.log(`  ${item.module}.${item.name} (${item.kind})`);
}

console.log("exports:");
for (const item of WebAssembly.Module.exports(module)) {
  console.log(`  ${item.name} (${item.kind})`);
}
