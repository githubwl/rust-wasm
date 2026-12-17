use wasm_bindgen::prelude::wasm_bindgen;

/// 安装 panic hook，让 Rust 的 panic 显示在浏览器控制台。
#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

pub fn div_zero(v: i32) -> i32 {
    5 / v
}


/// 导出panicFn函数
#[wasm_bindgen(js_name = panicFn)]
pub fn panic_fn() -> i32{
    div_zero(0)
}
