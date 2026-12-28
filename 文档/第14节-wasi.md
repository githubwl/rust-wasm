# 第14节 `WASI`

我们之前讨论的`wasm`都是在web浏览器中使用，这一节我们来讨论下另一种用法，`WASI`。

## 一、它是什么

`WASI (WebAssembly System Interface)`是一组标准化的系统接口规范，旨在让编译为`WebAssembly`的软件能够安全、可移植地访问操作系统资源，从而在浏览器之外的各类环境中运行。

重点是：

- 它是一套接口规范
- 在浏览器之外运行

具体是啥意思呢？有啥用呢？

首先，我们要知道，`WebAssembly`本身只定义了计算模型和内存，并不包含文件读写、网络通信的系统能力。我们使用其他语言如`Rust`、`Java`、`C++`等编程语言操作文件或网络时，最终调用的是系统功能，而在`WASM`中并没有这些能力。

就像在`Web`项目中使用一样，它也不能操作`DOM`、事件。必须使用JS绑定的方式来与浏览器页面交互一样。

`WASI`就填补了这块空白，它提供了一套类似`POSIX`的标准化接口,让`Wasm`模块能够以统一的方式与宿主机交互。

这个设计的关键是**基于能力的沙箱模型**。`Wasm`模块启动时没有任何默认权限，只能执行宿主显示授予的操作。它和系统权限不一样，比如在`linux`中当前用户没有`/home/xx`目录的读写权限，程序去读写这个目录时会明确报**没有权限**,但是在沙箱环境中如果不给这个目录的权限则报的是**没有这个目录**。

来看它怎么使用。

## 二、环境准备

先检查编译目标是否安装

```bash
rustup target list --installed
```

看看`wasm32-wasip1`是否在已安装列表中。

未安装则使用下面命令安装

```bash
rustup target add wasm32-wasip1
```



## 二、创建项目

这里创建一个`Rust`项目

```bash
cargo new wasi
```

我们要创建一个workspace工程项目。

进入`wasi`目录，并将`src`目录删掉，同时修改`Cargo.toml`文件的内容为

```toml
[workspace]
resolver = "3"

[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
```

再在`wasi`目录下创建各子模块

创建`core`库模块

```bash
cargo new core --lib
```

这里有一个注意点，修改`core`项目下的`package.name`，将`name=core`换一个名字，不然后面会出现一个冲突报错。我这里换成`app-core`

```tom
[package]
name = "app-core"	//就是这一行
```

创建`cli`模块

```bash
cargo new cli
```

并修改`cli`项目中的`Cargo.toml`添加对`core`模块的依赖

```toml
[dependencies]
app-core = {path = "../core"}
```

创建`web`模块

```bash
cargo new web --lib
```

同时修改`Cargo.toml`

```toml
[lib]
crate-type = ["cdylib"]

[dependencies]
app-core = {path = "../core"}
wasm-bindgen = "0.2.84"
```

创建 `wasmtime-use`模块

```bash
cargo new wasmtime-use
```

同时修改`Cargo.toml`

```tom
[dependencies]
wasmtime = "34"
anyhow = "1"
wasmtime-wasi = "34"
```

项目的目录结构如下

```text
wasi/
├── Cargo.toml
├── Cargo.lock
├── core/
│   ├── Cargo.toml
│   └── src/
│       └── lib.rs
└── cli/
    ├── Cargo.toml
    └── src/
        └── main.rs
└── web/
    ├── Cargo.toml
    └── src/
        └── lib.rs
 └── wasmtime-use/
    ├── Cargo.toml
    └── src/
        └── main.rs 

```

### 各子模块的作用

- `core`模块是纯逻辑代码，供其他模块依赖引入。演示同一份代码可以供`web wasm`使用，也可以供`wasm wasi`项目使用。同时，这些代码也便于独立测试。
- `cli`模块是控制台代码，依赖`core`模块的功能，可被编译为`wasi`控制台程序。
- `web`模块就是我们前面讨论的`web wasm`项目，依赖`core`模块的功能。
- `wasmtime-use`模块用来演示在`wasmtime`运行时代码中使用`wasm`。

## 三、代码解析

### 1.`core`模块代码

`core`模块里面只包含一个`lib.rs`代码文件，其中包含两个简单的纯逻辑代码函数，功能很简单。

还有单元测试代码。

这样组织代码的目的是这些代码可以被复用，并且可以做独立的单元测试。

### 2.`cli`模块代码

`cli`模块里面只包含一个`main.rs`代码文件，这是一个二进制可执行模块。

可以将它编译为普通的二进制程序,如

```bash
cargo build --release
```

这会在总项目目录（`wasi目录`）下生成一个`target`目录，而不是在`cli`目录下。这个`workspace`工程的特点。

生成目标是`wasi/target/release/cli.exe`(windows系统下)。这个`.exe`文件可以在系统的控制台中运行

但是这一节我们讨论的是`wasm + wasi`,所以可以将其编译为**`wasm`运行时**的控制台程序,在`cli`目录下执行

```bash
cargo build --target wasm32-wasip1 --release
```

这也会生成在总工程的`target`目录中，目标是`wasi/wasm32-wasip1/relase/cli.wasm`。注意它的文件结尾是`.wasm`。

这个`.wasm`文件和`web`项目中的通过`wasm-pack`生成的`.wasm`不一样。

两个关键区别：

1. ***\*导入来源不同\****：`WASI` 从 `wasi_snapshot_preview1` 拿能力；浏览器模块从 `wasm-bindgen` 生成的 `JS` 胶水里拿。
2. ***\*导出入口不同\****：`WASI` 导出 `_start`，这是***\*命令模块（command module）\****的约定——宿主实例化后调用 `_start`，程序就跑完并退出。浏览器模块是***\*库模块（library module）\****，没有 `_start`，由 JS 主动调用 `init()` 和各个业务函数。

这也是为什么 WASI 构建不需要 `wasm-pack`：没有胶水要生成，`cargo build` 出来就是最终产物。

这个文件在系统自带的控制台没法运行,要运行这个程序，需要安装`wasm`运行时环境。以`windows`系统为例，执行下列安装命令

```bash
winget install BytecodeAlliance.Wasmtime
```

检查是否安装成功

```bash
 wasmtime --version
```

然后在跟项目目录下执行

```bash
wasmtime run target/wasm32-wasip1/release/cli.wasm greet 世界
```

可以看到正常输出。这是调用纯计算功能的情况下。如果是要调用系统功能呢？

我们来试一下`count`功能，会调用到系统读文件功能。

在命令行的`wasi`目录下执行下面命令

```bash
wasmtime run target/wasm32-wasip1/release/cli.wasm count data\t1.txt
```

提示了一个报错

```bash
读取失败：No such file or directory (os error 44)
```

`data\t1.txt`文件是存在的。使用完整路径也是这个错。

再执行下面的命令

```bash
wasmtime run --dir data::/data target/wasm32-wasip1/release/cli.wasm count data/t1.txt
```

可以看到正常输出。比上面命令多了一个参数`--dir data::/data`。

再试试`write`功能,会调用系统写文件功能。

```bash
wasmtime run target/wasm32-wasip1/release/cli.wasm write data/out.txt "hello wasm"
```

和上面一样报文件或目录不存在。

加上 `--dir data::/data`参数就成功了。

```bash
wasmtime run --dir data::/data target/wasm32-wasip1/release/cli.wasm write data/out.txt "hello wasm"
```

`--dir data::/data` 的作用是：**将宿主机上的 `data` 目录，映射为 Wasm 模块内部可见的 `/data` 目录**。

关于`wasmtime`的更多用户，可以参考官方网站(https://wasmtime.dev/)

### 3.`web`模块代码

这个模块的使用方法和我们之前讨论的项目是一样的，唯一区别只是引入了项目中的其他模块。

### 4. `wasmtime-use`模块

这个模块是我们这一节的重点。它没有引入`core`模块，它的作用是为了演示通过`wasm32-wasip1`目标编译的`.wasm`文件可以集成到代码中使用。

我们在上面讨论了`cli.wasm`在`wasmtime`控制台的使用情况。`cli.wasm`同样可以集成到程序中使用。

### 5.其他说明

项目中还有一个`tools`目录，包含两个`.mjs`文件，这是在`node.js`中使用自带的`wasi`支持来运行**`wasm32-wasip1` 产物的启动脚本**。

用法如下面这样，在控制台`wasi`目录下执行

```bash
node tools/wasi-run.mjs target/wasm32-wasip1/release/cli.wasm greet 世界
```

这和上面使用`wasmtime`命令类似。

我们这里只是简单的讨论下`wasi`的使用方式。

**WASI**的用途是很广的，比如：沙箱环境、插件系统、Serverless 函数等。后面有机会再继续研究。