import init, { fetchQuote, countdown, spawnDelayed } from "./pkg/async_use.js";

await init();

// ① fetch：Rust 的 async fn 在 JS 侧返回 Promise
const quoteBtn = document.querySelector("#quote-btn");
const quoteStatus = document.querySelector("#quote-status");
const quoteText = document.querySelector("#quote-text");
const quoteAuthor = document.querySelector("#quote-author");

quoteBtn.addEventListener("click", async () => {
  quoteBtn.disabled = true;
  quoteStatus.textContent = "加载中……";
  const started = performance.now();

  try {
    const quote = await fetchQuote("./quotes.json");
    quoteText.textContent = quote.text;
    quoteAuthor.textContent = `— ${quote.author}`;
    quoteStatus.textContent = `完成，用时 ${(performance.now() - started).toFixed(0)} ms`;
  } catch (error) {
    quoteStatus.textContent = `失败：${error}`;
  } finally {
    quoteBtn.disabled = false;
  }
});

// ② 倒计时：Rust 每秒调用一次 JS 回调
const countdownBtn = document.querySelector("#countdown-btn");
const countdownStatus = document.querySelector("#countdown-status");
const countdownValue = document.querySelector("#countdown-value");

countdownBtn.addEventListener("click", async () => {
  countdownBtn.disabled = true;
  countdownStatus.textContent = "倒计时中……（注意页面仍然可以交互）";
  countdownValue.textContent = "3";

  try {
    await countdown(3, (remaining) => {
      countdownValue.textContent = remaining;
    });
    countdownStatus.textContent = "完成";
  } catch (error) {
    countdownStatus.textContent = `失败：${error}`;
  } finally {
    countdownBtn.disabled = false;
  }
});

// ③ spawn_local：调用立刻返回，回调稍后执行
const spawnBtn = document.querySelector("#spawn-btn");
const spawnLog = document.querySelector("#spawn-log");

spawnBtn.addEventListener("click", () => {
  const started = performance.now();
  spawnLog.textContent = "① JS 调用 spawnDelayed()";
  spawnLog.textContent += "\n② JS 继续同步执行，没有等待";

  spawnDelayed(800, () => {
    const elapsed = (performance.now() - started).toFixed(0);
    spawnLog.textContent += `\n③ 回调在 ${elapsed} ms 后执行`;
  });

  spawnLog.textContent += "\n④ 这行在回调之前执行";
});
