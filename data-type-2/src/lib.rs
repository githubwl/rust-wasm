use serde::{Deserialize, Serialize};
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};

use crate::Shape::{Circle, Square};

/// C 风格枚举
#[wasm_bindgen]
#[derive(Clone, Copy)]
pub enum ShapeKind {
    Circle,
    Square,
}

#[wasm_bindgen(js_name = shapeName)]
pub fn shape_name(kind: ShapeKind) -> String {
    match kind {
        ShapeKind::Circle => "圆形".to_owned(),
        ShapeKind::Square => "方形".to_owned(),
    }
}

/// 带数据的枚举
/// #[wasm_bindgen] 不支持带数据的枚举
#[derive(Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Shape {
    Circle { radius: f64 },
    Square { side: f64 },
}

#[wasm_bindgen(js_name = shapeArea)]
pub fn shape_area(input: JsValue) -> Result<f64, JsValue> {
    let shape: Shape = serde_wasm_bindgen::from_value(input)
        .map_err(|e| JsValue::from_str(&format!("解析失败:{e}")))?;
    let area = match shape {
        Circle{radius:r} => 3.14 * r * r,
        Square{side} => side * side
    };
    Ok(area)
}

/// 公开字段全是Copy类型的结构体可以使用#[wasm_bindgen]注解
#[wasm_bindgen]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

#[wasm_bindgen]
impl Point {
    
    #[wasm_bindgen(constructor)]
    pub fn new() -> Point {
        Point {
            x: 0.0,
            y: 0.0,
        }
    }
}

/// 公开字段name是String类型，非Copy的，不能使用 #[wasm_bindgen] 注解
/// #[wasm_bindgen]
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct User {
    pub id: u64,
    pub name: String,
}

/// 数据转换步骤为 JS 对象 -> Rust 结构体 -> 加工 -> JS 对象。
#[wasm_bindgen(js_name = normalUser)]
pub fn normal_user(input: JsValue) -> Result<JsValue,JsValue> {
    let mut user: User = serde_wasm_bindgen::from_value(input)
        .map_err(|e| JsValue::from_str(&format!("User 解析失败：{e}")))?;
    user.name = user.name.trim().to_owned();
    serde_wasm_bindgen::to_value(&user)
        .map_err(|e| JsValue::from_str(&format!("User 序列化失败：{e}")))
}
