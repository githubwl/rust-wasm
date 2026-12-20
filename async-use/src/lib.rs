
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};

/// 安装 panic hook，让 Rust 的 panic 显示在浏览器控制台。
#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

/// 名人名言结构体
#[derive(Debug,Serialize,Deserialize)]
struct Quote {
    text: String,
    author: String,
}

fn window() -> Result<web_sys::Window,JsValue> {
    web_sys::window().ok_or_else(|| JsValue::from_str("没有 window 对象"))
}

/// 将实现了 AsRef<str> 的数据转换为JsValue
fn js_error(message: impl AsRef<str>) -> JsValue {
    JsValue::from_str(message.as_ref())
}

/// 创建一个 `ms` 毫秒后 resolve 的 Promise。
///
/// `Promise::new` 的执行器是同步调用的：它只是把 `resolve` 注册到
/// `setTimeout` 上，然后立刻返回。
fn delay_promise(ms: i32) -> js_sys::Promise {
    js_sys::Promise::new(&mut |resolve,_reject| {
        let window = window().expect("浏览器环境一定有 window");
        window
            .set_timeout_with_callback_and_timeout_and_arguments_0(&resolve, ms)
            .expect("setTimeout 调用失败");
    })
}

/// 把 `delay_promise` 包装成 Rust Future。
async fn delay(ms: i32) -> Result<(),JsValue> {
    JsFuture::from(delay_promise(ms)).await?;
    Ok(())
}

/// 拉取 JSON 文件内容，随机返回其中一条名言。
///
/// 导出的 `async fn` 在 JS 侧就是 `Promise<{ text, author }>`。
#[wasm_bindgen(js_name = fetchQuote)]
pub async fn fetch_quote(url: String) -> Result<JsValue,JsValue> {
    let response_value = JsFuture::from(window()?.fetch_with_str(&url)).await?;
    let response: web_sys::Response = response_value.dyn_into()?;

    if !response.ok() {
        return Err(js_error(format!("HTTP {}",response.status())))
    }

    let json = JsFuture::from(response.json()?).await?;
    let quotes: Vec<Quote> = serde_wasm_bindgen::from_value(json)
        .map_err(|e|js_error(format!("解析 JSON 失败:{e}")))?;

    if quotes.is_empty() {
        return Err(js_error("quotes.json 是空的"));
    }
    let index = (js_sys::Math::random() * quotes.len() as f64) as usize;

    serde_wasm_bindgen::to_value(&quotes[index])
        .map_err(|e|js_error(format!("序列化失败: {e}")))
}

/// 倒计时：每秒调用一次 JS 回调。
///
/// 这个函数演示了“在 async 循环里跨越 await 持续持有一个 JS 对象”。
#[wasm_bindgen]
pub async fn countdown(seconds: u32,on_tick: js_sys::Function) -> Result<(),JsValue> {
    for remaining in (1..=seconds).rev() {
        delay(1000).await?;
        on_tick.call1(&JsValue::NULL, &JsValue::from(remaining))?;
    }
    Ok(())
}

/// `spawn_local`：把一个 Future 交给当前线程的微任务队列，立刻返回。
///
/// JS 侧调用后不会等待，控制权马上回到调用者。
#[wasm_bindgen(js_name = spawnDelayed)]
pub fn spawn_delayed(ms: i32,callback: js_sys::Function) {
    spawn_local(async move {
        let _ = delay(ms).await;
        let _ = callback.call0(&JsValue::NULL);
    });
}

/// 有超时时间的fetch
#[wasm_bindgen(js_name = fetchQuoteWithTimeout)]
pub async fn fetch_quote_with_timeout(url: String,timeout_ms: i32) -> Result<JsValue,JsValue> {
    let fetch_promise = window()?.fetch_with_str(&url);
    let timeout_promise = delay_promise(timeout_ms);

    // Promise.race 接收一个可迭代对象；Array 里的两个 Promise 谁先完成，
    // race 就用谁的值 resolve。
    let promises = js_sys::Array::new();
    promises.push(fetch_promise.as_ref());
    promises.push(timeout_promise.as_ref());

    let winner = JsFuture::from(js_sys::Promise::race(promises.as_ref())).await?;

    // 只有 timeout_promise 是 setTimeout(resolve)，没有任何值，所以 resolve 出 undefined。
    // fetch_promise resolve 的是 Response 对象，不可能是 undefined。
    if winner.is_undefined() {
        return Err(js_error("请求超时"));
    }

    let response: web_sys::Response = winner.dyn_into()?;
    // 这里要判断是否ok,请求失败如 404 500 这些也属于正常的response相应
    if !response.ok() {
        return Err(js_error(format!("HTTP {}",response.status())));
    }

    let json = JsFuture::from(response.json()?).await?;
    let quotes: Vec<Quote> = serde_wasm_bindgen::from_value(json)
        .map_err(|e| js_error(format!("解析 JSON 失败: {e}")))?;

    if quotes.is_empty() {
        return Err(js_error("quotes.json 是空的"));
    }
    let index = (js_sys::Math::random() * quotes.len() as f64) as usize;

    serde_wasm_bindgen::to_value(&quotes[index])
        .map_err(|e| js_error(format!("序列化失败: {e}")))
}
