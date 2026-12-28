//! WASI 命令行

use std::{env, fs, io::ErrorKind::Other, process::ExitCode};

fn main() -> ExitCode{

    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        usage();
        return ExitCode::FAILURE;
    }

    let result = match args[1].as_str() {
        "greet" => {
            let name = args.get(2).map(String::as_str).unwrap_or("世界");
            println!("{}",app_core::greet(name));
            Ok(())
        },
        "fib" => fibonacci(&args),
        "count" => count_file(&args),
        "write" => write_file(&args),
        "env" => show_env(&args),
        other => {
            eprintln!("未知命令： {other}");
            usage();
            return ExitCode::FAILURE;
        }
    };

    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(()) => ExitCode::FAILURE
    }
}

fn fibonacci(args: &[String]) -> Result<(),()> {
    let Some(raw) = args.get(2) else {
        eprintln!("用法：cli fib <n>");
        return Err(());
    };

    let n = raw.parse::<u32>().map_err(|_| {
        eprintln!("不是合法数字：{raw}");
    })?;

    if n > 93 {
        eprintln!("n 不能大于 93，否则 u64 会溢出");
        return Err(());
    }

    println!("fib({n}) = {}",app_core::fibonacci(n));
    Ok(())
}

fn count_file(args: &[String]) -> Result<(),()> {
    let Some(path) = args.get(2) else {
        eprintln!("用法：cli count <path>");
        return Err(());
    };

    let text = fs::read_to_string(path).map_err(|e| {
        eprintln!("读取失败：{e}");
    })?;

    let (lines, words,bytes) = count_text(&text);
    println!("{path} : {lines} 行,{words} 词, {bytes} 字节");

    Ok(())
}

fn write_file(args: &[String]) -> Result<(),()> {
    let (Some(path),Some(content)) = (args.get(2),args.get(3)) else {
        eprintln!("用法：cli write <path> <content>");
        return Err(());
    };

    fs::write(path, content).map_err(|e|{
        eprintln!("写入失败：{e}");
    })?;

    println!("已写入 {path} ({} 字节)",content.len());

    Ok(())
}

fn show_env(args: &[String]) -> Result<(),()> {
    let mode = env::var("APP_MODE").unwrap_or_else(|_|"(未设置)".to_string());
    println!("APP_MODE = {mode}");
    println!("参数数量 = {}",args.len());
    println!("参数列表 = {args:?}");
    Ok(())
}

fn count_text(text: &str) -> (usize,usize,usize) {
    (text.lines().count(),text.split_whitespace().count(),text.len())
}

fn usage() {
    eprintln!(
        "用法：app-cli <命令> [参数...]\n\
         \n\
         命令：\n\
           greet [name]          打招呼（复用 app-core）\n\
           fib <n>               斐波那契（复用 app-core）\n\
           count <path>          统计文件的行/词/字节\n\
           write <path> <text>   写入文件\n\
           env                   查看环境变量和参数\n\
         \n\
         文件路径受 WASI 能力限制：只能访问宿主动作预打开的目录。"
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn count_text_test() {
        let text = "hello world\nrust wasm\n";
        assert_eq!(count_text(text), (2, 4, 22));
    }
}