//! web wasm 层

use wasm_bindgen::prelude::*;

#[wasm_bindgen(js_name = useGreet)]
pub fn use_greet(str: &str) -> String {
    // format!("Hello {str}")
    app_core::greet(str)
}