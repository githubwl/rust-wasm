//! 纯逻辑层

pub fn greet(name: &str) -> String {
    format!("你好,{name}!这条消息来自RUST。")
}

pub fn fibonacci(n: u32) -> u64 {
    assert!(n <= 93,"n 过大，u64 会溢出");
    let (mut a,mut b) = (0u64,1u64);
    for _ in 0..n {
        (a,b) = (b,a + b);
    }
    a
}

#[cfg(test)]
mod test {
    use super::*;

    #[test]
    fn greet_contains_name() {
        assert!(greet("张三").contains("张三"));
    }

    #[test]
    fn fibonacci_test() {
        assert_eq!(fibonacci(0),0);
        assert_eq!(fibonacci(1),1);
        assert_eq!(fibonacci(10),55);
    }
}