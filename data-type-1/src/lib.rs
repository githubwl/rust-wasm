
use wasm_bindgen::prelude::wasm_bindgen;

mod other_type;

/// 参数和返回值都是u8
#[wasm_bindgen(js_name = fnU8)]
pub fn fn_u8(v: u8) -> u8{
    v
}


/// 参数和返回值都是i8
#[wasm_bindgen(js_name = fnI8)]
pub fn fn_i8(v: i8) -> i8{
    v
}

/// 参数和返回值都是u16
#[wasm_bindgen(js_name = fnU16)]
pub fn fn_u16(v: u16) -> u16{
    v
}

/// 参数和返回值都是i16
#[wasm_bindgen(js_name = fnI16)]
pub fn fn_i16(v: i16) -> i16{
    v
}

/// 参数和返回值都是u32
#[wasm_bindgen(js_name = fnU32)]
pub fn fn_u32(v: u32) -> u32{
    v
}

/// 参数和返回值都是i32
#[wasm_bindgen(js_name = fnI32)]
pub fn fn_i32(v: i32) -> i32{
    v
}

/// 参数和返回值都是u64
#[wasm_bindgen(js_name = fnU64)]
pub fn fn_u64(v: u64) -> u64{
    v
}

/// 参数和返回值都是i64
#[wasm_bindgen(js_name = fnI64)]
pub fn fn_i64(v: i64) -> i64{
    v
}

/// 参数和返回值都是f32
#[wasm_bindgen(js_name = fnF32)]
pub fn fn_f32(v: f32) -> f32{
    v
}

/// 参数和返回值都是f64
#[wasm_bindgen(js_name = fnF64)]
pub fn fn_f64(v: f64) -> f64{
    v
}

/// 参数是&str返回值是String
#[wasm_bindgen(js_name = fnString)]
pub fn fn_string(name: &str) -> String{
    format!("hello {name}")
}

/// 参数和返回值都是bool
#[wasm_bindgen(js_name = fnBool)]
pub fn fn_bool(b: bool) -> bool {
    b
}
