# 第8节 Canvas动画

这一节来讨论下canvas渲染数据和wasm的数据交互。

官方网站给了一个生命游戏的例子，我这里参照这个例子也来写一个生命游戏，但是有些修改。

## 1.创建项目并添加依赖

```rust
cargo new canvas --lib
```

修改Cargo.toml文件中库类型和添加依赖

```rus
[lib]
crate-type = ["cdylib"]

[dependencies]
wasm-bindgen = "0.2"
js-sys = "0.3"
console_error_panic_hook = "0.1"
```

这里引入了一个新的库js-sys。它 是 Rust/WASM 与 JavaScript **标准内置对象之间的桥梁**，让你在 Rust 里像调用普通 Rust 类型一样操作 JS 的数组、函数、Promise、Map 等，而不必手动编写繁琐的 JS 导入绑定

## 2. Rust侧代码

代码有点多就不贴完整代码，只贴关键代码。可在对应的项目中查看。

定义生命游戏结构体

```rust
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
```

与官网上的定义不一样，这里有以下几个设计要点：

\- ***\*双缓冲\****：`step()` 不能在遍历当前代的同时改写它，否则邻居状态会被污染；

\- ***\*帧缓冲一次性分配\****：`pixels` 在 `new()` 里分配后不再扩容，这是共享视图安全的前提；

\- ***\*渲染与模拟分离\****：`step()` 更新状态，`render()` 把状态写成 RGBA。

最关键的导出：

```rust
pub fn pixels(&self) -> js_sys::Uint8ClampedArray {
    // 将wasm中的数据传输到js侧 关键是这里
    unsafe { js_sys::Uint8ClampedArray::view(&self.pixels) }
}
```
这里是关键点，wasm与js交换数据的方式。
`Uint8ClampedArray::view` 不复制数据，它创建的 JS TypedArray **直接指向 wasm 线性内存**。

### 代价与风险

`unsafe` 不是装饰：

- 如果 `pixels` 被重新分配（`Vec` 扩容、被移动），视图会悬空；所以`pixels`的大小不能变，只能修改它的内容。
- 如果 wasm 内存 `grow`（任何新的分配都可能触发），**整块内存会换位置**，旧视图全部失效。

所以共享视图必须是：**缓冲区提前分配好，渲染循环里不做分配**。我们的 `step()` 只写已有内存，满足这个条件。

当然，pixels方法也可以返回`Vec<u8>`,这样数据从wasm内存到js内存完整的过一遍。

```rust
pub fn pixels_vec(&self) -> Vec<u8> {
	self.pixels.clone()
}
```



这样的话，如果一个320×240的世界，每帧就是307K(320 * 240 * 4,一个细胞占4字节，RGBA)。

如果fps(每秒帧数)为60，则每秒约有18M(307 * 60)的数据拷贝，纯属浪费性能。

官网上计算下一步时是从当前细胞集合拷贝一份数据

```rust
let mut next = self.cells.clone();
```

然后再操作这份拷贝的数据，最后再将新数据复制回来。

我这里使用的是双缓冲，计算下一步时直接操作next数据，最后再交换cells和next的数据

```rust
std::mem::swap(&mut self.cells, &mut self.next);
```

这样cells集合拿到最新的数据，next的数据是什么都不重要。

swap函数的作用是零成本交换，不拷贝数组内容。只交换两个 `Vec` 的指针/长度/容量（3 个机器字），不碰元素数据，代价O(1),非常高效。

现在有个问题，动画循环放在哪一侧？Js侧还是Wasm侧？

官网上的例子是放在Js侧来处理动画循环，我这边也按这个方式处理，比较方便一些。

如果在wasm侧处理循环，应该要使用回调的方式来刷新动画。

比较靠谱的方式是 ***\*把“时间/调度”留在 JS，把“计算/状态”放进 Rust\****，边界最清晰。

## 3. Js侧代码

这个例子的Js代码稍微有点长，我把它单独写了一个life.js文件。

*构造ImageData*

```js
// 零拷贝：Rust 返回的是 wasm 内存上的 Uint8Array 视图。
// ImageData 需要 Uint8ClampedArray，于是在同一个 ArrayBuffer 上再包一层视图。
const raw = life.pixels();
const pixels = new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength);
const image = new ImageData(pixels, life.width, life.height);
```

然后每一帧动画都重新设置内容

```js
ctx.putImageData(image, 0, 0);
```

***\*JS 驱动** **`requestAnimationFrame`****，Rust 提供确定性的** **`step()`*****\***。

```js
function loop(now) {
  if (running) {
    life.step();   // ① 计算
    blit();        // ② 浏览器读取共享的像素缓冲
    frames++;
  }

  // 500ms更新一次FPS显示
  const elapsed = now - lastSample;
  if (elapsed >= 500) {
    fpsEl.textContent = running ? Math.round((frames * 1000) / elapsed) : 0;
    frames = 0;
    lastSample = now;
  }

  requestAnimationFrame(loop);
}
```

这是JS侧的动画循环方法。

其实用纯JS代码也能实现同样的游戏效果。

## 4. 两个版本比较

为了比较Js和Wasm两种实现的差异，同时也验证上面一直说的在计算密集任务方面wasm要优于js这个说法。

项目中用js照着rust的代码实现了这个生命游戏的逻辑，在项目根目录下的life_js.js文件中。

这个例子耗时的地方都在step()方法中，准确说是在advance()这个计算下一步的方法中。

所以我们在这两种实现中对这个方法做多次采样取平均值的方法来比较两种实现的差异。

同时在两个js代码文件的末尾添加了计算耗时代码

```js
const N = 1000;
let total = 0;
for (let i = 0; i < N; i++) {
  const t0 = performance.now();
  life.step();
  total += performance.now() - t0;
}
console.log(`平均单步: ${(total / N).toFixed(3)} ms`);
```

计算一千次，看每一帧的平均耗时。

同时为了看出差异，我将游戏的WIDTH设置为520，HEIGHT设置为340，这两个值越大计算量越大，差异越明显。

只要将index.html文件中原来调用life.js的地方换成life_js.js，再刷新页面即可。

然后查看浏览器控制台的输出和调试工具Memory选项的内存占用值（这个值不知道准不准）：

在我的电脑中：

wasm版本：

- 每帧平均耗时1.5ms左右
- 内存占用峰值在11M左右

Js版本

- 每帧平均耗时2.0ms左右，偶尔可能在2.5ms。
- 内存占用峰值在15M左右

以这个例子来说，从我测试的结果来看，wasm版本略优于js版本。

可以继续加大游戏的长和宽的值，差异效果会更明显。

由此可知，wasm在密集计算任务下的性能要高于js。（这是继续研究wasm的动力呀😂）

还是哪句话，wasm只是一种选择，能用JS就用JS，当JS没法满足需求时再考虑wasm。



