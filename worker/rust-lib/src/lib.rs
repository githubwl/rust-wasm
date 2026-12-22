use wasm_bindgen::prelude::*;

/// 安装 panic hook，让 Rust 的 panic 显示在浏览器控制台。
#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

//为细胞按年龄着色
const ALIVE: [u8; 4] = [0x7c, 0xf7, 0xc4, 0xff]; // 年龄 1 #7CF7C4
const YOUNG: [u8; 4] = [0x4f, 0xa3, 0xff, 0xff]; // 年龄 2–4 #4FA3FF
const OLD: [u8; 4] = [0xf2, 0x5f, 0x5f, 0xff]; // 年龄 5+ #F25F5F
const DEAD: [u8; 4] = [0x0b, 0x10, 0x20, 0xff]; //死亡 #0B1020

/// 根据年龄计算颜色
fn color_for(age: u8) -> [u8; 4] {
    match age {
        0 => DEAD,
        1 => ALIVE,
        2..=4 => YOUNG,
        _ => OLD,
    }
}

/// 生命游戏结构体
#[wasm_bindgen]
pub struct Life {
    width: usize,       //界面宽
    height: usize,      //界面高
    cells: Vec<u8>,     //细胞集合 数值表示年龄
    next: Vec<u8>,      //下一次的细胞集合 数值表示年龄
    pixels: Vec<u8>,    //像素集合 一个细胞占4个字节
    generation: u32,    //年代
}

#[wasm_bindgen]
impl Life {
    #[wasm_bindgen(constructor)]
    pub fn new(width: usize, height: usize) -> Life {
        assert!(width > 0 && height > 0, "尺寸必须大于0");

        let mut lift = Life {
            width,
            height,
            cells: vec![0; width * height],
            next: vec![0; width * height],
            // 每个细胞占4个像素
            pixels: vec![0; width * height * 4],
            generation: 0,
        };
        lift.randomize();
        lift
    }

    #[wasm_bindgen(getter)]
    pub fn width(&self) -> usize {
        self.width
    }

    #[wasm_bindgen(getter)]
    pub fn height(&self) -> usize {
        self.height
    }

    #[wasm_bindgen(getter)]
    pub fn generation(&self) -> u32 {
        self.generation
    }

    // 返回存活细胞数
    #[wasm_bindgen(getter)]
    pub fn population(&self) -> usize {
        self.cells.iter().filter(|&&cell| cell > 0).count()
    }

    /// 随机生成细胞
    pub fn randomize(&mut self) {
        let mut seed: u32 = 0x1234_5678;
        for cell in &mut self.cells {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_233);
            *cell = ((seed >> 16) & 1) as u8;
        }
        self.generation = 0;
        self.render();
    }

    /// 清空细胞
    pub fn clear(&mut self) {
        self.cells.fill(0);
        self.generation = 0;
        self.render();
    }

    /// 切换细胞存活性
    pub fn toggle(&mut self, x: usize, y: usize) {
        if x >= self.width || y >= self.height {
            return;
        }
        let index = y * self.width + x;
        self.cells[index] = if self.cells[index] == 0 { 1 } else { 0 };
        self.render();
    }

    /// 前进到下一步
    /// 这个方法就是大量计算的地方
    fn advance(&mut self) {
        let width = self.width;
        let height = self.height;

        // 根据规则 要计算出一个细胞下一步是否存活 需要知道与其相邻的8个邻居的状态
        // 那么 需要知道左上、正上、右上、左前、右前、左下、正下、右下 的数据
        // 因为是一个一维数组，按行依次存储的，所以我们在计算时先算出每行的起始位置，再算每列的偏移即可 
        // 即用 (row_up + x) 这种形式计算具体的细胞位置
        // 也可以先计算行号和列号 使用(row * width + x) 的方式计算具体位置
        // 遍历行
        for y in 0..height {
            // 当前行起始位置 （注意 这里计算的是每行的起始位置 不是行号 因为后面计算细胞位置时 是用行的起始位置+列的偏倚）
            let row = y * width;
            // 上一行起始位置 如果当前是第0行 则为最后一行的起始位置
            let row_up = if y == 0 {
                (height - 1) * width
            } else {
                row - width
            };
            // 下一行起始位置 如果当前是最后一行 则为第一行的起始位置
            let row_down = if y + 1 == height { 0 } else { row + width };

            // 遍历列
            for x in 0..width {
                // 前一列 如果是第0列 则为最后一列 （这里计算的是列号，不是位置）
                let xm1 = if x == 0 { width - 1 } else { x - 1 };
                // 后一列 如果是最后一列 则为第0列
                let xp1 = if x + 1 == width { 0 } else { x + 1 };

                //存活邻居数
                // 依次是 左上、正上、右上、左前、右前、左下、正下、右下
                let neighbors = (self.cells[row_up + xm1] > 0) as u8
                    + (self.cells[row_up + x] > 0) as u8
                    + (self.cells[row_up + xp1] > 0) as u8
                    + (self.cells[row + xm1] > 0) as u8
                    + (self.cells[row + xp1] > 0) as u8
                    + (self.cells[row_down + xm1] > 0) as u8
                    + (self.cells[row_down + x] > 0) as u8
                    + (self.cells[row_down + xp1] > 0) as u8;

                // row + x 表示当前细胞
                let cell = self.cells[row + x];
                self.next[row + x] = if cell > 0 {
                    if neighbors == 2 || neighbors == 3 {
                        // 当前细胞存活 且邻居有2个或3个存活 则继续存活 年龄加1
                        cell.saturating_add(1)  //saturating_add表示饱和加法 即不环绕也不panic 而是停留在最大值或最小值
                    } else {
                        // 否则死亡
                        0
                    }
                } else if neighbors == 3 {
                    // 细胞当前为死亡状态 但有3个存活的邻居 则存活 年龄为1
                    1
                } else {
                    // 其他则死亡
                    0
                };
            }
        }
        // 交换cells和next 集合
        std::mem::swap(&mut self.cells, &mut self.next);
        self.generation += 1;
    }

    // 推进一步并刷新像素
    pub fn step(&mut self) {
        self.advance();
        self.render();
    }

    pub fn pixels(&self) -> js_sys::Uint8Array {
        // 将wasm中的数据传输到js侧 关键是这里
        unsafe { js_sys::Uint8Array::view(&self.pixels) }
    }

    pub fn pixels_vec(&self) -> Vec<u8> {
        self.pixels.clone()
    }

    // 渲染 将细胞的存活状态及年龄 映射到像素数组
    fn render(&mut self) {
        for (index, &cell) in self.cells.iter().enumerate() {
            let color = color_for(cell);
            let start = index * 4;
            self.pixels[start..start + 4].copy_from_slice(&color);
        }
    }

    // 设置细胞存活状态
    #[wasm_bindgen(js_name=setAlive)]
    pub fn set_alive(&mut self, x: usize, y: usize, alive: bool) {
        if x >= self.width || y >= self.height {
            return;
        }
        let value = if alive { 1 } else { 0 };
        let index = y * self.width + x;
        if self.cells[index] != value {
            self.cells[index] = value;
            self.render();
        }
    }
}
