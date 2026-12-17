# 第二节         Wasm版的Hello World

## 这一节我们实现一个Wasm版的Hello World。

## 1.先创建一个最简单的rust项目

```
cargo new hello-wasm --lib
```

在项目目录下的Cargo.toml中添加下列内容

```
[lib]
crate-type = ["cdylib"]

[dependencies]
wasm-bindgen = "0.2.84"```
```

再将lib.rs中的内容修改为下面的内容

```

use wasm_bindgen::prelude::wasm_bindgen;

/// 导入window.alert函数
#[wasm_bindgen]
extern "C" {
fn alert(s: &str);
}

/// 导出greet函数
#[wasm_bindgen]
pub fn greet() {
alert("hello wasm!!");
}

```

然后在项目根目录下执行命令
```
wasm-pack build --target web

```
如果一切顺利，会在项目根目录下生成一个pkg目录。


再在项目根目录下创建一个index.html文件,内容为



```javascript
<!doctype html>
<html lang="en">
    <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Rust Wasm Hello World</title>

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
        import init, { greet} from "./pkg/hello_wasm.js";
        async function run() {
            await init();
            greet();
        }
        run();
        </script>
    </body>
</html>
```

这时候，再使用web服务器运行index.html。


我这边使用的是python。从命令行进入项目根目录下执行下列命令：

```
python -m http.server 8080
```

在浏览器打开 http://localhost:8080/ 则可看到效果
。到这里，恭喜你！rust wasm版的hello world 已经完成。你已入门wasm编程！！！