use std::{cell::RefCell, rc::Rc};

use wasm_bindgen::prelude::*;
use web_sys::{Document, Element, HtmlInputElement, KeyboardEvent, MouseEvent};

#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

/// 一个由 Rust 持有状态的待办列表
/// 键盘事件和鼠标事件的回调闭包被包含在结构体中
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
