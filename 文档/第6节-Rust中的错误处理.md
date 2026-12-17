# 第六节         Rust中的错误处理

这一节我们来看rust中的代码panic后，在js中是怎么表现的

## 1.新建一个项目

cargo new panic-hook --lib
设置crate-type

```
[lib]
crate-type = ["cdylib"]
```

添加依赖

```
[dependencies]
wasm-bindgen = "0.2.84"
```

最开始，先添加上面一个依赖。

## 2.修改lib.rs中的内容,如下

```
use wasm_bindgen::prelude::wasm_bindgen;

pub fn div_zero(v: i32) -> i32 {
5 / v
}

/// 导出panicFn函数
#[wasm_bindgen(js_name = panicFn)]
pub fn panic_fn() -> i32{
div_zero(0)
}
```

代码的逻辑就是除0，让它panic。

## 3.再在项目根目录添加index.html文件，并将内容修改如下

```
<!doctype html>

<html lang="en">
    <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Rust Wasm Panic</title>

<style>
        #my_container {
            width: 300px;
            height: 400px;
            background-color: blueviolet;
        }
    </style>

</head>

<body>
    <script type="module">
    import init, { panicFn} from "./pkg/panic_hook.js";
    async function run() {
        await init();
        panicFn();
    }
    run();
    </script>
</body>

</html>
```

编译并访问index.html页面。在浏览器控制台会报一个错，
Uncaught (in promise) RuntimeError: unreachable
这个错误只表明wasm内部有错误，但不知道具体的是什么错。
需要把rust侧的panic信息暴露到js侧。
将代码按下列步骤调整

### 1.项目添加依赖

```
console_error_panic_hook = "0.1"
```

### 2.在lib.rs文件中添加下列代码

```
/// 安装 panic hook，让 Rust 的 panic 显示在浏览器控制台。
#[wasm_bindgen(start)]
pub fn start() {
console_error_panic_hook::set_once();
}
```

重新编译后，再刷新页面。
此时，浏览器控制台将报出具体的错误
panic_hook.js:27 panicked at src\lib.rs:10:5:
attempt to divide by zero

在js胶水代码中生成了一个start方法

```
export function start() {
wasm.start();
}
```

这个方法在 `__wbg_finalize_init` 方法中被调用。
`#[wasm_bindgen(start)]` 标记的函数会被胶水在实例化完成后自动调用。所以 panic hook 在页面加载时就装好了——后面 Rust panic 才能出现在控制台。

`console_error_panic_hook` 的作用是：**让 Rust 编译成的 WebAssembly 在浏览器中发生 panic 时，输出可读的 Rust 错误信息，而不是晦涩的 ​`RuntimeError: Unreachable executed`**