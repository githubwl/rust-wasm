# 第12节 Worker线程

这一节我们来讨论下在浏览器的Worker中使用`wasm`。

## 一、什么是Worker线程

**Worker线程**是浏览器中独立于主线程的线程。

浏览器的主线程需要同时负责DOM渲染、事件相应和JS执行。

任何耗时操作的同步计算都会导致交互延迟和帧率下降。

而Worker在独立的线程中运行，与主线程通过消息传递通信，不阻塞UI。

Worker提供独立于主线程的后台环境，Wasm提供接近原生的执行效率。两者结合的核心价值在于：将CPU密集型任务从主线程剥离，避免UI卡顿，同时保持计算性能。简直绝配。所以这两者的结合才是浏览器端高性能计算的标准方案。

所以我大胆的猜测一下，如果一个前端项目在主程序中**同步**调用wasm，而页面没有出现影响体验的卡顿现象，大概率这个前端项目也没必要使用wasm模块。直接用JS可能更香。（异步调用看情况）

以我们前面研究的生命游戏项目为例，`life.step()`调用是一个比较耗时的操作，如果连续调用这个方法100次呢，页面将出现卡顿。

我们来将这个项目改造一下。

## 二、创建项目

这里依然使用脚手架创建一个前端项目（项目名称是worker）

```bash
npm create vite@latest worker -- --template vue-ts
```

再进入到`worker`目录中创建`rust`项目

```bash
cargo new rust-lib --lib
```

rust侧的代码直接拷贝canvas项目中lib.rs文件中的代码不用改动。

前端页面代码在项目根目录下的index.html中，主要区别是

- 加了一个心跳数据
- 加了一个连续计算60次的按钮
- 一个主线程和worker线程模型切换的选择框

这个例子的演示目标是，在主线程模式下，执行`连续60步`，整个页面卡住，包括心跳数据，

但在Worker模式下，页面中跟该游戏相关的数据会卡住，但心跳数据跟游戏无关，不应该被卡住。

完整的代码在worker项目中。

## 三、分析代码

Worker是浏览器端的东西，Rust端的代码以前该怎么写还是怎么写，主要的变化在JS侧的代码。

### 3.1 Worker侧

看life-worker.ts代码:

```ts
import init, { Life } from "../rust-lib/pkg/rust_lib";
import type { FromWorker, ToWorker } from "./protocol";

...

async function handle(message: ToWorker): Promise<void> {
  if (message.type === "init") {
    lifePromise = (async () => {
      await init();                       // Worker 自己的 wasm 实例
      const life = new Life(message.width, message.height);
      life.randomize();
      workerScope.postMessage({ type: "ready", ... });
      return life;
    })();
    ...
  }
  const life = await lifePromise;         // 初始化前到达的命令在这里排队
  ...
}
```

有三个要点：

- Worker会自己发请求下载.wasm、自己实例化、分配自己的线性内存。和主线程不共享线性内存。

- lifePromise 这里可能会出现init还没完成就有消息到达的情况。用一个Promise把后续命令挂起，等初始化完成再处理。

- Worker中的数据怎么传回主线程。Worker中不能访问DOM，所有涉及页面更新的操作必须通过postMessage传回主线程。看下面这段代码:

  ```ts
  function postFrame(life: Life, computeMs: number, requestId: number): void {
    const view = life.pixels();
  
    // wasm 线性内存不能直接 transfer 出去（它是整个 Memory 的一部分），
    // 所以先复制到一个独立的 ArrayBuffer，再把所有权转移给主线程。
    const buffer = new ArrayBuffer(view.byteLength);
    new Uint8Array(buffer).set(view);     //唯一一次复制
  
    workerScope.postMessage(
      {
       ...
        buffer,
      },
      [buffer],
    );
  }
  ```

  这里的核心注意点是：

  ​	`life.pixels()` 是Worker中线性内存里的一段视图，不能直接把它传给主线程。

  ​	先使用 `new ArrayBuffer` 复制一份，再转移**这份副本**。于是每帧的成本是：

  ```
  Worker侧wasm 内存 --复制--> 独立 ArrayBuffer --transfer--> 主线程（零拷贝）
  ```

  以一个640×480的世界来说，一次复制，约 640×480×4 = 1.2 MB。这是“计算在 Worker、渲染在主线程”这个架构的固有成本，但是也可以优化，后面再讲。

### 3.2 主线程侧

主线程侧的代码在main-worker.ts中，主要注意下面代码

```ts
 // 动画循环
function loop(now: number): void {
    if (running && !busy) {
      if (mode === "main") {
        ...
      } else if (worker && !awaitingFrame && now - lastSentAt >= 16) {
        worker.postMessage({
          type: "step",
          steps: 1,
          requestId: nextRequestId++,
        } satisfies ToWorker);
        awaitingFrame = true;
        lastSentAt = now;
      }
    }
    requestAnimationFrame(loop);
  }
```

以及收到消息后的处理代码：

```ts
 // 收到Worker线程的消息处理
function onWorkerMessage(event: MessageEvent<FromWorker>): void {
    const message = event.data;
    if (message.type === "ready") {
      statusEl.textContent = "Worker 就绪，帧通过 postMessage 传回";
      return;
    }
    awaitingFrame = false;
    if (mode === "worker") {
      blitFrame(message);
    }
  }
```

`awaitingFrame` 状态起到一个背压的效果：上一帧还没处理完（这里的处理就是渲染），就不要再发下一步。

结合上面的代码看，不发下一步就是直接结束本次动画循环。相当于空转了。

如果没有这个背压控制会怎么样？

动画循环按照`requestAnimationFrame`的节奏比如每 16.7ms 调用worker.postMessage向Worker发一条消息,然后Worker计算一步花费2.8ms,在这种节奏下也没什么问题。

但是如果把游戏世界调大比如 1280 * 960 呢，Worker的计算量一下就变大了，如果变成每步计算花30ms，就会变成什么呢？

主线程一直往Worker线程丢消息，然后这些消息又不会自动丢弃，积压就会越来越多。

再看心跳数据更新代码:

```js
  // 主线程心跳：每 50 ms 加一。主线程被阻塞时，这个数字会停住。
  let heartbeat = 0;
  setInterval(() => {
    heartbeat++;
    heartbeatEl.textContent = String(heartbeat);
  }, 50);
```



运行该项目，在主线程模式下，执行 `连续60步` 操作，心跳数据也会被卡住。setInterval的回调是在主线程完成的。

但切换到Worker模型下，页面其他数据被卡住，心跳数据还在继续更新。

这和其他编程语言里面的多线程意思差不多。

## 四、这套方案的成本

大家都知道多线程的程序比单线程的程序在某些方面有优势，但也比单线程程序更搞。

难搞在于，是否消耗更多资源（内存、CPU）,多线程环境下数据怎么传输，怎么同步？都是问题。

浏览器这里的主线程和Worker线程之间也有这些情况，则这套方案的成本如下：

	1. **内存翻倍**。每个wasm实例都有自己的线性内存。
	1. **每帧一次复制。** Worker中计算出的数据，要传输到主线程中。内存复制也是成本。
	1. **增加延迟。** 主线程发生`step`下一步消息 -> Worker 计算 -> Worker 发送 `frame`消息给主线程 -> 主线程接收消息后才渲染。这些消息和数据的传递也是时间成本。

上面说过这套方案有可以优化的地方，优化点在于上面的第2点。大概猜测一下优化的方向是减少内存复制。

实际上Worker计算出的数据，传到主线程中没有再继续处理，直接渲染了。那么，能不能Worker线程和主线程共用一块内存呢，或者Worker线程之间渲染呢？

所以，优化方向有两条路：

	1. **SharedArrayBuffer。**让主线程和Worker线程共享同一块内存，Worker直接往里写，主程序直接读，渲染还在主线程中。这个方案有点复杂。
	1. **OffscreenCanvas。**直接在Worker线程中渲染。

后面我们专门讨论一下OffscreenCanvas方案。