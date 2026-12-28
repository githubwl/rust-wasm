use anyhow::Result;
use wasmtime::{Engine, Linker, Module, Store};
use wasmtime_wasi::p2::WasiCtxBuilder;
use wasmtime_wasi::preview1::{self, WasiP1Ctx};

fn main() -> Result<()> {
    // 1. 创建 Engine
    let engine = Engine::default();

    // 2. 构建 WASI Preview 1 上下文
    let wasi_ctx: WasiP1Ctx = WasiCtxBuilder::new()
        .inherit_stdio()   // 继承标准输入/输出/错误
        // 通过 WASI 参数传入命令行参数（第 0 个是程序名）
        .args(&["cli", "fib", "20"])
        .build_p1();       // 生成 WasiP1Ctx

    // 3. 创建 Store，存放 WASI 上下文
    let mut store = Store::new(&engine, wasi_ctx);

    // 4. 创建 Linker，并注册 WASI Preview 1 接口
    let mut linker: Linker<WasiP1Ctx> = Linker::new(&engine);
    preview1::add_to_linker_sync(&mut linker, |cx| cx)?;  // 关键：必须在 instantiate 之前

    // 5. 加载核心 Wasm 模块（wasm32-wasip1 编译产物）
    let module = Module::from_file(&engine, "../target/wasm32-wasip1/release/cli.wasm")?;

    // 6. 实例化
    let instance = linker.instantiate(&mut store, &module)?;

    // 7. 调用入口函数（WASI 命令通常导出 _start）
    // 注意：WASI 入口 _start 没有参数也没有返回值，参数通过 env::args() 从 WASI 上下文读取
    let start = instance.get_typed_func::<(), ()>(&mut store, "_start")?;
    start.call(&mut store, ())?;

    Ok(())
}