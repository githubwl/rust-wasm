# 第13节 OffscreenCanvas

在12节的末尾，我们讨论过可以使用OffscreenCanvas来优化Worker和主程序方案下的内存数据拷贝问题。

这一节我们来探讨下OffscreenCanvas怎么使用。

## 一、 OffscreenCanvas是什么

OffscreenCanvas 是一个**脱离 DOM 的 Canvas 接口**，核心价值是让 Canvas 渲染可以在 Web Worker 中运行，从而把繁重的绘图计算从主线程剥离出去。

它解决的问题是，普通 `<canvas>` 的绘制逻辑和渲染都发生在主线程上，和用户交互共享同一个线程。动画或图形计算一旦变重，就会阻塞主线程，导致页面卡顿、按钮点不动。OffscreenCanvas 把 Canvas API 与 DOM 解耦，使得渲染操作可以放到 Worker 线程中执行，主线程只负责用户交互和页面更新。

## 二、创建项目

还是创建一个前端项目(项目名称offscreen)

```bash
npm create vite@latest offscreen -- --template vue-ts
```

再在offscreen中创建rust库项目

```bash
cargo new rust-lib --lib
```

rust侧的代码和worker中的代码完全一样，直接拷贝。

前端代码有变动。在之前的`worker`项目中，我们为了演示主线程阻塞的效果，刻意在主程序和Worker线程都使用了wasm模块。正常的项目中，复杂计算就放在worker线程+wasm模块中，不需要放在主程序中，所以这一节的项目主要的变化还是前端

### 2.1 主线程侧 (offscreen-main.ts文件)

```js
  // 关键一步：把 canvas 的控制权整个交给 Worker。
  // 转移之后主线程再调用 getContext() 会抛异常。
  const offscreen = canvas.transferControlToOffscreen();
  worker.postMessage(
    { type: "init", canvas: offscreen, width: WIDTH, height: HEIGHT } satisfies OffscreenCommand,
    [offscreen],
  );
```

不再加载wasm模块，也不再往canvas中写数据，而是将canvas交给Worker线程。

动画循环依然在主线程中

```js
  // 主线程只负责“节奏”和“输入”，不做任何像素工作。
  function loop(): void {
    if (running && !busy && !pendingTick) {
      worker.postMessage({ type: "tick" } satisfies OffscreenCommand);
      pendingTick = true;
    }
    requestAnimationFrame(loop);
  }
```

这个版本同样有背压机制， `pendingTick`状态。

### 2.2 Worker侧(offscreen-worker.ts文件)

而在Worker侧,初始化画布和像素视图

```ts
const maybeContext = canvas.getContext("2d", { alpha: false });
context = maybeContext;

life = new Life(width, height);
life.randomize();

const view = life.pixels();
const buffer = view.buffer;
const pixels = new Uint8ClampedArray(buffer, view.byteOffset, view.byteLength);
image = new ImageData(pixels, width, height);
```

之后每一帧只需要计算加渲染即可

```ts
life.step();
context.putImageData(image, 0, 0);
```

渲染数据不再需要跨线程传递。

完整代码在offscreen项目中。

## 三、优化效果

有下面效果

	1. **内存零拷贝。**渲染数据不需要再往主线程拷贝。
	1. **主线程自由了。**没有了繁重的计算任务。
	1. **计算并没有变快。**虽然避免了数据的拷贝和减少了消息的发送，但是耗时的大头还是在计算上，但计算并没有变快。
	1. **页面不再卡顿。**和上一节实现的效果一样。

## 四、代价和限制

不能说将动画渲染放到Worker中就万事大吉了，有以下几个约束：

	1. **控制权不可逆。**canvas的控制权转移后主线程将不能再操作它，也不能再拿回来。
	1. **更难调试。**多线程代码的通病。
	1. **单Worker内部仍然是串行的。**就如上门的优化效果所说，计算并没有变快。如果是长任务依然会让渲染卡顿。可以把长任务拆成多个小任务，在不同的Worker线程中计算后，再统一到一起渲染。但是程序的复杂度又上去了。

总之，**先量化，再优化吧！**

