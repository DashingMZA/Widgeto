//! Ask AI through a command-line app the user has installed and signed in to:
//! Claude Code or OpenAI's Codex.
//!
//! The app is started fresh for each question, unmodified and by its full
//! path, and is gone when the answer is. It keeps its own sign-in: nothing
//! here reads or stores it, and whether there is one is learned from exit
//! codes alone, because what these apps print about it names the account.
//!
//! Both are coding agents, and Ask is a chat. Claude is started with its tools
//! and the user's customizations off. Codex has no switch for that, so it runs
//! in its read-only sandbox. Each works in an empty folder of its own.

use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;

use crate::ai::{short, Failure, Provider, Turn, SYSTEM};

/// Nothing at all for this long is a program that hangs, not one that thinks.
const START: Duration = Duration::from_secs(60);
/// Thinking long is fine; this is for one that will never come back.
const QUIET: Duration = Duration::from_secs(300);
const STDERR_MAX: u64 = 8 * 1024;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Cli {
    Claude,
    Codex,
}

impl Cli {
    pub fn of(p: Provider) -> Option<Self> {
        match p {
            Provider::ClaudeCli => Some(Cli::Claude),
            Provider::CodexCli => Some(Cli::Codex),
            _ => None,
        }
    }

    fn program(self) -> &'static str {
        match self {
            Cli::Claude => "claude",
            Cli::Codex => "codex",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Cli::Claude => "Claude Code",
            Cli::Codex => "Codex",
        }
    }

    fn status_args(self) -> &'static [&'static str] {
        match self {
            Cli::Claude => &["auth", "status"],
            Cli::Codex => &["login", "status"],
        }
    }

    fn login_args(self) -> &'static [&'static str] {
        match self {
            Cli::Claude => &["auth", "login"],
            Cli::Codex => &["login"],
        }
    }

    fn ask_args(self, model: Option<&str>) -> Vec<String> {
        let own = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        match self {
            Cli::Claude => {
                let mut a = own(&[
                    "-p",
                    "--output-format",
                    "stream-json",
                    "--verbose",
                    "--include-partial-messages",
                    // without the user's hooks, plugins, servers and notes
                    "--safe-mode",
                    "--tools",
                    "",
                    "--strict-mcp-config",
                    "--no-session-persistence",
                    "--system-prompt",
                    SYSTEM,
                ]);
                if let Some(m) = model {
                    a.extend(own(&["--model", m]));
                }
                a
            }
            Cli::Codex => {
                let mut a = own(&["exec", "--json", "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only"]);
                if let Some(m) = model {
                    a.extend(own(&["--model", m]));
                }
                // the question comes on standard input
                a.push("-".into());
                a
            }
        }
    }
}

/// A model's name, or nothing for the app's own choice. It goes on a command
/// line, so one that could be read as an option is refused.
fn model_arg(model: &str) -> Result<Option<&str>, Failure> {
    let m = model.trim();
    if m.is_empty() {
        return Ok(None);
    }
    let fine = m.len() <= 100
        && m.starts_with(|c: char| c.is_ascii_alphanumeric())
        && m.chars().all(|c| c.is_ascii_alphanumeric() || "._:/-[]".contains(c));
    if fine {
        Ok(Some(m))
    } else {
        Err(Failure::setup("That model name can't be used. Check it in Settings → AI."))
    }
}

/// The whole conversation as one message: a run knows nothing of the last one.
fn prompt(cli: Cli, turns: &[Turn]) -> String {
    let mut out = String::new();
    if cli == Cli::Codex {
        out.push_str(SYSTEM);
        out.push_str("\nAnswer from what you know: do not run commands or read files.\n\n");
    }
    let Some((last, before)) = turns.split_last() else { return out };
    if !before.is_empty() {
        out.push_str("The conversation so far:\n\n");
        for t in before {
            out.push_str(if t.role == "assistant" { "Assistant: " } else { "User: " });
            out.push_str(t.text.trim());
            out.push_str("\n\n");
        }
        out.push_str("The user's new message, to answer now:\n\n");
    }
    out.push_str(&last.text);
    out
}

/* ------------------------------------------------------------ what it says */

/// What one line of the app's output means.
#[derive(Debug, PartialEq)]
enum Said {
    /// it has begun; the model, when it says which
    Begun(Option<String>),
    Text(String),
    Done(Option<String>),
    Failed(String),
    /// anything else it reports along the way
    Other,
}

fn claude_line(v: &Value) -> Said {
    match v["type"].as_str() {
        Some("system") if v["subtype"] == "init" => Said::Begun(v["model"].as_str().map(str::to_owned)),
        Some("stream_event") => {
            let delta = &v["event"]["delta"];
            match delta["text"].as_str() {
                Some(t) if delta["type"] == "text_delta" => Said::Text(t.to_owned()),
                _ => Said::Other,
            }
        }
        Some("result") if v["is_error"] == true || v["subtype"] != "success" => Said::Failed(
            v["result"]
                .as_str()
                .or_else(|| v["errors"][0].as_str())
                .or_else(|| v["subtype"].as_str())
                .unwrap_or_default()
                .to_owned(),
        ),
        Some("result") => Said::Done(v["stop_reason"].as_str().map(str::to_owned)),
        _ => Said::Other,
    }
}

fn codex_line(v: &Value) -> Said {
    match v["type"].as_str() {
        Some("thread.started") => Said::Begun(None),
        Some("item.completed") if v["item"]["type"] == "agent_message" => {
            Said::Text(v["item"]["text"].as_str().unwrap_or_default().to_owned())
        }
        Some("turn.completed") => Said::Done(None),
        Some("turn.failed") => Said::Failed(v["error"]["message"].as_str().unwrap_or_default().to_owned()),
        // it also reports reconnecting this way, and goes on
        Some("error") => Said::Other,
        _ => Said::Other,
    }
}

fn line(cli: Cli, text: &str) -> Said {
    // a notice between the JSON lines is not an answer
    let Ok(v) = serde_json::from_str::<Value>(text.trim()) else { return Said::Other };
    match cli {
        Cli::Claude => claude_line(&v),
        Cli::Codex => codex_line(&v),
    }
}

/// What went wrong, in plain words where the app's own are for developers.
fn explain(cli: Cli, what: &str) -> Failure {
    let app = cli.label();
    let low = what.to_lowercase();
    let says = |words: &[&str]| words.iter().any(|w| low.contains(w));
    if says(&["unknown option", "unexpected argument", "unrecognized"]) {
        return Failure::setup(format!("This version of {app} is too old. Update it and try again."));
    }
    if says(&["/login", "not logged in", "login required", "authentication", "unauthorized", "401", "oauth token"]) {
        return Failure::setup(format!("{app} isn't signed in. Sign in under Settings → AI."));
    }
    if says(&["usage limit", "limit reached", "rate limit", "hit your limit", "429"]) {
        return Failure::new(format!("{app} has reached its usage limit. Try again later."));
    }
    if what.trim().is_empty() {
        return Failure::new(format!("{app} stopped without an answer."));
    }
    Failure::new(format!("{app}: {}", short(what)))
}

/* ------------------------------------------------------------- finding it */

const EXTENSIONS: [&str; 3] = ["exe", "cmd", "bat"];

/// Only a program of the expected name is ever started, wherever it is.
fn is_program(cli: Cli, path: &Path) -> bool {
    let stem = path.file_stem().is_some_and(|s| s.eq_ignore_ascii_case(cli.program()));
    let kind = if cfg!(windows) {
        path.extension().is_some_and(|e| EXTENSIONS.iter().any(|x| e.eq_ignore_ascii_case(x)))
    } else {
        true
    };
    stem && kind && path.is_absolute() && path.is_file()
}

fn in_folder(cli: Cli, folder: &Path) -> Option<PathBuf> {
    if cfg!(windows) {
        EXTENSIONS.iter().map(|e| folder.join(cli.program()).with_extension(e)).find(|p| is_program(cli, p))
    } else {
        Some(folder.join(cli.program())).filter(|p| is_program(cli, p))
    }
}

/// Where it is: the one the user chose, else the first on PATH, else in the
/// folders its installers use (a program started at login may have an old PATH).
fn find(cli: Cli, chosen: Option<&str>) -> Option<PathBuf> {
    if let Some(p) = chosen.map(str::trim).filter(|p| !p.is_empty()) {
        return Some(PathBuf::from(p)).filter(|p| is_program(cli, p));
    }
    let path = std::env::var_os("PATH").unwrap_or_default();
    let usual = [
        ("USERPROFILE", r".local\bin"),
        ("HOME", ".local/bin"),
        ("APPDATA", "npm"),
        ("LOCALAPPDATA", r"Microsoft\WinGet\Links"),
        ("LOCALAPPDATA", r"Programs\OpenAI\Codex\bin"),
        ("USERPROFILE", r".bun\bin"),
        ("USERPROFILE", r"scoop\shims"),
    ];
    let usual = usual.iter().filter_map(|(var, dir)| Some(PathBuf::from(std::env::var_os(var)?).join(dir)));
    std::env::split_paths(&path).chain(usual).find_map(|f| in_folder(cli, &f))
}

/* ------------------------------------------------------------- running it */

fn command(path: &Path, args: &[impl AsRef<std::ffi::OsStr>], folder: &Path) -> Command {
    let mut c = Command::new(path);
    c.args(args).current_dir(folder);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        c.creation_flags(CREATE_NO_WINDOW);
    }
    c
}

/// A process and everything it starts, ended together when this is dropped,
/// and by Windows if we go first.
struct Tree {
    child: Child,
    #[cfg(windows)]
    job: Option<windows::Win32::Foundation::HANDLE>,
}

impl Tree {
    fn start(mut c: Command) -> std::io::Result<Self> {
        let child = c.spawn()?;
        #[cfg(windows)]
        let job = job::holding(&child);
        Ok(Self {
            child,
            #[cfg(windows)]
            job,
        })
    }
}

impl Drop for Tree {
    fn drop(&mut self) {
        #[cfg(windows)]
        if let Some(j) = self.job.take() {
            job::end(j);
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[cfg(windows)]
mod job {
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    pub fn holding(child: &Child) -> Option<HANDLE> {
        unsafe {
            let job = CreateJobObjectW(None, None).ok()?;
            let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let set = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &limits as *const _ as *const _,
                size_of_val(&limits) as u32,
            );
            if set.and_then(|_| AssignProcessToJobObject(job, HANDLE(child.as_raw_handle()))).is_err() {
                let _ = CloseHandle(job);
                return None;
            }
            Some(job)
        }
    }

    /// Closing the last handle ends everything in it.
    pub fn end(job: HANDLE) {
        unsafe {
            let _ = CloseHandle(job);
        }
    }
}

/// One question, start to end. `say` gets the model once it has begun, then
/// the text; what comes back is why it stopped.
fn run(
    cli: Cli,
    mut c: Command,
    question: String,
    cancel: &AtomicBool,
    say: &mut dyn FnMut(Event),
    start: Duration,
) -> Result<Option<String>, Failure> {
    c.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut tree = Tree::start(c).map_err(|e| Failure::setup(format!("Couldn't start {}: {e}", cli.label())))?;

    // each pipe on its own thread, so a full one never blocks the others
    if let Some(mut stdin) = tree.child.stdin.take() {
        std::thread::spawn(move || {
            let _ = stdin.write_all(question.as_bytes());
        });
    }
    let (tx, lines) = mpsc::channel::<String>();
    if let Some(out) = tree.child.stdout.take() {
        std::thread::spawn(move || {
            let mut out = BufReader::new(out);
            let mut raw = Vec::new();
            while out.read_until(b'\n', &mut raw).is_ok_and(|n| n > 0) {
                if tx.send(String::from_utf8_lossy(&raw).into_owned()).is_err() {
                    break;
                }
                raw.clear();
            }
        });
    }
    let (etx, errors) = mpsc::channel::<String>();
    if let Some(mut err) = tree.child.stderr.take() {
        std::thread::spawn(move || {
            let mut kept = Vec::new();
            let _ = err.by_ref().take(STDERR_MAX).read_to_end(&mut kept);
            // the rest is read and dropped, or it would wait for room
            let _ = std::io::copy(&mut err, &mut std::io::sink());
            let _ = etx.send(String::from_utf8_lossy(&kept).into_owned());
        });
    }

    let begun_at = Instant::now();
    let mut heard = Instant::now();
    let mut anything = false;
    let mut text = false;
    loop {
        if cancel.load(Ordering::SeqCst) {
            return Ok(Some("cancelled".into()));
        }
        match lines.recv_timeout(Duration::from_millis(50)) {
            Ok(l) => {
                heard = Instant::now();
                anything = true;
                match line(cli, &l) {
                    Said::Begun(model) => say(Event::Begun(model)),
                    Said::Text(t) => {
                        // whole messages, one after another
                        if cli == Cli::Codex && text {
                            say(Event::Text("\n\n".into()));
                        }
                        text = true;
                        say(Event::Text(t));
                    }
                    Said::Done(stop) => return Ok(stop),
                    Said::Failed(why) => return Err(explain(cli, &why)),
                    Said::Other => {}
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                let gone = if anything { heard.elapsed() > QUIET } else { begun_at.elapsed() > start };
                if gone {
                    return Err(Failure::new(format!("{} didn't answer.", cli.label())));
                }
            }
            // it ended without saying how
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                let why = errors.recv_timeout(Duration::from_secs(1)).unwrap_or_default();
                return Err(explain(cli, &why));
            }
        }
    }
}

pub enum Event {
    Begun(Option<String>),
    Text(String),
}

/// Ask through the app. Blocks until it has answered.
pub fn ask(
    cli: Cli,
    chosen: Option<&str>,
    model: &str,
    turns: &[Turn],
    folder: &Path,
    cancel: &AtomicBool,
    say: &mut dyn FnMut(Event),
) -> Result<Option<String>, Failure> {
    let model = model_arg(model)?;
    let path = find(cli, chosen)
        .ok_or_else(|| Failure::setup(format!("{} isn't installed. See Settings → AI.", cli.label())))?;
    std::fs::create_dir_all(folder).map_err(|e| Failure::new(e.to_string()))?;
    run(cli, command(&path, &cli.ask_args(model), folder), prompt(cli, turns), cancel, say, START)
}

/* ------------------------------------------------------------------ status */

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CliStatus {
    path: Option<String>,
    version: Option<String>,
    /// None when it could not be told
    signed_in: Option<bool>,
}

/// Runs to its end and gives the exit code, and what it printed if wanted.
fn quick(path: &Path, args: &[&str], keep: bool) -> Option<(i32, String)> {
    let mut c = command(path, args, &std::env::temp_dir());
    c.stdin(Stdio::null()).stderr(Stdio::null());
    c.stdout(if keep { Stdio::piped() } else { Stdio::null() });
    let mut tree = Tree::start(c).ok()?;
    let until = Instant::now() + Duration::from_secs(15);
    let code = loop {
        match tree.child.try_wait().ok()? {
            Some(s) => break s.code()?,
            None if Instant::now() > until => return None,
            None => std::thread::sleep(Duration::from_millis(40)),
        }
    };
    let mut out = String::new();
    if let Some(o) = tree.child.stdout.take() {
        let _ = o.take(1024).read_to_string(&mut out);
    }
    Some((code, out))
}

fn status(cli: Cli, chosen: Option<&str>) -> CliStatus {
    let Some(path) = find(cli, chosen) else { return CliStatus::default() };
    let version = quick(&path, &["--version"], true)
        .filter(|(code, _)| *code == 0)
        .and_then(|(_, out)| out.lines().next().map(|l| l.trim().to_owned()))
        .filter(|v| !v.is_empty());
    let signed_in = quick(&path, cli.status_args(), false).map(|(code, _)| code == 0);
    CliStatus { path: Some(path.to_string_lossy().into_owned()), version, signed_in }
}

#[tauri::command]
pub async fn ai_cli_status(provider: Provider, path: Option<String>) -> Result<CliStatus, String> {
    let cli = Cli::of(provider).ok_or("not a command-line app")?;
    tauri::async_runtime::spawn_blocking(move || status(cli, path.as_deref())).await.map_err(|e| e.to_string())
}

/// Opens the app's own sign-in, in a window of its own.
#[tauri::command]
pub fn ai_cli_login(provider: Provider, path: Option<String>) -> Result<(), String> {
    let cli = Cli::of(provider).ok_or("not a command-line app")?;
    let path = find(cli, path.as_deref()).ok_or("not installed")?;
    let mut c = Command::new(path);
    c.args(cli.login_args());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
        c.creation_flags(CREATE_NEW_CONSOLE);
    }
    c.spawn().map(drop).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn turn(role: &str, text: &str) -> Turn {
        Turn::new(role, text)
    }

    #[test]
    fn reads_claude_lines() {
        let l = |s| line(Cli::Claude, s);
        assert_eq!(
            l(r#"{"type":"system","subtype":"init","model":"claude-opus-5-5","tools":[]}"#),
            Said::Begun(Some("claude-opus-5-5".into()))
        );
        assert_eq!(
            l(r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi"}}}"#),
            Said::Text("Hi".into())
        );
        // thinking is not the answer, and the whole message repeats the pieces
        assert_eq!(
            l(r#"{"type":"stream_event","event":{"delta":{"type":"thinking_delta","thinking":"hm"}}}"#),
            Said::Other
        );
        assert_eq!(l(r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Hi"}]}}"#), Said::Other);
        assert_eq!(
            l(r#"{"type":"result","subtype":"success","is_error":false,"result":"Hi","stop_reason":"end_turn"}"#),
            Said::Done(Some("end_turn".into()))
        );
        assert_eq!(
            l(r#"{"type":"result","subtype":"success","is_error":true,"result":"Not logged in · Please run /login"}"#),
            Said::Failed("Not logged in · Please run /login".into())
        );
        assert_eq!(l("a notice, not JSON"), Said::Other);
    }

    #[test]
    fn reads_codex_lines() {
        let l = |s| line(Cli::Codex, s);
        assert_eq!(l(r#"{"type":"thread.started","thread_id":"x"}"#), Said::Begun(None));
        assert_eq!(
            l(r#"{"type":"item.completed","item":{"id":"0","type":"agent_message","text":"Hi"}}"#),
            Said::Text("Hi".into())
        );
        assert_eq!(l(r#"{"type":"item.completed","item":{"type":"reasoning","text":"hm"}}"#), Said::Other);
        assert_eq!(l(r#"{"type":"turn.completed","usage":{}}"#), Said::Done(None));
        assert_eq!(
            l(r#"{"type":"turn.failed","error":{"message":"usage limit reached"}}"#),
            Said::Failed("usage limit reached".into())
        );
        assert_eq!(l(r#"{"type":"error","message":"Reconnecting... 1/5"}"#), Said::Other);
    }

    #[test]
    fn trouble_is_told_in_plain_words() {
        let setup = |s| explain(Cli::Claude, s).setup;
        assert!(setup("error: unknown option '--safe-mode'"));
        assert!(setup("Invalid API key · Please run /login"));
        assert!(!setup("You've hit your limit · resets 3pm"));
        assert!(explain(Cli::Codex, "").message.contains("Codex"));
    }

    #[test]
    fn a_model_name_cannot_become_an_option() {
        assert_eq!(model_arg("  ").ok(), Some(None));
        assert_eq!(model_arg("claude-opus-5-5[1m]").ok(), Some(Some("claude-opus-5-5[1m]")));
        for bad in ["--dangerously-skip-permissions", "-c", "a b", "a\"b", "a&b", "a%PATH%"] {
            assert!(model_arg(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn earlier_turns_go_along() {
        assert_eq!(prompt(Cli::Claude, &[turn("user", "hello")]), "hello");
        let p = prompt(Cli::Claude, &[turn("user", "a"), turn("assistant", "b"), turn("user", "c")]);
        assert!(p.contains("User: a") && p.contains("Assistant: b") && p.ends_with("c"));
        assert!(prompt(Cli::Codex, &[turn("user", "hello")]).starts_with(SYSTEM));
    }

    #[test]
    fn only_the_app_itself_is_started() {
        assert_eq!(find(Cli::Claude, Some(r"C:\Windows\System32\cmd.exe")), None);
        assert_eq!(find(Cli::Claude, Some("claude.exe")), None);
    }

    /// A stand-in app: a script that prints `lines`, then does `then`.
    #[cfg(windows)]
    fn fake(name: &str, lines: &[&str], then: &str) -> Command {
        let dir = std::env::temp_dir().join(format!("widgeto-cli-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("out.txt"), lines.join("\r\n") + "\r\n").unwrap();
        let script = dir.join("claude.cmd");
        std::fs::write(&script, format!("@echo off\r\ntype \"%~dp0out.txt\"\r\n{then}\r\n")).unwrap();
        command(&script, &["-p"], &dir)
    }

    #[cfg(windows)]
    fn go(c: Command, cancel: &AtomicBool, start: Duration) -> (String, Result<Option<String>, Failure>) {
        let mut text = String::new();
        let r = run(
            Cli::Claude,
            c,
            "question".into(),
            cancel,
            &mut |e| {
                if let Event::Text(t) = e {
                    text.push_str(&t)
                }
            },
            start,
        );
        (text, r)
    }

    const TEXT: &str = r#"{"type":"stream_event","event":{"delta":{"type":"text_delta","text":"Hi"}}}"#;

    #[cfg(windows)]
    #[test]
    fn answers_and_ends() {
        let never = AtomicBool::new(false);
        let done = r#"{"type":"result","subtype":"success","is_error":false,"stop_reason":"end_turn"}"#;
        let (text, r) = go(fake("ok", &[TEXT, TEXT, done], ""), &never, START);
        assert_eq!(text, "HiHi");
        assert_eq!(r.ok().flatten().as_deref(), Some("end_turn"));
    }

    #[cfg(windows)]
    #[test]
    fn a_crash_is_reported_with_what_it_said() {
        let never = AtomicBool::new(false);
        let (_, r) = go(fake("crash", &[TEXT], "echo boom 1>&2\r\nexit /b 3"), &never, START);
        assert!(r.is_err_and(|f| f.message.contains("boom")));
        let (_, r) = go(fake("login", &[], "echo Not logged in 1>&2\r\nexit /b 1"), &never, START);
        assert!(r.is_err_and(|f| f.setup));
    }

    #[cfg(windows)]
    #[test]
    fn one_that_says_nothing_is_given_up_on() {
        let never = AtomicBool::new(false);
        let dir = std::env::temp_dir().join(format!("widgeto-cli-mute-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let script = dir.join("claude.cmd");
        std::fs::write(&script, "@echo off\r\nping -n 30 127.0.0.1 >nul\r\n").unwrap();
        let t = Instant::now();
        let (_, r) = go(command(&script, &["-p"], &dir), &never, Duration::from_millis(700));
        assert!(r.is_err() && t.elapsed() < Duration::from_secs(6));
    }

    #[cfg(windows)]
    #[test]
    fn stop_ends_everything_it_started() {
        let cancel = std::sync::Arc::new(AtomicBool::new(false));
        let theirs = cancel.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(1200));
            theirs.store(true, Ordering::SeqCst);
        });
        // ping is a child of the script's shell; the odd count marks it as ours
        let (_, r) = go(fake("stop", &[TEXT], "ping -n 4321 127.0.0.1 >nul"), &cancel, START);
        assert_eq!(r.ok().flatten().as_deref(), Some("cancelled"));
        std::thread::sleep(Duration::from_millis(400));
        let mut sys = sysinfo::System::new();
        sys.refresh_processes_specifics(
            sysinfo::ProcessesToUpdate::All,
            true,
            sysinfo::ProcessRefreshKind::nothing().with_cmd(sysinfo::UpdateKind::Always),
        );
        assert!(!sys.processes().values().any(|p| p.cmd().iter().any(|a| a == "4321")));
    }

    /// The real Claude Code: needs it installed and signed in, and spends a
    /// little of its allowance.
    #[test]
    #[ignore]
    fn asks_the_real_claude() {
        let s = status(Cli::Claude, None);
        println!("version {:?} signed in {:?}", s.version, s.signed_in);
        let never = AtomicBool::new(false);
        let folder = std::env::temp_dir().join("widgeto-cli-real");
        let mut pieces = 0;
        let mut text = String::new();
        let turns = [
            turn("user", "My word is 'apricot'."),
            turn("assistant", "Noted."),
            turn("user", "Reply with only my word, then list the tools you can use, or 'none'."),
        ];
        let t = Instant::now();
        let r = ask(Cli::Claude, None, "", &turns, &folder, &never, &mut |e| match e {
            Event::Begun(m) => println!("{:?} begun {m:?}", t.elapsed()),
            Event::Text(x) => {
                pieces += 1;
                text.push_str(&x);
            }
        });
        println!("{:?} {pieces} pieces: {text:?}", t.elapsed());
        match r {
            Ok(stop) => println!("{stop:?}"),
            Err(f) => panic!("{}", f.message),
        }
        assert!(text.to_lowercase().contains("apricot"));
    }
}
