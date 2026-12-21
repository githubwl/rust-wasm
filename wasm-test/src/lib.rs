use wasm_bindgen::prelude::*;

mod life;

#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

#[wasm_bindgen]
pub struct Point {
    x: i32,
    y: i32,
}

#[wasm_bindgen]
impl Point {

    #[wasm_bindgen(constructor)]
    pub fn new(x: i32, y: i32) -> Point {
        Point { x, y }
    }

    /// 与另一点是否相等
    pub fn equals(&self, other: &Point) -> bool {
        self.x == other.x && self.y == other.y
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use wasm_bindgen_test::*;
    // wasm_bindgen_test_configure!(run_in_browser);

    #[test]
    fn equals_test() {
        let p1 = Point {x: 1,y: 1};
        let p2 = Point {x: 1,y: 1};

        assert!(p1.equals(&p2));

        let p3 = Point {x: 2,y: 1};
        assert!(!p1.equals(&p3));
    }

    #[wasm_bindgen_test]
    fn equals_test_wasm() {
        let p1 = Point {x: 1,y: 1};
        let p2 = Point {x: 1,y: 1};

        assert!(p1.equals(&p2));

        let p3 = Point {x: 2,y: 1};
        assert!(!p1.equals(&p3));
    }
}