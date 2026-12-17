use wasm_bindgen::prelude::wasm_bindgen;

/// 导入window.alert函数
#[wasm_bindgen]
extern "C" {
    fn alert(s: &str);
}

/// 导出greet函数
#[wasm_bindgen]
pub fn greet() {
    alert("hello world!!");
}
