//! The volume mixer: every output and input, every program that plays, and
//! which output each of them plays on.
//!
//! The Core Audio objects live on one thread of their own, which exists only
//! while somebody is asking: a few seconds after the last question it drops
//! them and ends. Choosing the default device, and the output of one program,
//! go through two interfaces Windows itself uses but Microsoft does not
//! document; where they are missing, `can_default` and `can_route` say so.

use serde::Serialize;

/// One output or input.
#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Device {
    pub id: String,
    pub name: String,
    /// 0.0 – 1.0
    pub level: f32,
    pub muted: bool,
    pub default: bool,
}

/// What a row of the mixer stands for.
#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    App,
    /// Windows' own notification sounds
    System,
    /// this program, which plays the radio
    Own,
}

/// One program, with everything it plays taken together.
#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct App {
    pub id: String,
    pub kind: Kind,
    pub name: String,
    /// its program file, for the icon
    pub path: Option<String>,
    pub level: f32,
    pub muted: bool,
    /// it is playing right now
    pub active: bool,
    /// the output it was sent to; None follows the default
    pub output: Option<String>,
}

#[derive(Serialize, Clone, PartialEq, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Mixer {
    pub outputs: Vec<Device>,
    pub inputs: Vec<Device>,
    pub apps: Vec<App>,
    pub can_default: bool,
    pub can_route: bool,
}

/// How loud everything is this instant, by id.
#[derive(Serialize, Clone, Default, Debug)]
pub struct Levels {
    pub devices: Vec<(String, f32)>,
    pub apps: Vec<(String, f32)>,
}

/// One stream of sound, as read from Windows.
struct Session {
    app: String,
    kind: Kind,
    name: String,
    path: Option<String>,
    level: f32,
    muted: bool,
    active: bool,
}

/// Sessions taken together per program: as loud as the loudest of its streams,
/// and muted only when all of them are. By name, with Windows' own sounds last.
fn group(sessions: Vec<Session>) -> Vec<App> {
    let mut apps: Vec<App> = Vec::new();
    for s in sessions {
        match apps.iter_mut().find(|a| a.id == s.app) {
            Some(a) => {
                a.level = a.level.max(s.level);
                a.muted &= s.muted;
                a.active |= s.active;
            }
            None => apps.push(App {
                id: s.app,
                kind: s.kind,
                name: s.name,
                path: s.path,
                level: s.level,
                muted: s.muted,
                active: s.active,
                output: None,
            }),
        }
    }
    apps.sort_by_cached_key(|a| (a.kind == Kind::System, a.name.to_lowercase(), a.id.clone()));
    apps
}

/// The endpoint inside the long name Windows routes by:
/// `\\?\SWD#MMDEVAPI#{0.0.0.00000000}.{guid}#{interface}`.
fn endpoint_of(long: &str) -> Option<&str> {
    let rest = long.strip_prefix(r"\\?\SWD#MMDEVAPI#").unwrap_or(long);
    let id = rest.split('#').next().unwrap_or_default();
    (!id.is_empty()).then_some(id)
}

fn long_name(endpoint: &str) -> String {
    format!(r"\\?\SWD#MMDEVAPI#{endpoint}#{{e6327cad-dcec-4949-ae8a-991e976a79d2}}")
}

#[cfg(windows)]
mod native {
    use super::*;
    use crate::audio::native::{devices, id_of, name_of};
    use crate::linger::Worker;
    use std::collections::HashMap;
    use std::ffi::c_void;
    use std::path::{Path, PathBuf};

    use windows::core::{IUnknown, Interface, Result, GUID, HRESULT, HSTRING, PCWSTR};
    use windows::Win32::Foundation::{E_INVALIDARG, E_NOINTERFACE, S_OK};
    use windows::Win32::Media::Audio::Endpoints::{IAudioEndpointVolume, IAudioMeterInformation};
    use windows::Win32::Media::Audio::{
        eCapture, eConsole, eMultimedia, eRender, AudioSessionStateActive, AudioSessionStateExpired, EDataFlow,
        ERole, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume,
        MMDeviceEnumerator,
    };
    use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    };
    use windows::Win32::System::WinRT::RoGetActivationFactory;

    /* ------------------------------------------------ undocumented parts */

    /// `IPolicyConfig`, which the Sound settings set the default device with.
    struct Policy(IUnknown);

    impl Policy {
        fn new() -> Option<Self> {
            const CLASS: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);
            const IID: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);
            let made: IUnknown = unsafe { CoCreateInstance(&CLASS, None, CLSCTX_ALL) }.ok()?;
            as_interface(&made, &IID).map(Self)
        }

        fn set_default(&self, id: &str, role: ERole) -> Result<()> {
            type SetDefaultEndpoint = unsafe extern "system" fn(*mut c_void, PCWSTR, ERole) -> HRESULT;
            let id = HSTRING::from(id);
            unsafe {
                let f: SetDefaultEndpoint = slot(&self.0, 13);
                f(self.0.as_raw(), PCWSTR(id.as_ptr()), role).ok()
            }
        }
    }

    /// `IAudioPolicyConfigFactory`, which the Sound settings send a program to
    /// an output with.
    struct Routes(IUnknown);

    impl Routes {
        fn new() -> Option<Self> {
            // Windows 10 21H2 and later, and the ones before it
            const IIDS: [GUID; 2] = [
                GUID::from_u128(0xab3d4648_e242_459f_b02f_541c70306324),
                GUID::from_u128(0x2a59116d_6c4f_45e0_a74f_707e3fef9258),
            ];
            let class = HSTRING::from("Windows.Media.Internal.AudioPolicyConfig");
            let made: IUnknown = unsafe { RoGetActivationFactory(&class) }.ok()?;
            IIDS.iter().find_map(|iid| as_interface(&made, iid)).map(Self)
        }

        fn set(&self, pid: u32, endpoint: Option<&str>) -> Result<()> {
            type Set = unsafe extern "system" fn(*mut c_void, u32, EDataFlow, ERole, *mut c_void) -> HRESULT;
            // the empty string: back to the default
            let name = endpoint.map(|e| HSTRING::from(long_name(e))).unwrap_or_default();
            for role in [eConsole, eMultimedia] {
                unsafe {
                    let f: Set = slot(&self.0, 25);
                    f(self.0.as_raw(), pid, eRender, role, std::mem::transmute_copy(&name)).ok()?;
                }
            }
            Ok(())
        }

        fn get(&self, pid: u32) -> Option<String> {
            type Get = unsafe extern "system" fn(*mut c_void, u32, EDataFlow, ERole, *mut HSTRING) -> HRESULT;
            let mut name = HSTRING::new();
            unsafe {
                let f: Get = slot(&self.0, 26);
                f(self.0.as_raw(), pid, eRender, eMultimedia, &mut name).ok().ok()?;
            }
            endpoint_of(&name.to_string_lossy()).map(str::to_owned)
        }
    }

    fn as_interface(from: &IUnknown, iid: &GUID) -> Option<IUnknown> {
        let mut raw = std::ptr::null_mut();
        unsafe {
            from.query(iid, &mut raw).ok().ok()?;
            (!raw.is_null()).then(|| IUnknown::from_raw(raw))
        }
    }

    /// The function at place `n` of an interface's table. `F` must be a
    /// function pointer of the right shape.
    unsafe fn slot<F: Copy>(of: &IUnknown, n: usize) -> F {
        let table = *(of.as_raw() as *const *const *const c_void);
        std::mem::transmute_copy(&*table.add(n))
    }

    /* ------------------------------------------------------------ programs */

    #[derive(Clone)]
    struct Program {
        id: String,
        kind: Kind,
        name: String,
        path: Option<String>,
    }

    /// What a program calls itself ("Google Chrome"), from its version block.
    fn description(path: &Path) -> Option<String> {
        let file = HSTRING::from(path.as_os_str());
        unsafe {
            let size = GetFileVersionInfoSizeW(&file, None);
            if size == 0 {
                return None;
            }
            let mut block = vec![0u8; size as usize];
            GetFileVersionInfoW(&file, None, size, block.as_mut_ptr() as _).ok()?;
            let ask = |what: &str| -> Option<(*mut c_void, u32)> {
                let (mut at, mut len) = (std::ptr::null_mut(), 0u32);
                let found = VerQueryValueW(block.as_ptr() as _, &HSTRING::from(what), &mut at, &mut len);
                (found.as_bool() && !at.is_null() && len > 0).then_some((at, len))
            };
            let (langs, len) = ask(r"\VarFileInfo\Translation")?;
            if len < 4 {
                return None;
            }
            let lang = std::slice::from_raw_parts(langs as *const u16, 2);
            let (text, len) = ask(&format!(r"\StringFileInfo\{:04x}{:04x}\FileDescription", lang[0], lang[1]))?;
            let text = String::from_utf16_lossy(std::slice::from_raw_parts(text as *const u16, len as usize));
            let text = text.trim_end_matches('\0').trim().to_owned();
            (!text.is_empty()).then_some(text)
        }
    }

    /// The program a process belongs to. A browser view embedded in another
    /// program plays in processes of its own; the sound is that program's.
    fn program(pid: u32) -> Program {
        use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
        let mut sys = System::new();
        let mut look = |pid: u32| -> Option<(PathBuf, Option<u32>)> {
            let pid = Pid::from_u32(pid);
            sys.refresh_processes_specifics(
                ProcessesToUpdate::Some(&[pid]),
                false,
                ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet),
            );
            let p = sys.process(pid)?;
            let path = p.exe().map(Path::to_path_buf).unwrap_or_else(|| p.name().into());
            Some((path, p.parent().map(Pid::as_u32)))
        };
        let Some((mut path, mut parent)) = look(pid) else {
            return Program { id: format!("pid:{pid}"), kind: Kind::App, name: format!("{pid}"), path: None };
        };
        let embedded = |p: &Path| p.file_name().is_some_and(|n| n.eq_ignore_ascii_case("msedgewebview2.exe"));
        // two levels in practice; the limit is for a parent that is gone and
        // whose number went to something else
        for _ in 0..4 {
            if !embedded(&path) {
                break;
            }
            match parent.and_then(&mut look) {
                Some((p, up)) => (path, parent) = (p, up),
                None => break,
            }
        }
        let own = std::env::current_exe().is_ok_and(|e| e == path);
        let name = description(&path)
            .or_else(|| path.file_stem().map(|s| s.to_string_lossy().into_owned()))
            .unwrap_or_default();
        Program {
            id: path.to_string_lossy().to_lowercase(),
            kind: if own { Kind::Own } else { Kind::App },
            name,
            path: path.is_absolute().then(|| path.to_string_lossy().into_owned()),
        }
    }

    /* --------------------------------------------------------------- state */

    struct Port {
        id: String,
        name: String,
        volume: IAudioEndpointVolume,
        meter: Option<IAudioMeterInformation>,
        /// outputs only
        sessions: Option<IAudioSessionManager2>,
    }

    struct Stream {
        pid: u32,
        app: String,
        volume: ISimpleAudioVolume,
        meter: Option<IAudioMeterInformation>,
    }

    pub struct State {
        all: IMMDeviceEnumerator,
        outputs: Vec<Port>,
        inputs: Vec<Port>,
        streams: Vec<Stream>,
        programs: HashMap<u32, Program>,
        policy: Option<Policy>,
        routes: Option<Routes>,
        /// last, so it outlives the rest
        _com: Com,
    }

    struct Com;

    impl Com {
        fn new() -> Self {
            let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
            Self
        }
    }

    impl Drop for Com {
        fn drop(&mut self) {
            unsafe { CoUninitialize() };
        }
    }

    fn not_found() -> windows::core::Error {
        E_INVALIDARG.into()
    }

    /// The devices there are now; the ones already open are kept.
    fn ports(flow: EDataFlow, mut known: Vec<Port>) -> Result<Vec<Port>> {
        let mut out = Vec::new();
        for (id, device) in devices(flow)? {
            if let Some(i) = known.iter().position(|p| p.id == id) {
                out.push(known.swap_remove(i));
                continue;
            }
            unsafe {
                let Ok(volume) = device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) else { continue };
                out.push(Port {
                    name: name_of(&device),
                    volume,
                    meter: device.Activate(CLSCTX_ALL, None).ok(),
                    sessions: (flow == eRender).then(|| device.Activate(CLSCTX_ALL, None).ok()).flatten(),
                    id,
                });
            }
        }
        Ok(out)
    }

    impl State {
        fn new() -> Option<Self> {
            let com = Com::new();
            Some(Self {
                all: unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }.ok()?,
                outputs: Vec::new(),
                inputs: Vec::new(),
                streams: Vec::new(),
                programs: HashMap::new(),
                policy: Policy::new(),
                routes: Routes::new(),
                _com: com,
            })
        }

        fn describe(&self, ports: &[Port], flow: EDataFlow) -> Vec<Device> {
            let default = unsafe { self.all.GetDefaultAudioEndpoint(flow, eConsole) }.ok().map(|d| id_of(&d));
            ports
                .iter()
                .map(|p| unsafe {
                    Device {
                        id: p.id.clone(),
                        name: p.name.clone(),
                        level: p.volume.GetMasterVolumeLevelScalar().unwrap_or(0.0),
                        muted: p.volume.GetMute().is_ok_and(|m| m.as_bool()),
                        default: default.as_deref() == Some(&p.id),
                    }
                })
                .collect()
        }

        /// Look at everything again.
        pub fn read(&mut self) -> Result<Mixer> {
            self.outputs = ports(eRender, std::mem::take(&mut self.outputs))?;
            self.inputs = ports(eCapture, std::mem::take(&mut self.inputs))?;

            let mut found = Vec::new();
            self.streams.clear();
            for port in &self.outputs {
                let Some(list) = port.sessions.as_ref().and_then(|s| unsafe { s.GetSessionEnumerator() }.ok()) else {
                    continue;
                };
                for i in 0..unsafe { list.GetCount() }.unwrap_or(0) {
                    let session = unsafe { list.GetSession(i) }.and_then(|s| s.cast::<IAudioSessionControl2>());
                    let Ok(s) = session else { continue };
                    let Ok(state) = (unsafe { s.GetState() }) else { continue };
                    if state == AudioSessionStateExpired {
                        continue;
                    }
                    let Ok(volume) = s.cast::<ISimpleAudioVolume>() else { continue };
                    let pid = unsafe { s.GetProcessId() }.unwrap_or(0);
                    let of = if unsafe { s.IsSystemSoundsSession() } == S_OK {
                        Program { id: "system".into(), kind: Kind::System, name: String::new(), path: None }
                    } else {
                        self.programs.entry(pid).or_insert_with(|| program(pid)).clone()
                    };
                    found.push(Session {
                        app: of.id.clone(),
                        kind: of.kind,
                        name: of.name,
                        path: of.path,
                        level: unsafe { volume.GetMasterVolume() }.unwrap_or(1.0),
                        muted: unsafe { volume.GetMute() }.is_ok_and(|m| m.as_bool()),
                        active: state == AudioSessionStateActive,
                    });
                    self.streams.push(Stream { pid, app: of.id, volume, meter: s.cast().ok() });
                }
            }
            // a number given to another program must not keep the old name
            let streams = &self.streams;
            self.programs.retain(|pid, _| streams.iter().any(|s| s.pid == *pid));

            let mut apps = group(found);
            if let Some(routes) = &self.routes {
                for a in apps.iter_mut().filter(|a| a.kind != Kind::System) {
                    a.output = self.streams.iter().find(|s| s.app == a.id).and_then(|s| routes.get(s.pid));
                }
            }
            Ok(Mixer {
                outputs: self.describe(&self.outputs, eRender),
                inputs: self.describe(&self.inputs, eCapture),
                apps,
                can_default: self.policy.is_some(),
                can_route: self.routes.is_some(),
            })
        }

        pub fn levels(&mut self) -> Levels {
            let peak = |m: &Option<IAudioMeterInformation>| {
                let p = m.as_ref().and_then(|m| unsafe { m.GetPeakValue() }.ok()).unwrap_or(0.0);
                (p * 1000.0).round() / 1000.0
            };
            let mut out = Levels::default();
            for p in self.outputs.iter().chain(&self.inputs) {
                out.devices.push((p.id.clone(), peak(&p.meter)));
            }
            for s in &self.streams {
                let now = peak(&s.meter);
                match out.apps.iter_mut().find(|(id, _)| *id == s.app) {
                    Some((_, p)) => *p = p.max(now),
                    None => out.apps.push((s.app.clone(), now)),
                }
            }
            out
        }

        fn port(&mut self, id: &str) -> Result<&Port> {
            if !self.outputs.iter().chain(&self.inputs).any(|p| p.id == id) {
                self.read()?;
            }
            self.outputs.iter().chain(&self.inputs).find(|p| p.id == id).ok_or_else(not_found)
        }

        pub fn device(&mut self, id: &str, level: Option<f32>, muted: Option<bool>) -> Result<()> {
            let volume = &self.port(id)?.volume;
            let quiet = std::ptr::null();
            unsafe {
                if let Some(l) = level {
                    volume.SetMasterVolumeLevelScalar(l.clamp(0.0, 1.0), quiet)?;
                }
                match (muted, level) {
                    (Some(m), _) => volume.SetMute(m, quiet),
                    // turning it up from silence should be audible
                    (None, Some(l)) if l > 0.0 => volume.SetMute(false, quiet),
                    _ => Ok(()),
                }
            }
        }

        fn each(&mut self, app: &str, f: impl Fn(&Stream) -> Result<()>) -> Result<()> {
            if !self.streams.iter().any(|s| s.app == app) {
                self.read()?;
            }
            // one stream that just ended must not keep the rest from it
            let (mut done, mut failed) = (false, not_found());
            for s in self.streams.iter().filter(|s| s.app == app) {
                match f(s) {
                    Ok(()) => done = true,
                    Err(e) => failed = e,
                }
            }
            if done {
                Ok(())
            } else {
                Err(failed)
            }
        }

        pub fn app(&mut self, id: &str, level: Option<f32>, muted: Option<bool>) -> Result<()> {
            let quiet = std::ptr::null();
            self.each(id, |s| unsafe {
                if let Some(l) = level {
                    s.volume.SetMasterVolume(l.clamp(0.0, 1.0), quiet)?;
                }
                match (muted, level) {
                    (Some(m), _) => s.volume.SetMute(m, quiet),
                    (None, Some(l)) if l > 0.0 => s.volume.SetMute(false, quiet),
                    _ => Ok(()),
                }
            })
        }

        pub fn make_default(&mut self, id: &str) -> Result<()> {
            let id = self.port(id)?.id.clone();
            let policy = self.policy.as_ref().ok_or_else(|| windows::core::Error::from(E_NOINTERFACE))?;
            // the device for calls is a choice of its own, and stays
            [eConsole, eMultimedia].into_iter().try_for_each(|role| policy.set_default(&id, role))
        }

        pub fn route(&mut self, app: &str, output: Option<&str>) -> Result<()> {
            if let Some(id) = output {
                self.port(id)?;
                if !self.outputs.iter().any(|p| p.id == id) {
                    return Err(not_found());
                }
            }
            let Some(routes) = self.routes.take() else { return Err(E_NOINTERFACE.into()) };
            let done = self.each(app, |s| routes.set(s.pid, output));
            self.routes = Some(routes);
            done
        }

        /// Every program back to full volume and heard.
        pub fn reset(&mut self) -> Result<()> {
            self.read()?;
            let quiet = std::ptr::null();
            for s in &self.streams {
                unsafe {
                    let _ = s.volume.SetMasterVolume(1.0, quiet);
                    let _ = s.volume.SetMute(false, quiet);
                }
            }
            Ok(())
        }
    }

    pub static MIXER: Worker<State> = Worker::new("widgeto-mixer", State::new);
}

#[cfg(windows)]
async fn ask<T: Send + 'static>(
    f: impl FnOnce(&mut native::State) -> windows::core::Result<T> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || native::MIXER.ask(f))
        .await
        .map_err(|e| e.to_string())??
        .map_err(|e| e.to_string())
}

#[cfg(not(windows))]
const ELSEWHERE: &str = "the volume mixer is Windows-only for now";

#[tauri::command]
pub async fn mixer_read() -> Result<Mixer, String> {
    #[cfg(windows)]
    return ask(|m| m.read()).await;
    #[cfg(not(windows))]
    return Err(ELSEWHERE.into());
}

#[tauri::command]
pub async fn mixer_levels() -> Result<Levels, String> {
    #[cfg(windows)]
    return ask(|m| Ok(m.levels())).await;
    #[cfg(not(windows))]
    return Err(ELSEWHERE.into());
}

#[tauri::command]
pub async fn mixer_device(id: String, level: Option<f32>, muted: Option<bool>) -> Result<(), String> {
    #[cfg(windows)]
    return ask(move |m| m.device(&id, level, muted)).await;
    #[cfg(not(windows))]
    return Err(format!("{ELSEWHERE} ({id} {level:?} {muted:?})"));
}

#[tauri::command]
pub async fn mixer_app(id: String, level: Option<f32>, muted: Option<bool>) -> Result<(), String> {
    #[cfg(windows)]
    return ask(move |m| m.app(&id, level, muted)).await;
    #[cfg(not(windows))]
    return Err(format!("{ELSEWHERE} ({id} {level:?} {muted:?})"));
}

#[tauri::command]
pub async fn mixer_default(id: String) -> Result<(), String> {
    #[cfg(windows)]
    return ask(move |m| m.make_default(&id)).await;
    #[cfg(not(windows))]
    return Err(format!("{ELSEWHERE} ({id})"));
}

/// Send a program to an output; None lets it follow the default again.
#[tauri::command]
pub async fn mixer_route(app: String, output: Option<String>) -> Result<(), String> {
    #[cfg(windows)]
    return ask(move |m| m.route(&app, output.as_deref())).await;
    #[cfg(not(windows))]
    return Err(format!("{ELSEWHERE} ({app} {output:?})"));
}

#[tauri::command]
pub async fn mixer_reset() -> Result<(), String> {
    #[cfg(windows)]
    return ask(|m| m.reset()).await;
    #[cfg(not(windows))]
    return Err(ELSEWHERE.into());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn session(app: &str, level: f32, muted: bool, active: bool) -> Session {
        let kind = if app == "system" { Kind::System } else { Kind::App };
        Session { app: app.into(), kind, name: app.into(), path: None, level, muted, active }
    }

    #[test]
    fn streams_of_one_program_are_one_row() {
        let apps = group(vec![
            session("system", 1.0, false, false),
            session("b", 0.2, true, false),
            session("a", 1.0, false, false),
            session("b", 0.6, false, true),
        ]);
        assert_eq!(apps.iter().map(|a| a.id.as_str()).collect::<Vec<_>>(), ["a", "b", "system"]);
        assert_eq!((apps[1].level, apps[1].muted, apps[1].active), (0.6, false, true));
    }

    #[test]
    fn route_names_go_both_ways() {
        let id = "{0.0.0.00000000}.{5ad3b6ee-98aa-4b6c-9f9e-3f5d1a0d3c11}";
        assert_eq!(endpoint_of(&long_name(id)), Some(id));
        assert_eq!(endpoint_of(""), None);
    }

    /// Reads the real mixer. It sends one program to the output it already
    /// plays on and lets it go again, and leaves everything as it was.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn reads_the_real_mixer() {
        let m = native::MIXER.ask(|s| s.read()).unwrap().unwrap();
        println!("default {} route {}", m.can_default, m.can_route);
        for d in m.outputs.iter().chain(&m.inputs) {
            println!("{d:?}");
        }
        for a in &m.apps {
            println!("{a:?}");
        }
        println!("{:?}", native::MIXER.ask(|s| s.levels()).unwrap());

        let (Some(a), Some(d)) = (
            m.apps.iter().find(|a| a.kind == Kind::App && a.output.is_none()).cloned(),
            m.outputs.iter().find(|d| d.default).cloned(),
        ) else {
            return;
        };
        let (id, to) = (a.id.clone(), d.id.clone());
        native::MIXER.ask(move |s| s.route(&id, Some(&to))).unwrap().unwrap();
        let there = native::MIXER.ask(|s| s.read()).unwrap().unwrap();
        let id = a.id.clone();
        native::MIXER.ask(move |s| s.route(&id, None)).unwrap().unwrap();
        let back = native::MIXER.ask(|s| s.read()).unwrap().unwrap();
        let of = |m: &Mixer| m.apps.iter().find(|x| x.id == a.id).unwrap().output.clone();
        assert_eq!(of(&there), Some(d.id.clone()));
        assert_eq!(of(&back), None);
        // making the default what it already is changes nothing
        native::MIXER.ask(move |s| s.make_default(&d.id)).unwrap().unwrap();
    }
}
