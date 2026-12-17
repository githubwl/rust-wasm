use wasm_bindgen::{JsValue, prelude::wasm_bindgen};


/// 切片参数
#[wasm_bindgen(js_name = sumSlice)]
pub fn sum_slice(values: &[f64]) -> f64 {
    values.iter().sum()
}

/// 向量参数
#[wasm_bindgen(js_name = sumVec)]
pub fn sum_vec(values: Vec<u64>) -> u64 {
    values.iter().sum()
}

/// 向量参数 返回Option
#[wasm_bindgen(js_name = firstEven)]
pub fn first_even(values: &[i32]) -> Option<i32> {
    values.iter().copied().find(|value| value % 2 == 0)
}

/// 返回Result
#[wasm_bindgen(js_name = parsePositive)]
pub fn parse_positive(input: &str) -> Result<i32, JsValue> {
    let value: i32 = input
        .trim()
        .parse()
        .map_err(|_| JsValue::from_str(&format!("`{input}` 不是合法整数")))?;

    if value <= 0 {
        return Err(JsValue::from_str("必须是正整数"));
    }
    Ok(value)
}