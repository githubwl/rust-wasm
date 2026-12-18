# 第七节         Rust中操作DOM和事件

这一节我们来看在rust中怎么操作DOM元素和键盘鼠标事件。
尽管不建议在wasm中操作dom元素，但出于学习的目的，也可以了解下在Rust代码中是如何操作DOM元素的。

## 1.新建一个项目

cargo new dom --lib
设置crate-type

```
[lib]
crate-type = ["cdylib"]
```

添加依赖

```
[dependencies]
wasm-bindgen = "0.2"
console_error_panic_hook = "0.1"
web-sys = { version = "0.3", features = [
    "Document",
    "Element",
    "Event",
    "EventTarget",
    "HtmlCollection",
    "HtmlInputElement",
    "KeyboardEvent",
    "MouseEvent",
    "Node",
    "Window",
] }
```

添加了web-sys库。
Rust不能直接操作浏览器API。web-sys库为每个Web API生成了Rust绑定，但按feature编译。例如我们上面使用的这些，应该按需使用，不然wasm的体积会很大。

## 2.修改lib.rs中的内容,如下

```
use std::{cell::RefCell, rc::Rc};

use wasm_bindgen::prelude::*;
use web_sys::{Document, Element, HtmlInputElement, KeyboardEvent, MouseEvent};

#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

/// 一个由 Rust 持有状态的待办列表
/// 键盘事件和鼠标事件的回调闭包被包含在结构体中`
#[wasm_bindgen]
pub struct TodoList {
    document: Document,
    list: Element,
    input: HtmlInputElement,
    status: Element,
    items: Rc<RefCell<Vec<String>>>,
    keydown: Closure<dyn FnMut(KeyboardEvent)>,
    click: Closure<dyn FnMut(MouseEvent)>,
}

#[wasm_bindgen]
impl TodoList {

    #[wasm_bindgen(constructor)]
    pub fn new(list_id: &str,input_id: &str,status_id: &str) -> Result<TodoList,JsValue> {
        let document = web_sys::window()
            .ok_or_else(|| JsValue::from_str("没有window"))?
            .document()
            .ok_or_else(|| JsValue::from_str("没有document"))?;

        let list = document
            .get_element_by_id(list_id)
            .ok_or_else(|| JsValue::from_str(&format!("找不到 #{list_id}")))?;

        let input = document
            .get_element_by_id(input_id)
            .ok_or_else(|| JsValue::from_str(&format!("找不到 #{input_id}")))?
            .dyn_into::<HtmlInputElement>()
            .map_err(|_| JsValue::from_str(&format!("#{input_id} 不是 <input>")))?;

        let status = document
            .get_element_by_id(status_id)
            .ok_or_else(|| JsValue::from_str(&format!("找不到 #{status_id}")))?;

        let items: Rc<RefCell<Vec<String>>> = Rc::new(RefCell::new(Vec::new()));

        // dom组件要在闭包中使用 需要clone出来
        let document_cb = document.clone();
        let list_cb = list.clone();
        let input_cb = input.clone();
        let status_cb = status.clone();
        let items_cb = items.clone();

        let keydown = Closure::<dyn FnMut(KeyboardEvent)>::new(move |event: KeyboardEvent| {
            // 按下的不是Enter建 直接返回
            if event.key() != "Enter" {
                return;
            }
            event.prevent_default();

            let value = input_cb.value();
            let text = value.trim();
            if text.is_empty() {
                return;
            }

            // 添加li元素
            if let Ok(li) = document_cb.create_element("li") {
                li.set_text_content(Some(text));
                let _ = list_cb.append_child(&li);
            }

            items_cb.borrow_mut().push(text.to_owned());
            input_cb.set_value("");
            status_cb.set_text_content(Some(&format!("共 {} 项",items_cb.borrow().len())));
        });

        // 为输入框添加键盘事件监听回调
        input.add_event_listener_with_callback("keydown", keydown.as_ref().unchecked_ref())?;

        let list_click = list.clone();
        let status_click = status.clone();
        let items_click = items.clone();

        let click = Closure::<dyn FnMut(MouseEvent)>::new(move |event: MouseEvent| {
             // target 可能是 <li> 内部的节点，先向上找最近的 <li>。
            let Some(target) = event.target() else {return;};
            let Ok(target) = target.dyn_into::<Element>() else {return;};
            let Ok(Some(li)) = target.closest("li") else {return;};

            // 确保这个 li 属于当前列表 
            if li.parent_element().as_ref() != Some(&list_click) {
                return;
            }

            // 找到这个 li 元素的位置
            let children = list_click.children();
            let index = (0..children.length())
                .find(|index| children.item(*index).as_ref() == Some(&li));
            let Some(index) = index else {return;};

            // 删除这个元素
            let _ = list_click.remove_child(&li);
            items_click.borrow_mut().remove(index as usize);
            status_click.set_text_content(Some(&format!("共 {} 项",items_click.borrow().len())));
        });
        //为 ul 列表添加鼠标点击事件回调
        list.add_event_listener_with_callback("click", click.as_ref().unchecked_ref())?;

        Ok(TodoList { document, list, input, status, items, keydown, click })
    }

    // JS 主动调用
    pub fn add(&self,text: &str) -> Result<(),JsValue> {
        let text = text.trim();
        if text.is_empty() {
            return Ok(())
        }

        let li = self.document.create_element("li")?;
        li.set_text_content(Some((text)));
        self.list.append_child(&li)?;

        self.items.borrow_mut().push(text.to_owned());
        self.status.set_text_content(Some(&format!("共 {} 项",self.items.borrow().len())));

        Ok(())
    }

    pub fn count(&self) -> usize {
        self.items.borrow().len()
    }

    pub fn clear(&self) -> Result<(),JsValue> {
        self.items.borrow_mut().clear();
        self.list.set_inner_html("");
        self.status.set_text_content(Some(&format!("共 {} 项",self.items.borrow().len())));

        Ok(())
    }
}

impl Drop for TodoList {
    fn drop(&mut self) {
        // 实例被drop时 移除监听
        let _ = self
            .input
            .remove_event_listener_with_callback("keydown", self.keydown.as_ref().unchecked_ref());

        let _ = self
            .list
            .remove_event_listener_with_callback("click", self.click.as_ref().unchecked_ref());
    }
}
```

## 这段代码包含以下信息：

### 1. 怎么操作DOM元素，代码如下：

```
let document = web_sys::window()
            .ok_or_else(|| JsValue::from_str("没有window"))?
            .document()
            .ok_or_else(|| JsValue::from_str("没有document"))?;

        let list = document
            .get_element_by_id(list_id)
            .ok_or_else(|| JsValue::from_str(&format!("找不到 #{list_id}")))?;
```

有下列注意点：

- `get_element_by_id` 返回的是 `Option<Element>`，因为元素可能不存在；
- `Element` 不是 `HtmlInputElement`。后面要调 `.value()` 必须**向下转型**：
  - `dyn_into::<T>()`：运行时检查 `instanceof`，失败返回 `Err`，安全；
  - `unchecked_into::<T>()`：跳过检查，快但可能 发生未定义 式的错误，只在确定类型时用。

`window()`、`document()`、`get_element_by_id()` 这几个方法返回的都是 `Option`，因为 JS 世界里的“不存在”是常态。

### 2.闭包的所有权

可在代码中看到，事件回调函数的闭包是包含在结构体中的。这意味着只要结构体实例活着，则闭包也活着。
这么做的目的是因为，Rust的闭包是栈上的值，只在方法中创建了闭包那么这个闭包是存在于栈上的，Rust的闭包本质上是一个匿名结构体，当离开方法作用域后，就会被释放。存进结构体，让其生命周期跟着结构体实例走。

当结构体实例被释放时，先移除监听，再释放闭包。

### 3.共享状态 `Rc<RefCell<Vec<String>>>`

事件闭包和 `TodoList::add` 都要读写同一个列表，但两者没有共同的 `&mut` 借用关系。
当前这个例子是演示的单线程 wasm，所以使用的是：

```rust
let items: Rc<RefCell<Vec<String>>> = Rc::new(RefCell::new(Vec::new()));
```

- `Rc`：让结构体和闭包共享所有权；
- `RefCell`：运行时借用检查，允许通过 `&self` 修改内容。

`borrow_mut()` 的临时值只活到语句结束，避免同时持有多个可变借用。。
这也解释了为什么 `add(&self)` 不需要 `&mut self`——状态在 `RefCell` 里。
如果是多线程的wasm程序，可以换成`Arc<Mutex>`。

### 4.Document、Element 的Clone
在上面代码中，`document`、`list`、`input`、`status` 为什么可以直接 `.clone()`？克隆成本是什么？
实时上 `web_sys::Element`、`Document` 都实现了 `Clone`，但**克隆的不是 DOM 树**，而是**指向同一个 JS 对象的句柄**。

在 wasm 侧，这些类型内部就是一个 `JsValue`（externref 表里的引用）。`clone()` 只是复制这个引用，成本接近 O(1)。效果类似：

```rust
let a = document.get_element_by_id("list").unwrap();
let b = a.clone();
// a 和 b 指向同一个 <ul>，不是两个副本
b.set_text_content(Some("改的是同一个节点"));
// a.text_content() 也会看到变化
```

这就是为什么闭包里可以放心 `clone()` 一堆 `Element`：你复制的是“遥控器”，不是“电视”。

> 如果使用 `Element::clone_node(true)` 才是深拷贝 DOM 子树，这样就生成一个独立的Element。

## 3.根目录下的index.html文件内容如下

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Rust 代码操作DOM示例</title>
    <style>
      body {
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
        max-width: 640px;
        margin: 4rem auto;
        padding: 0 1.5rem;
        line-height: 1.7;
        color: #1f2933;
      }
      .row { display: flex; gap: 0.75rem; }
      input {
        flex: 1;
        padding: 0.55rem 0.75rem;
        font-size: 1rem;
        border: 1px solid #bcccdc;
        border-radius: 8px;
      }
      button {
        padding: 0.55rem 1rem;
        font-size: 1rem;
        border: 0;
        border-radius: 8px;
        background: #2563eb;
        color: white;
        cursor: pointer;
      }
      ul { padding-left: 1.25rem; }
      li { margin: 0.25rem 0; }
      #status { color: #627d98; font-size: 0.9rem; }
    </style>
  </head>
  <body>
    <h1>Rust 操作 DOM</h1>
    <p>在输入框里回车，或者点按钮。都会走 Rust。</p>
    <p>点击 li 会删除该元素</p>

    <div class="row">
      <input id="input" placeholder="输入待办事项，回车添加" />
      <button id="add-btn">添加</button>
      <button id="clear-btn">清空</button>
    </div>

    <ul id="list"></ul>
    <p id="status">共 0 项</p>
    

    <script type="module">
        import init, { TodoList } from "./pkg/dom.js";

        async function run() {
            await init();
            const todo = new TodoList("list", "input", "status");

            // 由 JS 主动调用 Rust 方法。
            todo.add("第一项（JS 调用 Rust 添加）");
            todo.add("第二项");

            // 按钮点击也交给 Rust。
            const button = document.querySelector("#add-btn");
            button.addEventListener("click", () => {
            const input = document.querySelector("#input");
            todo.add(input.value);
            input.value = "";
            input.focus();
            });

            const clear_btn = document.querySelector("#clear-btn");
            clear_btn.addEventListener("click", () => {
            const input = document.querySelector("#input");
            todo.clear();
            input.value = "";
            input.focus();
            });

            // 点击删除由 Rust 的 click 闭包处理，JS 不需要再注册监听。

            // 方便在控制台实验：
            //   todo.add("新事项")
            //   todo.count()
            //   todo.free()   ← 会触发 Rust 的 Drop，移除 keydown 监听
            window.todo = todo;
        }
        run();
    </script>
  </body>
</html>
```

编译并访问index.html页面。
可尝试如下操作:

- 可以通过Enter键和点击添加按钮来添加事项。
- 可以使用鼠标点击 li 元素来删除某个li元素。
- 可以在浏览器控制台 执行 `todo.add("新事项")` 、`todo.count()`、`todo.free()` 这几个方法。
  当执行`todo.free()`这个方法时，会触发Rust侧的Drop，则会移除事件监听。则所有事件都不再有效。

从上面的步骤可以看出，在Rust侧操作DOM和事件还是比较麻烦，没有JS直接操作DOM方便。
所以我觉得操作DOM还在在JS侧完成，WASM只完成复杂的计算任务。
以本列来说，如果有复杂的计算任务，可以在JS侧的事件方法中调用WASM方法完成。